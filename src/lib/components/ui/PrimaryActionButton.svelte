<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Loader2 } from '@lucide/svelte';

	interface Props {
		type?: 'button' | 'submit' | 'reset';
		variant?: 'primary' | 'danger' | 'secondary' | 'emerald';
		disabled?: boolean;
		loading?: boolean;
		fullWidth?: boolean;
		class?: string;
		ariaLabel?: string;
		onclick?: (event: MouseEvent) => void;
		children?: Snippet;
		leadingIcon?: Snippet;
		trailingIcon?: Snippet;
	}

	let {
		type = 'button',
		variant = 'primary',
		disabled = false,
		loading = false,
		fullWidth = true,
		class: className = '',
		ariaLabel,
		onclick,
		children,
		leadingIcon,
		trailingIcon
	}: Props = $props();

	let variantClasses = $derived.by(() => {
		switch (variant) {
			case 'emerald':
				return 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white focus-visible:outline-emerald-600';
			case 'danger':
				return 'bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white focus-visible:outline-rose-600';
			case 'secondary':
				return 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-slate-500';
			case 'primary':
			default:
				return 'bg-navy-900 hover:bg-navy-800 active:bg-navy-950 text-white focus-visible:outline-navy-900';
		}
	});
</script>

<button
	{type}
	disabled={disabled || loading}
	aria-label={ariaLabel}
	aria-busy={loading}
	{onclick}
	class="inline-flex min-h-12 items-center justify-center rounded-lg border border-transparent px-6 text-base font-semibold tracking-wide shadow-sm transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none disabled:active:scale-100 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 {fullWidth
		? 'w-full sm:w-auto sm:min-w-36'
		: ''} {variantClasses} {className}"
>
	{#if loading}
		<Loader2 class="mr-2 -ml-1 h-5 w-5 animate-spin text-current" aria-hidden="true" />
		<span>Processing...</span>
	{:else}
		{#if leadingIcon}
			<span class="mr-2 inline-flex shrink-0 items-center">
				{@render leadingIcon()}
			</span>
		{/if}

		{#if children}
			{@render children()}
		{/if}

		{#if trailingIcon}
			<span class="ml-2 inline-flex shrink-0 items-center">
				{@render trailingIcon()}
			</span>
		{/if}
	{/if}
</button>
