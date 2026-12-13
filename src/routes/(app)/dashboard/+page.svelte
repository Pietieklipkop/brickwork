<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Camera, Filter, Image as ImageIcon, Receipt, Upload, X } from '@lucide/svelte';
	import { centsToZar } from '$lib/domain/currency';
	import { formatExpenseDateShort } from '$lib/components/expenses/types';
	import CategoryBudgetCard from '$lib/components/cards/CategoryBudgetCard.svelte';
	import BudgetDonutChart from '$lib/components/charts/BudgetDonutChart.svelte';

	let { data } = $props();

	let isFilterModalOpen = $state(false);
	let filterFrom = $state('');
	let filterTo = $state('');
	let filterError = $state('');

	let filterTriggerRef = $state<HTMLButtonElement | null>(null);
	let filterFromInputRef = $state<HTMLInputElement | null>(null);
	let filterDialogRef = $state<HTMLDivElement | null>(null);

	$effect(() => {
		filterFrom = data.cycleWindow.startDate;
		filterTo = data.cycleWindow.endDate;
	});

	async function openFilterModal() {
		filterError = '';
		isFilterModalOpen = true;
		await tick();
		filterFromInputRef?.focus();
	}

	function closeFilterModal() {
		isFilterModalOpen = false;
		filterTriggerRef?.focus();
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (!isFilterModalOpen) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			closeFilterModal();
			return;
		}
		if (e.key === 'Tab' && filterDialogRef) {
			const focusables = Array.from(
				filterDialogRef.querySelectorAll<HTMLElement>(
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

	function handleApplyFilter(e: Event) {
		e.preventDefault();
		filterError = '';
		if (!filterFrom || !filterTo) return;
		if (filterFrom > filterTo) {
			filterError = 'From Date must be on or before To Date.';
			return;
		}
		isFilterModalOpen = false;
		const dashboardUrl = resolve('/dashboard');
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- base path resolved via resolve('/dashboard')
		goto(`${dashboardUrl}?from=${filterFrom}&to=${filterTo}`);
	}

	function handleResetFilter() {
		isFilterModalOpen = false;
		goto(resolve('/dashboard'));
	}
</script>

<svelte:head>
	<title>Dashboard | Brickwork</title>
</svelte:head>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="space-y-6">
	<!-- Active Billing Cycle Banner with Date Filter (AC-17) -->
	<div
		class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
	>
		<div class="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
			<div>
				<div class="mb-1.5 flex flex-wrap items-center gap-2">
					<button
						bind:this={filterTriggerRef}
						type="button"
						onclick={openFilterModal}
						class="inline-flex min-h-12 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold shadow-xs transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {data.isFiltered
							? 'bg-amber-600 text-white ring-2 ring-amber-300 hover:bg-amber-700 dark:ring-amber-800'
							: 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'}"
						aria-label="Filter dashboard by date range"
					>
						<Filter
							class="h-4 w-4 {data.isFiltered
								? 'text-white'
								: 'text-slate-600 dark:text-slate-400'}"
							aria-hidden="true"
						/>
						<span>{data.isFiltered ? 'Filter Active' : 'Filter Dates'}</span>
					</button>

					{#if data.isFiltered}
						<button
							type="button"
							onclick={handleResetFilter}
							class="min-h-12 min-w-12 rounded-lg px-3 text-xs font-semibold text-amber-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 dark:text-amber-400"
							title="Reset to default billing cycle"
						>
							Reset
						</button>
					{/if}

					<span
						class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold {data.isFiltered
							? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
							: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'}"
					>
						{data.isFiltered ? 'Custom Range' : 'Active Cycle'}
					</span>
					<span class="text-xs text-slate-600 dark:text-slate-400">SAST (UTC+2)</span>
				</div>

				<h1
					class="mt-1 text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white"
				>
					{formatExpenseDateShort(data.cycleWindow.startDate)} – {formatExpenseDateShort(
						data.cycleWindow.endDate
					)}
				</h1>
				<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
					{data.isFiltered
						? 'Viewing custom filtered date range. Budget targets remain monthly.'
						: `Monthly cycle starts on day ${data.user.monthStartDay ?? 1} of each month.`}
				</p>
			</div>

			<!-- Action Buttons: Upload Receipt & Capture Receipt (AC-19) -->
			<div class="flex shrink-0 items-center gap-2">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- base path resolved via resolve('/capture') -->
				<a
					href={`${resolve('/capture')}?mode=upload`}
					class="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-xs transition-transform hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-95 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
					title="Upload a receipt or invoice from files or email"
				>
					<Upload class="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
					<span>Upload Receipt</span>
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->

				<a
					href={resolve('/capture')}
					class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-bold text-white shadow transition-transform hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 active:scale-95 sm:text-sm"
				>
					<Camera class="h-4 w-4 text-emerald-400" aria-hidden="true" />
					<span>Capture Receipt</span>
				</a>
			</div>
		</div>

		<!-- Visual Budget Utilization Donut Chart (AC-18) -->
		<div class="mt-6 border-t border-slate-100 pt-6 dark:border-slate-800">
			<BudgetDonutChart
				spentCents={data.metrics.totalSpentCents}
				targetCents={data.metrics.totalTargetCents}
				remainingCents={data.metrics.remainingCents}
				percentage={data.metrics.percentage}
				status={data.metrics.status}
				categoryBreakdown={data.categoryBudgets}
			/>
		</div>
	</div>

	<!-- Date Filter Modal Dialog (AC-17) -->
	{#if isFilterModalOpen}
		<div
			class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
		>
			<div
				bind:this={filterDialogRef}
				class="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
				role="dialog"
				aria-modal="true"
				aria-labelledby="filter-modal-title"
			>
				<div
					class="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800"
				>
					<div class="flex items-center gap-2">
						<div
							class="rounded-lg bg-amber-100 p-2 text-amber-700 dark:bg-amber-950 dark:text-amber-400"
						>
							<Filter class="h-4 w-4" aria-hidden="true" />
						</div>
						<h2 id="filter-modal-title" class="text-base font-bold text-slate-900 dark:text-white">
							Filter Dashboard by Date Range
						</h2>
					</div>
					<button
						type="button"
						onclick={closeFilterModal}
						class="flex min-h-12 min-w-12 items-center justify-center rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
						aria-label="Close filter modal"
					>
						<X class="h-5 w-5" aria-hidden="true" />
					</button>
				</div>

				<form onsubmit={handleApplyFilter} class="space-y-4">
					{#if filterError}
						<div
							role="alert"
							class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
						>
							{filterError}
						</div>
					{/if}

					<div class="grid grid-cols-2 gap-3">
						<div>
							<label
								for="filter-from"
								class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
							>
								From Date <span class="text-rose-600 dark:text-rose-400">*</span>
							</label>
							<input
								bind:this={filterFromInputRef}
								id="filter-from"
								type="date"
								required
								bind:value={filterFrom}
								class="input-bordered input h-12 w-full font-mono text-xs"
							/>
						</div>
						<div>
							<label
								for="filter-to"
								class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
							>
								To Date <span class="text-rose-600 dark:text-rose-400">*</span>
							</label>
							<input
								id="filter-to"
								type="date"
								required
								bind:value={filterTo}
								class="input-bordered input h-12 w-full font-mono text-xs"
							/>
						</div>
					</div>

					<p class="text-xs text-slate-600 dark:text-slate-400">
						Expenses within this window will be aggregated. The filter button will turn amber while
						custom dates are applied.
					</p>

					<div
						class="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800"
					>
						<button
							type="button"
							onclick={handleResetFilter}
							class="min-h-12 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-slate-400"
						>
							Reset to Billing Cycle
						</button>

						<div class="flex items-center gap-2">
							<button
								type="button"
								onclick={closeFilterModal}
								class="btn min-h-12 btn-ghost text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
							>
								Cancel
							</button>
							<button
								type="submit"
								class="btn min-h-12 bg-navy-900 px-4 text-xs font-bold text-white hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
							>
								Apply Filter
							</button>
						</div>
					</div>
				</form>
			</div>
		</div>
	{/if}

	<!-- Category Budget Progress Section (AC-07) -->
	<section aria-labelledby="category-budgets-heading">
		<div class="mb-4 flex items-center justify-between gap-2">
			<h2
				id="category-budgets-heading"
				class="text-lg font-bold text-slate-900 dark:text-slate-100"
			>
				Category Budgets
			</h2>
			<a
				href={resolve('/settings')}
				class="inline-flex min-h-12 items-center px-2 text-xs font-semibold text-emerald-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:text-emerald-400"
			>
				Manage Categories &rarr;
			</a>
		</div>

		{#if data.categoryBudgets.length === 0}
			<div
				class="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900"
			>
				<p class="text-sm text-slate-600 dark:text-slate-400">
					No categories found for this company.
				</p>
				<a
					href={resolve('/settings')}
					class="mt-3 inline-flex min-h-12 items-center rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
				>
					Configure Categories in Settings
				</a>
			</div>
		{:else}
			<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
				{#each data.categoryBudgets as cat (cat.id)}
					<CategoryBudgetCard
						name={cat.name}
						spentCents={cat.spentCents}
						targetCents={cat.targetCents}
						colorHex={cat.colorHex}
					/>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Recent Transactions Section (AC-08) -->
	<section aria-labelledby="recent-expenses-heading">
		<div class="mb-4 flex items-center justify-between gap-2">
			<h2 id="recent-expenses-heading" class="text-lg font-bold text-slate-900 dark:text-slate-100">
				Recent Transactions
			</h2>
			<a
				href={resolve('/expenses')}
				class="inline-flex min-h-12 items-center px-2 text-xs font-semibold text-emerald-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:text-emerald-400"
			>
				View All Expenses &rarr;
			</a>
		</div>

		{#if data.recentExpenses.length === 0}
			<div
				class="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900"
			>
				<Receipt
					class="mx-auto mb-2 h-10 w-10 text-slate-400 dark:text-slate-500"
					aria-hidden="true"
				/>
				<p class="text-sm font-semibold text-slate-700 dark:text-slate-300">
					No expenses recorded yet
				</p>
				<p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
					Capture a point-of-purchase receipt to get started.
				</p>
				<a
					href={resolve('/capture')}
					class="mt-4 inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
				>
					<span>Capture Receipt</span>
				</a>
			</div>
		{:else}
			<div
				class="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
			>
				{#each data.recentExpenses as exp (exp.id)}
					<div
						class="flex items-center justify-between gap-3 p-4 transition-colors hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
					>
						<div class="flex min-w-0 items-center gap-3">
							<div
								class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
							>
								{#if exp.receiptImageKey || exp.ocrImageKey}
									<!-- eslint-disable svelte/no-navigation-without-resolve -- dynamic private R2 API route -->
									<a
										href={`/api/receipts/${exp.receiptImageKey || exp.ocrImageKey}`}
										target="_blank"
										rel="noopener noreferrer"
										title="View full receipt image"
										class="flex h-12 w-12 items-center justify-center rounded-xl text-emerald-700 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:text-emerald-400"
										aria-label="Receipt attached for {exp.vendorName}"
									>
										<ImageIcon class="h-5 w-5" aria-hidden="true" />
									</a>
									<!-- eslint-enable svelte/no-navigation-without-resolve -->
								{:else}
									<Receipt class="h-5 w-5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
								{/if}
							</div>

							<div class="min-w-0">
								<div class="flex items-center gap-2">
									<p class="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
										{exp.vendorName}
									</p>
									{#if exp.receiptImageKey && exp.ocrImageKey}
										<span
											class="inline-flex items-center rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
										>
											2 Images
										</span>
									{:else if exp.receiptImageKey || exp.ocrImageKey}
										<span
											class="inline-flex items-center rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
										>
											Receipt
										</span>
									{/if}
								</div>
								<div class="mt-0.5 flex items-center gap-2">
									<span
										class="inline-block h-2 w-2 rounded-full"
										style="background-color: {exp.categoryColor || 'var(--color-text-secondary)'}"
										aria-hidden="true"
									></span>
									<span class="truncate text-xs text-slate-600 dark:text-slate-400">
										{exp.categoryName || 'Uncategorized'}
									</span>
									<span class="text-xs text-slate-400 dark:text-slate-500" aria-hidden="true"
										>&bull;</span
									>
									<span class="text-xs text-slate-600 dark:text-slate-400">
										{formatExpenseDateShort(exp.transactionDate)}
									</span>
								</div>
							</div>
						</div>

						<div class="shrink-0 text-right">
							<span class="text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
								{centsToZar(exp.amountCents)}
							</span>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</section>
</div>
