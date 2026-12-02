<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	let loading = $state(false);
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
				<a href="/forgot-password" class="btn bg-[#0B2240] text-white btn-sm hover:bg-[#132f54]">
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
				<svg
					class="mt-0.5 h-5 w-5 shrink-0 text-rose-500"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
				>
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						stroke-width="2"
						d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
					/>
				</svg>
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

			<div class="pt-2">
				<button
					type="submit"
					disabled={loading}
					class="btn flex h-12 w-full items-center justify-center space-x-2 border-none bg-[#0B2240] text-base font-bold text-white shadow-md transition-all hover:bg-[#132f54]"
				>
					{#if loading}
						<span class="loading loading-sm loading-spinner"></span>
						<span>Updating password...</span>
					{:else}
						<span>Reset Password</span>
					{/if}
				</button>
			</div>
		</form>
	{/if}

	<div class="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
		<a href="/login" class="font-bold text-emerald-700 hover:underline dark:text-emerald-400">
			Back to sign in
		</a>
	</div>
</div>
