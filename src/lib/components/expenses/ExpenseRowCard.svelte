<script lang="ts">
	import {
		Check,
		CheckCircle2,
		Image as ImageIcon,
		Pencil,
		Receipt,
		Trash2,
		XCircle
	} from '@lucide/svelte';
	import { centsToZar } from '$lib/domain/currency';
	import { formatExpenseDateShort, type ExpenseListItem } from './types';

	interface Props {
		expense: ExpenseListItem;
		canModify: boolean;
		canReviewReimbursement: boolean;
		isReviewing?: boolean;
		onPreviewReceipt: (exp: ExpenseListItem, mode: 'original' | 'ocr') => void;
		onEdit: (exp: ExpenseListItem) => void;
		onDelete: (id: string) => void;
		onReviewDecision: (expenseId: string, decision: 'approved' | 'rejected' | 'settled') => void;
	}

	let {
		expense,
		canModify,
		canReviewReimbursement,
		isReviewing = false,
		onPreviewReceipt,
		onEdit,
		onDelete,
		onReviewDecision
	}: Props = $props();

	let statusBadge = $derived.by(() => {
		if (!expense.isReimbursable) return null;
		switch (expense.reimbursementStatus) {
			case 'approved':
				return {
					label: 'Approved',
					cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
				};
			case 'rejected':
				return {
					label: 'Rejected',
					cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
				};
			case 'settled':
				return {
					label: 'Settled',
					cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
				};
			case 'pending':
			default:
				return {
					label: 'Pending Review',
					cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
				};
		}
	});
</script>

<div
	class="flex flex-col justify-between gap-3 p-4 transition-colors hover:bg-slate-50/50 sm:flex-row sm:items-center dark:hover:bg-slate-800/30"
>
	<div class="flex min-w-0 items-start gap-3 sm:items-center">
		<div class="shrink-0">
			{#if expense.receiptImageKey || expense.ocrImageKey}
				<button
					type="button"
					onclick={() => onPreviewReceipt(expense, expense.receiptImageKey ? 'original' : 'ocr')}
					class="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400"
					aria-label="View receipt image for {expense.vendorName}"
					title="Inspect receipt image"
				>
					<ImageIcon class="h-5 w-5" aria-hidden="true" />
				</button>
			{:else}
				<div
					class="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
				>
					<Receipt class="h-5 w-5" aria-hidden="true" />
				</div>
			{/if}
		</div>

		<div class="min-w-0 space-y-1">
			<div class="flex flex-wrap items-center gap-2">
				<p class="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
					{expense.vendorName}
				</p>

				{#if expense.isReimbursable && statusBadge}
					<span
						class="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold {statusBadge.cls}"
					>
						{statusBadge.label}
						{expense.reimbursableCompanyName ? `• ${expense.reimbursableCompanyName}` : ''}
					</span>
				{/if}
			</div>

			<div class="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
				<span class="inline-flex items-center gap-1.5">
					<span
						class="inline-block h-2 w-2 rounded-full"
						style="background-color: {expense.categoryColor || 'var(--color-text-secondary)'}"
						aria-hidden="true"
					></span>
					<span>{expense.categoryName || 'Uncategorized'}</span>
				</span>
				<span aria-hidden="true">&bull;</span>
				<span>{formatExpenseDateShort(expense.transactionDate)}</span>
				{#if expense.accountName}
					<span aria-hidden="true">&bull;</span>
					<span>{expense.accountName}</span>
				{/if}
			</div>

			{#if expense.notes}
				<p class="truncate text-xs text-slate-600 dark:text-slate-400">{expense.notes}</p>
			{/if}
			{#if expense.reimbursementNotes && expense.reimbursementStatus === 'rejected'}
				<p class="text-xs font-medium text-rose-700 dark:text-rose-400">
					Rejection note: {expense.reimbursementNotes}
				</p>
			{/if}
		</div>
	</div>

	<div class="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
		<span class="mr-2 text-base font-black text-slate-900 tabular-nums dark:text-white">
			{centsToZar(expense.amountCents)}
		</span>

		{#if canReviewReimbursement}
			{#if expense.reimbursementStatus === 'pending'}
				<button
					type="button"
					disabled={isReviewing}
					onclick={() => onReviewDecision(expense.id, 'approved')}
					class="inline-flex min-h-12 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50"
				>
					<Check class="h-4 w-4" aria-hidden="true" />
					<span>Approve</span>
				</button>
				<button
					type="button"
					disabled={isReviewing}
					onclick={() => onReviewDecision(expense.id, 'rejected')}
					class="inline-flex min-h-12 items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 disabled:opacity-50"
				>
					<XCircle class="h-4 w-4" aria-hidden="true" />
					<span>Reject</span>
				</button>
			{:else if expense.reimbursementStatus === 'approved'}
				<button
					type="button"
					disabled={isReviewing}
					onclick={() => onReviewDecision(expense.id, 'settled')}
					class="inline-flex min-h-12 items-center gap-1.5 rounded-lg bg-navy-900 px-3 py-2 text-xs font-bold text-white hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
				>
					<CheckCircle2 class="h-4 w-4" aria-hidden="true" />
					<span>Mark Settled</span>
				</button>
			{/if}
		{/if}

		{#if canModify}
			<button
				type="button"
				onclick={() => onEdit(expense)}
				aria-label="Edit {expense.vendorName}"
				class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
			>
				<Pencil class="h-4 w-4" aria-hidden="true" />
			</button>
			<button
				type="button"
				onclick={() => onDelete(expense.id)}
				aria-label="Delete {expense.vendorName}"
				class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950"
			>
				<Trash2 class="h-4 w-4" aria-hidden="true" />
			</button>
		{/if}
	</div>
</div>
