<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { AlertCircle } from '@lucide/svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';

	let { data, form } = $props();

	let loading = $state(false);
	let methodOverride = $state<'totp' | 'backup' | null>(null);
	const method = $derived(
		methodOverride ?? (form && 'method' in form && form.method === 'backup' ? 'backup' : 'totp')
	);
</script>

<svelte:head>
	<title>Verify Two-Factor Code — Brickwork</title>
</svelte:head>

<div>
	<h2 class="mb-2 text-center text-xl font-bold text-slate-900 dark:text-slate-100">
		Two-Factor Verification
	</h2>
	<p class="mb-6 text-center text-sm text-slate-600 dark:text-slate-400">
		{#if method === 'totp'}
			Enter the 6-digit code from your authenticator app.
		{:else}
			Enter one of your single-use backup codes.
		{/if}
	</p>

	{#if form?.error}
		<div
			class="mb-5 flex items-start space-x-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
			role="alert"
		>
			<AlertCircle class="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
			<span>{form.error}</span>
		</div>
	{/if}

	<form
		method="POST"
		use:enhance={() => {
			loading = true;
			return async ({ update }) => {
				loading = false;
				await update();
			};
		}}
		class="space-y-4"
	>
		<input type="hidden" name="redirectTo" value={data.redirectTo} />
		<input type="hidden" name="method" value={method} />

		<div>
			<label for="code" class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
				{method === 'totp' ? '6-Digit Authenticator Code' : 'Backup Code'}
			</label>
			<input
				id="code"
				name="code"
				type="text"
				inputmode={method === 'totp' ? 'numeric' : 'text'}
				autocomplete="one-time-code"
				required
				class="input-bordered input h-12 w-full border-slate-300 bg-white text-center font-mono text-xl tracking-[0.25em] text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
				placeholder={method === 'totp' ? '000000' : 'XXXX-XXXX'}
			/>
		</div>

		<label
			class="flex min-h-[48px] cursor-pointer items-center gap-3 text-sm text-slate-700 dark:text-slate-300"
		>
			<input type="checkbox" name="trustDevice" class="checkbox checkbox-sm" />
			<span>Trust this device for 30 days</span>
		</label>

		<PrimaryActionButton type="submit" {loading}>
			{loading ? 'Verifying...' : 'Verify & Sign In'}
		</PrimaryActionButton>
	</form>

	<div class="mt-4 flex flex-col items-center gap-2 text-sm">
		<button
			type="button"
			onclick={() => (methodOverride = method === 'totp' ? 'backup' : 'totp')}
			class="btn min-h-[48px] btn-ghost text-sm font-semibold text-emerald-700 dark:text-emerald-400"
		>
			{method === 'totp' ? 'Use a backup code instead' : 'Use authenticator app instead'}
		</button>
		<a
			href={resolve('/login')}
			class="inline-flex min-h-[48px] items-center text-xs text-slate-500 hover:underline dark:text-slate-400"
		>
			Back to sign in
		</a>
	</div>
</div>
