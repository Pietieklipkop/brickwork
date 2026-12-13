<script lang="ts">
	import { tick } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { deserialize } from '$app/forms';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { Plus, Receipt } from '@lucide/svelte';
	import { centsToZar } from '$lib/domain/currency';
	import ExpenseFilterBar from '$lib/components/expenses/ExpenseFilterBar.svelte';
	import ExpenseRowCard from '$lib/components/expenses/ExpenseRowCard.svelte';
	import ExpenseEditModal from '$lib/components/expenses/ExpenseEditModal.svelte';
	import ReceiptLightboxModal from '$lib/components/expenses/ReceiptLightboxModal.svelte';
	import ExpensePaginationBar from '$lib/components/expenses/ExpensePaginationBar.svelte';
	import type { ExpenseListItem } from '$lib/components/expenses/types';

	let { data } = $props();

	let selectedCompany = $state('');
	let dateFilterMode = $state('current_cycle');
	let fromDate = $state('');
	let toDate = $state('');
	let vendorSearch = $state('');
	let selectedCategory = $state('');
	let selectedReimbursementStatus = $state('all');

	$effect(() => {
		selectedCompany = data.filters.selectedCompanyId;
		dateFilterMode = data.filters.dateFilter;
		fromDate = data.filters.from;
		toDate = data.filters.to;
		vendorSearch = data.filters.vendor;
		selectedCategory = data.filters.categoryId;
		selectedReimbursementStatus = data.filters.reimbursementStatus;
	});

	let editingExpense = $state<ExpenseListItem | null>(null);
	let isUpdating = $state(false);
	let updateError = $state('');

	let deletingExpenseId = $state<string | null>(null);
	let isDeleting = $state(false);
	let deleteDialogRef = $state<HTMLDivElement | null>(null);
	let deleteCancelBtnRef = $state<HTMLButtonElement | null>(null);

	let rejectingExpenseId = $state<string | null>(null);
	let rejectionNotes = $state('');
	let isReviewing = $state(false);
	let rejectDialogRef = $state<HTMLFormElement | null>(null);
	let rejectInputRef = $state<HTMLInputElement | null>(null);
	let modalReturnFocusEl: HTMLElement | null = null;

	let actionError = $state('');

	let previewExpense = $state<ExpenseListItem | null>(null);
	let previewImageMode = $state<'original' | 'ocr'>('original');

	let ownerCompanyIds = $derived(new Set(data.companies.filter((c) => c.isOwner).map((c) => c.id)));

	function buildFilterQuery(targetPage = 1): string {
		const params = new SvelteURLSearchParams();
		if (selectedCompany) params.set('company', selectedCompany);
		if (dateFilterMode) params.set('dateFilter', dateFilterMode);
		if (dateFilterMode === 'custom') {
			if (fromDate) params.set('from', fromDate);
			if (toDate) params.set('to', toDate);
		}
		if (vendorSearch.trim()) params.set('vendor', vendorSearch.trim());
		if (selectedCategory && selectedCategory !== 'all') params.set('category', selectedCategory);
		if (selectedReimbursementStatus && selectedReimbursementStatus !== 'all') {
			params.set('reimbursementStatus', selectedReimbursementStatus);
		}
		if (targetPage > 1) params.set('page', String(targetPage));
		return params.toString();
	}

	function applyFilters() {
		const expensesUrl = resolve('/expenses');
		const qs = buildFilterQuery(1);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- base path resolved via resolve('/expenses')
		goto(qs ? `${expensesUrl}?${qs}` : expensesUrl);
	}

	function resetFilters() {
		goto(resolve('/expenses'));
	}

	function handlePageChange(nextPage: number) {
		const expensesUrl = resolve('/expenses');
		const qs = buildFilterQuery(nextPage);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- base path resolved via resolve('/expenses')
		goto(qs ? `${expensesUrl}?${qs}` : expensesUrl);
	}

	async function openDeleteModal(id: string) {
		modalReturnFocusEl = document.activeElement as HTMLElement | null;
		deletingExpenseId = id;
		await tick();
		deleteCancelBtnRef?.focus();
	}

	function closeDeleteModal() {
		deletingExpenseId = null;
		modalReturnFocusEl?.focus?.();
		modalReturnFocusEl = null;
	}

	async function openRejectModal(id: string) {
		modalReturnFocusEl = document.activeElement as HTMLElement | null;
		rejectingExpenseId = id;
		rejectionNotes = '';
		await tick();
		rejectInputRef?.focus();
	}

	function closeRejectModal() {
		rejectingExpenseId = null;
		modalReturnFocusEl?.focus?.();
		modalReturnFocusEl = null;
	}

	function handleInlineModalKeydown(e: KeyboardEvent) {
		const activeDialog = deletingExpenseId
			? deleteDialogRef
			: rejectingExpenseId
				? rejectDialogRef
				: null;
		if (!activeDialog) return;

		if (e.key === 'Escape') {
			if (deletingExpenseId && !isDeleting) {
				e.preventDefault();
				closeDeleteModal();
			} else if (rejectingExpenseId && !isReviewing) {
				e.preventDefault();
				closeRejectModal();
			}
			return;
		}

		if (e.key === 'Tab') {
			const focusables = Array.from(
				activeDialog.querySelectorAll<HTMLElement>(
					'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
				)
			).filter((el) => el.offsetParent !== null);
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

	async function handleUpdateSubmit(payload: {
		id: string;
		vendorName: string;
		amountCents: number;
		transactionDate: string;
		categoryId: string;
		notes: string;
		isReimbursable: boolean;
		reimbursableCompanyId: string | null;
		actionType: 'save' | 'resubmit' | 'cancel_reimbursement';
	}) {
		if (isUpdating) return;
		isUpdating = true;
		updateError = '';

		const form = new FormData();
		form.append('id', payload.id);
		form.append('vendorName', payload.vendorName);
		form.append('amountCents', String(payload.amountCents));
		form.append('transactionDate', payload.transactionDate);
		form.append('categoryId', payload.categoryId);
		if (payload.notes) form.append('notes', payload.notes);
		if (payload.isReimbursable) {
			form.append('isReimbursable', 'true');
			if (payload.reimbursableCompanyId) {
				form.append('reimbursableCompanyId', payload.reimbursableCompanyId);
			}
		}
		form.append('actionType', payload.actionType);

		try {
			const res = await fetch('/expenses?/updateExpense', {
				method: 'POST',
				body: form,
				headers: { accept: 'application/json' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'redirect') {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- server action redirect target is already resolved
				goto(result.location);
			} else if (result.type === 'success') {
				editingExpense = null;
				await invalidateAll();
			} else if (result.type === 'failure') {
				updateError =
					(result.data as { error?: string } | undefined)?.error ||
					'Failed to update expense. Please check your inputs.';
			} else {
				updateError = 'Failed to update expense. Please check your inputs.';
			}
		} catch (err) {
			updateError = err instanceof Error ? err.message : 'A network error occurred.';
		} finally {
			isUpdating = false;
		}
	}

	async function confirmDelete() {
		if (!deletingExpenseId || isDeleting) return;
		isDeleting = true;
		actionError = '';

		const form = new FormData();
		form.append('id', deletingExpenseId);

		try {
			const res = await fetch('/expenses?/deleteExpense', {
				method: 'POST',
				body: form,
				headers: { accept: 'application/json' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'redirect') {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- server action redirect target is already resolved
				goto(result.location);
			} else if (result.type === 'success') {
				closeDeleteModal();
				await invalidateAll();
			} else if (result.type === 'failure') {
				closeDeleteModal();
				actionError =
					(result.data as { error?: string } | undefined)?.error ||
					'Unable to delete this expense.';
			} else {
				closeDeleteModal();
				actionError = 'An unexpected error occurred while deleting the expense.';
			}
		} catch (err) {
			closeDeleteModal();
			actionError = err instanceof Error ? err.message : 'Network error deleting expense.';
		} finally {
			isDeleting = false;
		}
	}

	async function submitReimbursementReview(
		expenseId: string,
		decision: 'approved' | 'rejected' | 'settled',
		notes = ''
	) {
		if (isReviewing) return;
		isReviewing = true;
		actionError = '';

		const form = new FormData();
		form.append('expenseId', expenseId);
		form.append('decision', decision);
		if (notes.trim()) form.append('reimbursementNotes', notes.trim());

		try {
			const res = await fetch('/expenses?/reviewReimbursement', {
				method: 'POST',
				body: form,
				headers: { accept: 'application/json' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'redirect') {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- server action redirect target is already resolved
				goto(result.location);
			} else if (result.type === 'success') {
				if (rejectingExpenseId) closeRejectModal();
				await invalidateAll();
			} else if (result.type === 'failure') {
				if (rejectingExpenseId) closeRejectModal();
				actionError =
					(result.data as { error?: string } | undefined)?.error ||
					'Failed to review reimbursement.';
			} else {
				if (rejectingExpenseId) closeRejectModal();
				actionError = 'An unexpected error occurred while reviewing the claim.';
			}
		} catch (err) {
			if (rejectingExpenseId) closeRejectModal();
			actionError = err instanceof Error ? err.message : 'Network error reviewing claim.';
		} finally {
			isReviewing = false;
		}
	}

	function handleReviewDecision(expenseId: string, decision: 'approved' | 'rejected' | 'settled') {
		if (decision === 'rejected') {
			openRejectModal(expenseId);
			return;
		}
		submitReimbursementReview(expenseId, decision);
	}
</script>

<svelte:head>
	<title>Expense History | Brickwork</title>
</svelte:head>

<svelte:window onkeydown={handleInlineModalKeydown} />

<div class="space-y-6">
	<!-- Page Header -->
	<div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
		<div>
			<h1 class="text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">
				Expense History
			</h1>
			<p class="text-xs text-slate-600 dark:text-slate-400">
				Search, filter, and audit recorded receipts and reimbursement claims (AC-09)
			</p>
		</div>

		<a
			href={resolve('/capture')}
			class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-bold text-white shadow transition-transform hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 active:scale-95"
		>
			<Plus class="h-4 w-4 text-emerald-400" aria-hidden="true" />
			<span>Record Expense</span>
		</a>
	</div>

	<ExpenseFilterBar
		companies={data.companies}
		categories={data.companyCategories}
		cycleWindow={data.cycleWindow}
		bind:selectedCompany
		bind:dateFilterMode
		bind:fromDate
		bind:toDate
		bind:vendorSearch
		bind:selectedCategory
		bind:selectedReimbursementStatus
		onApply={applyFilters}
		onReset={resetFilters}
	/>

	{#if actionError}
		<div
			role="alert"
			class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
		>
			{actionError}
		</div>
	{/if}

	<!-- Filtered Total Banner -->
	<div
		class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<span class="text-xs font-semibold text-slate-600 dark:text-slate-400">
			Showing {data.expenses.length} of {data.pagination.totalCount} matching expenses
		</span>
		<span class="text-base font-black text-slate-900 tabular-nums dark:text-white">
			Total: {centsToZar(data.totalFilteredCents)}
		</span>
	</div>

	<!-- Expense List -->
	{#if data.expenses.length === 0}
		<div
			class="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900"
		>
			<Receipt
				class="mx-auto mb-3 h-10 w-10 text-slate-400 dark:text-slate-500"
				aria-hidden="true"
			/>
			<p class="text-sm font-bold text-slate-700 dark:text-slate-300">No expenses found</p>
			<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
				Try adjusting your date window, category, or search filters.
			</p>
		</div>
	{:else}
		<div
			class="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
		>
			{#each data.expenses as exp (exp.id)}
				<ExpenseRowCard
					expense={exp}
					canModify={exp.userId === data.user.id || ownerCompanyIds.has(exp.companyId)}
					canReviewReimbursement={Boolean(
						exp.isReimbursable &&
						exp.reimbursableCompanyId &&
						ownerCompanyIds.has(exp.reimbursableCompanyId)
					)}
					{isReviewing}
					onPreviewReceipt={(item, mode) => {
						previewExpense = item;
						previewImageMode = mode;
					}}
					onEdit={(item) => {
						editingExpense = item;
						updateError = '';
					}}
					onDelete={openDeleteModal}
					onReviewDecision={handleReviewDecision}
				/>
			{/each}
		</div>
	{/if}

	<ExpensePaginationBar
		page={data.pagination.page}
		totalPages={data.pagination.totalPages}
		totalCount={data.pagination.totalCount}
		onPageChange={handlePageChange}
	/>

	{#if editingExpense}
		<ExpenseEditModal
			expense={editingExpense}
			categories={data.companyCategories}
			currentUserId={data.user.id}
			{isUpdating}
			errorMessage={updateError}
			onSubmit={handleUpdateSubmit}
			onClose={() => (editingExpense = null)}
		/>
	{/if}

	{#if previewExpense}
		<ReceiptLightboxModal
			expense={previewExpense}
			mode={previewImageMode}
			onModeChange={(nextMode) => (previewImageMode = nextMode)}
			onClose={() => (previewExpense = null)}
		/>
	{/if}

	{#if deletingExpenseId}
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="delete-expense-title"
			class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
		>
			<div
				bind:this={deleteDialogRef}
				class="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
			>
				<h2 id="delete-expense-title" class="text-base font-bold text-slate-900 dark:text-white">
					Delete Expense?
				</h2>
				<p class="text-xs text-slate-600 dark:text-slate-400">
					This permanently removes the expense record and purges its receipt image from private R2
					storage.
				</p>
				<div class="flex items-center justify-end gap-2">
					<button
						bind:this={deleteCancelBtnRef}
						type="button"
						disabled={isDeleting}
						onclick={closeDeleteModal}
						class="btn min-h-12 btn-ghost px-4 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={isDeleting}
						onclick={confirmDelete}
						class="btn min-h-12 bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
					>
						{isDeleting ? 'Deleting...' : 'Delete Expense'}
					</button>
				</div>
			</div>
		</div>
	{/if}

	{#if rejectingExpenseId}
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="reject-claim-title"
			class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
		>
			<form
				bind:this={rejectDialogRef}
				onsubmit={(e) => {
					e.preventDefault();
					if (rejectingExpenseId) {
						submitReimbursementReview(rejectingExpenseId, 'rejected', rejectionNotes);
					}
				}}
				class="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
			>
				<h2 id="reject-claim-title" class="text-base font-bold text-slate-900 dark:text-white">
					Reject Reimbursement Claim
				</h2>
				<div>
					<label
						for="rejection-notes"
						class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
					>
						Reason for Rejection <span class="text-rose-600 dark:text-rose-400">*</span>
					</label>
					<input
						bind:this={rejectInputRef}
						id="rejection-notes"
						type="text"
						required
						bind:value={rejectionNotes}
						placeholder="e.g. Missing VAT tax invoice"
						class="input-bordered input h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
					/>
				</div>
				<div class="flex items-center justify-end gap-2">
					<button
						type="button"
						disabled={isReviewing}
						onclick={closeRejectModal}
						class="btn min-h-12 btn-ghost px-4 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
					>
						Cancel
					</button>
					<button
						type="submit"
						disabled={isReviewing}
						class="btn min-h-12 bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
					>
						{isReviewing ? 'Submitting...' : 'Confirm Reject'}
					</button>
				</div>
			</form>
		</div>
	{/if}
</div>
