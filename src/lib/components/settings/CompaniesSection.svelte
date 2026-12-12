<script lang="ts">
	import { tick } from 'svelte';
	import { Building2, Pencil, Plus, Trash2 } from '@lucide/svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';
	import { submitSettingsAction, type SettingsCompany } from './types';

	interface Props {
		companies: SettingsCompany[];
	}

	let { companies }: Props = $props();

	let newCompanyName = $state('');
	let isCreating = $state(false);

	let editingId = $state<string | null>(null);
	let editingName = $state('');
	let isUpdating = $state(false);

	let deletingCompany = $state<SettingsCompany | null>(null);
	let isDeleting = $state(false);
	let deleteDialogRef = $state<HTMLDivElement | null>(null);
	let deleteCancelBtnRef = $state<HTMLButtonElement | null>(null);
	let headingRef = $state<HTMLHeadingElement | null>(null);
	let returnFocusEl: HTMLElement | null = null;

	let feedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	async function handleCreate(e: Event) {
		e.preventDefault();
		if (isCreating || !newCompanyName.trim()) return;
		isCreating = true;
		feedback = null;

		const form = new FormData();
		form.append('name', newCompanyName.trim());
		const res = await submitSettingsAction('createCompany', form);
		isCreating = false;

		if (res.ok) {
			newCompanyName = '';
			feedback = { type: 'success', text: 'Business entity created with starter categories.' };
		} else {
			feedback = { type: 'error', text: res.error || 'Could not create company.' };
		}
	}

	async function handleRename(e: Event) {
		e.preventDefault();
		if (isUpdating || !editingId || !editingName.trim()) return;
		isUpdating = true;
		feedback = null;

		const form = new FormData();
		form.append('id', editingId);
		form.append('name', editingName.trim());
		const res = await submitSettingsAction('updateCompany', form);
		isUpdating = false;

		if (res.ok) {
			editingId = null;
			feedback = { type: 'success', text: 'Company name updated.' };
		} else {
			feedback = { type: 'error', text: res.error || 'Could not rename company.' };
		}
	}

	async function openDeleteModal(comp: SettingsCompany) {
		returnFocusEl = document.activeElement as HTMLElement | null;
		deletingCompany = comp;
		await tick();
		deleteCancelBtnRef?.focus();
	}

	function closeDeleteModal() {
		deletingCompany = null;
		returnFocusEl?.focus?.();
		returnFocusEl = null;
	}

	async function confirmDelete() {
		if (isDeleting || !deletingCompany) return;
		isDeleting = true;
		feedback = null;

		const form = new FormData();
		form.append('id', deletingCompany.id);
		const res = await submitSettingsAction('deleteCompany', form);
		isDeleting = false;
		if (res.ok) {
			deletingCompany = null;
			returnFocusEl = null;
			headingRef?.focus();
		} else {
			closeDeleteModal();
		}

		feedback = res.ok
			? { type: 'success', text: 'Business entity and its R2 receipts permanently deleted.' }
			: { type: 'error', text: res.error || 'Could not delete company.' };
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!deletingCompany) return;
		if (e.key === 'Escape' && !isDeleting) {
			e.preventDefault();
			closeDeleteModal();
			return;
		}
		if (e.key === 'Tab' && deleteDialogRef) {
			const focusables = Array.from(
				deleteDialogRef.querySelectorAll<HTMLElement>('button:not([disabled])')
			);
			if (focusables.length === 0) return;
			const first = focusables[0];
			const last = focusables[focusables.length - 1];
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<section
	aria-labelledby="companies-heading"
	class="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
>
	<div class="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
		<div
			class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-900 dark:bg-slate-800 dark:text-emerald-400"
		>
			<Building2 class="h-5 w-5" aria-hidden="true" />
		</div>
		<div>
			<h2
				bind:this={headingRef}
				id="companies-heading"
				tabindex="-1"
				class="text-base font-bold text-slate-900 focus:outline-none dark:text-white"
			>
				Companies & Tax Entities
			</h2>
			<p class="text-xs text-slate-600 dark:text-slate-400">
				Manage your Personal profile and Business entities.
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

	<form onsubmit={handleCreate} class="flex flex-col gap-3 sm:flex-row sm:items-end">
		<div class="flex-1">
			<label
				for="new-company-name"
				class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
			>
				Add New Business Entity
			</label>
			<input
				id="new-company-name"
				type="text"
				required
				minlength="2"
				maxlength="80"
				bind:value={newCompanyName}
				placeholder="e.g. Acme Consulting (Pty) Ltd"
				class="input-bordered input h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
			/>
		</div>
		<PrimaryActionButton type="submit" loading={isCreating} fullWidth={false}>
			{#snippet leadingIcon()}
				<Plus class="h-4 w-4" aria-hidden="true" />
			{/snippet}
			Create Company
		</PrimaryActionButton>
	</form>

	<div
		class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
	>
		{#each companies as comp (comp.id)}
			<div class="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
				{#if editingId === comp.id}
					<form onsubmit={handleRename} class="flex flex-1 flex-wrap items-center gap-2">
						<input
							type="text"
							required
							minlength="2"
							maxlength="80"
							bind:value={editingName}
							aria-label="New name for {comp.name}"
							class="input-bordered input h-12 flex-1 bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
						/>
						<button
							type="submit"
							disabled={isUpdating}
							class="btn min-h-12 bg-navy-900 px-4 text-xs font-bold text-white hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
						>
							Save
						</button>
						<button
							type="button"
							onclick={() => (editingId = null)}
							class="btn min-h-12 btn-ghost px-3 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
						>
							Cancel
						</button>
					</form>
				{:else}
					<div class="flex items-center gap-2">
						<span class="text-sm font-bold text-slate-900 dark:text-white">{comp.name}</span>
						<span
							class="rounded-full px-2 py-0.5 text-xs font-semibold {comp.isPersonal
								? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
								: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'}"
						>
							{comp.isPersonal ? 'Personal' : comp.isOwner ? 'Owner' : 'Member'}
						</span>
					</div>

					{#if comp.isOwner}
						<div class="flex items-center gap-2">
							<button
								type="button"
								onclick={() => {
									editingId = comp.id;
									editingName = comp.name;
								}}
								aria-label="Rename {comp.name}"
								class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
							>
								<Pencil class="h-4 w-4" aria-hidden="true" />
							</button>
							{#if !comp.isPersonal}
								<button
									type="button"
									onclick={() => openDeleteModal(comp)}
									aria-label="Delete {comp.name}"
									class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
								>
									<Trash2 class="h-4 w-4" aria-hidden="true" />
								</button>
							{/if}
						</div>
					{/if}
				{/if}
			</div>
		{/each}
	</div>
</section>

{#if deletingCompany}
	<div
		role="dialog"
		aria-modal="true"
		aria-labelledby="delete-company-title"
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
	>
		<div
			bind:this={deleteDialogRef}
			class="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
		>
			<h3 id="delete-company-title" class="text-base font-bold text-slate-900 dark:text-white">
				Delete {deletingCompany.name}?
			</h3>
			<p class="text-xs text-slate-600 dark:text-slate-400">
				This permanently deletes all categories, expenses, payment accounts, and R2 receipt images
				for this entity.
			</p>
			<div class="flex items-center justify-end gap-2">
				<button
					bind:this={deleteCancelBtnRef}
					type="button"
					disabled={isDeleting}
					onclick={closeDeleteModal}
					class="btn min-h-12 btn-ghost px-4 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
				>
					Cancel
				</button>
				<button
					type="button"
					disabled={isDeleting}
					onclick={confirmDelete}
					class="btn min-h-12 bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
				>
					{isDeleting ? 'Deleting...' : 'Confirm Delete'}
				</button>
			</div>
		</div>
	</div>
{/if}
