<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { AlertCircle, CheckCircle2 } from '@lucide/svelte';
	import TurnstileWidget from '$lib/components/TurnstileWidget.svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';

	let { data, form } = $props();

	let loading = $state(false);
	let turnstileResetKey = $state(0);

	const resetSuccess = $derived(page.url.searchParams.get('reset') === 'success');
</script>

<svelte:head>
	<title>Sign In — Brickwork</title>
</svelte:head>

<div>
	<h2 class="mb-6 text-center text-xl font-bold text-slate-900 dark:text-slate-100">
		Sign in to your account
	</h2>

	{#if form?.error}
		<div
			class="mb-5 flex items-start space-x-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
			role="alert"
		>
			<AlertCircle class="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
			<span>{form.error}</span>
		</div>
	{/if}

	{#if resetSuccess}
		<div
			class="mb-5 flex items-start space-x-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
			role="alert"
		>
			<CheckCircle2 class="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
			<span>Your password has been reset successfully. Please log in.</span>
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
		<input type="hidden" name="redirectTo" value={data.redirectTo} />

		<div>
			<label
				for="email"
				class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
			>
				Email address
			</label>
			<input
				id="email"
				name="email"
				type="email"
				autocomplete="email"
				required
				value={form && 'email' in form ? form.email : ''}
				class="input-bordered input h-12 w-full border-slate-300 bg-white text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
				placeholder="name@company.co.za"
			/>
		</div>

		<div>
			<div class="mb-1 flex items-center justify-between">
				<label
					for="password"
					class="block text-sm font-semibold text-slate-700 dark:text-slate-300"
				>
					Password
				</label>
				<a
					href={resolve('/forgot-password')}
					class="inline-flex min-h-[48px] items-center text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
				>
					Forgot password?
				</a>
			</div>
			<input
				id="password"
				name="password"
				type="password"
				autocomplete="current-password"
				required
				class="input-bordered input h-12 w-full border-slate-300 bg-white text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
				placeholder="••••••••"
			/>
		</div>

		<TurnstileWidget siteKey={data.turnstileSiteKey} action="login" resetKey={turnstileResetKey} />

		<div class="pt-2">
			<PrimaryActionButton type="submit" {loading}>
				{loading ? 'Signing in...' : 'Sign in'}
			</PrimaryActionButton>
		</div>
	</form>

	<div class="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
		Don't have an account?
		<a
			href={resolve('/register')}
			class="inline-flex min-h-[48px] items-center font-bold text-emerald-700 hover:underline dark:text-emerald-400"
		>
			Create an account
		</a>
	</div>
</div>
