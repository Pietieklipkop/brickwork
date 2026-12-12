<script lang="ts">
	import { Camera, Image as ImageIcon, Loader2 } from '@lucide/svelte';
	import type { Quad } from '$lib/domain/image-filters';

	interface Props {
		mode: 'active' | 'starting' | 'unavailable';
		isProcessing: boolean;
		detectedQuad: Quad | null;
		cameraError: string;
		onUploadClick: () => void;
		onSnapClick: () => void;
		onRetryCamera: () => void;
	}

	let {
		mode,
		isProcessing,
		detectedQuad,
		cameraError,
		onUploadClick,
		onSnapClick,
		onRetryCamera
	}: Props = $props();
</script>

{#if mode === 'active'}
	<div class="absolute right-0 bottom-6 left-0 z-20 flex items-center justify-around gap-4 px-8">
		<button
			type="button"
			onclick={onUploadClick}
			disabled={isProcessing}
			class="flex min-h-12 min-w-12 items-center justify-center rounded-full bg-slate-800/80 p-3 text-white backdrop-blur-sm transition-all hover:bg-slate-700/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
			aria-label="Upload photo from gallery"
		>
			<ImageIcon class="h-6 w-6" aria-hidden="true" />
		</button>

		<button
			type="button"
			onclick={onSnapClick}
			disabled={isProcessing}
			class="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white p-1.5 shadow-2xl transition-transform focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400 active:scale-95"
			aria-label="Snap receipt photo"
		>
			<div
				class="h-full w-full rounded-full {detectedQuad
					? 'bg-emerald-400 hover:bg-emerald-300'
					: 'bg-white hover:bg-emerald-400'} flex items-center justify-center transition-colors active:bg-emerald-500"
			>
				{#if isProcessing}
					<Loader2 class="h-7 w-7 animate-spin text-navy-900" aria-hidden="true" />
				{/if}
			</div>
		</button>

		<div class="w-12" aria-hidden="true"></div>
	</div>
{:else if mode === 'starting'}
	<div class="z-10 flex max-w-sm flex-col items-center p-8 text-center text-white">
		<Loader2 class="mb-4 h-10 w-10 animate-spin text-emerald-400" aria-hidden="true" />
		<h3 class="mb-1 text-base font-bold">Starting Camera...</h3>
		<p class="text-xs text-slate-300">Please grant camera permissions if prompted</p>
	</div>
{:else}
	<div class="z-10 flex max-w-sm flex-col items-center p-8 text-center text-white">
		<div
			class="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-800 text-slate-300"
		>
			<Camera class="h-8 w-8" aria-hidden="true" />
		</div>

		<h3 class="mb-2 text-lg font-bold">Camera Unavailable</h3>
		<p class="mb-6 text-sm text-slate-300">
			{cameraError || 'Use your device camera or select a receipt photo to scan.'}
		</p>

		<div class="flex w-full flex-col gap-3">
			<button
				type="button"
				onclick={onRetryCamera}
				class="btn min-h-12 w-full border border-slate-700 bg-slate-800 px-6 font-semibold text-white shadow-md hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
			>
				Retry Camera
			</button>
			<button
				type="button"
				onclick={onUploadClick}
				disabled={isProcessing}
				class="btn min-h-12 w-full border-none bg-emerald-600 px-6 font-bold text-white shadow-lg hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
			>
				{#if isProcessing}
					<Loader2 class="h-4 w-4 animate-spin" aria-hidden="true" />
					<span>Scanning receipt...</span>
				{:else}
					<span>Choose Photo / File</span>
				{/if}
			</button>
		</div>
	</div>
{/if}
