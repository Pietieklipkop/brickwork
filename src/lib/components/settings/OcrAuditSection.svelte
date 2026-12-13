<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { ChevronLeft, ChevronRight, ScanSearch } from '@lucide/svelte';
	import { centsToZar } from '$lib/domain/currency';
	import type { SettingsOcrLog, SettingsOcrPagination, SettingsOcrStats } from './types';

	interface Props {
		ocrStats: SettingsOcrStats;
		ocrLogs: SettingsOcrLog[];
		ocrPagination: SettingsOcrPagination;
	}

	let { ocrStats, ocrLogs, ocrPagination }: Props = $props();

	function navigateOcr(nextStatus: string, nextPage: number) {
		const params = new SvelteURLSearchParams(page.url.searchParams);
		if (nextStatus && nextStatus !== 'all') {
			params.set('ocrStatus', nextStatus);
		} else {
			params.delete('ocrStatus');
		}
		if (nextPage > 1) {
			params.set('ocrPage', String(nextPage));
		} else {
			params.delete('ocrPage');
		}
		const qs = params.toString();
		const settingsUrl = resolve('/settings');
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- base path resolved via resolve('/settings')
		goto(qs ? `${settingsUrl}?${qs}` : settingsUrl, { noScroll: true });
	}
</script>

<section
	aria-labelledby="ocr-audit-heading"
	class="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
>
	<div
		class="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center dark:border-slate-800"
	>
		<div class="flex items-center gap-3">
			<div
				class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
			>
				<ScanSearch class="h-5 w-5" aria-hidden="true" />
			</div>
			<div>
				<h2 id="ocr-audit-heading" class="text-base font-bold text-slate-900 dark:text-white">
					AI OCR Accuracy Audit
				</h2>
				<p class="text-xs text-slate-600 dark:text-slate-400">
					Tracks AI extraction accuracy against final user-confirmed expense fields.
				</p>
			</div>
		</div>

		<div class="flex items-center gap-2">
			<label for="ocr-status-filter" class="sr-only">Filter OCR logs by status</label>
			<select
				id="ocr-status-filter"
				value={ocrPagination.status}
				onchange={(e) => navigateOcr((e.currentTarget as HTMLSelectElement).value, 1)}
				class="select-bordered select h-12 bg-slate-50 text-xs font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-100"
			>
				<option value="all">All Scans ({ocrStats.totalScans})</option>
				<option value="full_success">Full Success ({ocrStats.fullSuccessCount})</option>
				<option value="partial_fail">Partial Edit ({ocrStats.partialFailCount})</option>
				<option value="total_fail">Total Fail ({ocrStats.totalFailCount})</option>
			</select>
		</div>
	</div>

	<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
		<div
			class="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
		>
			<p class="text-xs font-semibold text-slate-600 dark:text-slate-400">Full Success</p>
			<p class="mt-1 text-lg font-black text-emerald-700 tabular-nums dark:text-emerald-400">
				{ocrStats.fullSuccessRate}%
			</p>
		</div>
		<div
			class="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
		>
			<p class="text-xs font-semibold text-slate-600 dark:text-slate-400">Vendor Accuracy</p>
			<p class="mt-1 text-lg font-black text-slate-900 tabular-nums dark:text-white">
				{ocrStats.vendorAccuracyRate}%
			</p>
		</div>
		<div
			class="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
		>
			<p class="text-xs font-semibold text-slate-600 dark:text-slate-400">Amount Accuracy</p>
			<p class="mt-1 text-lg font-black text-slate-900 tabular-nums dark:text-white">
				{ocrStats.amountAccuracyRate}%
			</p>
		</div>
		<div
			class="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
		>
			<p class="text-xs font-semibold text-slate-600 dark:text-slate-400">Category Accuracy</p>
			<p class="mt-1 text-lg font-black text-slate-900 tabular-nums dark:text-white">
				{ocrStats.categoryAccuracyRate}%
			</p>
		</div>
	</div>

	{#if ocrLogs.length === 0}
		<p class="text-xs text-slate-600 dark:text-slate-400">
			No OCR accuracy logs match the current filter.
		</p>
	{:else}
		<div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
			<table class="table table-sm">
				<thead>
					<tr class="bg-slate-50 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
						<th>Status</th>
						<th>Vendor (AI → Final)</th>
						<th>Amount (AI → Final)</th>
						<th>Category (AI → Final)</th>
					</tr>
				</thead>
				<tbody>
					{#each ocrLogs as log (log.id)}
						<tr class="text-xs">
							<td>
								<span
									class="inline-flex rounded-full px-2 py-0.5 font-semibold {log.status ===
									'full_success'
										? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
										: log.status === 'partial_fail'
											? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
											: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'}"
								>
									{log.status}
								</span>
							</td>
							<td class="text-slate-700 dark:text-slate-300">
								{log.vendorExtracted || '—'} → <strong>{log.vendorFinal}</strong>
							</td>
							<td class="text-slate-700 tabular-nums dark:text-slate-300">
								{log.amountExtractedCents !== null ? centsToZar(log.amountExtractedCents) : '—'} →
								<strong>{centsToZar(log.amountFinalCents)}</strong>
							</td>
							<td class="text-slate-700 dark:text-slate-300">
								{log.categoryExtractedName} → <strong>{log.categoryFinalName}</strong>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		{#if ocrPagination.totalPages > 1}
			<nav
				aria-label="OCR audit pagination"
				class="flex flex-wrap items-center justify-between gap-2 pt-2"
			>
				<p class="text-xs text-slate-600 dark:text-slate-400">
					Page <strong>{ocrPagination.page}</strong> of
					<strong>{ocrPagination.totalPages}</strong> ({ocrPagination.totalCount} logs)
				</p>
				<div class="flex items-center gap-2">
					<button
						type="button"
						disabled={ocrPagination.page <= 1}
						onclick={() => navigateOcr(ocrPagination.status, ocrPagination.page - 1)}
						class="inline-flex min-h-12 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
					>
						<ChevronLeft class="h-4 w-4" aria-hidden="true" />
						<span>Previous</span>
					</button>
					<button
						type="button"
						disabled={ocrPagination.page >= ocrPagination.totalPages}
						onclick={() => navigateOcr(ocrPagination.status, ocrPagination.page + 1)}
						class="inline-flex min-h-12 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
					>
						<span>Next</span>
						<ChevronRight class="h-4 w-4" aria-hidden="true" />
					</button>
				</div>
			</nav>
		{/if}
	{/if}
</section>
