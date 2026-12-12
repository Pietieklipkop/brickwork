<script lang="ts">
	import { Pencil, Plus, Tag, Trash2 } from '@lucide/svelte';
	import { centsToZar } from '$lib/domain/currency';
	import CurrencyInputField from '$lib/components/forms/CurrencyInputField.svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';
	import {
		CATEGORY_COLOR_SWATCHES,
		submitSettingsAction,
		type SettingsCategory,
		type SettingsCompany
	} from './types';

	interface Props {
		activeCompany: SettingsCompany;
		categories: SettingsCategory[];
	}

	let { activeCompany, categories }: Props = $props();

	let canManage = $derived(activeCompany.isOwner || activeCompany.canManageCategories);

	let newName = $state('');
	let newTargetCents = $state(0);
	let newColorHex = $state<string>(CATEGORY_COLOR_SWATCHES[0].hex);
	let isCreating = $state(false);

	let editingId = $state<string | null>(null);
	let editName = $state('');
	let editTargetCents = $state(0);
	let editColorHex = $state<string>(CATEGORY_COLOR_SWATCHES[0].hex);
	let isUpdating = $state(false);

	let busyCategoryId = $state<string | null>(null);
	let feedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	async function handleCreate(e: Event) {
		e.preventDefault();
		if (isCreating || !newName.trim()) return;
		isCreating = true;
		feedback = null;

		const form = new FormData();
		form.append('companyId', activeCompany.id);
		form.append('name', newName.trim());
		form.append('monthlyTargetCents', String(newTargetCents));
		form.append('colorHex', newColorHex);

		const res = await submitSettingsAction('createCategory', form);
		isCreating = false;

		if (res.ok) {
			newName = '';
			newTargetCents = 0;
			newColorHex = CATEGORY_COLOR_SWATCHES[0].hex;
			feedback = { type: 'success', text: 'Spend category created.' };
		} else {
			feedback = { type: 'error', text: res.error || 'Could not create category.' };
		}
	}

	function startEdit(cat: SettingsCategory) {
		editingId = cat.id;
		editName = cat.name;
		editTargetCents = cat.monthlyTargetCents;
		editColorHex = cat.colorHex || CATEGORY_COLOR_SWATCHES[0].hex;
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
		form.append('monthlyTargetCents', String(editTargetCents));
		form.append('colorHex', editColorHex);

		const res = await submitSettingsAction('updateCategory', form);
		isUpdating = false;

		if (res.ok) {
			editingId = null;
			feedback = { type: 'success', text: 'Category updated.' };
		} else {
			feedback = { type: 'error', text: res.error || 'Could not update category.' };
		}
	}

	async function handleDelete(categoryId: string) {
		if (busyCategoryId) return;
		busyCategoryId = categoryId;
		feedback = null;

		const form = new FormData();
		form.append('id', categoryId);
		form.append('companyId', activeCompany.id);

		const res = await submitSettingsAction('deleteCategory', form);
		busyCategoryId = null;

		feedback = res.ok
			? { type: 'success', text: 'Category deleted.' }
			: { type: 'error', text: res.error || 'Could not delete category.' };
	}
</script>

<section
	aria-labelledby="categories-heading"
	class="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
>
	<div class="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
		<div
			class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
		>
			<Tag class="h-5 w-5" aria-hidden="true" />
		</div>
		<div>
			<h2 id="categories-heading" class="text-base font-bold text-slate-900 dark:text-white">
				Spend Categories & Monthly Budgets ({activeCompany.name})
			</h2>
			<p class="text-xs text-slate-600 dark:text-slate-400">
				Targets are stored in integer ZAR cents. Categories with recorded expenses cannot be
				deleted.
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

	{#if canManage}
		<form onsubmit={handleCreate} class="space-y-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div>
					<label
						for="new-category-name"
						class="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300"
					>
						Category Name
					</label>
					<input
						id="new-category-name"
						type="text"
						required
						maxlength="60"
						bind:value={newName}
						placeholder="e.g. Fuel & Fleet"
						class="input-bordered input h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-900 dark:text-slate-100"
					/>
				</div>

				<CurrencyInputField
					bind:valueCents={newTargetCents}
					label="Monthly Target (ZAR)"
					id="new-category-target"
				/>
			</div>

			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="flex flex-wrap items-center gap-2">
					<span class="text-xs font-bold text-slate-700 dark:text-slate-300">Badge Color:</span>
					{#each CATEGORY_COLOR_SWATCHES as swatch (swatch.hex)}
						<button
							type="button"
							aria-label="Select {swatch.label} color"
							aria-pressed={newColorHex.toUpperCase() === swatch.hex}
							onclick={() => (newColorHex = swatch.hex)}
							class="flex h-12 w-12 items-center justify-center rounded-full border-2 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {newColorHex.toUpperCase() ===
							swatch.hex
								? 'scale-105 border-slate-900 dark:border-white'
								: 'border-transparent'}"
						>
							<span
								class="h-7 w-7 rounded-full"
								style="background-color: {swatch.hex}"
								aria-hidden="true"
							></span>
						</button>
					{/each}
				</div>

				<PrimaryActionButton type="submit" loading={isCreating} fullWidth={false}>
					{#snippet leadingIcon()}
						<Plus class="h-4 w-4" aria-hidden="true" />
					{/snippet}
					Add Category
				</PrimaryActionButton>
			</div>
		</form>
	{/if}

	<div
		class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
	>
		{#each categories as cat (cat.id)}
			<div class="p-4">
				{#if editingId === cat.id}
					<form onsubmit={handleUpdate} class="space-y-4">
						<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div>
								<label
									for="edit-cat-name-{cat.id}"
									class="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300"
								>
									Category Name
								</label>
								<input
									id="edit-cat-name-{cat.id}"
									type="text"
									required
									maxlength="60"
									bind:value={editName}
									class="input-bordered input h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
								/>
							</div>

							<CurrencyInputField
								bind:valueCents={editTargetCents}
								label="Monthly Target (ZAR)"
								id="edit-cat-target-{cat.id}"
							/>
						</div>

						<div class="flex flex-wrap items-center justify-between gap-3">
							<div class="flex flex-wrap items-center gap-2">
								{#each CATEGORY_COLOR_SWATCHES as swatch (swatch.hex)}
									<button
										type="button"
										aria-label="Select {swatch.label} color"
										aria-pressed={editColorHex.toUpperCase() === swatch.hex}
										onclick={() => (editColorHex = swatch.hex)}
										class="flex h-12 w-12 items-center justify-center rounded-full border-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {editColorHex.toUpperCase() ===
										swatch.hex
											? 'border-slate-900 dark:border-white'
											: 'border-transparent'}"
									>
										<span
											class="h-7 w-7 rounded-full"
											style="background-color: {swatch.hex}"
											aria-hidden="true"
										></span>
									</button>
								{/each}
							</div>

							<div class="flex items-center gap-2">
								<button
									type="button"
									onclick={() => (editingId = null)}
									class="btn min-h-12 btn-ghost px-4 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
								>
									Cancel
								</button>
								<PrimaryActionButton type="submit" loading={isUpdating} fullWidth={false}>
									Save Category
								</PrimaryActionButton>
							</div>
						</div>
					</form>
				{:else}
					<div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
						<div class="flex items-center gap-3">
							<span
								class="h-4 w-4 shrink-0 rounded-full"
								style="background-color: {cat.colorHex || 'var(--color-navy-900)'}"
								aria-hidden="true"
							></span>
							<div>
								<p class="text-sm font-bold text-slate-900 dark:text-white">{cat.name}</p>
								<p class="text-xs text-slate-600 tabular-nums dark:text-slate-400">
									Monthly target: {centsToZar(cat.monthlyTargetCents)}
								</p>
							</div>
						</div>

						{#if canManage}
							<div class="flex items-center gap-2">
								<button
									type="button"
									onclick={() => startEdit(cat)}
									aria-label="Edit {cat.name}"
									class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
								>
									<Pencil class="h-4 w-4" aria-hidden="true" />
								</button>
								<button
									type="button"
									disabled={busyCategoryId === cat.id}
									onclick={() => handleDelete(cat.id)}
									aria-label="Delete {cat.name}"
									class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
								>
									<Trash2 class="h-4 w-4" aria-hidden="true" />
								</button>
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/each}
	</div>
</section>
