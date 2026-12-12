<script lang="ts">
	import { ChevronLeft, ChevronRight } from '@lucide/svelte';

	interface Props {
		page: number;
		totalPages: number;
		totalCount: number;
		onPageChange: (nextPage: number) => void;
	}

	let { page, totalPages, totalCount, onPageChange }: Props = $props();
</script>

{#if totalPages > 1 || totalCount > 0}
	<nav
		aria-label="Expenses pagination"
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<p class="text-xs font-medium text-slate-600 dark:text-slate-400">
			Page <strong class="text-slate-900 dark:text-white">{page}</strong> of
			<strong class="text-slate-900 dark:text-white">{totalPages}</strong>
			<span class="ml-1">({totalCount} total)</span>
		</p>

		{#if totalPages > 1}
			<div class="flex items-center gap-2">
				<button
					type="button"
					disabled={page <= 1}
					onclick={() => onPageChange(page - 1)}
					class="inline-flex min-h-12 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
				>
					<ChevronLeft class="h-4 w-4" aria-hidden="true" />
					<span>Previous</span>
				</button>

				<button
					type="button"
					disabled={page >= totalPages}
					onclick={() => onPageChange(page + 1)}
					class="inline-flex min-h-12 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
				>
					<span>Next</span>
					<ChevronRight class="h-4 w-4" aria-hidden="true" />
				</button>
			</div>
		{/if}
	</nav>
{/if}
