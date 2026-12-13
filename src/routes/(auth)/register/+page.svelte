<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { AlertCircle } from '@lucide/svelte';
	import TurnstileWidget from '$lib/components/TurnstileWidget.svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';

	let { data, form } = $props();
	let loading = $state(false);
	let turnstileResetKey = $state(0);

	const selectedMonthStartDay = $derived(
		form && 'monthStartDay' in form && typeof form.monthStartDay === 'number'
			? form.monthStartDay
			: 25
	);
</script>

<svelte:head>
	<title>Create Account — Brickwork</title>
</svelte:head>

<div>
	<h2 class="mb-6 text-center text-xl font-bold text-slate-900 dark:text-slate-100">
		Create your Brickwork account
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
		<div>
			<label for="name" class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300">
				Full Name
			</label>
			<input
				id="name"
				name="name"
				type="text"
				autocomplete="name"
				required
				value={form && 'name' in form ? form.name : ''}
				class="input-bordered input h-12 w-full border-slate-300 bg-white text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
				placeholder="John Doe"
			/>
		</div>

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
				placeholder="john.doe@example.com"
			/>
		</div>

		<div>
			<label
				for="password"
				class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
			>
				Password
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
				for="monthStartDay"
				class="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-300"
			>
				Month Cycle Start Day
			</label>
			<div class="flex items-center space-x-3">
				<select
					id="monthStartDay"
					name="monthStartDay"
					class="select-bordered select h-12 w-full border-slate-300 bg-white font-mono text-base text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
				>
					<option value="1" selected={selectedMonthStartDay === 1}
						>Day 1 (1st of month — Calendar Month)</option
					>
					<option value="15" selected={selectedMonthStartDay === 15}
						>Day 15 (Mid-month cycle)</option
					>
					<option value="25" selected={selectedMonthStartDay === 25}
						>Day 25 (Standard South African Payday cycle)</option
					>
					{#each Array.from({ length: 28 }, (_, i) => i + 1) as day (day)}
						{#if day !== 1 && day !== 15 && day !== 25}
							<option value={day} selected={selectedMonthStartDay === day}
								>Day {day} of each month</option
							>
						{/if}
					{/each}
				</select>
			</div>
			<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
				Category spend targets will automatically reset on this day each month.
			</p>
		</div>

		<TurnstileWidget
			siteKey={data.turnstileSiteKey}
			action="register"
			resetKey={turnstileResetKey}
		/>

		<div class="pt-3">
			<PrimaryActionButton type="submit" {loading}>
				{loading ? 'Setting up account...' : 'Create Account'}
			</PrimaryActionButton>
		</div>
	</form>

	<div class="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
		Already have an account?
		<a
			href={resolve('/login')}
			class="inline-flex min-h-[48px] items-center font-bold text-emerald-700 hover:underline dark:text-emerald-400"
		>
			Sign in
		</a>
	</div>
</div>
