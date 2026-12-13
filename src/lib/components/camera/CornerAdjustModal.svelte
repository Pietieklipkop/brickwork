<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { Maximize2, RotateCcw, X } from '@lucide/svelte';
	import { isConvexQuad, orderQuadPoints, type Quad } from '$lib/domain/image-filters';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';

	interface Props {
		imageUrl: string;
		initialQuad: Quad;
		isApplying?: boolean;
		onapply: (quad: Quad) => void;
		oncancel: () => void;
	}

	let { imageUrl, initialQuad, isApplying = false, onapply, oncancel }: Props = $props();

	const CORNER_LABELS = ['Top-Left', 'Top-Right', 'Bottom-Right', 'Bottom-Left'] as const;
	const FULL_FRAME_QUAD: Quad = [
		{ x: 0.02, y: 0.02 },
		{ x: 0.98, y: 0.02 },
		{ x: 0.98, y: 0.98 },
		{ x: 0.02, y: 0.98 }
	];

	function cloneQuad(q: Quad): Quad {
		return [
			{ x: q[0].x, y: q[0].y },
			{ x: q[1].x, y: q[1].y },
			{ x: q[2].x, y: q[2].y },
			{ x: q[3].x, y: q[3].y }
		];
	}

	let quad = $state(untrack(() => cloneQuad(initialQuad)));
	let activeHandleIdx = $state<number | null>(null);
	let dialogRef = $state<HTMLDivElement | null>(null);
	let closeBtnRef = $state<HTMLButtonElement | null>(null);
	let stageEl = $state<HTMLDivElement | null>(null);
	let imgEl = $state<HTMLImageElement | null>(null);
	let imgBox = $state({ left: 0, top: 0, width: 0, height: 0 });
	let previouslyFocused: HTMLElement | null = null;

	const isValidConvex = $derived(isConvexQuad(quad));

	function measureImageBox() {
		if (!stageEl || !imgEl) return;
		const sw = imgEl.clientWidth;
		const sh = imgEl.clientHeight;
		const nw = imgEl.naturalWidth || sw;
		const nh = imgEl.naturalHeight || sh;
		if (sw <= 0 || sh <= 0 || nw <= 0 || nh <= 0) return;

		const scale = Math.min(sw / nw, sh / nh);
		const width = nw * scale;
		const height = nh * scale;
		const left = imgEl.offsetLeft + (sw - width) / 2;
		const top = imgEl.offsetTop + (sh - height) / 2;
		imgBox = { left, top, width, height };
	}

	onMount(() => {
		previouslyFocused = document.activeElement as HTMLElement | null;
		closeBtnRef?.focus();
		measureImageBox();
		const observer =
			typeof ResizeObserver !== 'undefined' && stageEl
				? new ResizeObserver(() => measureImageBox())
				: null;
		if (observer && stageEl) {
			observer.observe(stageEl);
		}
		return () => observer?.disconnect();
	});

	onDestroy(() => {
		previouslyFocused?.focus?.();
	});

	function clamp01(v: number): number {
		return Math.min(1, Math.max(0, v));
	}

	function toStagePoint(p: { x: number; y: number }): { x: number; y: number } {
		return {
			x: imgBox.left + p.x * imgBox.width,
			y: imgBox.top + p.y * imgBox.height
		};
	}

	let stageCorners = $derived(quad.map(toStagePoint));
	let polygonPoints = $derived(
		imgBox.width > 0 ? stageCorners.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : ''
	);

	function updateCornerFromPointer(clientX: number, clientY: number, idx: number) {
		if (!stageEl || imgBox.width <= 0 || imgBox.height <= 0) return;
		const rect = stageEl.getBoundingClientRect();
		const nx = clamp01((clientX - rect.left - imgBox.left) / imgBox.width);
		const ny = clamp01((clientY - rect.top - imgBox.top) / imgBox.height);
		const next = cloneQuad(quad);
		next[idx] = { x: nx, y: ny };
		quad = next;
	}

	function handlePointerDown(e: PointerEvent, idx: number) {
		if (isApplying) return;
		e.preventDefault();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		activeHandleIdx = idx;
		updateCornerFromPointer(e.clientX, e.clientY, idx);
	}

	function handlePointerMove(e: PointerEvent, idx: number) {
		if (activeHandleIdx !== idx || isApplying) return;
		updateCornerFromPointer(e.clientX, e.clientY, idx);
	}

	function handlePointerUp(e: PointerEvent, idx: number) {
		if (activeHandleIdx !== idx) return;
		try {
			(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
		} catch {
			// Ignore if pointer capture already released
		}
		activeHandleIdx = null;
	}

	function handleHandleKeydown(e: KeyboardEvent, idx: number) {
		if (isApplying) return;
		const step = e.shiftKey ? 0.005 : 0.02;
		let dx = 0;
		let dy = 0;
		if (e.key === 'ArrowLeft') dx = -step;
		else if (e.key === 'ArrowRight') dx = step;
		else if (e.key === 'ArrowUp') dy = -step;
		else if (e.key === 'ArrowDown') dy = step;
		else return;

		e.preventDefault();
		const next = cloneQuad(quad);
		next[idx] = {
			x: clamp01(next[idx].x + dx),
			y: clamp01(next[idx].y + dy)
		};
		quad = next;
	}

	function getFocusableElements(): HTMLElement[] {
		if (!dialogRef) return [];
		return Array.from(
			dialogRef.querySelectorAll<HTMLElement>(
				'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
			)
		);
	}

	function handleDialogKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && !isApplying) {
			e.preventDefault();
			e.stopPropagation();
			oncancel();
			return;
		}
		if (e.key === 'Tab') {
			const focusables = getFocusableElements();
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

	function handleApply() {
		if (!isValidConvex || isApplying) return;
		const ordered = orderQuadPoints(cloneQuad(quad));
		if (isConvexQuad(ordered)) {
			onapply(ordered);
		}
	}
</script>

<div
	bind:this={dialogRef}
	role="dialog"
	aria-modal="true"
	aria-labelledby="corner-adjust-title"
	tabindex="-1"
	onkeydown={handleDialogKeydown}
	class="fixed inset-0 z-50 flex flex-col bg-navy-950/95 text-white backdrop-blur-xs"
>
	<!-- Header -->
	<div class="flex items-center justify-between border-b border-slate-800 bg-navy-900/95 px-4 py-3">
		<div>
			<h2 id="corner-adjust-title" class="text-base font-bold text-white">
				Adjust Receipt Corners
			</h2>
			<p class="text-xs text-slate-300">
				Drag the 4 corner handles (or use Arrow keys) to frame the slip
			</p>
		</div>
		<button
			bind:this={closeBtnRef}
			type="button"
			onclick={oncancel}
			disabled={isApplying}
			class="flex min-h-12 min-w-12 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-navy-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success"
			aria-label="Close corner adjustment"
		>
			<X class="h-5 w-5" aria-hidden="true" />
		</button>
	</div>

	<!-- Interactive Image + Quad Stage -->
	<div bind:this={stageEl} class="relative min-h-0 flex-1 overflow-hidden p-4 select-none">
		<img
			bind:this={imgEl}
			src={imageUrl}
			alt="Raw captured receipt for corner adjustment"
			onload={measureImageBox}
			class="h-full w-full object-contain"
			draggable="false"
		/>

		{#if imgBox.width > 0 && imgBox.height > 0}
			<svg class="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
				<polygon
					points={polygonPoints}
					class={isValidConvex
						? 'fill-success/15 stroke-success stroke-2'
						: 'fill-error/20 stroke-error stroke-2'}
					stroke-linejoin="round"
				/>
			</svg>

			{#each stageCorners as pt, idx (CORNER_LABELS[idx])}
				<button
					type="button"
					onpointerdown={(e) => handlePointerDown(e, idx)}
					onpointermove={(e) => handlePointerMove(e, idx)}
					onpointerup={(e) => handlePointerUp(e, idx)}
					onpointercancel={(e) => handlePointerUp(e, idx)}
					onkeydown={(e) => handleHandleKeydown(e, idx)}
					disabled={isApplying}
					style="left: {pt.x}px; top: {pt.y}px;"
					class="absolute flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success active:cursor-grabbing"
					aria-label="{CORNER_LABELS[idx]} corner handle"
				>
					<span
						class="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white shadow-lg {isValidConvex
							? 'bg-success'
							: 'bg-error'}"
					></span>
				</button>
			{/each}
		{/if}
	</div>

	<!-- Validation & Controls Footer -->
	<div class="space-y-3 border-t border-slate-800 bg-navy-900/95 px-4 py-3">
		{#if !isValidConvex}
			<div
				role="alert"
				class="rounded-lg border border-error/50 bg-error/20 px-3 py-2 text-xs font-medium text-white"
			>
				Corners cannot cross or overlap. Drag the handles into a convex rectangle.
			</div>
		{/if}

		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-2">
				<button
					type="button"
					onclick={() => (quad = cloneQuad(initialQuad))}
					disabled={isApplying}
					class="inline-flex min-h-12 items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-800 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success"
				>
					<RotateCcw class="h-4 w-4" aria-hidden="true" />
					<span>Reset</span>
				</button>
				<button
					type="button"
					onclick={() => (quad = cloneQuad(FULL_FRAME_QUAD))}
					disabled={isApplying}
					class="inline-flex min-h-12 items-center gap-1.5 rounded-lg border border-slate-700 bg-navy-800 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success"
				>
					<Maximize2 class="h-4 w-4" aria-hidden="true" />
					<span>Full Frame</span>
				</button>
			</div>

			<div class="flex items-center gap-2">
				<button
					type="button"
					onclick={oncancel}
					disabled={isApplying}
					class="inline-flex min-h-12 items-center rounded-lg border border-slate-700 bg-navy-800 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success"
				>
					Cancel
				</button>
				<PrimaryActionButton
					type="button"
					variant="emerald"
					loading={isApplying}
					disabled={!isValidConvex || isApplying}
					fullWidth={false}
					onclick={handleApply}
				>
					Apply Crop & Re-Scan
				</PrimaryActionButton>
			</div>
		</div>
	</div>
</div>
