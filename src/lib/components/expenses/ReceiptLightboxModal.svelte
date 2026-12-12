<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { AlertCircle, X } from '@lucide/svelte';
	import type { ExpenseListItem } from './types';

	interface Props {
		expense: ExpenseListItem;
		mode: 'original' | 'ocr';
		onModeChange: (nextMode: 'original' | 'ocr') => void;
		onClose: () => void;
	}

	let { expense, mode, onModeChange, onClose }: Props = $props();

	let dialogRef = $state<HTMLDivElement | null>(null);
	let closeBtnRef = $state<HTMLButtonElement | null>(null);
	let imageError = $state(false);
	let previouslyFocused: HTMLElement | null = null;

	let activeKey = $derived(
		mode === 'ocr' && expense.ocrImageKey
			? expense.ocrImageKey
			: expense.receiptImageKey || expense.ocrImageKey
	);

	$effect(() => {
		if (activeKey) {
			imageError = false;
		}
	});

	onMount(() => {
		previouslyFocused = document.activeElement as HTMLElement | null;
		closeBtnRef?.focus();
	});

	onDestroy(() => {
		previouslyFocused?.focus?.();
	});

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
			return;
		}
		if (e.key === 'Tab' && dialogRef) {
			const focusables = Array.from(
				dialogRef.querySelectorAll<HTMLElement>(
					'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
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
</script>

<svelte:window onkeydown={handleKeydown} />

<div
	bind:this={dialogRef}
	role="dialog"
	aria-modal="true"
	aria-label="Receipt preview for {expense.vendorName}"
	class="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md"
>
	<div class="flex max-h-[90vh] w-full max-w-xl flex-col items-center gap-3">
		<div class="flex w-full items-center justify-between gap-2">
			<div class="flex items-center gap-2">
				{#if expense.receiptImageKey && expense.ocrImageKey}
					<button
						type="button"
						aria-pressed={mode === 'original'}
						onclick={() => onModeChange('original')}
						class="min-h-12 rounded-lg px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 {mode ===
						'original'
							? 'bg-emerald-500 text-slate-950'
							: 'bg-slate-800 text-slate-200 hover:bg-slate-700'}"
					>
						Original
					</button>
					<button
						type="button"
						aria-pressed={mode === 'ocr'}
						onclick={() => onModeChange('ocr')}
						class="min-h-12 rounded-lg px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 {mode ===
						'ocr'
							? 'bg-emerald-500 text-slate-950'
							: 'bg-slate-800 text-slate-200 hover:bg-slate-700'}"
					>
						Enhanced OCR
					</button>
				{/if}
			</div>

			<button
				bind:this={closeBtnRef}
				type="button"
				onclick={onClose}
				aria-label="Close receipt preview"
				class="flex min-h-12 min-w-12 items-center justify-center rounded-full bg-slate-800 text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
			>
				<X class="h-6 w-6" aria-hidden="true" />
			</button>
		</div>

		{#if activeKey}
			{#if imageError}
				<div
					role="alert"
					class="flex flex-col items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 p-8 text-center text-slate-200"
				>
					<AlertCircle class="h-8 w-8 text-rose-400" aria-hidden="true" />
					<p class="text-sm font-semibold">Unable to load receipt image</p>
					<p class="text-xs text-slate-400">
						The receipt may have been deleted or your session needs refreshing.
					</p>
				</div>
			{:else}
				<img
					src={`/api/receipts/${activeKey}`}
					alt="Receipt for {expense.vendorName}"
					onerror={() => (imageError = true)}
					class="max-h-[75vh] max-w-full rounded-xl border border-slate-700 object-contain shadow-2xl"
				/>
			{/if}
		{/if}
	</div>
</div>
