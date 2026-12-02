<script lang="ts">
	import { onMount, onDestroy, tick } from 'svelte';
	import {
		processReceiptSnapshot,
		processUploadedImageFile,
		detectReceiptQuad,
		smoothQuad,
		quadMovement,
		toGrayscale,
		calculateSharpnessScore,
		isConvexQuad,
		type Quad,
		type Point
	} from '$lib/domain/image-filters';

	interface Props {
		oncapture: (file: File, previewUrl: string, ocrFile?: File) => void;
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

	let stableProgress = $derived(Math.min(1, stableDurationMs / 500));

	onMount(async () => {
		await startCamera();
	});

	onDestroy(() => {
		stopCamera();
	});

	async function startCamera() {
		cameraError = '';
		cameraStarting = true;
		try {
			if (!videoEl) {
				await tick();
			}

			if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
				try {
					stream = await navigator.mediaDevices.getUserMedia({
						video: {
							facingMode: { ideal: 'environment' },
							width: { ideal: 1920 },
							height: { ideal: 1080 }
						},
						audio: false
					});
				} catch (resErr) {
					console.warn('1080p getUserMedia failed, retrying standard resolution:', resErr);
					stream = await navigator.mediaDevices.getUserMedia({
						video: { facingMode: { ideal: 'environment' } },
						audio: false
					});
				}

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

					cameraActive = true;
					cameraStarting = false;

					const track = stream.getVideoTracks()[0];
					if (track) {
						const caps = (track.getCapabilities ? track.getCapabilities() : {}) as any;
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
		} catch (err: any) {
			console.warn('Camera access error or permission denied:', err);
			cameraActive = false;
			cameraStarting = false;
			cameraError = 'Camera access unavailable. You can upload an image instead.';
		}
	}

	function startDetectionLoop() {
		stopDetectionLoop();

		const offscreenCanvas = document.createElement('canvas');
		const offscreenCtx = offscreenCanvas.getContext('2d', { willReadFrequently: true });

		const detectFrame = (timestamp: number) => {
			if (!cameraActive || isProcessing || isFrozen || paused || !videoEl) {
				return;
			}

			// Throttle detection to run every ~65ms (~15 fps) to conserve mobile battery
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

						const quad = detectReceiptQuad(gray, targetWidth, targetHeight);

						if (quad && isConvexQuad(quad)) {
							missedDetectionFrames = 0;
							smoothedQuad = smoothQuad(quad, smoothedQuad, 0.45);
							detectedQuad = smoothedQuad;

							// Stability check for auto-snap
							if (prevQuad) {
								const displacement = quadMovement(detectedQuad, prevQuad);
								// If movement is under 1.5% of frame dimensions, consider document steady
								if (displacement < 0.015) {
									stableDurationMs += elapsed;

									if (autoSnapEnabled && stableDurationMs >= 500 && !isProcessing) {
										const sharpness = calculateSharpnessScore(gray, targetWidth, targetHeight);
										if (sharpness >= 12) {
											// Auto-snap triggered!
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
					} catch (e) {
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
			await (track.applyConstraints as any)({
				advanced: [{ torch: isTorchOn }]
			});
		} catch (err) {
			console.warn('Could not toggle torch:', err);
			isTorchOn = false;
		}
	}

	function stopCamera() {
		stopDetectionLoop();
		if (stream) {
			stream.getTracks().forEach((track) => track.stop());
			stream = null;
		}
		if (videoEl) {
			videoEl.srcObject = null;
		}
		if (frozenPreviewUrl) {
			URL.revokeObjectURL(frozenPreviewUrl);
			frozenPreviewUrl = null;
		}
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
		}
	});

	function getSvgPolygonPoints(quad: Quad): string {
		if (!containerEl || !videoEl) return '';
		const cw = containerEl.clientWidth;
		const ch = containerEl.clientHeight;
		const vw = videoEl.videoWidth || 1280;
		const vh = videoEl.videoHeight || 720;
		if (cw <= 0 || ch <= 0 || vw <= 0 || vh <= 0) return '';

		const scale = Math.max(cw / vw, ch / vh);
		const rw = vw * scale;
		const rh = vh * scale;
		const ox = (rw - cw) / 2;
		const oy = (rh - ch) / 2;

		return quad
			.map((p) => {
				const x = p.x * vw * scale - ox;
				const y = p.y * vh * scale - oy;
				return `${x.toFixed(1)},${y.toFixed(1)}`;
			})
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

		// Immediately pause video and mark as frozen/capturing so detection and live feed freeze instantly
		isCapturing = true;
		isFrozen = true;

		// Grab the current quad detection snapshot before stopping loop
		const activeQuad = detectedQuad ? ([...detectedQuad] as Quad) : null;
		stopDetectionLoop();

		// Trigger visual flash
		isFlashing = true;
		setTimeout(() => (isFlashing = false), 150);

		// Haptic vibration feedback
		if (typeof navigator !== 'undefined' && navigator.vibrate) {
			try {
				navigator.vibrate(50);
			} catch (_) {}
		}

		statusAnnouncement = activeQuad
			? 'Document boundary locked. Dewarping perspective and enhancing for AI OCR...'
			: 'Capturing receipt, auto-cropping, and enhancing for AI OCR...';

		// Capture the exact video frame into an immutable canvas immediately
		const vw = videoEl.videoWidth || 1280;
		const vh = videoEl.videoHeight || 720;
		const frameCanvas = document.createElement('canvas');
		frameCanvas.width = vw;
		frameCanvas.height = vh;
		const frameCtx = frameCanvas.getContext('2d');
		if (frameCtx) {
			frameCtx.drawImage(videoEl, 0, 0, vw, vh);
		}

		// Pause the video element playback
		try {
			videoEl.pause();
		} catch (_) {}

		// Create frozen preview URL directly from the frame canvas
		if (frozenPreviewUrl && frozenPreviewUrl.startsWith('blob:')) {
			URL.revokeObjectURL(frozenPreviewUrl);
		}
		frozenPreviewUrl = null;
		try {
			frozenPreviewUrl = frameCanvas.toDataURL('image/jpeg', 0.85);
		} catch (_) {}

		try {
			const { originalFile, ocrFile, previewUrl } = await processReceiptSnapshot(
				frameCanvas,
				containerEl,
				reticleEl,
				activeQuad
			);
			statusAnnouncement = 'Receipt captured. Processing with AI vision model...';
			isCapturing = false;
			oncapture(originalFile, previewUrl, ocrFile);
			return;
		} catch (err) {
			console.warn('Optimized snapshot processing failed, using fallback:', err);
		}

		// Fallback snapshot using frameCanvas if processReceiptSnapshot fails
		frameCanvas.toBlob(
			(blob) => {
				isCapturing = false;
				if (!blob) return;
				const file = new File([blob], `receipt_${Date.now()}.webp`, { type: 'image/webp' });
				const previewUrl = URL.createObjectURL(blob);
				statusAnnouncement = 'Receipt captured. Processing with AI vision model...';
				oncapture(file, previewUrl);
			},
			'image/webp',
			0.85
		);
	}

	async function handleFileSelected(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		// Freeze viewfinder and stop detection when an image file is selected
		isCapturing = true;
		isFrozen = true;
		stopDetectionLoop();
		if (videoEl) {
			try {
				videoEl.pause();
			} catch (_) {}
		}

		statusAnnouncement = 'Receipt file selected. Optimizing image and enhancing text...';

		try {
			const { originalFile, ocrFile, previewUrl } = await processUploadedImageFile(file);
			frozenPreviewUrl = previewUrl;
			statusAnnouncement = 'Receipt optimized. Processing with AI vision model...';
			isCapturing = false;
			oncapture(originalFile, previewUrl, ocrFile);
		} catch (err) {
			console.warn('Uploaded image enhancement failed, using raw fallback:', err);
			const previewUrl = URL.createObjectURL(file);
			frozenPreviewUrl = previewUrl;
			isCapturing = false;
			oncapture(file, previewUrl, file);
		}
	}
</script>

<div
	bind:this={containerEl}
	class="relative flex h-full max-h-[75vh] min-h-[420px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-black shadow-2xl select-none"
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

	<!-- Live Video Stream: Always rendered in DOM so videoEl is bound immediately on mount -->
	<!-- svelte-ignore a11y_media_has_caption -->
	<video
		bind:this={videoEl}
		autoplay
		playsinline
		muted
		class="h-full w-full object-cover {cameraActive && !isFrozen ? 'block' : 'hidden'}"
	></video>

	<!-- Frozen Still Frame Preview (Active immediately on capture) -->
	{#if isFrozen && frozenPreviewUrl}
		<img
			src={frozenPreviewUrl}
			alt="Captured receipt frame"
			class="block h-full w-full object-cover"
		/>
		<div
			class="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/40 backdrop-blur-xs"
		>
			<span class="loading mb-3 loading-lg loading-spinner text-emerald-400"></span>
			<span class="text-sm font-bold tracking-wide text-white">Receipt Captured</span>
			<span class="mt-1 text-xs text-emerald-300">Dewarping & extracting details...</span>
		</div>
	{/if}

	{#if cameraActive && !isFrozen}
		<!-- Top Controls Bar: Aspect Ratio, Version Tag, Auto-Snap & Torch -->
		<div
			class="pointer-events-auto absolute top-4 right-0 left-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-5"
		>
			<!-- Aspect Ratio Pill & Version Tag -->
			<div class="flex items-center gap-1.5">
				<div
					class="flex items-center rounded-full border border-slate-700/60 bg-slate-900/80 p-0.5 text-[11px] font-bold shadow-lg backdrop-blur-md"
				>
					<button
						type="button"
						onclick={() => (slipAspect = 'standard')}
						class="rounded-full px-2.5 py-1 transition-colors sm:px-3 {slipAspect === 'standard'
							? 'bg-emerald-500 text-slate-950 shadow-xs'
							: 'text-slate-300 hover:text-white'}"
					>
						Standard 3:4
					</button>
					<button
						type="button"
						onclick={() => (slipAspect = 'long')}
						class="rounded-full px-2.5 py-1 transition-colors sm:px-3 {slipAspect === 'long'
							? 'bg-emerald-500 text-slate-950 shadow-xs'
							: 'text-slate-300 hover:text-white'}"
					>
						Long Slip
					</button>
				</div>
				<span
					class="rounded-full border border-slate-700 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-400 shadow-xs"
				>
					v1.9
				</span>
			</div>

			<!-- Right Controls: Auto-Snap & Torch -->
			<div class="flex items-center gap-2">
				<!-- Auto-Snap Toggle Button (AC-25) -->
				<button
					type="button"
					onclick={() => (autoSnapEnabled = !autoSnapEnabled)}
					class="flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-bold shadow-lg backdrop-blur-md transition-all {autoSnapEnabled
						? 'border-emerald-400 bg-emerald-500 text-slate-950 ring-2 ring-emerald-500/20'
						: 'border-slate-700/60 bg-slate-900/80 text-slate-400 hover:text-white'}"
					title={autoSnapEnabled
						? 'Auto-capture enabled (snaps when steady)'
						: 'Auto-capture off (tap shutter to snap)'}
					aria-label={autoSnapEnabled ? 'Disable auto-capture' : 'Enable auto-capture'}
				>
					<svg
						class="h-3.5 w-3.5"
						viewBox="0 0 24 24"
						fill={autoSnapEnabled ? 'currentColor' : 'none'}
						stroke="currentColor"
						stroke-width="2"
					>
						<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
					</svg>
					<span class="hidden sm:inline">{autoSnapEnabled ? 'Auto-Snap ON' : 'Auto-Snap OFF'}</span>
					<span class="sm:hidden">{autoSnapEnabled ? 'Auto' : 'Manual'}</span>
				</button>

				<!-- Torch / Flashlight Toggle Button -->
				{#if hasTorch}
					<button
						type="button"
						onclick={toggleTorch}
						class="rounded-full border p-2 shadow-lg backdrop-blur-md transition-all sm:p-2.5 {isTorchOn
							? 'border-amber-300 bg-amber-400 text-slate-950 ring-4 ring-amber-400/30'
							: 'border-slate-700/60 bg-slate-900/80 text-white hover:bg-slate-800'}"
						aria-label={isTorchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
						title={isTorchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
					>
						<svg
							class="h-4 w-4 sm:h-5 sm:w-5"
							viewBox="0 0 24 24"
							fill={isTorchOn ? 'currentColor' : 'none'}
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path
								d="M18 6c0 2-2 4-2 7v6a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-6c0-3-2-5-2-7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"
							/>
							<line x1="6" x2="18" y1="6" y2="6" />
							<line x1="12" x2="12" y1="12" y2="12" />
						</svg>
					</button>
				{/if}
			</div>
		</div>

		<!-- Status Badge: Document Locked OR Active Radar Scan (AC-25) -->
		{#if detectedQuad}
			<div
				class="pointer-events-none absolute top-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-500/70 bg-slate-950/85 px-3 py-1 text-[11px] font-bold text-emerald-300 shadow-xl backdrop-blur-md transition-all"
			>
				<span class="relative flex h-2 w-2">
					<span
						class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"
					></span>
					<span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
				</span>
				<span>Document Locked</span>
				{#if autoSnapEnabled && stableProgress > 0}
					<div
						class="h-1.5 w-12 overflow-hidden rounded-full border border-emerald-600/40 bg-slate-800"
					>
						<div
							class="h-full bg-emerald-400 transition-all duration-75"
							style="width: {stableProgress * 100}%"
						></div>
					</div>
				{/if}
			</div>
		{:else}
			<div
				class="pointer-events-none absolute top-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-700/80 bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-slate-300 shadow-lg backdrop-blur-md"
			>
				<span class="relative flex h-2 w-2">
					<span
						class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/50 opacity-75"
					></span>
					<span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-400"></span>
				</span>
				<span>Scanning for receipt...</span>
			</div>
		{/if}

		<!-- Real-Time Document Detection SVG Boundary Overlay (AC-25) -->
		{#if detectedQuad && containerEl && videoEl}
			<svg class="pointer-events-none absolute inset-0 z-10 h-full w-full">
				<polygon
					points={getSvgPolygonPoints(detectedQuad)}
					class="fill-emerald-400/15 stroke-emerald-400 stroke-2 transition-all duration-75"
					stroke-linejoin="round"
				/>
				{#each getSvgCornerPoints(detectedQuad) as pt}
					<circle
						cx={pt.x}
						cy={pt.y}
						r="5"
						class="fill-emerald-400 stroke-white stroke-2 shadow-lg"
					/>
				{/each}
			</svg>
		{/if}

		<!-- Visual Document Alignment Reticle & Shading (Falls back if quad is searching) -->
		<div class="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
			<div
				bind:this={reticleEl}
				class="relative w-full border-2 border-dashed transition-all duration-300 {detectedQuad
					? 'border-emerald-400/30'
					: 'border-emerald-400/80'} rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] {slipAspect ===
				'standard'
					? 'aspect-[3/4] max-w-sm'
					: 'aspect-[1/2.2] max-w-[260px]'}"
			>
				{#if !detectedQuad}
					<!-- Sweeping document laser scanning beam -->
					<div
						class="animate-scan-beam pointer-events-none absolute inset-x-2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_10px_#10b981]"
					></div>

					<div
						class="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/90 px-3 py-0.5 text-xs font-semibold whitespace-nowrap text-emerald-400 backdrop-blur-sm"
					>
						{slipAspect === 'long' ? 'Align Long Slip Within Frame' : 'Align Slip Within Frame'}
					</div>
				{/if}

				<!-- Reticle Corner Accents -->
				<span
					class="absolute -top-0.5 -left-0.5 h-6 w-6 rounded-tl-xl border-t-4 border-l-4 border-emerald-400 {detectedQuad
						? 'opacity-40'
						: 'opacity-100'}"
				></span>
				<span
					class="absolute -top-0.5 -right-0.5 h-6 w-6 rounded-tr-xl border-t-4 border-r-4 border-emerald-400 {detectedQuad
						? 'opacity-40'
						: 'opacity-100'}"
				></span>
				<span
					class="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-xl border-b-4 border-l-4 border-emerald-400 {detectedQuad
						? 'opacity-40'
						: 'opacity-100'}"
				></span>
				<span
					class="absolute -right-0.5 -bottom-0.5 h-6 w-6 rounded-br-xl border-r-4 border-b-4 border-emerald-400 {detectedQuad
						? 'opacity-40'
						: 'opacity-100'}"
				></span>
			</div>
		</div>

		<!-- Shutter Action Bar at Viewfinder Bottom -->
		<div class="absolute right-0 bottom-6 left-0 z-20 flex items-center justify-around px-8">
			<!-- Upload / Gallery Fallback Trigger -->
			<button
				type="button"
				onclick={() => fileInputEl?.click()}
				disabled={isProcessing}
				class="rounded-full bg-slate-800/80 p-3 text-white backdrop-blur-sm transition-all hover:bg-slate-700/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
				aria-label="Upload photo from gallery"
			>
				<svg
					class="h-6 w-6"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
					<circle cx="9" cy="9" r="2" />
					<path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
				</svg>
			</button>

			<!-- Prominent Tactile Shutter Button -->
			<button
				type="button"
				onclick={takeSnapshot}
				disabled={isProcessing}
				class="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white p-1.5 shadow-2xl transition-transform focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-400 active:scale-95"
				aria-label="Snap receipt photo"
			>
				<div
					class="h-full w-full rounded-full {detectedQuad
						? 'bg-emerald-400 hover:bg-emerald-300'
						: 'bg-white hover:bg-emerald-400'} flex items-center justify-center transition-colors active:bg-emerald-500"
				>
					{#if isProcessing}
						<span class="loading loading-md loading-spinner text-[#0B2240]"></span>
					{/if}
				</div>
			</button>

			<!-- Placeholder for spacing -->
			<div class="w-12"></div>
		</div>
	{:else if cameraStarting}
		<!-- Camera Initializing Spinner -->
		<div class="z-10 flex max-w-sm flex-col items-center p-8 text-center text-white">
			<span class="loading mb-4 loading-lg loading-spinner text-emerald-400"></span>
			<h3 class="mb-1 text-base font-bold">Starting Camera...</h3>
			<p class="text-xs text-slate-400">Please grant camera permissions if prompted</p>
		</div>
	{:else}
		<!-- Fallback Viewfinder if Camera Permission Denied or Unavailable -->
		<div class="z-10 flex max-w-sm flex-col items-center p-8 text-center text-white">
			<div
				class="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-800 text-slate-400"
			>
				<svg
					class="h-8 w-8"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path
						d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"
					></path>
					<circle cx="12" cy="13" r="3"></circle>
				</svg>
			</div>

			<h3 class="mb-2 text-lg font-bold">Camera Unavailable</h3>
			<p class="mb-6 text-sm text-slate-400">
				{cameraError || 'Use your device camera or select a receipt photo to scan.'}
			</p>

			<div class="flex w-full flex-col gap-2.5">
				<button
					type="button"
					onclick={startCamera}
					class="btn h-11 w-full border border-slate-700 bg-slate-800 px-6 font-semibold text-white shadow-md hover:bg-slate-700"
				>
					Retry Camera
				</button>
				<button
					type="button"
					onclick={() => fileInputEl?.click()}
					disabled={isProcessing}
					class="btn h-12 w-full border-none bg-emerald-600 px-6 font-bold text-white shadow-lg hover:bg-emerald-700"
				>
					{#if isProcessing}
						<span class="loading loading-sm loading-spinner"></span>
						<span>Scanning receipt...</span>
					{:else}
						<span>Choose Photo / File</span>
					{/if}
				</button>
			</div>
		</div>
	{/if}

	<!-- Hidden Native File Input with Camera Capture Support -->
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
