<script lang="ts">
	import { Flashlight, Zap } from '@lucide/svelte';
	import type { Point, Quad } from '$lib/domain/image-filters';

	interface Props {
		slipAspect: 'standard' | 'long';
		autoSnapEnabled: boolean;
		hasTorch: boolean;
		isTorchOn: boolean;
		detectedQuad: Quad | null;
		stableProgress: number;
		polygonPoints: string;
		cornerPoints: Point[];
		reticleEl: HTMLElement | null;
		onAspectChange: (aspect: 'standard' | 'long') => void;
		onToggleAutoSnap: () => void;
		onToggleTorch: () => void;
	}

	let {
		slipAspect,
		autoSnapEnabled,
		hasTorch,
		isTorchOn,
		detectedQuad,
		stableProgress,
		polygonPoints,
		cornerPoints,
		reticleEl = $bindable(null),
		onAspectChange,
		onToggleAutoSnap,
		onToggleTorch
	}: Props = $props();
</script>

<!-- Top Controls Bar: Aspect Ratio, Auto-Snap & Torch -->
<div
	class="pointer-events-auto absolute top-4 right-0 left-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-5"
>
	<!-- Aspect Ratio Pill -->
	<div
		class="flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/80 p-1 text-xs font-bold shadow-lg backdrop-blur-md"
	>
		<button
			type="button"
			aria-pressed={slipAspect === 'standard'}
			onclick={() => onAspectChange('standard')}
			class="min-h-12 rounded-full px-3 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 {slipAspect ===
			'standard'
				? 'bg-emerald-500 text-slate-950 shadow-xs'
				: 'text-slate-200 hover:text-white'}"
		>
			Standard 3:4
		</button>
		<button
			type="button"
			aria-pressed={slipAspect === 'long'}
			onclick={() => onAspectChange('long')}
			class="min-h-12 rounded-full px-3 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 {slipAspect ===
			'long'
				? 'bg-emerald-500 text-slate-950 shadow-xs'
				: 'text-slate-200 hover:text-white'}"
		>
			Long Slip
		</button>
	</div>

	<!-- Right Controls: Auto-Snap & Torch -->
	<div class="flex items-center gap-2">
		<button
			type="button"
			aria-pressed={autoSnapEnabled}
			onclick={onToggleAutoSnap}
			class="flex min-h-12 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 {autoSnapEnabled
				? 'border-emerald-400 bg-emerald-500 text-slate-950 ring-2 ring-emerald-500/20'
				: 'border-slate-700/60 bg-slate-900/80 text-slate-200 hover:text-white'}"
			title={autoSnapEnabled
				? 'Auto-capture enabled (snaps when steady)'
				: 'Auto-capture off (tap shutter to snap)'}
			aria-label={autoSnapEnabled ? 'Disable auto-capture' : 'Enable auto-capture'}
		>
			<Zap class="h-4 w-4" aria-hidden="true" />
			<span class="hidden sm:inline">{autoSnapEnabled ? 'Auto-Snap ON' : 'Auto-Snap OFF'}</span>
			<span class="sm:hidden">{autoSnapEnabled ? 'Auto' : 'Manual'}</span>
		</button>

		{#if hasTorch}
			<button
				type="button"
				aria-pressed={isTorchOn}
				onclick={onToggleTorch}
				class="flex min-h-12 min-w-12 items-center justify-center rounded-full border p-2.5 shadow-lg backdrop-blur-md transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 {isTorchOn
					? 'border-amber-300 bg-amber-400 text-slate-950 ring-4 ring-amber-400/30'
					: 'border-slate-700/60 bg-slate-900/80 text-white hover:bg-slate-800'}"
				aria-label={isTorchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
				title={isTorchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
			>
				<Flashlight class="h-5 w-5" aria-hidden="true" />
			</button>
		{/if}
	</div>
</div>

<!-- Status Badge: Document Locked OR Active Radar Scan -->
{#if detectedQuad}
	<div
		class="pointer-events-none absolute top-20 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-500/70 bg-slate-950/85 px-3 py-1 text-xs font-bold text-emerald-300 shadow-xl backdrop-blur-md transition-all"
	>
		<span class="relative flex h-2 w-2" aria-hidden="true">
			<span
				class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"
			></span>
			<span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
		</span>
		<span>Document Locked</span>
		{#if autoSnapEnabled && stableProgress > 0}
			<div
				class="h-1.5 w-12 overflow-hidden rounded-full border border-emerald-600/40 bg-slate-800"
			>
				<div
					class="h-full bg-emerald-400 transition-all duration-75"
					style="width: {stableProgress * 100}%"
				></div>
			</div>
		{/if}
	</div>
{:else}
	<div
		class="pointer-events-none absolute top-20 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-700/80 bg-slate-950/75 px-3 py-1 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-md"
	>
		<span class="relative flex h-2 w-2" aria-hidden="true">
			<span
				class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/50 opacity-75"
			></span>
			<span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-400"></span>
		</span>
		<span>Scanning for receipt...</span>
	</div>
{/if}

<!-- Real-Time Document Detection SVG Boundary Overlay -->
{#if detectedQuad && polygonPoints}
	<svg class="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden="true">
		<polygon
			points={polygonPoints}
			class="fill-emerald-400/15 stroke-emerald-400 stroke-2 transition-all duration-75"
			stroke-linejoin="round"
		/>
		{#each cornerPoints as pt, idx (idx)}
			<circle cx={pt.x} cy={pt.y} r="5" class="fill-emerald-400 stroke-white stroke-2 shadow-lg" />
		{/each}
	</svg>
{/if}

<!-- Visual Document Alignment Reticle & Shading -->
<div class="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
	<div
		bind:this={reticleEl}
		class="relative w-full border-2 border-dashed transition-all duration-300 {detectedQuad
			? 'border-emerald-400/30'
			: 'border-emerald-400/80'} rounded-2xl bg-black/25 shadow-lg {slipAspect === 'standard'
			? 'aspect-[3/4] max-w-sm'
			: 'aspect-[1/2.2] max-w-64'}"
	>
		{#if !detectedQuad}
			<div
				class="animate-scan-beam pointer-events-none absolute inset-x-2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-sm shadow-emerald-400/60"
			></div>

			<div
				class="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/90 px-3 py-0.5 text-xs font-semibold whitespace-nowrap text-emerald-400 backdrop-blur-sm"
			>
				{slipAspect === 'long' ? 'Align Long Slip Within Frame' : 'Align Slip Within Frame'}
			</div>
		{/if}

		<!-- Reticle Corner Accents -->
		<span
			class="absolute -top-0.5 -left-0.5 h-6 w-6 rounded-tl-xl border-t-4 border-l-4 border-emerald-400 {detectedQuad
				? 'opacity-40'
				: 'opacity-100'}"
		></span>
		<span
			class="absolute -top-0.5 -right-0.5 h-6 w-6 rounded-tr-xl border-t-4 border-r-4 border-emerald-400 {detectedQuad
				? 'opacity-40'
				: 'opacity-100'}"
		></span>
		<span
			class="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-xl border-b-4 border-l-4 border-emerald-400 {detectedQuad
				? 'opacity-40'
				: 'opacity-100'}"
		></span>
		<span
			class="absolute -right-0.5 -bottom-0.5 h-6 w-6 rounded-br-xl border-r-4 border-b-4 border-emerald-400 {detectedQuad
				? 'opacity-40'
				: 'opacity-100'}"
		></span>
	</div>
</div>
