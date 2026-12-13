<script lang="ts">
	import { enhance } from '$app/forms';
	import { AlertCircle, Check, Copy, KeyRound } from '@lucide/svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';

	let { data, form } = $props();

	let loading = $state(false);
	let copiedSecret = $state(false);
	let copiedBackup = $state(false);

	let setupData = $state<{
		totpSvg: string;
		manualSecret: string;
		backupCodes: string[];
	} | null>(null);

	const activeSetupData = $derived(
		setupData ??
			(form && 'totpSvg' in form && typeof form.totpSvg === 'string'
				? {
						totpSvg: form.totpSvg,
						manualSecret: typeof form.manualSecret === 'string' ? form.manualSecret : '',
						backupCodes: Array.isArray(form.backupCodes) ? (form.backupCodes as string[]) : []
					}
				: null)
	);

	async function copyText(text: string, type: 'secret' | 'backup') {
		try {
			await navigator.clipboard.writeText(text);
			if (type === 'secret') {
				copiedSecret = true;
				setTimeout(() => (copiedSecret = false), 2000);
			} else {
				copiedBackup = true;
				setTimeout(() => (copiedBackup = false), 2000);
			}
		} catch {
			// Clipboard API unavailable
		}
	}
</script>

<svelte:head>
	<title>Set Up Two-Factor Authentication — Brickwork</title>
</svelte:head>

<div>
	<h2 class="mb-2 text-center text-xl font-bold text-slate-900 dark:text-slate-100">
		Mandatory 2FA Setup
	</h2>
	<p class="mb-6 text-center text-sm text-slate-600 dark:text-slate-400">
		Brickwork requires authenticator-app 2FA for <span class="font-semibold">{data.email}</span> before
		accessing your budgets and receipts.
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

	{#if !activeSetupData}
		<form
			method="POST"
			action="?/enable"
			use:enhance={() => {
				loading = true;
				return async ({ result, update }) => {
					loading = false;
					if (
						result.type === 'success' &&
						result.data &&
						'totpSvg' in result.data &&
						typeof result.data.totpSvg === 'string'
					) {
						setupData = {
							totpSvg: result.data.totpSvg,
							manualSecret:
								typeof result.data.manualSecret === 'string' ? result.data.manualSecret : '',
							backupCodes: Array.isArray(result.data.backupCodes)
								? (result.data.backupCodes as string[])
								: []
						};
					}
					await update();
				};
			}}
			class="space-y-4"
		>
			<div>
				<label
					for="password"
					class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
				>
					Confirm your password to begin
				</label>
				<input
					id="password"
					name="password"
					type="password"
					autocomplete="current-password"
					required
					minlength="8"
					class="input-bordered input h-12 w-full border-slate-300 bg-white text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
					placeholder="••••••••"
				/>
			</div>

			<PrimaryActionButton type="submit" {loading}>
				{#if loading}
					Generating QR code...
				{:else}
					<KeyRound class="mr-2 inline h-4 w-4" />
					Generate Authenticator QR
				{/if}
			</PrimaryActionButton>
		</form>
	{:else}
		<div class="space-y-5">
			<div class="text-center">
				<p class="mb-3 text-sm font-medium text-slate-700 dark:text-slate-300">
					1. Scan this QR code with Google Authenticator, 1Password, or Bitwarden:
				</p>
				<div class="mx-auto inline-block rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
					<div class="h-44 w-44">
						<!-- eslint-disable-next-line svelte/no-at-html-tags -->
						{@html activeSetupData.totpSvg}
					</div>
				</div>
			</div>

			{#if activeSetupData.manualSecret}
				<div
					class="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
				>
					<div class="mb-1 flex items-center justify-between">
						<span class="text-xs font-semibold tracking-wide text-slate-500 uppercase">
							Manual setup key
						</span>
						<button
							type="button"
							onclick={() => copyText(activeSetupData?.manualSecret || '', 'secret')}
							class="btn min-h-12 btn-ghost px-3 text-xs font-semibold"
						>
							{#if copiedSecret}
								<Check class="mr-1 h-3.5 w-3.5 text-emerald-600" />
								Copied
							{:else}
								<Copy class="mr-1 h-3.5 w-3.5" />
								Copy key
							{/if}
						</button>
					</div>
					<code class="block font-mono text-xs break-all text-slate-800 dark:text-slate-200">
						{activeSetupData.manualSecret}
					</code>
				</div>
			{/if}

			{#if activeSetupData.backupCodes.length > 0}
				<div
					class="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/50 dark:bg-amber-950/30"
				>
					<div class="mb-2 flex items-center justify-between">
						<span class="text-xs font-bold text-amber-900 dark:text-amber-300">
							2. Save these backup codes safely
						</span>
						<button
							type="button"
							onclick={() => copyText(activeSetupData?.backupCodes.join('\n') || '', 'backup')}
							class="btn min-h-12 btn-ghost px-3 text-xs font-semibold text-amber-900 dark:text-amber-300"
						>
							{#if copiedBackup}
								<Check class="mr-1 h-3.5 w-3.5 text-emerald-600" />
								Copied
							{:else}
								<Copy class="mr-1 h-3.5 w-3.5" />
								Copy all
							{/if}
						</button>
					</div>
					<div
						class="grid grid-cols-2 gap-1.5 font-mono text-xs text-amber-950 dark:text-amber-200"
					>
						{#each activeSetupData.backupCodes as code (code)}
							<div class="rounded bg-white/80 px-2 py-1 text-center dark:bg-slate-900/60">
								{code}
							</div>
						{/each}
					</div>
				</div>
			{/if}

			<form
				method="POST"
				action="?/verify"
				use:enhance={() => {
					loading = true;
					return async ({ update }) => {
						loading = false;
						await update();
					};
				}}
				class="space-y-4"
			>
				<div>
					<label
						for="code"
						class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
					>
						3. Enter the 6-digit code to finish
					</label>
					<input
						id="code"
						name="code"
						type="text"
						inputmode="numeric"
						autocomplete="one-time-code"
						pattern={'[0-9]{6}'}
						maxlength="6"
						required
						class="input-bordered input h-12 w-full border-slate-300 bg-white text-center font-mono text-xl tracking-[0.4em] text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
						placeholder="000000"
					/>
				</div>

				<PrimaryActionButton type="submit" {loading}>
					{loading ? 'Verifying...' : 'Verify & Activate 2FA'}
				</PrimaryActionButton>
			</form>
		</div>
	{/if}

	<form action="/logout" method="POST" class="mt-6 text-center">
		<button
			type="submit"
			class="btn min-h-12 btn-ghost text-sm font-semibold text-slate-600 dark:text-slate-400"
		>
			Sign out and switch account
		</button>
	</form>
</div>
