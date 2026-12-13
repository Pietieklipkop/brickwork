<script lang="ts">
	import { centsToZar, type BudgetStatus } from '$lib/domain/currency';

	interface CategoryBreakdownItem {
		id: string;
		name: string;
		spentCents: number;
		colorHex?: string;
	}

	interface Props {
		spentCents: number;
		targetCents: number;
		remainingCents: number;
		percentage: number;
		status?: BudgetStatus;
		categoryBreakdown?: CategoryBreakdownItem[];
	}

	let {
		spentCents = 0,
		targetCents = 0,
		remainingCents = 0,
		percentage = 0,
		status = 'normal',
		categoryBreakdown = []
	}: Props = $props();

	// Active chart view: 'budget' (Spend vs Remaining vs Target) or 'categories' (Category spend breakdown)
	let activeView: 'budget' | 'categories' = $state('budget');

	// SVG circle geometry parameters
	const radius = 58;
	const circumference = 2 * Math.PI * radius; // ~364.42px

	// Derived values for Budget Utilization Donut
	const isOverBudget = $derived(status === 'exceeded' || remainingCents < 0 || percentage > 100);
	const clampedPercentage = $derived(Math.min(Math.max(percentage, 0), 100));

	const spendArcLength = $derived(targetCents > 0 ? (clampedPercentage / 100) * circumference : 0);
	const remainingArcLength = $derived(
		targetCents > 0 && !isOverBudget ? circumference - spendArcLength : 0
	);

	// Slice color for spend
	const spendColor = $derived.by(() => {
		if (isOverBudget) return 'var(--color-error)';
		if (status === 'warning' || percentage >= 80) return 'var(--color-warning)';
		return 'var(--color-navy-900)';
	});

	// Filter active categories with spending for category distribution pie
	const activeCategoriesWithSpend = $derived(categoryBreakdown.filter((c) => c.spentCents > 0));

	// Calculate slice arcs for category breakdown
	const categorySlices = $derived.by(() => {
		if (spentCents <= 0 || activeCategoriesWithSpend.length === 0) return [];

		let accumulatedLength = 0;
		return activeCategoriesWithSpend.map((cat, idx) => {
			const catPercent = (cat.spentCents / spentCents) * 100;
			const sliceLength = (cat.spentCents / spentCents) * circumference;
			const offset = -accumulatedLength;
			accumulatedLength += sliceLength;

			// Fallback palette
			const palette = [
				'var(--color-chart-1)',
				'var(--color-chart-2)',
				'var(--color-warning)',
				'var(--color-chart-3)',
				'var(--color-chart-4)',
				'var(--color-chart-5)',
				'var(--color-chart-6)'
			];
			const color = cat.colorHex || palette[idx % palette.length];

			return {
				...cat,
				percent: catPercent,
				sliceLength,
				offset,
				color
			};
		});
	});
</script>

<div
	class="space-y-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
>
	<!-- Chart Header with View Toggle -->
	<div
		class="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800/80"
	>
		<div class="flex items-center space-x-2">
			<span
				class="h-2 w-2 rounded-full {isOverBudget
					? 'bg-rose-500'
					: percentage >= 80
						? 'bg-amber-500'
						: 'bg-emerald-500'}"
			></span>
			<h3 class="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
				{activeView === 'budget' ? 'Budget Utilization' : 'Category Distribution'}
			</h3>
		</div>

		{#if activeCategoriesWithSpend.length > 0}
			<div
				class="inline-flex gap-2 rounded-lg bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800"
			>
				<button
					type="button"
					aria-pressed={activeView === 'budget'}
					onclick={() => (activeView = 'budget')}
					class="min-h-12 rounded-md px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {activeView ===
					'budget'
						? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
						: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'}"
				>
					Budget Plan
				</button>
				<button
					type="button"
					aria-pressed={activeView === 'categories'}
					onclick={() => (activeView = 'categories')}
					class="min-h-12 rounded-md px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {activeView ===
					'categories'
						? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
						: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'}"
				>
					By Category
				</button>
			</div>
		{/if}
	</div>

	<!-- Main Chart Content (Side-by-side or stacked) -->
	<div class="flex flex-col items-center justify-around gap-6 py-2 sm:flex-row">
		<!-- SVG Donut Chart -->
		<div class="relative flex h-40 w-40 shrink-0 items-center justify-center">
			<svg
				viewBox="0 0 140 140"
				class="h-full w-full -rotate-90 transform"
				aria-label="Financial summary chart"
				role="img"
			>
				<!-- Background Track -->
				<circle
					cx="70"
					cy="70"
					r={radius}
					fill="transparent"
					stroke="currentColor"
					stroke-width="14"
					class="text-slate-100 dark:text-slate-800"
				/>

				{#if activeView === 'budget'}
					{#if targetCents > 0}
						<!-- Spent Arc -->
						<circle
							cx="70"
							cy="70"
							r={radius}
							fill="transparent"
							stroke={spendColor}
							stroke-width="14"
							stroke-dasharray="{spendArcLength} {circumference}"
							stroke-linecap="round"
							class="transition-all duration-500 ease-out"
						/>

						<!-- Remaining Arc (if within budget) -->
						{#if !isOverBudget && remainingArcLength > 0}
							<circle
								cx="70"
								cy="70"
								r={radius}
								fill="transparent"
								stroke="var(--color-success)"
								stroke-width="14"
								stroke-dasharray="{remainingArcLength} {circumference}"
								stroke-dashoffset={-spendArcLength}
								stroke-linecap="round"
								class="opacity-80 transition-all duration-500 ease-out"
							/>
						{/if}
					{/if}
				{:else}
					<!-- Category Slices -->
					{#each categorySlices as slice (slice.id)}
						<circle
							cx="70"
							cy="70"
							r={radius}
							fill="transparent"
							stroke={slice.color}
							stroke-width="14"
							stroke-dasharray="{slice.sliceLength} {circumference}"
							stroke-dashoffset={slice.offset}
							class="transition-all duration-500 ease-out"
						/>
					{/each}
				{/if}
			</svg>

			<!-- Inner Center Label & Callout -->
			<div
				class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center select-none"
			>
				{#if activeView === 'budget'}
					<span
						class="text-2xl font-black tabular-nums {isOverBudget
							? 'text-rose-600 dark:text-rose-400'
							: 'text-slate-900 dark:text-white'}"
					>
						{Math.round(percentage)}%
					</span>
					<span
						class="text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-400"
					>
						{isOverBudget ? 'Exceeded' : 'Utilized'}
					</span>
				{:else}
					<span class="text-xs font-bold text-slate-700 dark:text-slate-300">
						{activeCategoriesWithSpend.length}
					</span>
					<span class="text-xs font-semibold text-slate-600 uppercase dark:text-slate-400">
						Categories
					</span>
				{/if}
			</div>
		</div>

		<!-- High-Density Metrics Chips / Legend Panel -->
		<div class="w-full max-w-md flex-1">
			{#if activeView === 'budget'}
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<!-- Spend Metric Chip -->
					<div
						class="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800/80 dark:bg-slate-800/60"
					>
						<div class="flex items-center space-x-1.5">
							<span
								class="h-2 w-2 rounded-full {isOverBudget
									? 'bg-rose-500'
									: 'bg-navy-900 dark:bg-blue-400'}"
							></span>
							<p
								class="text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-400"
							>
								Cycle Spend
							</p>
						</div>
						<p
							class="mt-1 text-base font-black text-slate-900 tabular-nums sm:text-lg dark:text-white"
						>
							{centsToZar(spentCents)}
						</p>
						<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
							{percentage.toFixed(0)}% of plan
						</p>
					</div>

					<!-- Target Metric Chip -->
					<div
						class="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800/80 dark:bg-slate-800/60"
					>
						<div class="flex items-center space-x-1.5">
							<span class="h-2 w-2 rounded-full bg-slate-400"></span>
							<p
								class="text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-400"
							>
								Monthly Target
							</p>
						</div>
						<p
							class="mt-1 text-base font-black text-slate-900 tabular-nums sm:text-lg dark:text-white"
						>
							{centsToZar(targetCents)}
						</p>
						<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-400">All categories</p>
					</div>

					<!-- Remaining Metric Chip -->
					<div
						class="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800/80 dark:bg-slate-800/60"
					>
						<div class="flex items-center space-x-1.5">
							<span
								class="h-2 w-2 rounded-full {remainingCents >= 0
									? 'bg-emerald-500'
									: 'bg-rose-500'}"
							></span>
							<p
								class="text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-400"
							>
								{remainingCents >= 0 ? 'Remaining' : 'Exceeded'}
							</p>
						</div>
						<p
							class="mt-1 text-base font-black tabular-nums sm:text-lg {remainingCents >= 0
								? 'text-emerald-700 dark:text-emerald-400'
								: 'text-rose-600 dark:text-rose-400'}"
						>
							{centsToZar(Math.abs(remainingCents))}
						</p>
						<p class="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
							{remainingCents >= 0 ? 'Available balance' : 'Over budget'}
						</p>
					</div>
				</div>
			{:else}
				<!-- Category Distribution Breakdown List -->
				<div class="max-h-48 space-y-2 overflow-y-auto pr-1">
					{#each categorySlices as slice (slice.id)}
						<div
							class="flex items-center justify-between rounded-lg bg-slate-50/70 px-2 py-1 text-xs dark:bg-slate-800/40"
						>
							<div class="flex items-center space-x-2 truncate">
								<span
									class="h-2.5 w-2.5 shrink-0 rounded-full"
									style="background-color: {slice.color}"
								></span>
								<span class="truncate font-semibold text-slate-800 dark:text-slate-200"
									>{slice.name}</span
								>
							</div>
							<div class="flex shrink-0 items-center space-x-2 tabular-nums">
								<span class="text-slate-600 dark:text-slate-400">{slice.percent.toFixed(0)}%</span>
								<span class="font-bold text-slate-900 dark:text-white"
									>{centsToZar(slice.spentCents)}</span
								>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</div>
</div>
