<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import TopBar from '$lib/components/navigation/TopBar.svelte';
	import BottomTabBar from '$lib/components/navigation/BottomTabBar.svelte';

	let { data, children } = $props();

	let switchError = $state<string | null>(null);
	let switchController: AbortController | null = null;
	let switchRequestId = 0;

	async function handleCompanySelect(companyId: string) {
		if (companyId === data.activeCompany.id) {
			switchError = null;
			return;
		}

		switchController?.abort();
		const controller = new AbortController();
		switchController = controller;
		const requestId = ++switchRequestId;
		switchError = null;

		try {
			const res = await fetch('/api/active-company', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ companyId }),
				signal: controller.signal
			});

			if (requestId !== switchRequestId) return;

			if (!res.ok) {
				switchError = 'Could not switch profile. Please try again.';
				await invalidateAll();
				return;
			}

			await invalidateAll();
		} catch (err) {
			if (err instanceof DOMException && err.name === 'AbortError') return;
			if (requestId !== switchRequestId) return;
			switchError = 'Network error while switching profile. Please check your connection.';
		} finally {
			if (switchController === controller) {
				switchController = null;
			}
		}
	}
</script>

<div
	class="flex min-h-screen flex-col bg-slate-50 text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100"
>
	<TopBar
		userName={data.user.name}
		companies={data.companies}
		selectedCompanyId={data.activeCompany.id}
		onCompanySelect={handleCompanySelect}
	/>

	<main class="mx-auto w-full max-w-[75rem] flex-1 px-4 py-6 pb-28">
		{#if switchError}
			<div
				role="alert"
				class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
			>
				{switchError}
			</div>
		{/if}
		{@render children()}
	</main>

	<BottomTabBar />
</div>
