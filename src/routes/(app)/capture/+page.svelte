<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Camera, Loader2, Upload } from '@lucide/svelte';
	import CameraViewfinder from '$lib/components/camera/CameraViewfinder.svelte';
	import CornerAdjustModal from '$lib/components/camera/CornerAdjustModal.svelte';
	import PreSaveBottomSheet from '$lib/components/camera/PreSaveBottomSheet.svelte';
	import type { ExtractedReceiptData } from '$lib/domain/extraction';
	import { formatSastIsoDate } from '$lib/domain/billing';
	import {
		processUploadedImageFile,
		reprocessImageBlobWithQuad,
		type Quad
	} from '$lib/domain/image-filters';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { deserialize } from '$app/forms';

	const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

	let { data } = $props();

	let captureMode = $state<'camera' | 'upload'>('camera');

	$effect(() => {
		if (page.url.searchParams.get('mode') === 'upload') {
			captureMode = 'upload';
		}
	});

	let isOptimizing = $state(false);
	let isProcessing = $state(false);
	let isBusy = $derived(isOptimizing || isProcessing);
	let isSaving = $state(false);
	let showReview = $state(false);
	let hasAiExtraction = $state(false);
	let isAiFallback = $state(false);
	let previewUrl = $state('');
	let capturedFile: File | null = $state(null);
	let capturedOcrFile: File | null = $state(null);
	let rawCapture = $state<{ sourceBlob: Blob; imageUrl: string; quad: Quad } | null>(null);
	let showCornerAdjust = $state(false);
	let isReprocessingCrop = $state(false);
	let saveError = $state('');
	let statusMessage = $state('');
	let isDestroyed = false;

	let isDragging = $state(false);
	let uploadFileInputEl: HTMLInputElement | null = $state(null);

	let extractedData: ExtractedReceiptData = $state({
		vendorName: '',
		amountCents: 0,
		transactionDate: formatSastIsoDate(new Date()),
		suggestedCategoryId: '',
		confidence: 1.0
	});

	$effect(() => {
		if (!extractedData.suggestedCategoryId && data.categories.length > 0) {
			extractedData.suggestedCategoryId = data.categories[0].id;
		}
	});

	function revokePreviewUrl(url: string) {
		if (url && url.startsWith('blob:')) {
			URL.revokeObjectURL(url);
		}
	}

	function clearRawCapture() {
		if (rawCapture?.imageUrl) {
			revokePreviewUrl(rawCapture.imageUrl);
		}
		rawCapture = null;
		showCornerAdjust = false;
	}

	onDestroy(() => {
		isDestroyed = true;
		revokePreviewUrl(previewUrl);
		clearRawCapture();
	});

	let activeCaptureId = $state(0);

	async function handleImageCapture(
		file: File,
		url: string,
		ocrFile?: File,
		raw?: { sourceBlob: Blob; initialQuad: Quad }
	) {
		if (isProcessing || showReview) {
			revokePreviewUrl(url);
			return;
		}

		if (raw) {
			clearRawCapture();
			rawCapture = {
				sourceBlob: raw.sourceBlob,
				imageUrl: URL.createObjectURL(raw.sourceBlob),
				quad: raw.initialQuad
			};
		}

		revokePreviewUrl(previewUrl);
		const captureId = ++activeCaptureId;
		capturedFile = file;
		capturedOcrFile = ocrFile || null;
		previewUrl = url;
		hasAiExtraction = false;
		isAiFallback = false;
		isProcessing = true;
		saveError = '';
		statusMessage = 'Extracting receipt details with Cloudflare Workers AI...';

		try {
			const form = new FormData();
			form.append('image', ocrFile || file);
			form.append('companyId', data.activeCompany.id);

			const res = await fetch('/api/extract', {
				method: 'POST',
				body: form
			});

			if (captureId !== activeCaptureId) {
				return;
			}

			if (res.ok) {
				const payload = (await res.json()) as {
					success?: boolean;
					fallback?: boolean;
					data?: ExtractedReceiptData;
				};
				if (payload.data) {
					extractedData = payload.data;
					hasAiExtraction = payload.success === true;
					isAiFallback = payload.fallback === true || payload.success !== true;
					statusMessage = hasAiExtraction
						? 'Receipt details extracted. Ready for review.'
						: 'AI extraction unavailable. Please enter details manually.';
				} else {
					isAiFallback = true;
					extractedData = {
						vendorName: '',
						amountCents: 0,
						transactionDate: formatSastIsoDate(new Date()),
						suggestedCategoryId: data.categories[0]?.id || '',
						confidence: 0
					};
					statusMessage = 'AI extraction unavailable. Please enter details manually.';
				}
			} else {
				console.warn('Extraction API returned non-OK status, falling back to manual entry');
				isAiFallback = true;
				extractedData = {
					vendorName: '',
					amountCents: 0,
					transactionDate: formatSastIsoDate(new Date()),
					suggestedCategoryId: data.categories[0]?.id || '',
					confidence: 0
				};
				statusMessage = 'AI extraction unavailable. Please enter details manually.';
			}
		} catch (err) {
			if (captureId !== activeCaptureId) return;
			console.warn('Error extracting receipt details:', err);
			isAiFallback = true;
			extractedData = {
				vendorName: '',
				amountCents: 0,
				transactionDate: formatSastIsoDate(new Date()),
				suggestedCategoryId: data.categories[0]?.id || '',
				confidence: 0
			};
			statusMessage = 'AI extraction failed. Please enter details manually.';
		} finally {
			if (captureId === activeCaptureId) {
				isProcessing = false;
				showReview = true;
			}
		}
	}

	async function optimizeAndProcessFile(file: File) {
		if (!file.type.startsWith('image/')) {
			saveError = 'Please upload a valid image file (PNG, JPG, WebP).';
			return;
		}
		if (file.size > MAX_UPLOAD_BYTES) {
			saveError = 'Receipt image exceeds the 5MB upload limit.';
			return;
		}
		if (isBusy || showReview) return;

		saveError = '';
		isOptimizing = true;
		statusMessage = 'Optimizing receipt image for OCR...';

		try {
			const {
				originalFile,
				ocrFile,
				previewUrl: optimizedUrl
			} = await processUploadedImageFile(file);
			if (isDestroyed) {
				revokePreviewUrl(optimizedUrl);
				return;
			}
			isOptimizing = false;
			await handleImageCapture(originalFile, optimizedUrl, ocrFile, {
				sourceBlob: file,
				initialQuad: [
					{ x: 0.05, y: 0.05 },
					{ x: 0.95, y: 0.05 },
					{ x: 0.95, y: 0.95 },
					{ x: 0.05, y: 0.95 }
				]
			});
		} catch (err) {
			isOptimizing = false;
			console.warn('Uploaded image optimization failed:', err);
			saveError = 'Could not decode receipt image. Please upload a valid PNG, JPEG, or WebP file.';
		}
	}

	function handleDragOver(e: DragEvent) {
		e.preventDefault();
		isDragging = true;
	}

	function handleDragLeave(e: DragEvent) {
		e.preventDefault();
		isDragging = false;
	}

	function handleDrop(e: DragEvent) {
		e.preventDefault();
		isDragging = false;
		const file = e.dataTransfer?.files?.[0];
		if (file) {
			optimizeAndProcessFile(file);
		}
	}

	function handleUploadInputChange(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file) {
			optimizeAndProcessFile(file);
		}
	}

	function handleManualEntry() {
		revokePreviewUrl(previewUrl);
		clearRawCapture();
		capturedFile = null;
		capturedOcrFile = null;
		previewUrl = '';
		hasAiExtraction = false;
		isAiFallback = false;
		extractedData = {
			vendorName: '',
			amountCents: 0,
			transactionDate: formatSastIsoDate(new Date()),
			suggestedCategoryId: data.categories[0]?.id || '',
			confidence: 1.0
		};
		showReview = true;
	}

	async function handleSaveExpense(expense: {
		vendorName: string;
		amountCents: number;
		transactionDate: string;
		categoryId: string;
		accountId?: string;
		notes?: string;
		isReimbursable?: boolean;
		reimbursableCompanyId?: string;
	}) {
		isSaving = true;
		saveError = '';

		const form = new FormData();
		form.append('vendorName', expense.vendorName);
		form.append('amountCents', String(expense.amountCents));
		form.append('transactionDate', expense.transactionDate);
		form.append('categoryId', expense.categoryId);
		if (expense.accountId) form.append('accountId', expense.accountId);
		if (expense.notes) form.append('notes', expense.notes);
		if (capturedFile) form.append('image', capturedFile);
		if (capturedOcrFile) form.append('ocrImage', capturedOcrFile);
		if (hasAiExtraction) {
			form.append('rawAiExtraction', JSON.stringify(extractedData));
		}
		if (expense.isReimbursable) {
			form.append('isReimbursable', 'true');
			if (expense.reimbursableCompanyId) {
				form.append('reimbursableCompanyId', expense.reimbursableCompanyId);
			}
		}

		try {
			const res = await fetch('/capture', {
				method: 'POST',
				body: form,
				headers: { accept: 'application/json' }
			});

			const result = deserialize(await res.text());
			if (result.type === 'redirect') {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- server action redirect target is already resolved
				goto(result.location);
			} else if (result.type === 'success') {
				goto(resolve('/dashboard'));
			} else if (result.type === 'failure') {
				const errMsg = (result.data as { error?: string } | undefined)?.error;
				saveError = errMsg || 'Failed to save expense. Please check your details and try again.';
				isSaving = false;
			} else {
				saveError = 'An unexpected error occurred while saving.';
				isSaving = false;
			}
		} catch (err) {
			saveError = err instanceof Error ? err.message : 'A network error occurred while saving.';
			isSaving = false;
		}
	}

	function handleCancelReview() {
		activeCaptureId++;
		showReview = false;
		hasAiExtraction = false;
		isAiFallback = false;
		extractedData = {
			vendorName: '',
			amountCents: 0,
			transactionDate: formatSastIsoDate(new Date()),
			suggestedCategoryId: data.categories[0]?.id || '',
			confidence: 0
		};
		revokePreviewUrl(previewUrl);
		clearRawCapture();
		capturedFile = null;
		capturedOcrFile = null;
		previewUrl = '';
	}

	async function handleApplyAdjustedCorners(adjustedQuad: Quad) {
		if (!rawCapture || isReprocessingCrop) return;
		isReprocessingCrop = true;
		saveError = '';
		try {
			const {
				originalFile,
				ocrFile,
				previewUrl: newPreviewUrl
			} = await reprocessImageBlobWithQuad(rawCapture.sourceBlob, adjustedQuad);
			if (isDestroyed) {
				revokePreviewUrl(newPreviewUrl);
				return;
			}
			rawCapture = { ...rawCapture, quad: adjustedQuad };
			showCornerAdjust = false;
			showReview = false;
			await handleImageCapture(originalFile, newPreviewUrl, ocrFile);
		} catch (err) {
			saveError =
				err instanceof Error ? err.message : 'Unable to crop receipt with selected corners.';
			showCornerAdjust = false;
		} finally {
			isReprocessingCrop = false;
		}
	}
</script>

<svelte:head>
	<title>Capture Receipt | Brickwork</title>
</svelte:head>

<div class="mx-auto max-w-xl space-y-4">
	<div aria-live="polite" class="sr-only">{statusMessage}</div>

	<div class="flex flex-wrap items-center justify-between gap-2">
		<div>
			<div class="flex items-center gap-2">
				<h1 class="text-xl font-black text-text-primary">Capture Receipt</h1>
				<span
					class="rounded-full border border-success/40 bg-success/15 px-2 py-0.5 text-xs font-bold text-text-primary"
				>
					AI Scanner
				</span>
			</div>
			<p class="text-xs text-text-secondary">
				Auto-detects paper edges & dewarps perspective into flat scans
			</p>
		</div>

		<button
			type="button"
			onclick={handleManualEntry}
			class="min-h-12 rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-xs font-bold text-text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
		>
			+ Enter Manually
		</button>
	</div>

	<div
		class="grid grid-cols-2 gap-2 rounded-xl border border-border-subtle bg-bg-base p-1 text-xs font-bold"
	>
		<button
			type="button"
			aria-pressed={captureMode === 'camera'}
			onclick={() => (captureMode = 'camera')}
			class="flex min-h-12 items-center justify-center gap-2 rounded-lg py-2 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {captureMode ===
			'camera'
				? 'bg-bg-surface text-text-primary shadow-xs'
				: 'text-text-secondary hover:text-text-primary'}"
		>
			<Camera class="h-4 w-4" aria-hidden="true" />
			<span>Scan with Camera</span>
		</button>

		<button
			type="button"
			aria-pressed={captureMode === 'upload'}
			onclick={() => (captureMode = 'upload')}
			class="flex min-h-12 items-center justify-center gap-2 rounded-lg py-2 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {captureMode ===
			'upload'
				? 'bg-bg-surface text-text-primary shadow-xs'
				: 'text-text-secondary hover:text-text-primary'}"
		>
			<Upload class="h-4 w-4" aria-hidden="true" />
			<span>Upload Receipt File</span>
		</button>
	</div>

	{#if saveError}
		<div role="alert" class="alert rounded-xl p-3 text-sm alert-error shadow-sm">
			<span>{saveError}</span>
		</div>
	{/if}

	{#if captureMode === 'camera'}
		<CameraViewfinder
			oncapture={handleImageCapture}
			{isProcessing}
			paused={showReview || showCornerAdjust || isProcessing || isOptimizing || isReprocessingCrop}
		/>
	{:else}
		<div
			ondragover={handleDragOver}
			ondragleave={handleDragLeave}
			ondrop={handleDrop}
			role="region"
			aria-label="Receipt file upload dropzone"
			class="relative flex min-h-96 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all select-none {isDragging
				? 'scale-99 border-success bg-success/10'
				: 'border-border-subtle bg-bg-surface'}"
		>
			<div
				class="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-bg-base text-text-secondary shadow-inner"
			>
				{#if isBusy}
					<Loader2 class="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
				{:else}
					<Upload class="h-8 w-8 text-primary" aria-hidden="true" />
				{/if}
			</div>

			<div aria-live="polite">
				{#if isBusy}
					<h2 class="text-base font-bold text-text-primary">Processing Receipt Image...</h2>
					<p class="mt-1 max-w-xs text-xs text-text-secondary">
						Extracting merchant, total, and category using Cloudflare Workers AI vision model.
					</p>
				{:else}
					<h2 class="text-base font-bold text-text-primary">
						Drop Receipt File Here or Click to Browse
					</h2>
					<p class="mt-1.5 max-w-sm text-xs text-text-secondary">
						Supports PNG, JPG, JPEG, or WebP images. Ideal for receipts saved from emails, online
						PDF screenshots, or gallery photos.
					</p>

					<button
						type="button"
						onclick={() => uploadFileInputEl?.click()}
						class="btn mt-5 min-h-12 bg-navy-900 px-6 text-xs font-bold text-white hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
					>
						Browse Files
					</button>
				{/if}
			</div>

			<input
				bind:this={uploadFileInputEl}
				type="file"
				accept="image/png,image/jpeg,image/jpg,image/webp"
				onchange={handleUploadInputChange}
				class="hidden"
			/>
		</div>
	{/if}

	{#if showReview}
		<PreSaveBottomSheet
			{extractedData}
			{previewUrl}
			categories={data.categories}
			paymentAccounts={data.paymentAccounts}
			isPersonal={data.activeCompany.isPersonal}
			businessCompanies={data.companies.filter((c) => !c.isPersonal)}
			{isSaving}
			paused={showCornerAdjust}
			extractionFallback={isAiFallback}
			canAdjustCorners={Boolean(rawCapture)}
			onadjustcorners={() => (showCornerAdjust = true)}
			onsave={handleSaveExpense}
			oncancel={handleCancelReview}
		/>
	{/if}

	{#if showCornerAdjust && rawCapture}
		<CornerAdjustModal
			imageUrl={rawCapture.imageUrl}
			initialQuad={rawCapture.quad}
			isApplying={isReprocessingCrop}
			onapply={handleApplyAdjustedCorners}
			oncancel={() => (showCornerAdjust = false)}
		/>
	{/if}
</div>
