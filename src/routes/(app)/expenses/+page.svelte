<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { deserialize } from '$app/forms';
	import { centsToZar } from '$lib/domain/currency';
	import CurrencyInputField from '$lib/components/forms/CurrencyInputField.svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';

	let { data } = $props();

	// Filter state
	let selectedCompany = $state('');
	let dateFilterMode = $state('current_cycle');
	let fromDate = $state('');
	let toDate = $state('');
	let vendorSearch = $state('');
	let selectedCategory = $state('');

	$effect(() => {
		selectedCompany = data.filters.selectedCompanyId;
		dateFilterMode = data.filters.dateFilter;
		fromDate = data.filters.from;
		toDate = data.filters.to;
		vendorSearch = data.filters.vendor;
		selectedCategory = data.filters.categoryId;
	});

	// Edit Modal State
	let editingExpense: any = $state(null);
	let editVendor = $state('');
	let editAmountCents = $state(0);
	let editDate = $state('');
	let editCategory = $state('');
	let editNotes = $state('');
	let isUpdating = $state(false);
	let updateError = $state('');

	// Delete Dialog State
	let deletingExpenseId: string | null = $state(null);
	let isDeleting = $state(false);

	// Receipt preview state (AC-03, AC-24)
	let previewExpense: any = $state(null);
	let previewImageMode = $state<'original' | 'ocr' | 'compare'>('original');

	function openReceiptPreview(exp: any, mode: 'original' | 'ocr' | 'compare' = 'original') {
		previewExpense = exp;
		previewImageMode = mode;
	}

	function closeReceiptPreview() {
		previewExpense = null;
	}

	function applyFilters() {
		const params = new URLSearchParams();
		if (selectedCompany) params.set('company', selectedCompany);
		if (dateFilterMode) params.set('dateFilter', dateFilterMode);
		if (dateFilterMode === 'custom') {
			if (fromDate) params.set('from', fromDate);
			if (toDate) params.set('to', toDate);
		}
		if (vendorSearch.trim()) params.set('vendor', vendorSearch.trim());
		if (selectedCategory && selectedCategory !== 'all') params.set('category', selectedCategory);

		goto(`/expenses?${params.toString()}`);
	}

	function resetFilters() {
		selectedCompany = data.filters.selectedCompanyId;
		dateFilterMode = 'current_cycle';
		fromDate = data.cycleWindow.startDate;
		toDate = data.cycleWindow.endDate;
		vendorSearch = '';
		selectedCategory = '';
		goto('/expenses');
	}

	function startEdit(exp: any) {
		editingExpense = exp;
		editVendor = exp.vendorName;
		editAmountCents = exp.amountCents;
		editDate = exp.transactionDate;
		editCategory = exp.categoryId;
		editNotes = exp.notes || '';
		updateError = '';
	}

	async function handleUpdateSubmit(e: Event) {
		e.preventDefault();
		if (!editingExpense) return;
		isUpdating = true;
		updateError = '';

		const form = new FormData();
		form.append('id', editingExpense.id);
		form.append('vendorName', editVendor.trim());
		form.append('amountCents', String(editAmountCents));
		form.append('transactionDate', editDate);
		form.append('categoryId', editCategory);
		if (editNotes) form.append('notes', editNotes.trim());

		try {
			const res = await fetch('/expenses?/updateExpense', {
				method: 'POST',
				body: form,
				headers: { accept: 'application/json' }
			});

			const result = deserialize(await res.text());
			if (result.type === 'success') {
				editingExpense = null;
				await invalidateAll();
			} else if (result.type === 'failure') {
				updateError =
					(result.data as any)?.error || 'Failed to update expense. Please check your inputs.';
			} else {
				updateError = 'Failed to update expense. Please check your inputs.';
			}
		} catch (err: any) {
			updateError = err?.message || 'A network error occurred.';
		} finally {
			isUpdating = false;
		}
	}

	async function confirmDelete() {
		if (!deletingExpenseId) return;
		isDeleting = true;

		const form = new FormData();
		form.append('id', deletingExpenseId);

		try {
			const res = await fetch('/expenses?/deleteExpense', {
				method: 'POST',
				body: form,
				headers: { accept: 'application/json' }
			});

			const result = deserialize(await res.text());
			if (result.type === 'success') {
				deletingExpenseId = null;
				await invalidateAll();
			}
		} catch (err) {
			console.error('Failed to delete expense:', err);
		} finally {
			isDeleting = false;
		}
	}

	function formatDateShort(isoDate: string): string {
		try {
			const parts = isoDate.split('-');
			if (parts.length !== 3) return isoDate;
			const [year, month, day] = parts;
			const months = [
				'Jan',
				'Feb',
				'Mar',
				'Apr',
				'May',
				'Jun',
				'Jul',
				'Aug',
				'Sep',
				'Oct',
				'Nov',
				'Dec'
			];
			const monthName = months[parseInt(month, 10) - 1] || month;
			return `${parseInt(day, 10)} ${monthName} ${year}`;
		} catch {
			return isoDate;
		}
	}
</script>

<svelte:head>
	<title>Expense History | Brickwork</title>
</svelte:head>

<div class="space-y-6">
	<!-- Page Header -->
	<div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
		<div>
			<h1 class="text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">
				Expense History
			</h1>
			<p class="text-xs text-slate-500 dark:text-slate-400">
				Search, filter, and audit recorded receipts and expenses (AC-09)
			</p>
		</div>

		<a
			href="/capture"
			class="inline-flex items-center space-x-2 rounded-xl bg-[#0B2240] px-4 py-2 text-xs font-bold text-white shadow transition-transform hover:bg-[#132f54] active:scale-95"
		>
			<svg
				class="h-4 w-4 text-emerald-400"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.5"
			>
				<path d="M12 5v14M5 12h14"></path>
			</svg>
			<span>Record Expense</span>
		</a>
	</div>

	<!-- Combinable Filters Bar (AC-09) -->
	<div
		class="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
	>
		<!-- Filter Controls Grid -->
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
			<!-- Date Range Filter Mode -->
			<div>
				<label
					for="filter-date-mode"
					class="mb-1 block text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
				>
					Date Window
				</label>
				<select
					id="filter-date-mode"
					bind:value={dateFilterMode}
					onchange={applyFilters}
					class="select-bordered select w-full bg-slate-50 text-xs font-medium select-sm dark:bg-slate-800"
				>
					<option value="current_cycle">
						Current Cycle ({formatDateShort(data.cycleWindow.startDate)} – {formatDateShort(
							data.cycleWindow.endDate
						)})
					</option>
					<option value="custom">Custom Date Range</option>
					<option value="all">All Dates</option>
				</select>
			</div>

			<!-- Vendor Search Input -->
			<div>
				<label
					for="filter-vendor"
					class="mb-1 block text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
				>
					Vendor / Merchant
				</label>
				<div class="relative">
					<input
						id="filter-vendor"
						type="text"
						bind:value={vendorSearch}
						placeholder="Search merchant..."
						onkeydown={(e) => e.key === 'Enter' && applyFilters()}
						class="input-bordered input w-full bg-slate-50 pl-8 text-xs input-sm dark:bg-slate-800"
					/>
					<svg
						class="absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
					>
						<circle cx="11" cy="11" r="8"></circle>
						<path d="m21 21-4.3-4.3"></path>
					</svg>
				</div>
			</div>

			<!-- Category Filter Dropdown -->
			<div>
				<label
					for="filter-category"
					class="mb-1 block text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
				>
					Category
				</label>
				<select
					id="filter-category"
					bind:value={selectedCategory}
					onchange={applyFilters}
					class="select-bordered select w-full bg-slate-50 text-xs font-medium select-sm dark:bg-slate-800"
				>
					<option value="">All Categories</option>
					{#each data.companyCategories as cat}
						<option value={cat.id}>{cat.name}</option>
					{/each}
				</select>
			</div>

			<!-- Action Filter Buttons -->
			<div class="flex items-end space-x-2">
				<button
					type="button"
					onclick={applyFilters}
					class="btn flex-1 bg-[#0B2240] text-xs font-bold text-white btn-sm hover:bg-[#132f54]"
				>
					Apply
				</button>
				<button
					type="button"
					onclick={resetFilters}
					class="btn btn-ghost text-xs text-slate-500 btn-sm hover:text-slate-800 dark:hover:text-slate-200"
				>
					Reset
				</button>
			</div>
		</div>

		<!-- Custom Date Range Row (Shown only if dateFilterMode === 'custom') -->
		{#if dateFilterMode === 'custom'}
			<div
				class="grid max-w-md grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-slate-800"
			>
				<div>
					<label
						for="filter-from"
						class="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
					>
						From Date (SAST)
					</label>
					<input
						id="filter-from"
						type="date"
						bind:value={fromDate}
						class="input-bordered input w-full bg-slate-50 font-mono text-xs input-sm dark:bg-slate-800"
					/>
				</div>
				<div>
					<label
						for="filter-to"
						class="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400"
					>
						To Date (SAST)
					</label>
					<input
						id="filter-to"
						type="date"
						bind:value={toDate}
						class="input-bordered input w-full bg-slate-50 font-mono text-xs input-sm dark:bg-slate-800"
					/>
				</div>
			</div>
		{/if}
	</div>

	<!-- Results Summary Bar -->
	<div class="flex items-center justify-between px-1">
		<p class="text-xs font-semibold text-slate-500 dark:text-slate-400">
			Showing <span class="font-bold text-slate-900 dark:text-slate-100"
				>{data.expenses.length}</span
			>
			{data.expenses.length === 1 ? 'transaction' : 'transactions'}
		</p>
		<p class="text-xs text-slate-500 dark:text-slate-400">
			Total Filtered: <span class="font-bold text-slate-900 tabular-nums dark:text-slate-100"
				>{centsToZar(data.totalFilteredCents)}</span
			>
		</p>
	</div>

	<!-- Expenses Ledger List -->
	{#if data.expenses.length === 0}
		<div
			class="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900"
		>
			<svg
				class="mx-auto mb-3 h-12 w-12 text-slate-300 dark:text-slate-600"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
			>
				<circle cx="11" cy="11" r="8"></circle>
				<path d="m21 21-4.3-4.3"></path>
			</svg>
			<h3 class="text-base font-bold text-slate-800 dark:text-slate-200">
				No matching expenses found
			</h3>
			<p class="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
				Try loosening your filter criteria or reset filters to view the current month cycle.
			</p>
			<button
				type="button"
				onclick={resetFilters}
				class="mt-4 rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-[#0B2240] hover:bg-slate-200 dark:bg-slate-800 dark:text-emerald-400 dark:hover:bg-slate-700"
			>
				Reset All Filters
			</button>
		</div>
	{:else}
		<div
			class="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
		>
			{#each data.expenses as exp (exp.id)}
				<div
					class="flex flex-col justify-between gap-4 p-4 transition-colors hover:bg-slate-50/50 sm:flex-row sm:items-center sm:p-5 dark:hover:bg-slate-800/30"
				>
					<!-- Expense Info Left -->
					<div class="flex min-w-0 items-start space-x-3.5">
						<!-- Receipt Thumbnail Trigger -->
						<div
							class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
						>
							{#if exp.receiptImageKey || exp.ocrImageKey}
								<button
									type="button"
									onclick={() =>
										openReceiptPreview(
											exp,
											exp.receiptImageKey && exp.ocrImageKey
												? 'compare'
												: exp.receiptImageKey
													? 'original'
													: 'ocr'
										)}
									title="View receipt slip"
									aria-label="View receipt slip for {exp.vendorName}"
									class="rounded text-emerald-600 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-emerald-400"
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
							{:else}
								<svg
									class="h-6 w-6 text-slate-400"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
								>
									<path
										d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"
									/>
								</svg>
							{/if}
						</div>

						<!-- Details -->
						<div class="min-w-0 space-y-1">
							<div class="flex flex-wrap items-center space-x-2 gap-y-1">
								<p
									class="truncate text-sm font-bold text-slate-900 sm:text-base dark:text-slate-100"
								>
									{exp.vendorName}
								</p>
								{#if exp.receiptImageKey && exp.ocrImageKey}
									<div class="inline-flex items-center gap-1">
										<button
											type="button"
											onclick={() => openReceiptPreview(exp, 'original')}
											class="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
											title="View original photo"
										>
											<svg
												class="h-2.5 w-2.5"
												viewBox="0 0 24 24"
												fill="none"
												stroke="currentColor"
												stroke-width="2"
												><rect width="18" height="18" x="3" y="3" rx="2" ry="2" /><circle
													cx="9"
													cy="9"
													r="2"
												/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" /></svg
											>
											Original
										</button>
										<button
											type="button"
											onclick={() => openReceiptPreview(exp, 'ocr')}
											class="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
											title="View enhanced OCR image"
										>
											<svg
												class="h-2.5 w-2.5"
												viewBox="0 0 24 24"
												fill="none"
												stroke="currentColor"
												stroke-width="2"
												><circle cx="11" cy="11" r="8" /><line
													x1="21"
													y1="21"
													x2="16.65"
													y2="16.65"
												/></svg
											>
											OCR Scan
										</button>
									</div>
								{:else if exp.receiptImageKey}
									<button
										type="button"
										onclick={() => openReceiptPreview(exp, 'original')}
										class="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 transition-colors hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
										title="View original photo"
									>
										<svg
											class="h-2.5 w-2.5"
											viewBox="0 0 24 24"
											fill="none"
											stroke="currentColor"
											stroke-width="2"
											><rect width="18" height="18" x="3" y="3" rx="2" ry="2" /><circle
												cx="9"
												cy="9"
												r="2"
											/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" /></svg
										>
										Receipt
									</button>
								{:else if exp.ocrImageKey}
									<button
										type="button"
										onclick={() => openReceiptPreview(exp, 'ocr')}
										class="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
										title="View enhanced OCR image"
									>
										<svg
											class="h-2.5 w-2.5"
											viewBox="0 0 24 24"
											fill="none"
											stroke="currentColor"
											stroke-width="2"
											><circle cx="11" cy="11" r="8" /><line
												x1="21"
												y1="21"
												x2="16.65"
												y2="16.65"
											/></svg
										>
										OCR Scan
									</button>
								{/if}
								{#if exp.isReimbursable}
									<span
										class="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/80 dark:text-amber-200"
									>
										Reimbursable {exp.reimbursableCompanyName
											? `• ${exp.reimbursableCompanyName}`
											: ''}
									</span>
								{/if}
							</div>

							<div
								class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400"
							>
								<span class="inline-flex items-center space-x-1">
									<span
										class="inline-block h-2 w-2 shrink-0 rounded-full"
										style="background-color: {exp.categoryColor || '#64748B'}"
									></span>
									<span class="font-medium text-slate-700 dark:text-slate-300">
										{exp.categoryName || 'Uncategorized'}
									</span>
								</span>
								<span>&bull;</span>
								<span>{formatDateShort(exp.transactionDate)}</span>
								{#if exp.accountName}
									<span>&bull;</span>
									<span
										class="inline-flex items-center space-x-1 font-medium text-slate-600 dark:text-slate-300"
									>
										<svg
											class="h-3 w-3"
											viewBox="0 0 24 24"
											fill="none"
											stroke="currentColor"
											stroke-width="2"
										>
											<rect width="20" height="14" x="2" y="5" rx="2" />
											<line x1="2" x2="22" y1="10" y2="10" />
										</svg>
										<span>{exp.accountName}</span>
									</span>
								{/if}
							</div>

							{#if exp.notes}
								<p class="line-clamp-1 text-xs text-slate-500 italic dark:text-slate-400">
									"{exp.notes}"
								</p>
							{/if}
						</div>
					</div>

					<!-- Amount & Actions Right -->
					<div
						class="flex shrink-0 items-center justify-between space-x-4 border-t border-slate-100 pt-2 sm:justify-end sm:border-t-0 sm:pt-0 dark:border-slate-800"
					>
						<span
							class="text-base font-black text-slate-900 tabular-nums sm:text-lg dark:text-slate-100"
						>
							{centsToZar(exp.amountCents)}
						</span>

						<div class="flex items-center space-x-1">
							<!-- View Receipt Images Button (AC-24) -->
							{#if exp.receiptImageKey || exp.ocrImageKey}
								<button
									type="button"
									onclick={() =>
										openReceiptPreview(
											exp,
											exp.receiptImageKey && exp.ocrImageKey
												? 'compare'
												: exp.receiptImageKey
													? 'original'
													: 'ocr'
										)}
									aria-label="View receipt images for {exp.vendorName}"
									title={exp.receiptImageKey && exp.ocrImageKey
										? 'View original & OCR images'
										: 'View receipt image'}
									class="rounded-lg p-2 text-emerald-600 transition-colors hover:bg-emerald-50 hover:text-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-200"
								>
									<svg
										class="h-4 w-4"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
									>
										<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
										<circle cx="12" cy="12" r="3" />
									</svg>
								</button>
							{/if}

							<!-- Edit Button (AC-04) -->
							<button
								type="button"
								onclick={() => startEdit(exp)}
								aria-label="Edit expense {exp.vendorName}"
								title="Edit Expense"
								class="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
							>
								<svg
									class="h-4 w-4"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
								>
									<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
									<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
								</svg>
							</button>

							<!-- Delete Button (AC-04) -->
							<button
								type="button"
								onclick={() => (deletingExpenseId = exp.id)}
								aria-label="Delete expense {exp.vendorName}"
								title="Delete Expense"
								class="rounded-lg p-2 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
							>
								<svg
									class="h-4 w-4"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
								>
									<polyline points="3 6 5 6 21 6"></polyline>
									<path
										d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
									></path>
								</svg>
							</button>
						</div>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>

<!-- Edit Expense Modal (AC-04) -->
{#if editingExpense}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
		aria-labelledby="edit-modal-title"
	>
		<div
			class="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
		>
			<div
				class="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800"
			>
				<h2 id="edit-modal-title" class="text-lg font-bold text-slate-900 dark:text-white">
					Edit Expense
				</h2>
				<button
					type="button"
					onclick={() => (editingExpense = null)}
					class="rounded p-1 text-slate-400 hover:text-slate-600"
					aria-label="Close edit modal"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
					>
						<line x1="18" y1="6" x2="6" y2="18"></line>
						<line x1="6" y1="6" x2="18" y2="18"></line>
					</svg>
				</button>
			</div>

			{#if updateError}
				<div class="alert rounded-lg p-2 text-xs alert-error">
					<span>{updateError}</span>
				</div>
			{/if}

			<form onsubmit={handleUpdateSubmit} class="space-y-4">
				<div>
					<label
						for="edit-vendor"
						class="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
					>
						Vendor / Merchant <span class="text-rose-500">*</span>
					</label>
					<input
						id="edit-vendor"
						type="text"
						required
						bind:value={editVendor}
						class="input-bordered input h-11 w-full bg-slate-50 text-sm dark:bg-slate-800"
					/>
				</div>

				<CurrencyInputField
					bind:valueCents={editAmountCents}
					label="Amount (ZAR)"
					id="edit-amount"
					required
				/>

				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div>
						<label
							for="edit-date"
							class="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
						>
							Date (SAST) <span class="text-rose-500">*</span>
						</label>
						<input
							id="edit-date"
							type="date"
							required
							bind:value={editDate}
							class="input-bordered input h-11 w-full bg-slate-50 font-mono text-sm dark:bg-slate-800"
						/>
					</div>

					<div>
						<label
							for="edit-cat"
							class="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
						>
							Category <span class="text-rose-500">*</span>
						</label>
						<select
							id="edit-cat"
							bind:value={editCategory}
							required
							class="select-bordered select h-11 w-full bg-slate-50 text-sm dark:bg-slate-800"
						>
							{#each data.companyCategories as cat}
								<option value={cat.id}>{cat.name}</option>
							{/each}
						</select>
					</div>
				</div>

				<div>
					<label
						for="edit-notes"
						class="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
					>
						Notes
					</label>
					<input
						id="edit-notes"
						type="text"
						bind:value={editNotes}
						class="input-bordered input h-11 w-full bg-slate-50 text-sm dark:bg-slate-800"
					/>
				</div>

				<div class="flex items-center justify-end space-x-3 pt-2">
					<button
						type="button"
						onclick={() => (editingExpense = null)}
						class="btn btn-ghost btn-sm"
					>
						Cancel
					</button>
					<PrimaryActionButton type="submit" loading={isUpdating} variant="primary" class="btn-sm">
						Save Changes
					</PrimaryActionButton>
				</div>
			</form>
		</div>
	</div>
{/if}

<!-- Delete Confirmation Dialog (AC-04) -->
{#if deletingExpenseId}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
		aria-labelledby="delete-dialog-title"
	>
		<div
			class="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-800 dark:bg-slate-900"
		>
			<div
				class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400"
			>
				<svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
					<polyline points="3 6 5 6 21 6"></polyline>
					<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
					></path>
				</svg>
			</div>

			<div>
				<h3 id="delete-dialog-title" class="text-base font-bold text-slate-900 dark:text-white">
					Delete Expense?
				</h3>
				<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
					This will permanently delete this transaction and delete the receipt voucher from private
					R2 storage (AC-04).
				</p>
			</div>

			<div class="flex items-center justify-center space-x-3 pt-2">
				<button
					type="button"
					onclick={() => (deletingExpenseId = null)}
					disabled={isDeleting}
					class="btn btn-ghost btn-sm"
				>
					Cancel
				</button>
				<button
					type="button"
					onclick={confirmDelete}
					disabled={isDeleting}
					class="btn border-none bg-rose-600 font-bold text-white btn-sm hover:bg-rose-700"
				>
					{#if isDeleting}
						<span class="loading loading-xs loading-spinner"></span>
					{/if}
					<span>Delete</span>
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- Receipt Slip Image Viewer Modal (AC-03, AC-24) -->
{#if previewExpense}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
		aria-label="Receipt Image Preview"
		tabindex="-1"
		onclick={closeReceiptPreview}
		onkeydown={(e) => {
			if (e.key === 'Escape') closeReceiptPreview();
		}}
	>
		<div
			class="relative {previewImageMode === 'compare'
				? 'max-w-4xl'
				: 'max-w-lg'} flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl transition-all duration-200 dark:bg-slate-900"
			onclick={(e) => e.stopPropagation()}
			role="presentation"
		>
			<!-- Top Header: Title, Image Toggle Pills & Close Button -->
			<div
				class="flex items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800"
			>
				<div class="min-w-0">
					<h3 class="truncate text-sm font-bold text-slate-900 dark:text-white">
						{previewExpense.vendorName}
					</h3>
					<p class="font-mono text-[11px] text-slate-500">
						{centsToZar(previewExpense.amountCents)} &bull; {previewExpense.transactionDate}
					</p>
				</div>

				<div class="flex shrink-0 items-center space-x-2">
					<!-- Toggle Switch if both original and OCR image exist -->
					{#if previewExpense.receiptImageKey && previewExpense.ocrImageKey}
						<div
							class="flex items-center rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold dark:bg-slate-800"
						>
							<button
								type="button"
								onclick={() => (previewImageMode = 'original')}
								class="rounded-md px-2.5 py-1 transition-colors {previewImageMode === 'original'
									? 'bg-white text-[#0B2240] shadow-xs dark:bg-slate-900 dark:text-white'
									: 'text-slate-500 hover:text-slate-900 dark:hover:text-white'}"
							>
								Original
							</button>
							<button
								type="button"
								onclick={() => (previewImageMode = 'ocr')}
								class="rounded-md px-2.5 py-1 transition-colors {previewImageMode === 'ocr'
									? 'bg-emerald-500 text-white shadow-xs'
									: 'text-slate-500 hover:text-slate-900 dark:hover:text-white'}"
							>
								Filtered OCR
							</button>
							<button
								type="button"
								onclick={() => (previewImageMode = 'compare')}
								class="rounded-md px-2.5 py-1 transition-colors {previewImageMode === 'compare'
									? 'bg-indigo-600 text-white shadow-xs'
									: 'text-slate-500 hover:text-slate-900 dark:hover:text-white'}"
							>
								Side-by-Side
							</button>
						</div>
					{:else if previewExpense.ocrImageKey}
						<span
							class="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
						>
							Filtered OCR
						</span>
					{:else}
						<span
							class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
						>
							Original Photo
						</span>
					{/if}

					<button
						type="button"
						onclick={closeReceiptPreview}
						class="rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
						aria-label="Close image preview"
					>
						<svg
							class="h-5 w-5"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
						>
							<line x1="18" y1="6" x2="6" y2="18"></line>
							<line x1="6" y1="6" x2="18" y2="18"></line>
						</svg>
					</button>
				</div>
			</div>

			<!-- Image Display -->
			<div
				class="flex items-center justify-center overflow-auto bg-slate-950/5 p-3 sm:p-4 dark:bg-slate-950/40"
			>
				{#if previewImageMode === 'compare' && previewExpense.receiptImageKey && previewExpense.ocrImageKey}
					<div class="grid w-full grid-cols-1 gap-4 md:grid-cols-2">
						<!-- Original Column -->
						<div
							class="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900"
						>
							<div
								class="mb-2 flex w-full items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800"
							>
								<span
									class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
								>
									<svg
										class="h-3.5 w-3.5 text-blue-500"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										><rect width="18" height="18" x="3" y="3" rx="2" ry="2" /><circle
											cx="9"
											cy="9"
											r="2"
										/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" /></svg
									>
									Original Photo
								</span>
								<a
									href={`/api/receipts/${previewExpense.receiptImageKey}`}
									target="_blank"
									rel="noopener noreferrer"
									class="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
								>
									Full Res &nearr;
								</a>
							</div>
							<img
								src={`/api/receipts/${previewExpense.receiptImageKey}`}
								alt="Original receipt voucher for {previewExpense.vendorName}"
								class="max-h-[60vh] w-auto rounded-lg border border-slate-200 object-contain dark:border-slate-800"
							/>
						</div>

						<!-- Filtered OCR Column -->
						<div
							class="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900"
						>
							<div
								class="mb-2 flex w-full items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800"
							>
								<span
									class="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300"
								>
									<svg
										class="h-3.5 w-3.5 text-emerald-500"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										><circle cx="11" cy="11" r="8" /><line
											x1="21"
											y1="21"
											x2="16.65"
											y2="16.65"
										/></svg
									>
									Filtered OCR Scan
								</span>
								<a
									href={`/api/receipts/${previewExpense.ocrImageKey}`}
									target="_blank"
									rel="noopener noreferrer"
									class="text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
								>
									Full Res &nearr;
								</a>
							</div>
							<img
								src={`/api/receipts/${previewExpense.ocrImageKey}`}
								alt="Preprocessed high-contrast OCR scan for {previewExpense.vendorName}"
								class="max-h-[60vh] w-auto rounded-lg border border-slate-200 object-contain dark:border-slate-800"
							/>
						</div>
					</div>
				{:else if previewImageMode === 'ocr' && previewExpense.ocrImageKey}
					<img
						src={`/api/receipts/${previewExpense.ocrImageKey}`}
						alt="Preprocessed high-contrast OCR scan for {previewExpense.vendorName}"
						class="max-h-[70vh] w-auto rounded-xl border border-slate-200 object-contain shadow-sm dark:border-slate-800"
					/>
				{:else if previewExpense.receiptImageKey}
					<img
						src={`/api/receipts/${previewExpense.receiptImageKey}`}
						alt="Original receipt voucher for {previewExpense.vendorName}"
						class="max-h-[70vh] w-auto rounded-xl border border-slate-200 object-contain shadow-sm dark:border-slate-800"
					/>
				{:else}
					<div class="py-16 text-center text-xs text-slate-400">No image available.</div>
				{/if}
			</div>

			<!-- Footer Note -->
			<div
				class="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-800/50"
			>
				<span>
					{#if previewImageMode === 'compare'}
						Comparing original photo (legal records) and preprocessed scan (AI readability)
					{:else if previewImageMode === 'ocr'}
						High-contrast shadow-filtered scan used for AI extraction
					{:else}
						Original photo stored for legal accounting records
					{/if}
				</span>
				{#if previewImageMode !== 'compare'}
					<a
						href={`/api/receipts/${previewImageMode === 'ocr' && previewExpense.ocrImageKey ? previewExpense.ocrImageKey : previewExpense.receiptImageKey}`}
						target="_blank"
						rel="noopener noreferrer"
						class="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
					>
						Open Full Resolution &nearr;
					</a>
				{/if}
			</div>
		</div>
	</div>
{/if}
