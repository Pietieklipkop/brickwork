<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { X } from '@lucide/svelte';
	import CurrencyInputField from '$lib/components/forms/CurrencyInputField.svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';
	import type { CategoryOption, ExpenseListItem } from './types';

	interface Props {
		expense: ExpenseListItem;
		categories: CategoryOption[];
		currentUserId: string;
		isUpdating: boolean;
		errorMessage: string;
		onSubmit: (payload: {
			id: string;
			vendorName: string;
			amountCents: number;
			transactionDate: string;
			categoryId: string;
			notes: string;
			isReimbursable: boolean;
			reimbursableCompanyId: string | null;
			actionType: 'save' | 'resubmit' | 'cancel_reimbursement';
		}) => void;
		onClose: () => void;
	}

	let { expense, categories, currentUserId, isUpdating, errorMessage, onSubmit, onClose }: Props =
		$props();

	let vendorName = $state(untrack(() => expense.vendorName));
	let amountCents = $state(untrack(() => expense.amountCents));
	let transactionDate = $state(untrack(() => expense.transactionDate));
	let categoryId = $state(untrack(() => expense.categoryId));
	let notes = $state(untrack(() => expense.notes || ''));

	let dialogRef = $state<HTMLDivElement | null>(null);
	let vendorInputRef = $state<HTMLInputElement | null>(null);
	let previouslyFocused: HTMLElement | null = null;

	let companyCategories = $derived(
		categories.filter((c) => !c.companyId || c.companyId === expense.companyId)
	);
	let isCreator = $derived(expense.userId === currentUserId);
	let isLockedClaim = $derived(
		expense.reimbursementStatus === 'approved' || expense.reimbursementStatus === 'settled'
	);
	let canResubmit = $derived(
		isCreator && expense.isReimbursable && expense.reimbursementStatus === 'rejected'
	);
	let canCancelClaim = $derived(
		isCreator &&
			expense.isReimbursable &&
			(expense.reimbursementStatus === 'pending' || expense.reimbursementStatus === 'rejected')
	);

	onMount(() => {
		previouslyFocused = document.activeElement as HTMLElement | null;
		vendorInputRef?.focus();
	});

	onDestroy(() => {
		previouslyFocused?.focus?.();
	});

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && !isUpdating) {
			e.preventDefault();
			onClose();
			return;
		}
		if (e.key === 'Tab' && dialogRef) {
			const focusables = Array.from(
				dialogRef.querySelectorAll<HTMLElement>(
					'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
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

	function triggerAction(actionType: 'save' | 'resubmit' | 'cancel_reimbursement') {
		if (isUpdating) return;
		onSubmit({
			id: expense.id,
			vendorName: vendorName.trim(),
			amountCents,
			transactionDate,
			categoryId,
			notes: notes.trim(),
			isReimbursable: expense.isReimbursable,
			reimbursableCompanyId: expense.reimbursableCompanyId,
			actionType
		});
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<div
	class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
	role="dialog"
	aria-modal="true"
	aria-labelledby="edit-expense-title"
>
	<div
		bind:this={dialogRef}
		class="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
	>
		<div
			class="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800"
		>
			<h2 id="edit-expense-title" class="text-lg font-bold text-slate-900 dark:text-white">
				Edit Expense
			</h2>
			<button
				type="button"
				disabled={isUpdating}
				onclick={onClose}
				aria-label="Close edit expense modal"
				class="flex min-h-12 min-w-12 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
			>
				<X class="h-5 w-5" aria-hidden="true" />
			</button>
		</div>

		{#if errorMessage}
			<div
				role="alert"
				class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
			>
				{errorMessage}
			</div>
		{/if}

		{#if isLockedClaim}
			<div
				role="status"
				class="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
			>
				This reimbursement claim is {expense.reimbursementStatus} and cannot be edited.
			</div>
		{/if}

		<form
			onsubmit={(e) => {
				e.preventDefault();
				triggerAction('save');
			}}
			class="space-y-4"
		>
			<div>
				<label
					for="edit-vendor"
					class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
				>
					Vendor / Merchant <span class="text-rose-600 dark:text-rose-400">*</span>
				</label>
				<input
					bind:this={vendorInputRef}
					id="edit-vendor"
					type="text"
					required
					disabled={isLockedClaim}
					bind:value={vendorName}
					class="input-bordered input h-12 w-full bg-white text-sm font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-100"
				/>
			</div>

			<CurrencyInputField
				bind:valueCents={amountCents}
				label="Amount (ZAR)"
				id="edit-amount"
				disabled={isLockedClaim}
				required
			/>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div>
					<label
						for="edit-date"
						class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
					>
						Date (SAST) <span class="text-rose-600 dark:text-rose-400">*</span>
					</label>
					<input
						id="edit-date"
						type="date"
						required
						disabled={isLockedClaim}
						bind:value={transactionDate}
						class="input-bordered input h-12 w-full bg-white font-mono text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
					/>
				</div>

				<div>
					<label
						for="edit-category"
						class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
					>
						Category <span class="text-rose-600 dark:text-rose-400">*</span>
					</label>
					<select
						id="edit-category"
						bind:value={categoryId}
						required
						disabled={isLockedClaim}
						class="select-bordered select h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
					>
						{#each companyCategories as cat (cat.id)}
							<option value={cat.id}>{cat.name}</option>
						{/each}
					</select>
				</div>
			</div>

			<div>
				<label
					for="edit-notes"
					class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
				>
					Notes
				</label>
				<input
					id="edit-notes"
					type="text"
					disabled={isLockedClaim}
					bind:value={notes}
					class="input-bordered input h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
				/>
			</div>

			{#if canResubmit || canCancelClaim}
				<div
					class="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/50 dark:bg-amber-950/30"
				>
					{#if canResubmit}
						<button
							type="button"
							disabled={isUpdating}
							onclick={() => triggerAction('resubmit')}
							class="btn min-h-12 bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
						>
							Resubmit Claim
						</button>
					{/if}
					{#if canCancelClaim}
						<button
							type="button"
							disabled={isUpdating}
							onclick={() => triggerAction('cancel_reimbursement')}
							class="btn min-h-12 btn-ghost px-4 text-xs font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 dark:text-rose-400 dark:hover:bg-rose-950/40"
						>
							Cancel Reimbursement Claim
						</button>
					{/if}
				</div>
			{/if}

			<div
				class="flex flex-col items-center justify-end gap-2 border-t border-slate-100 pt-4 sm:flex-row dark:border-slate-800"
			>
				<button
					type="button"
					disabled={isUpdating}
					onclick={onClose}
					class="btn min-h-12 w-full btn-ghost px-4 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:w-auto"
				>
					Cancel
				</button>
				{#if !isLockedClaim}
					<PrimaryActionButton type="submit" loading={isUpdating} fullWidth={false}>
						Save Changes
					</PrimaryActionButton>
				{/if}
			</div>
		</form>
	</div>
</div>
