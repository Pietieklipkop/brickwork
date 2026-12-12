<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';
	import { formatZAR, calculateBudgetPercentage } from '$lib/domain/currency';

	interface Props {
		id?: string;
		name: string;
		spentCents: number;
		targetCents: number;
		colorHex?: string;
		onclick?: () => void;
	}

	let {
		id: _id,
		name,
		spentCents = 0,
		targetCents = 0,
		colorHex = 'var(--color-navy-900)',
		onclick
	}: Props = $props();

	let percentage = $derived(calculateBudgetPercentage(spentCents, targetCents));

	let status = $derived.by(() => {
		if (targetCents <= 0) {
			return spentCents > 0 ? 'exceeded' : 'safe';
		}
		if (percentage >= 100) return 'exceeded';
		if (percentage >= 80) return 'warning';
		return 'safe';
	});

	let progressWidth = $derived(Math.min(Math.max(percentage, 0), 100));

	let remainingCents = $derived(Math.max(0, targetCents - spentCents));
	let exceededCents = $derived(Math.max(0, spentCents - targetCents));

	let cardBaseClass = $derived(
		`group relative w-full rounded-xl border bg-white p-4 text-left shadow-sm transition-all duration-150 dark:bg-slate-900 ${
			status === 'exceeded'
				? 'border-rose-300 bg-rose-50/20 dark:border-rose-900/70 dark:bg-rose-950/10'
				: 'border-slate-200 dark:border-slate-800'
		} ${
			onclick
				? 'cursor-pointer hover:border-slate-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] dark:hover:border-slate-700'
				: ''
		}`
	);
</script>

{#snippet cardContent()}
	<!-- Header Row: Category Name + Status Pill Badge -->
	<div class="mb-2 flex items-center justify-between gap-2">
		<div class="flex items-center space-x-2 truncate">
			<span
				class="h-3 w-3 shrink-0 rounded-full"
				style="background-color: {colorHex || 'var(--color-navy-900)'};"
				aria-hidden="true"
			></span>
			<h3 class="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
				{name}
			</h3>
		</div>

		<!-- Status Badge -->
		{#if status === 'safe'}
			<span
				class="inline-flex shrink-0 items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
			>
				Safe ({percentage}%)
			</span>
		{:else if status === 'warning'}
			<span
				class="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
			>
				Warning ({percentage}%)
			</span>
		{:else}
			<span
				class="inline-flex shrink-0 items-center rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
			>
				Over Budget ({percentage}%)
			</span>
		{/if}
	</div>

	<!-- Metrics Row: Spent vs Target -->
	<div class="mb-2.5 flex items-baseline justify-between">
		<span
			class="font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100"
		>
			{formatZAR(spentCents)}
		</span>
		<span class="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
			target {formatZAR(targetCents)}
		</span>
	</div>

	<!-- Progress Bar Track & Fill -->
	<div
		class="mb-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
		role="progressbar"
		aria-valuenow={percentage}
		aria-valuemin="0"
		aria-valuemax="100"
		aria-label="{name} budget progress"
	>
		<div
			class="h-full rounded-full transition-all duration-300 ease-out {status === 'safe'
				? 'bg-emerald-500'
				: status === 'warning'
					? 'bg-amber-500'
					: 'bg-rose-500'}"
			style="width: {progressWidth}%;"
		></div>
	</div>

	<!-- Footer Row: Remaining / Exceeded Subtext + Chevron Icon -->
	<div class="flex items-center justify-between text-xs">
		{#if status === 'exceeded'}
			<span class="font-semibold text-rose-600 tabular-nums dark:text-rose-400">
				Exceeded by {formatZAR(exceededCents)}
			</span>
		{:else}
			<span class="text-slate-600 tabular-nums dark:text-slate-400">
				Remaining: <strong class="text-slate-800 dark:text-slate-200"
					>{formatZAR(remainingCents)}</strong
				>
			</span>
		{/if}

		{#if onclick}
			<span
				class="inline-flex items-center text-slate-600 transition-colors group-hover:text-slate-900 dark:text-slate-400 dark:group-hover:text-slate-200"
			>
				<ChevronRight class="h-4 w-4" aria-hidden="true" />
			</span>
		{/if}
	</div>
{/snippet}

{#if onclick}
	<button type="button" {onclick} aria-label="{name} category budget" class={cardBaseClass}>
		{@render cardContent()}
	</button>
{:else}
	<div class={cardBaseClass}>
		{@render cardContent()}
	</div>
{/if}
