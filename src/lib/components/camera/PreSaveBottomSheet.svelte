<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { Check, Crop, X } from '@lucide/svelte';
	import CurrencyInputField from '$lib/components/forms/CurrencyInputField.svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';
	import { formatSastIsoDate } from '$lib/domain/billing';
	import type { ExtractedReceiptData } from '$lib/domain/extraction';

	interface CategoryOption {
		id: string;
		name: string;
		colorHex?: string;
	}

	interface AccountOption {
		id: string;
		name: string;
		isDefault?: boolean;
	}

	interface Props {
		extractedData: ExtractedReceiptData;
		previewUrl?: string;
		categories: CategoryOption[];
		paymentAccounts: AccountOption[];
		isSaving?: boolean;
		paused?: boolean;
		isPersonal?: boolean;
		businessCompanies?: Array<{ id: string; name: string }>;
		canAdjustCorners?: boolean;
		onadjustcorners?: () => void;
		onsave: (expense: {
			vendorName: string;
			amountCents: number;
			transactionDate: string;
			categoryId: string;
			accountId?: string;
			notes?: string;
			isReimbursable?: boolean;
			reimbursableCompanyId?: string;
		}) => void;
		oncancel: () => void;
	}

	let {
		extractedData,
		previewUrl = '',
		categories = [],
		paymentAccounts = [],
		isSaving = false,
		paused = false,
		isPersonal = false,
		businessCompanies = [],
		canAdjustCorners = false,
		onadjustcorners,
		onsave,
		oncancel
	}: Props = $props();

	let vendorName = $state('');
	let amountCents = $state(0);
	let transactionDate = $state(formatSastIsoDate(new Date()));
	let categoryId = $state('');
	let accountId = $state('');
	let notes = $state('');
	let isReimbursable = $state(false);
	let reimbursableCompanyId = $state('');
	let isEnlarged = $state(false);

	let dialogRef = $state<HTMLDivElement | null>(null);
	let lightboxDialogRef = $state<HTMLDivElement | null>(null);
	let lightboxCloseRef = $state<HTMLButtonElement | null>(null);
	let thumbnailBtnRef = $state<HTMLButtonElement | null>(null);
	let vendorInputRef = $state<HTMLInputElement | null>(null);
	let previouslyFocused: HTMLElement | null = null;

	$effect(() => {
		vendorName = extractedData.vendorName || '';
		amountCents = extractedData.amountCents || 0;
		transactionDate = extractedData.transactionDate || formatSastIsoDate(new Date());
		categoryId = extractedData.suggestedCategoryId || categories[0]?.id || '';
		accountId =
			extractedData.suggestedAccountId ||
			paymentAccounts.find((a) => a.isDefault)?.id ||
			paymentAccounts[0]?.id ||
			'';
		if (businessCompanies.length > 0 && !untrack(() => reimbursableCompanyId)) {
			reimbursableCompanyId = businessCompanies[0].id;
		}
	});

	let hasVendorError = $state(false);
	let hasAmountError = $state(false);
	let confidencePercent = $derived(Math.round((extractedData.confidence ?? 0.8) * 100));

	onMount(() => {
		previouslyFocused = document.activeElement as HTMLElement | null;
		vendorInputRef?.focus();
	});

	onDestroy(() => {
		previouslyFocused?.focus?.();
	});

	function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
		if (!container) return [];
		return Array.from(
			container.querySelectorAll<HTMLElement>(
				'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
			)
		).filter((el) => el.offsetParent !== null);
	}

	async function openLightbox() {
		isEnlarged = true;
		await tick();
		lightboxCloseRef?.focus();
	}

	function closeLightbox() {
		isEnlarged = false;
		thumbnailBtnRef?.focus();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (paused) return;
		if (e.key === 'Escape') {
			if (isEnlarged) {
				e.preventDefault();
				closeLightbox();
			} else if (!isSaving) {
				e.preventDefault();
				oncancel();
			}
			return;
		}

		if (e.key === 'Tab') {
			const activeContainer = isEnlarged ? lightboxDialogRef : dialogRef;
			const focusables = getFocusableElements(activeContainer);
			if (focusables.length === 0) return;

			const first = focusables[0];
			const last = focusables[focusables.length - 1];
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		}
	}

	function handleSubmit(e: Event) {
		e.preventDefault();
		if (isSaving) return;

		hasVendorError = false;
		hasAmountError = false;

		if (!vendorName.trim()) {
			hasVendorError = true;
			return;
		}

		if (amountCents <= 0) {
			hasAmountError = true;
			return;
		}

		onsave({
			vendorName: vendorName.trim(),
			amountCents,
			transactionDate,
			categoryId,
			accountId: accountId || undefined,
			notes: notes.trim() || undefined,
			isReimbursable: isPersonal ? isReimbursable : false,
			reimbursableCompanyId: isPersonal && isReimbursable ? reimbursableCompanyId : undefined
		});
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Backdrop Overlay -->
<div
	class="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:justify-center sm:p-4"
	role="dialog"
	aria-modal="true"
	aria-labelledby="review-sheet-title"
>
	<!-- Modal / Bottom Sheet Container -->
	<div
		bind:this={dialogRef}
		class="animate-in slide-in-from-bottom flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-slate-200 bg-white shadow-2xl duration-200 sm:max-w-lg sm:rounded-2xl sm:border dark:border-slate-800 dark:bg-slate-900"
	>
		<!-- Drag Bar for mobile touch -->
		<div class="flex w-full items-center justify-center pt-3 pb-1 sm:hidden" aria-hidden="true">
			<div class="h-1.5 w-12 rounded-full bg-slate-300 dark:bg-slate-700"></div>
		</div>

		<!-- Header -->
		<div
			class="flex items-center justify-between gap-2 border-b border-slate-100 px-6 py-4 dark:border-slate-800"
		>
			<div>
				<h2 id="review-sheet-title" class="text-lg font-bold text-slate-900 dark:text-slate-100">
					Review Extracted Expense
				</h2>
				<p class="text-xs text-slate-600 dark:text-slate-400">
					Verify details extracted by AI before persisting (AC-02)
				</p>
			</div>

			<button
				type="button"
				onclick={oncancel}
				disabled={isSaving}
				class="flex min-h-12 min-w-12 items-center justify-center rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
				aria-label="Close review"
			>
				<X class="h-5 w-5" aria-hidden="true" />
			</button>
		</div>

		<!-- Scrollable Body Form -->
		<form onsubmit={handleSubmit} class="flex-1 space-y-4 overflow-y-auto p-6">
			{#if previewUrl}
				<div
					class="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700/60 dark:bg-slate-800/50"
				>
					<button
						bind:this={thumbnailBtnRef}
						type="button"
						onclick={openLightbox}
						class="group relative min-h-12 min-w-12 shrink-0 overflow-hidden rounded-lg border border-slate-300 shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:border-slate-600"
						title="Tap to preview full receipt"
						aria-label="Enlarge captured receipt preview"
					>
						<img
							src={previewUrl}
							alt="Captured receipt thumbnail"
							class="h-18 w-14 object-cover transition-transform group-hover:scale-105"
						/>
						<span
							class="absolute inset-0 flex items-center justify-center bg-black/40 text-xs font-bold text-white opacity-0 transition-opacity group-hover:opacity-100"
						>
							Zoom
						</span>
					</button>
					<div class="space-y-1 text-xs">
						<div class="flex flex-wrap items-center gap-2">
							<span
								class="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
							>
								{confidencePercent > 0 ? `AI Confidence: ${confidencePercent}%` : 'Manual Fallback'}
							</span>
							<span
								class="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
							>
								Perspective Dewarped
							</span>
						</div>
						<p class="text-slate-600 dark:text-slate-400">
							Tap thumbnail to inspect full receipt. Stored in R2 bucket.
						</p>
						{#if canAdjustCorners && onadjustcorners}
							<button
								type="button"
								onclick={onadjustcorners}
								disabled={isSaving}
								class="mt-1 inline-flex min-h-12 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
							>
								<Crop
									class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
									aria-hidden="true"
								/>
								<span>Adjust Corners</span>
							</button>
						{/if}
					</div>
				</div>
			{/if}

			<!-- Vendor Name Field -->
			<div>
				<label
					for="review-vendor"
					class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
				>
					Vendor / Merchant <span class="text-rose-500">*</span>
				</label>
				<input
					bind:this={vendorInputRef}
					id="review-vendor"
					type="text"
					required
					bind:value={vendorName}
					aria-invalid={hasVendorError}
					placeholder="e.g. Woolworths, Shell, Checkers"
					class="input-bordered input h-12 w-full border-slate-300 bg-white text-base font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 {hasVendorError
						? 'border-rose-500 focus:border-rose-500'
						: ''}"
				/>
				{#if hasVendorError}
					<p role="alert" class="mt-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
						Please provide the vendor name.
					</p>
				{/if}
			</div>

			<!-- Currency Input Field -->
			<div>
				<CurrencyInputField
					bind:valueCents={amountCents}
					label="Total Amount (ZAR)"
					id="review-amount"
					required
					hasError={hasAmountError}
					errorMessage={hasAmountError ? 'Please enter an amount greater than R 0.00' : ''}
				/>
			</div>

			<!-- Spend Category Dropdown -->
			<div>
				<label
					for="review-category"
					class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
				>
					Spend Category <span class="text-rose-500">*</span>
				</label>
				<select
					id="review-category"
					bind:value={categoryId}
					required
					class="select-bordered select h-12 w-full border-slate-300 bg-white text-base font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
				>
					{#each categories as cat (cat.id)}
						<option value={cat.id}>
							{cat.name}
						</option>
					{/each}
				</select>
			</div>

			<!-- Transaction Date & Payment Account 2-Column Grid -->
			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div>
					<label
						for="review-date"
						class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
					>
						Date (SAST) <span class="text-rose-500">*</span>
					</label>
					<input
						id="review-date"
						type="date"
						required
						bind:value={transactionDate}
						class="input-bordered input h-12 w-full border-slate-300 bg-white font-mono text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
					/>
				</div>

				{#if paymentAccounts.length > 0}
					<div>
						<div class="mb-1 flex items-center justify-between gap-2">
							<label
								for="review-account"
								class="block text-sm font-semibold text-slate-700 dark:text-slate-300"
							>
								Paid With
							</label>
							{#if extractedData.suggestedAccountId && accountId === extractedData.suggestedAccountId}
								<span
									class="flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
								>
									<Check
										class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
										aria-hidden="true"
									/>
									<span>Auto-matched</span>
								</span>
							{/if}
						</div>
						<select
							id="review-account"
							bind:value={accountId}
							class="select-bordered select h-12 w-full border-slate-300 bg-white text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
						>
							{#each paymentAccounts as acc (acc.id)}
								<option value={acc.id}>
									{acc.name}
									{acc.isDefault ? '(Default)' : ''}
								</option>
							{/each}
						</select>
					</div>
				{/if}
			</div>

			<!-- Optional Notes -->
			<div>
				<label
					for="review-notes"
					class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
				>
					Notes / Business Purpose
				</label>
				<input
					id="review-notes"
					type="text"
					bind:value={notes}
					placeholder="e.g. Client lunch with supplier"
					class="input-bordered input h-12 w-full border-slate-300 bg-white text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
				/>
			</div>

			<!-- Reimbursable Section (AC-16) -->
			{#if isPersonal && businessCompanies.length > 0}
				<div
					class="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/50 dark:bg-amber-950/30"
				>
					<div class="flex items-center justify-between gap-3">
						<div>
							<span class="text-sm font-bold text-slate-900 dark:text-white"
								>Reimbursable Expense</span
							>
							<p class="text-xs text-slate-600 dark:text-slate-400">
								Claim back this personal out-of-pocket expense from a business entity.
							</p>
						</div>
						<label
							for="review-reimbursable"
							class="flex min-h-12 min-w-12 cursor-pointer items-center justify-center"
						>
							<input
								type="checkbox"
								id="review-reimbursable"
								bind:checked={isReimbursable}
								aria-label="Mark as reimbursable expense"
								class="toggle toggle-warning"
							/>
						</label>
					</div>

					{#if isReimbursable}
						<div>
							<label
								for="review-reimbursable-company"
								class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
							>
								Reimburse from Company <span class="text-rose-500">*</span>
							</label>
							<select
								id="review-reimbursable-company"
								bind:value={reimbursableCompanyId}
								required={isReimbursable}
								class="select-bordered select h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
							>
								{#each businessCompanies as bComp (bComp.id)}
									<option value={bComp.id}>{bComp.name}</option>
								{/each}
							</select>
						</div>
					{/if}
				</div>
			{/if}

			<!-- Action Buttons -->
			<div class="flex flex-col items-center gap-3 pt-4 sm:flex-row">
				<PrimaryActionButton
					type="submit"
					loading={isSaving}
					variant="primary"
					class="w-full sm:flex-1"
				>
					Save Expense
				</PrimaryActionButton>

				<button
					type="button"
					onclick={oncancel}
					disabled={isSaving}
					class="min-h-12 w-full rounded-lg px-6 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:w-auto dark:text-slate-300 dark:hover:bg-slate-800"
				>
					Cancel / Retake
				</button>
			</div>
		</form>
	</div>

	<!-- Receipt Lightbox Zoom Modal (AC-02) -->
	{#if isEnlarged && previewUrl}
		<div
			bind:this={lightboxDialogRef}
			role="dialog"
			aria-modal="true"
			aria-label="Enlarged receipt preview"
			class="animate-in fade-in fixed inset-0 z-60 flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md duration-150"
		>
			<div class="relative flex max-h-[90vh] w-full max-w-lg flex-col items-center">
				<button
					bind:this={lightboxCloseRef}
					type="button"
					onclick={closeLightbox}
					class="mb-2 flex min-h-12 min-w-12 items-center justify-center self-end rounded-full bg-slate-800 p-2 text-white shadow-lg hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
					aria-label="Close enlarged receipt preview"
				>
					<X class="h-6 w-6" aria-hidden="true" />
				</button>
				<img
					src={previewUrl}
					alt="Full captured receipt"
					class="max-h-[78vh] max-w-full rounded-xl border border-slate-700 object-contain shadow-2xl"
				/>
				<span class="mt-2 text-xs font-medium text-slate-300">Press Escape or Close to return</span>
			</div>
		</div>
	{/if}
</div>
