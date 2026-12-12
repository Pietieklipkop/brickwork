<script lang="ts">
	import { untrack } from 'svelte';
	import { Calendar } from '@lucide/svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';
	import { submitSettingsAction, type SettingsCompany } from './types';

	interface Props {
		monthStartDay: number;
		defaultCompanyId: string | null;
		companies: SettingsCompany[];
	}

	let { monthStartDay, defaultCompanyId, companies }: Props = $props();

	let cycleDay = $state(untrack(() => String(monthStartDay || 1)));
	let selectedDefaultCompanyId = $state(untrack(() => defaultCompanyId || companies[0]?.id || ''));
	let isSavingCycle = $state(false);
	let isSavingDefault = $state(false);
	let feedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	$effect(() => {
		cycleDay = String(monthStartDay || 1);
	});

	$effect(() => {
		const validDefault =
			defaultCompanyId && companies.some((c) => c.id === defaultCompanyId)
				? defaultCompanyId
				: (companies[0]?.id ?? '');
		selectedDefaultCompanyId = validDefault;
	});

	async function handleSaveCycle(e: Event) {
		e.preventDefault();
		if (isSavingCycle) return;
		isSavingCycle = true;
		feedback = null;

		const form = new FormData();
		form.append('monthStartDay', cycleDay);
		const res = await submitSettingsAction('updateCycleStartDay', form);
		isSavingCycle = false;

		feedback = res.ok
			? { type: 'success', text: `Billing cycle start day updated to day ${cycleDay} (SAST).` }
			: { type: 'error', text: res.error || 'Could not update billing cycle day.' };
	}

	async function handleSaveDefaultCompany(e: Event) {
		e.preventDefault();
		if (isSavingDefault || !selectedDefaultCompanyId) return;
		isSavingDefault = true;
		feedback = null;

		const form = new FormData();
		form.append('companyId', selectedDefaultCompanyId);
		const res = await submitSettingsAction('setDefaultCompany', form);
		isSavingDefault = false;

		feedback = res.ok
			? { type: 'success', text: 'Default startup profile updated.' }
			: { type: 'error', text: res.error || 'Could not update default profile.' };
	}
</script>

<section
	aria-labelledby="billing-cycle-heading"
	class="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
>
	<div class="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
		<div
			class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
		>
			<Calendar class="h-5 w-5" aria-hidden="true" />
		</div>
		<div>
			<h2 id="billing-cycle-heading" class="text-base font-bold text-slate-900 dark:text-white">
				Billing Cycle & Default Profile
			</h2>
			<p class="text-xs text-slate-600 dark:text-slate-400">
				Evaluated in South African Standard Time (SAST, UTC+2).
			</p>
		</div>
	</div>

	{#if feedback}
		<div
			role={feedback.type === 'error' ? 'alert' : 'status'}
			class="rounded-xl border px-4 py-3 text-xs font-semibold {feedback.type === 'error'
				? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
				: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'}"
		>
			{feedback.text}
		</div>
	{/if}

	<div class="grid grid-cols-1 gap-6 md:grid-cols-2">
		<form onsubmit={handleSaveCycle} class="space-y-3">
			<label
				for="settings-cycle-day"
				class="block text-xs font-bold text-slate-700 dark:text-slate-300"
			>
				Monthly Cycle Start Day (1–28)
			</label>
			<input
				id="settings-cycle-day"
				type="number"
				min="1"
				max="28"
				required
				bind:value={cycleDay}
				class="input-bordered input h-12 w-full bg-white font-mono text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
			/>
			<PrimaryActionButton type="submit" loading={isSavingCycle} fullWidth={false}>
				Save Cycle Day
			</PrimaryActionButton>
		</form>

		<form onsubmit={handleSaveDefaultCompany} class="space-y-3">
			<label
				for="settings-default-company"
				class="block text-xs font-bold text-slate-700 dark:text-slate-300"
			>
				Default Startup Profile
			</label>
			<select
				id="settings-default-company"
				bind:value={selectedDefaultCompanyId}
				class="select-bordered select h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
			>
				{#each companies as comp (comp.id)}
					<option value={comp.id}>{comp.name}</option>
				{/each}
			</select>
			<PrimaryActionButton
				type="submit"
				loading={isSavingDefault}
				variant="secondary"
				fullWidth={false}
			>
				Set Default Profile
			</PrimaryActionButton>
		</form>
	</div>
</section>
