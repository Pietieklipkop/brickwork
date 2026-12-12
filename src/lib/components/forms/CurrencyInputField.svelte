<script lang="ts">
	import { untrack } from 'svelte';
	import { X } from '@lucide/svelte';
	import { formatZAR, parseDecimalStringToCents } from '$lib/domain/currency';

	interface Props {
		valueCents: number;
		label?: string;
		id?: string;
		name?: string;
		disabled?: boolean;
		hasError?: boolean;
		errorMessage?: string;
		helperText?: string;
		required?: boolean;
		onchange?: (newCents: number) => void;
	}

	let {
		valueCents = $bindable(0),
		label = 'Total Amount (ZAR)',
		id = 'currency-input',
		name = 'amount',
		disabled = false,
		hasError = false,
		errorMessage = '',
		helperText = '',
		required = false,
		onchange
	}: Props = $props();

	// Local display string
	let rawInput = $state(untrack(() => (valueCents > 0 ? (valueCents / 100).toFixed(2) : '')));

	// Keep input synced if valueCents changes externally
	$effect(() => {
		const expectedStr = valueCents > 0 ? (valueCents / 100).toFixed(2) : '';
		const currentParsed = untrack(() => parseDecimalStringToCents(rawInput));
		if (currentParsed !== valueCents) {
			rawInput = expectedStr;
		}
	});

	let accessibleLabel = $derived(`Amount in South African Rand: ${formatZAR(valueCents)}`);

	function handleInput(e: Event) {
		const target = e.target as HTMLInputElement;
		rawInput = target.value;
		const cents = parseDecimalStringToCents(target.value);
		valueCents = cents;
		onchange?.(cents);
	}

	function handleBlur() {
		// Format to clean 2-decimal representation on blur if non-zero
		if (valueCents > 0) {
			rawInput = (valueCents / 100).toFixed(2);
		} else {
			rawInput = '';
		}
	}

	function handleClear() {
		valueCents = 0;
		rawInput = '';
		onchange?.(0);
	}
</script>

<div class="w-full">
	{#if label}
		<label for={id} class="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
			{label}
			{#if required}<span class="text-rose-500">*</span>{/if}
		</label>
	{/if}

	<div class="relative flex items-center">
		<!-- Currency Affix Prefix: R (Left 14px) -->
		<span
			class="pointer-events-none absolute left-3.5 flex items-center text-lg font-bold text-slate-600 select-none dark:text-slate-400"
			aria-hidden="true"
		>
			R
		</span>

		<!-- Numeric / Decimal Input (52px height, 20px font, tabular numerals) -->
		<input
			{id}
			{name}
			type="text"
			inputmode="decimal"
			pattern="[0-9]*[.,]?[0-9]*"
			autocomplete="off"
			{disabled}
			{required}
			aria-label={accessibleLabel}
			aria-invalid={hasError}
			aria-describedby={hasError && errorMessage ? `${id}-error` : `${id}-helper`}
			value={rawInput}
			oninput={handleInput}
			onblur={handleBlur}
			placeholder="0.00"
			class="h-[52px] w-full rounded-lg border-[1.5px] border-slate-300 bg-white pr-12 pl-11 font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums shadow-sm transition-all focus:border-navy-900 focus:ring-2 focus:ring-navy-900/20 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-emerald-500 dark:focus:ring-emerald-500/20 dark:disabled:bg-slate-800 {hasError
				? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
				: ''}"
		/>

		<!-- Hidden form input with integer cents for standard form submissions -->
		<input type="hidden" name="{name}_cents" value={valueCents} />

		<!-- Quick Clear Button (×) -->
		{#if valueCents > 0 && !disabled}
			<button
				type="button"
				onclick={handleClear}
				aria-label="Clear amount"
				class="absolute right-0.5 flex h-12 w-12 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
			>
				<X class="h-4 w-4" aria-hidden="true" />
			</button>
		{/if}
	</div>

	{#if hasError && errorMessage}
		<p
			id="{id}-error"
			class="mt-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400"
			role="alert"
		>
			{errorMessage}
		</p>
	{:else}
		<p id="{id}-helper" class="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
			{helperText || `Current value: ${formatZAR(valueCents)}`}
		</p>
	{/if}
</div>
