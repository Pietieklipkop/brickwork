<script lang="ts">
	import { CreditCard, Pencil, Plus, Star, Trash2 } from '@lucide/svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';
	import { submitSettingsAction, type SettingsCompany, type SettingsPaymentAccount } from './types';

	interface Props {
		activeCompany: SettingsCompany;
		paymentAccounts: SettingsPaymentAccount[];
	}

	let { activeCompany, paymentAccounts }: Props = $props();

	let newName = $state('');
	let newCardNumber = $state('');
	let newIsDefault = $state(false);
	let isCreating = $state(false);

	let editingId = $state<string | null>(null);
	let editName = $state('');
	let editCardNumber = $state('');
	let editIsDefault = $state(false);
	let isUpdating = $state(false);

	let busyAccountId = $state<string | null>(null);
	let feedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	async function handleCreate(e: Event) {
		e.preventDefault();
		if (isCreating || !newName.trim()) return;
		isCreating = true;
		feedback = null;

		const form = new FormData();
		form.append('companyId', activeCompany.id);
		form.append('name', newName.trim());
		if (newCardNumber.trim()) form.append('cardNumber', newCardNumber.trim());
		if (newIsDefault) form.append('isDefault', 'true');

		const res = await submitSettingsAction('createPaymentAccount', form);
		isCreating = false;

		if (res.ok) {
			newName = '';
			newCardNumber = '';
			newIsDefault = false;
			feedback = { type: 'success', text: 'Payment account added.' };
		} else {
			feedback = { type: 'error', text: res.error || 'Could not add payment account.' };
		}
	}

	function startEdit(acc: SettingsPaymentAccount) {
		editingId = acc.id;
		editName = acc.name;
		editCardNumber = acc.cardNumber || '';
		editIsDefault = acc.isDefault;
		feedback = null;
	}

	async function handleUpdate(e: Event) {
		e.preventDefault();
		if (isUpdating || !editingId || !editName.trim()) return;
		isUpdating = true;
		feedback = null;

		const form = new FormData();
		form.append('id', editingId);
		form.append('companyId', activeCompany.id);
		form.append('name', editName.trim());
		if (editCardNumber.trim()) form.append('cardNumber', editCardNumber.trim());
		if (editIsDefault) form.append('isDefault', 'true');

		const res = await submitSettingsAction('updatePaymentAccount', form);
		isUpdating = false;

		if (res.ok) {
			editingId = null;
			feedback = { type: 'success', text: 'Payment account updated.' };
		} else {
			feedback = { type: 'error', text: res.error || 'Could not update payment account.' };
		}
	}

	async function handleSetDefault(accountId: string) {
		if (busyAccountId) return;
		busyAccountId = accountId;
		feedback = null;

		const form = new FormData();
		form.append('id', accountId);
		form.append('companyId', activeCompany.id);

		const res = await submitSettingsAction('setDefaultPaymentAccount', form);
		busyAccountId = null;

		feedback = res.ok
			? { type: 'success', text: 'Default payment account updated.' }
			: { type: 'error', text: res.error || 'Could not set default payment account.' };
	}

	async function handleDelete(accountId: string) {
		if (busyAccountId) return;
		busyAccountId = accountId;
		feedback = null;

		const form = new FormData();
		form.append('id', accountId);
		form.append('companyId', activeCompany.id);

		const res = await submitSettingsAction('deletePaymentAccount', form);
		busyAccountId = null;

		feedback = res.ok
			? { type: 'success', text: 'Payment account removed.' }
			: { type: 'error', text: res.error || 'Could not delete payment account.' };
	}
</script>

<section
	aria-labelledby="payment-accounts-heading"
	class="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
>
	<div class="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
		<div
			class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
		>
			<CreditCard class="h-5 w-5" aria-hidden="true" />
		</div>
		<div>
			<h2 id="payment-accounts-heading" class="text-base font-bold text-slate-900 dark:text-white">
				Payment Accounts & Cards ({activeCompany.name})
			</h2>
			<p class="text-xs text-slate-600 dark:text-slate-400">
				Store only the last 4 card digits for AI slip auto-matching (PCI/POPIA compliant).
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

	<form onsubmit={handleCreate} class="space-y-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
		<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
			<div>
				<label
					for="new-account-name"
					class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
				>
					Account / Card Name
				</label>
				<input
					id="new-account-name"
					type="text"
					required
					maxlength="60"
					bind:value={newName}
					placeholder="e.g. FNB Business Visa"
					class="input-bordered input h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-900 dark:text-slate-100"
				/>
			</div>

			<div>
				<label
					for="new-account-last4"
					class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
				>
					Last 4 Digits (Optional)
				</label>
				<input
					id="new-account-last4"
					type="text"
					inputmode="numeric"
					maxlength="4"
					pattern={'[0-9]{4}'}
					bind:value={newCardNumber}
					placeholder="e.g. 0855"
					class="input-bordered input h-12 w-full bg-white font-mono text-sm text-slate-900 dark:bg-slate-900 dark:text-slate-100"
				/>
			</div>
		</div>

		<div class="flex flex-wrap items-center justify-between gap-3">
			<label
				for="new-account-default"
				class="flex min-h-12 cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300"
			>
				<input
					id="new-account-default"
					type="checkbox"
					bind:checked={newIsDefault}
					class="checkbox checkbox-sm"
				/>
				<span>Set as default payment account</span>
			</label>

			<PrimaryActionButton type="submit" loading={isCreating} fullWidth={false}>
				{#snippet leadingIcon()}
					<Plus class="h-4 w-4" aria-hidden="true" />
				{/snippet}
				Add Account
			</PrimaryActionButton>
		</div>
	</form>

	{#if paymentAccounts.length === 0}
		<p class="text-xs text-slate-600 dark:text-slate-400">No payment accounts configured yet.</p>
	{:else}
		<div
			class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
		>
			{#each paymentAccounts as acc (acc.id)}
				<div class="p-4">
					{#if editingId === acc.id}
						<form onsubmit={handleUpdate} class="space-y-4">
							<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
								<input
									type="text"
									required
									maxlength="60"
									bind:value={editName}
									aria-label="Account name"
									class="input-bordered input h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
								/>
								<input
									type="text"
									inputmode="numeric"
									maxlength="4"
									pattern={'[0-9]{4}'}
									bind:value={editCardNumber}
									aria-label="Last 4 card digits"
									placeholder="Last 4 digits"
									class="input-bordered input h-12 w-full bg-white font-mono text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
								/>
							</div>

							<div class="flex flex-wrap items-center justify-between gap-2">
								<label
									for="edit-default-{acc.id}"
									class="flex min-h-12 cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300"
								>
									<input
										id="edit-default-{acc.id}"
										type="checkbox"
										bind:checked={editIsDefault}
										class="checkbox checkbox-sm"
									/>
									<span>Default account</span>
								</label>

								<div class="flex items-center gap-2">
									<button
										type="button"
										onclick={() => (editingId = null)}
										class="btn min-h-12 btn-ghost px-4 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
									>
										Cancel
									</button>
									<PrimaryActionButton type="submit" loading={isUpdating} fullWidth={false}>
										Save Account
									</PrimaryActionButton>
								</div>
							</div>
						</form>
					{:else}
						<div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
							<div class="flex flex-wrap items-center gap-2">
								<span class="text-sm font-bold text-slate-900 dark:text-white">{acc.name}</span>
								{#if acc.cardNumber}
									<span
										class="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
									>
										•••• {acc.cardNumber}
									</span>
								{/if}
								{#if acc.isDefault}
									<span
										class="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
									>
										Default
									</span>
								{/if}
							</div>

							<div class="flex items-center gap-2">
								{#if !acc.isDefault}
									<button
										type="button"
										disabled={busyAccountId === acc.id}
										onclick={() => handleSetDefault(acc.id)}
										aria-label="Set {acc.name} as default"
										class="inline-flex min-h-12 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
									>
										<Star class="h-4 w-4" aria-hidden="true" />
										<span>Set Default</span>
									</button>
								{/if}
								<button
									type="button"
									onclick={() => startEdit(acc)}
									aria-label="Edit {acc.name}"
									class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
								>
									<Pencil class="h-4 w-4" aria-hidden="true" />
								</button>
								<button
									type="button"
									disabled={busyAccountId === acc.id}
									onclick={() => handleDelete(acc.id)}
									aria-label="Delete {acc.name}"
									class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
								>
									<Trash2 class="h-4 w-4" aria-hidden="true" />
								</button>
							</div>
						</div>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</section>
