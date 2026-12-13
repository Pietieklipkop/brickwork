<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import { Loader2 } from '@lucide/svelte';
	import {
		processReceiptSnapshot,
		processUploadedImageFile,
		detectReceiptQuad,
		smoothQuad,
		quadMovement,
		toGrayscale,
		calculateQuadSharpness,
		calculateVisibleVideoRoi,
		calculateReticleCrop,
		isConvexQuad,
		type Quad,
		type Point
	} from '$lib/domain/image-filters';
	import CameraOverlayHud from './CameraOverlayHud.svelte';
	import CameraControlBar from './CameraControlBar.svelte';

	const DEFAULT_INSET_QUAD: Quad = [
		{ x: 0.05, y: 0.05 },
		{ x: 0.95, y: 0.05 },
		{ x: 0.95, y: 0.95 },
		{ x: 0.05, y: 0.95 }
	];

	interface Props {
		oncapture: (
			file: File,
			previewUrl: string,
			ocrFile?: File,
			rawCapture?: { sourceBlob: Blob; initialQuad: Quad }
		) => void;
		isProcessing?: boolean;
		paused?: boolean;
	}

	let { oncapture, isProcessing = false, paused = false }: Props = $props();

	let containerEl: HTMLElement | null = $state(null);
	let reticleEl: HTMLElement | null = $state(null);
	let videoEl: HTMLVideoElement | null = $state(null);
	let fileInputEl: HTMLInputElement | null = $state(null);
	let stream: MediaStream | null = $state(null);
	let cameraActive = $state(false);
	let cameraStarting = $state(true);
	let isFrozen = $state(false);
	let isCapturing = $state(false);
	let frozenPreviewUrl = $state<string | null>(null);
	let cameraError = $state('');
	let hasTorch = $state(false);
	let isTorchOn = $state(false);
	let slipAspect: 'standard' | 'long' = $state('standard');
	let statusAnnouncement = $state('Camera ready. Align receipt within frame.');

	// Document scanner & auto-capture states (AC-25)
	let autoSnapEnabled = $state(true);
	let isFlashing = $state(false);
	let detectedQuad: Quad | null = $state(null);
	let smoothedQuad: Quad | null = $state(null);
	let prevQuad: Quad | null = null;
	let stableDurationMs = $state(0);
	let missedDetectionFrames = 0;
	let lastDetectTime = 0;
	let rafId: number | null = null;
	let offscreenCanvas: HTMLCanvasElement | null = null;
	let flashTimeoutId: ReturnType<typeof setTimeout> | null = null;
	let isDestroyed = false;

	let stableProgress = $derived(Math.min(1, stableDurationMs / 750));

	let polygonPoints = $derived(detectedQuad ? getSvgPolygonPoints(detectedQuad) : '');
	let cornerPoints = $derived(detectedQuad ? getSvgCornerPoints(detectedQuad) : []);
	let controlMode = $derived<'active' | 'starting' | 'unavailable'>(
		cameraActive && !isFrozen ? 'active' : cameraStarting ? 'starting' : 'unavailable'
	);

	onMount(async () => {
		await startCamera();
	});

	onDestroy(() => {
		isDestroyed = true;
		stopCamera();
	});

	async function startCamera() {
		if (isDestroyed) return;
		cameraError = '';
		cameraStarting = true;
		try {
			if (!videoEl) {
				await tick();
			}
			if (isDestroyed) return;

			if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
				let resolvedStream: MediaStream;
				try {
					resolvedStream = await navigator.mediaDevices.getUserMedia({
						video: {
							facingMode: { ideal: 'environment' },
							width: { ideal: 1920 },
							height: { ideal: 1080 }
						},
						audio: false
					});
				} catch (resErr) {
					if (isDestroyed) return;
					console.warn('1080p getUserMedia failed, retrying standard resolution:', resErr);
					resolvedStream = await navigator.mediaDevices.getUserMedia({
						video: { facingMode: { ideal: 'environment' } },
						audio: false
					});
				}

				if (isDestroyed) {
					resolvedStream.getTracks().forEach((t) => t.stop());
					return;
				}
				stream = resolvedStream;

				if (videoEl && stream) {
					videoEl.srcObject = stream;
					videoEl.muted = true;
					videoEl.defaultMuted = true;
					videoEl.playsInline = true;
					videoEl.setAttribute('playsinline', 'true');
					videoEl.setAttribute('muted', 'true');

					try {
						await videoEl.play();
					} catch (playErr) {
						console.warn('Initial videoEl.play() warning:', playErr);
					}
					if (isDestroyed) {
						stopCamera();
						return;
					}

					cameraActive = true;
					cameraStarting = false;

					const track = stream.getVideoTracks()[0];
					if (track && typeof track.getCapabilities === 'function') {
						const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
						hasTorch = Boolean(caps.torch);
					}

					startDetectionLoop();
				} else {
					cameraActive = false;
					cameraStarting = false;
					cameraError = 'Video element could not be initialized.';
				}
			} else {
				cameraActive = false;
				cameraStarting = false;
				cameraError = 'Camera not supported in this browser.';
			}
		} catch (err) {
			console.warn('Camera access error or permission denied:', err);
			cameraActive = false;
			cameraStarting = false;
			cameraError = 'Camera access unavailable. You can upload an image instead.';
		}
	}

	function startDetectionLoop() {
		stopDetectionLoop();

		offscreenCanvas = document.createElement('canvas');
		const offscreenCtx = offscreenCanvas.getContext('2d', { willReadFrequently: true });

		const detectFrame = (timestamp: number) => {
			if (!cameraActive || isProcessing || isFrozen || paused || !videoEl || !offscreenCanvas) {
				rafId = null;
				return;
			}

			const elapsed = timestamp - lastDetectTime;
			if (elapsed >= 65) {
				lastDetectTime = timestamp;

				const vw = videoEl.videoWidth;
				const vh = videoEl.videoHeight;

				if (vw > 0 && vh > 0 && offscreenCtx) {
					const targetWidth = 240;
					const targetHeight = Math.round((240 * vh) / vw);

					if (offscreenCanvas.width !== targetWidth || offscreenCanvas.height !== targetHeight) {
						offscreenCanvas.width = targetWidth;
						offscreenCanvas.height = targetHeight;
					}

					try {
						offscreenCtx.drawImage(videoEl, 0, 0, targetWidth, targetHeight);
						const imgData = offscreenCtx.getImageData(0, 0, targetWidth, targetHeight);
						const gray = toGrayscale(imgData.data, targetWidth, targetHeight);

						const roi = containerEl
							? calculateVisibleVideoRoi(containerEl.clientWidth, containerEl.clientHeight, vw, vh)
							: undefined;
						const quad = detectReceiptQuad(gray, targetWidth, targetHeight, { roi });

						if (quad && isConvexQuad(quad)) {
							missedDetectionFrames = 0;
							smoothedQuad = smoothQuad(quad, smoothedQuad, 0.45);
							detectedQuad = smoothedQuad;

							if (prevQuad) {
								const displacement = quadMovement(detectedQuad, prevQuad);
								if (displacement < 0.012) {
									stableDurationMs += elapsed;

									if (autoSnapEnabled && stableDurationMs >= 750 && !isProcessing) {
										const sharpness = calculateQuadSharpness(
											gray,
											targetWidth,
											targetHeight,
											detectedQuad
										);
										if (sharpness >= 12) {
											stableDurationMs = 0;
											takeSnapshot();
										}
									}
								} else {
									stableDurationMs = 0;
								}
							}
							prevQuad = detectedQuad;
						} else {
							missedDetectionFrames++;
							if (missedDetectionFrames > 4) {
								detectedQuad = null;
								smoothedQuad = null;
								prevQuad = null;
								stableDurationMs = 0;
							}
						}
					} catch {
						// Ignore transient canvas read errors during orientation changes
					}
				}
			}

			rafId = requestAnimationFrame(detectFrame);
		};

		rafId = requestAnimationFrame(detectFrame);
	}

	function stopDetectionLoop() {
		if (rafId !== null) {
			cancelAnimationFrame(rafId);
			rafId = null;
		}
		if (offscreenCanvas) {
			offscreenCanvas.width = 0;
			offscreenCanvas.height = 0;
			offscreenCanvas = null;
		}
		detectedQuad = null;
		smoothedQuad = null;
		prevQuad = null;
		stableDurationMs = 0;
	}

	async function toggleTorch() {
		if (!stream) return;
		const track = stream.getVideoTracks()[0];
		if (!track) return;
		try {
			isTorchOn = !isTorchOn;
			await track.applyConstraints({
				advanced: [{ torch: isTorchOn } as MediaTrackConstraintSet]
			});
		} catch (err) {
			console.warn('Could not toggle torch:', err);
			isTorchOn = false;
		}
	}

	function stopCamera() {
		stopDetectionLoop();
		if (flashTimeoutId !== null) {
			clearTimeout(flashTimeoutId);
			flashTimeoutId = null;
		}
		if (stream) {
			stream.getTracks().forEach((track) => track.stop());
			stream = null;
		}
		if (videoEl) {
			videoEl.srcObject = null;
		}
		if (frozenPreviewUrl && frozenPreviewUrl.startsWith('blob:')) {
			URL.revokeObjectURL(frozenPreviewUrl);
		}
		frozenPreviewUrl = null;
		cameraActive = false;
		cameraStarting = false;
		isFrozen = false;
		isTorchOn = false;
	}

	function resumeCamera() {
		isFrozen = false;
		isCapturing = false;
		if (frozenPreviewUrl && frozenPreviewUrl.startsWith('blob:')) {
			URL.revokeObjectURL(frozenPreviewUrl);
		}
		frozenPreviewUrl = null;
		statusAnnouncement = 'Camera ready. Align receipt within frame.';
		if (videoEl && cameraActive) {
			videoEl.play().catch(() => {});
			startDetectionLoop();
		}
	}

	$effect(() => {
		if (!paused && isFrozen && !isProcessing && !isCapturing) {
			resumeCamera();
		} else if (!paused && cameraActive && !isFrozen && !isProcessing && rafId === null) {
			startDetectionLoop();
		}
	});

	function getSvgPolygonPoints(quad: Quad): string {
		return getSvgCornerPoints(quad)
			.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
			.join(' ');
	}

	function getSvgCornerPoints(quad: Quad): Point[] {
		if (!containerEl || !videoEl) return [];
		const cw = containerEl.clientWidth;
		const ch = containerEl.clientHeight;
		const vw = videoEl.videoWidth || 1280;
		const vh = videoEl.videoHeight || 720;
		if (cw <= 0 || ch <= 0 || vw <= 0 || vh <= 0) return [];

		const scale = Math.max(cw / vw, ch / vh);
		const rw = vw * scale;
		const rh = vh * scale;
		const ox = (rw - cw) / 2;
		const oy = (rh - ch) / 2;

		return quad.map((p) => ({
			x: p.x * vw * scale - ox,
			y: p.y * vh * scale - oy
		}));
	}

	async function takeSnapshot() {
		if (!videoEl || !cameraActive || isProcessing || isCapturing || isFrozen || paused) return;

		isCapturing = true;
		isFrozen = true;

		const activeQuad = detectedQuad ? ($state.snapshot(detectedQuad) as Quad) : null;
		stopDetectionLoop();

		isFlashing = true;
		if (flashTimeoutId !== null) clearTimeout(flashTimeoutId);
		flashTimeoutId = setTimeout(() => {
			isFlashing = false;
			flashTimeoutId = null;
		}, 150);

		if (typeof navigator !== 'undefined' && navigator.vibrate) {
			try {
				navigator.vibrate(50);
			} catch {
				// Ignore vibration errors
			}
		}

		statusAnnouncement = activeQuad
			? 'Document boundary locked. Dewarping perspective and enhancing for AI OCR...'
			: 'Capturing receipt, auto-cropping, and enhancing for AI OCR...';

		const vw = videoEl.videoWidth || 1280;
		const vh = videoEl.videoHeight || 720;
		const frameCanvas = document.createElement('canvas');
		frameCanvas.width = vw;
		frameCanvas.height = vh;
		const frameCtx = frameCanvas.getContext('2d');
		if (frameCtx) {
			frameCtx.drawImage(videoEl, 0, 0, vw, vh);
		}

		try {
			videoEl.pause();
		} catch {
			// Ignore pause errors
		}

		if (frozenPreviewUrl && frozenPreviewUrl.startsWith('blob:')) {
			URL.revokeObjectURL(frozenPreviewUrl);
		}
		frozenPreviewUrl = null;
		try {
			frozenPreviewUrl = frameCanvas.toDataURL('image/jpeg', 0.85);
		} catch {
			// Ignore data URL errors
		}

		let rawSourceBlob: Blob | null;
		try {
			rawSourceBlob = await new Promise<Blob | null>((resolve) =>
				frameCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
			);
		} catch {
			rawSourceBlob = null;
		}
		if (isDestroyed) {
			frameCanvas.width = 0;
			frameCanvas.height = 0;
			return;
		}

		let fallbackQuad: Quad = DEFAULT_INSET_QUAD;
		if (!activeQuad && containerEl && reticleEl) {
			const cRect = containerEl.getBoundingClientRect();
			const rRect = reticleEl.getBoundingClientRect();
			const crop = calculateReticleCrop(cRect.width, cRect.height, rRect, cRect, vw, vh, 0.02);
			const x0 = Math.max(0, Math.min(1, crop.sx / vw));
			const y0 = Math.max(0, Math.min(1, crop.sy / vh));
			const x1 = Math.max(x0 + 0.05, Math.min(1, (crop.sx + crop.sw) / vw));
			const y1 = Math.max(y0 + 0.05, Math.min(1, (crop.sy + crop.sh) / vh));
			fallbackQuad = [
				{ x: x0, y: y0 },
				{ x: x1, y: y0 },
				{ x: x1, y: y1 },
				{ x: x0, y: y1 }
			];
		}

		const rawCapture = rawSourceBlob
			? { sourceBlob: rawSourceBlob, initialQuad: activeQuad ?? fallbackQuad }
			: undefined;

		try {
			const { originalFile, ocrFile, previewUrl } = await processReceiptSnapshot(
				frameCanvas,
				containerEl,
				reticleEl,
				activeQuad
			);
			if (isDestroyed) {
				if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
				return;
			}
			statusAnnouncement = 'Receipt captured. Processing with AI vision model...';
			isCapturing = false;
			oncapture(originalFile, previewUrl, ocrFile, rawCapture);
			return;
		} catch (err) {
			console.warn('Optimized snapshot processing failed, using fallback:', err);
		} finally {
			frameCanvas.width = 0;
			frameCanvas.height = 0;
		}

		if (isDestroyed) return;
		if (rawSourceBlob) {
			const file = new File([rawSourceBlob], `receipt_${Date.now()}.jpg`, { type: 'image/jpeg' });
			const previewUrl = URL.createObjectURL(rawSourceBlob);
			isCapturing = false;
			statusAnnouncement = 'Receipt captured. Processing with AI vision model...';
			oncapture(file, previewUrl, undefined, rawCapture);
		} else {
			isCapturing = false;
		}
	}

	async function handleFileSelected(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;

		isCapturing = true;
		isFrozen = true;
		stopDetectionLoop();
		if (videoEl) {
			try {
				videoEl.pause();
			} catch {
				// Ignore pause errors
			}
		}

		statusAnnouncement = 'Receipt file selected. Optimizing image and enhancing text...';

		try {
			const { originalFile, ocrFile, previewUrl } = await processUploadedImageFile(file);
			if (isDestroyed) {
				if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
				return;
			}
			statusAnnouncement = 'Receipt optimized. Processing with AI vision model...';
			isCapturing = false;
			oncapture(originalFile, previewUrl, ocrFile, {
				sourceBlob: file,
				initialQuad: DEFAULT_INSET_QUAD
			});
		} catch (err) {
			if (isDestroyed) return;
			console.warn('Uploaded image enhancement failed, using raw fallback:', err);
			const previewUrl = URL.createObjectURL(file);
			statusAnnouncement = 'Receipt selected. Processing with AI vision model...';
			isCapturing = false;
			oncapture(file, previewUrl, file, {
				sourceBlob: file,
				initialQuad: DEFAULT_INSET_QUAD
			});
		}
	}
</script>

<div
	bind:this={containerEl}
	class="relative flex h-full max-h-[75vh] min-h-96 w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-black shadow-2xl select-none"
>
	<!-- Screen Reader Accessibility Announcer (WCAG SC 4.1.3) -->
	<div aria-live="polite" class="sr-only">
		{statusAnnouncement}
	</div>

	<!-- Shutter Flash Animation -->
	{#if isFlashing}
		<div
			class="pointer-events-none absolute inset-0 z-40 bg-white/70 transition-opacity duration-150"
		></div>
	{/if}

	<!-- Live Video Stream -->
	<video
		bind:this={videoEl}
		autoplay
		playsinline
		muted
		class="h-full w-full object-cover {cameraActive && !isFrozen ? 'block' : 'hidden'}"
	></video>

	<!-- Frozen Still Frame Preview -->
	{#if isFrozen && frozenPreviewUrl}
		<img
			src={frozenPreviewUrl}
			alt="Captured receipt frame"
			class="block h-full w-full object-cover"
		/>
		<div
			class="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/40 backdrop-blur-xs"
		>
			<Loader2 class="mb-3 h-8 w-8 animate-spin text-emerald-400" aria-hidden="true" />
			<span class="text-sm font-bold tracking-wide text-white">Receipt Captured</span>
			<span class="mt-1 text-xs text-emerald-300">Dewarping & extracting details...</span>
		</div>
	{/if}

	{#if cameraActive && !isFrozen}
		<CameraOverlayHud
			{slipAspect}
			{autoSnapEnabled}
			{hasTorch}
			{isTorchOn}
			{detectedQuad}
			{stableProgress}
			{polygonPoints}
			{cornerPoints}
			bind:reticleEl
			onAspectChange={(aspect) => (slipAspect = aspect)}
			onToggleAutoSnap={() => (autoSnapEnabled = !autoSnapEnabled)}
			onToggleTorch={toggleTorch}
		/>
	{/if}

	<CameraControlBar
		mode={controlMode}
		{isProcessing}
		{detectedQuad}
		{cameraError}
		onUploadClick={() => fileInputEl?.click()}
		onSnapClick={takeSnapshot}
		onRetryCamera={startCamera}
	/>

	<!-- Hidden Native File Input -->
	<input
		bind:this={fileInputEl}
		type="file"
		accept="image/*"
		capture="environment"
		onchange={handleFileSelected}
		class="hidden"
	/>
</div>

<style>
	@keyframes scan-beam {
		0% {
			top: 5%;
			opacity: 0.2;
		}
		50% {
			opacity: 0.95;
		}
		100% {
			top: 95%;
			opacity: 0.2;
		}
	}
	:global(.animate-scan-beam) {
		animation: scan-beam 2.4s ease-in-out infinite alternate;
	}
</style>
