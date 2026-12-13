<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { AlertCircle } from '@lucide/svelte';
	import TurnstileWidget from '$lib/components/TurnstileWidget.svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';

	let { data, form } = $props();
	let loading = $state(false);
	let turnstileResetKey = $state(0);
</script>

<svelte:head>
	<title>Set New Password — Brickwork</title>
</svelte:head>

<div>
	<h2 class="mb-2 text-center text-xl font-bold text-slate-900 dark:text-slate-100">
		Set a new password
	</h2>
	<p class="mb-6 text-center text-sm text-slate-600 dark:text-slate-400">
		Please enter your new password below.
	</p>

	{#if !data.valid}
		<div
			class="mb-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
			role="alert"
		>
			<div class="mb-1 font-semibold">Invalid or Expired Link</div>
			<div>{data.error}</div>
			<div class="mt-4">
				<a
					href={resolve('/forgot-password')}
					class="btn min-h-[48px] bg-[#0B2240] text-white hover:bg-[#132f54]"
				>
					Request a new link
				</a>
			</div>
		</div>
	{:else}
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
					turnstileResetKey += 1;
					await update();
				};
			}}
			class="space-y-4"
		>
			<input type="hidden" name="token" value={data.token} />

			<div>
				<label
					for="password"
					class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
				>
					New password
				</label>
				<input
					id="password"
					name="password"
					type="password"
					autocomplete="new-password"
					required
					minlength="8"
					class="input-bordered input h-12 w-full border-slate-300 bg-white text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
					placeholder="At least 8 characters"
				/>
			</div>

			<div>
				<label
					for="confirmPassword"
					class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
				>
					Confirm new password
				</label>
				<input
					id="confirmPassword"
					name="confirmPassword"
					type="password"
					autocomplete="new-password"
					required
					minlength="8"
					class="input-bordered input h-12 w-full border-slate-300 bg-white text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
					placeholder="Repeat your password"
				/>
			</div>

			<TurnstileWidget
				siteKey={data.turnstileSiteKey}
				action="reset-password"
				resetKey={turnstileResetKey}
			/>

			<div class="pt-2">
				<PrimaryActionButton type="submit" {loading}>
					{loading ? 'Updating password...' : 'Reset Password'}
				</PrimaryActionButton>
			</div>
		</form>
	{/if}

	<div class="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
		<a
			href={resolve('/login')}
			class="inline-flex min-h-[48px] items-center font-bold text-emerald-700 hover:underline dark:text-emerald-400"
		>
			Back to sign in
		</a>
	</div>
</div>
