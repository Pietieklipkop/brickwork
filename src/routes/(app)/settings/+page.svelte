<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { centsToZar } from '$lib/domain/currency';
	import CurrencyInputField from '$lib/components/forms/CurrencyInputField.svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';

	let { data } = $props();

	// Cycle Setting State
	let cycleDay = $state(1);
	let isSavingCycle = $state(false);
	let cycleMessage = $state('');

	$effect(() => {
		cycleDay = data.user.monthStartDay ?? 1;
	});

	// Company Management State
	let newCompanyName = $state('');
	let isCreatingCompany = $state(false);
	let companyError = $state('');

	let editingCompany: any = $state(null);
	let editCompanyName = $state('');
	let isUpdatingCompany = $state(false);

	// Category Management State
	let showAddCategory = $state(false);
	let newCatName = $state('');
	let newCatTargetCents = $state(0);
	let newCatColor = $state('#0B2240');
	let isCreatingCat = $state(false);
	let catError = $state('');

	let editingCat: any = $state(null);
	let editCatName = $state('');
	let editCatTargetCents = $state(0);
	let editCatColor = $state('#0B2240');
	let isUpdatingCat = $state(false);

	// Member Management State (AC-15)
	let newMemberEmail = $state('');
	let newMemberCanManageCategories = $state(false);
	let isAddingMember = $state(false);
	let memberError = $state('');
	let memberSuccess = $state('');

	// Payment Card Management State (AC-20)
	let showAddCard = $state(false);
	let newCardName = $state('');
	let newCardNumber = $state('');
	let newCardIsDefault = $state(false);
	let isCreatingCard = $state(false);
	let cardError = $state('');
	let cardSuccess = $state('');

	let editingCard: any = $state(null);
	let editCardName = $state('');
	let editCardNumber = $state('');
	let isUpdatingCard = $state(false);

	// OCR Accuracy Metrics State (AC-23)
	let ocrStatusFilter = $state<'all' | 'full_success' | 'partial_fail' | 'total_fail'>('all');
	let filteredOcrLogs = $derived(
		(data.ocrLogs || []).filter((log: any) => {
			if (ocrStatusFilter === 'all') return true;
			return log.status === ocrStatusFilter;
		})
	);

	function formatLogTimestamp(ts: any): string {
		if (!ts) return '—';
		const d = new Date(ts);
		if (isNaN(d.getTime())) return '—';
		return d.toLocaleDateString('en-ZA', {
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	const PRESET_COLORS = [
		'#0B2240',
		'#10B981',
		'#0284C7',
		'#F59E0B',
		'#8B5CF6',
		'#EC4899',
		'#64748B',
		'#E11D48'
	];

	function getCyclePreview(day: number): string {
		const clamped = Math.min(Math.max(day, 1), 28);
		if (clamped === 1) {
			return 'Your cycle runs from the 1st to the last day of each calendar month.';
		}
		const endDay = clamped - 1;
		return `Your cycle runs from the ${clamped}${getOrdinal(clamped)} of the month to the ${endDay}${getOrdinal(endDay)} of the following month.`;
	}

	function getOrdinal(n: number): string {
		const s = ['th', 'st', 'nd', 'rd'];
		const v = n % 100;
		return s[(v - 20) % 10] || s[v] || s[0];
	}

	async function handleSaveCycle(e: Event) {
		e.preventDefault();
		isSavingCycle = true;
		cycleMessage = '';

		const form = new FormData();
		form.append('monthStartDay', String(cycleDay));

		try {
			const res = await fetch('/settings?/updateCycleStartDay', {
				method: 'POST',
				body: form
			});

			if (res.ok) {
				cycleMessage = 'Billing cycle updated successfully!';
				await invalidateAll();
			} else {
				cycleMessage = 'Failed to update billing cycle.';
			}
		} catch (err: any) {
			cycleMessage = err?.message || 'Network error.';
		} finally {
			isSavingCycle = false;
		}
	}

	async function handleCreateCompany(e: Event) {
		e.preventDefault();
		if (!newCompanyName.trim()) return;
		isCreatingCompany = true;
		companyError = '';

		const form = new FormData();
		form.append('name', newCompanyName.trim());

		try {
			const res = await fetch('/settings?/createCompany', {
				method: 'POST',
				body: form
			});

			if (res.ok) {
				newCompanyName = '';
				await invalidateAll();
			} else {
				const r = (await res.json().catch(() => null)) as any;
				companyError = r?.error || 'Failed to create company.';
			}
		} catch (err: any) {
			companyError = err?.message || 'Network error.';
		} finally {
			isCreatingCompany = false;
		}
	}

	async function handleUpdateCompany(e: Event) {
		e.preventDefault();
		if (!editingCompany || !editCompanyName.trim()) return;
		isUpdatingCompany = true;

		const form = new FormData();
		form.append('id', editingCompany.id);
		form.append('name', editCompanyName.trim());

		try {
			const res = await fetch('/settings?/updateCompany', {
				method: 'POST',
				body: form
			});

			if (res.ok) {
				editingCompany = null;
				await invalidateAll();
			}
		} finally {
			isUpdatingCompany = false;
		}
	}

	async function handleDeleteCompany(id: string) {
		if (!confirm('Are you sure you want to delete this company entity?')) return;

		const form = new FormData();
		form.append('id', id);

		const res = await fetch('/settings?/deleteCompany', {
			method: 'POST',
			body: form
		});

		if (res.ok) {
			await invalidateAll();
		}
	}

	async function handleCreateCategory(e: Event) {
		e.preventDefault();
		if (!newCatName.trim()) return;
		isCreatingCat = true;
		catError = '';

		const form = new FormData();
		form.append('companyId', data.activeCompany.id);
		form.append('name', newCatName.trim());
		form.append('monthlyTargetCents', String(newCatTargetCents));
		form.append('colorHex', newCatColor);

		try {
			const res = await fetch('/settings?/createCategory', {
				method: 'POST',
				body: form
			});

			if (res.ok) {
				showAddCategory = false;
				newCatName = '';
				newCatTargetCents = 0;
				await invalidateAll();
			} else {
				const r = (await res.json().catch(() => null)) as any;
				catError = r?.error || 'Failed to create category.';
			}
		} finally {
			isCreatingCat = false;
		}
	}

	function startEditCat(cat: any) {
		editingCat = cat;
		editCatName = cat.name;
		editCatTargetCents = cat.monthlyTargetCents;
		editCatColor = cat.colorHex;
		catError = '';
	}

	async function handleUpdateCategory(e: Event) {
		e.preventDefault();
		if (!editingCat || !editCatName.trim()) return;
		isUpdatingCat = true;
		catError = '';

		const form = new FormData();
		form.append('id', editingCat.id);
		form.append('name', editCatName.trim());
		form.append('monthlyTargetCents', String(editCatTargetCents));
		form.append('colorHex', editCatColor);

		try {
			const res = await fetch('/settings?/updateCategory', {
				method: 'POST',
				body: form
			});

			if (res.ok) {
				editingCat = null;
				await invalidateAll();
			} else {
				const r = (await res.json().catch(() => null)) as any;
				catError = r?.error || 'Failed to update category.';
			}
		} finally {
			isUpdatingCat = false;
		}
	}

	async function handleDeleteCategory(id: string) {
		if (!confirm('Are you sure you want to delete this category?')) return;

		const form = new FormData();
		form.append('id', id);

		const res = await fetch('/settings?/deleteCategory', {
			method: 'POST',
			body: form
		});

		if (res.ok) {
			await invalidateAll();
		} else {
			const r = (await res.json().catch(() => null)) as any;
			alert(r?.error || 'Cannot delete this category.');
		}
	}

	async function handleAddMember(e: Event) {
		e.preventDefault();
		if (!newMemberEmail.trim()) return;
		isAddingMember = true;
		memberError = '';
		memberSuccess = '';

		const form = new FormData();
		form.append('companyId', data.activeCompany.id);
		form.append('email', newMemberEmail.trim());
		form.append('canManageCategories', String(newMemberCanManageCategories));

		try {
			const res = await fetch('/settings?/addMember', {
				method: 'POST',
				body: form
			});
			const result = (await res.json().catch(() => null)) as any;
			if (result?.type === 'success' || res.ok) {
				memberSuccess = `Collaborator ${newMemberEmail} added successfully!`;
				newMemberEmail = '';
				newMemberCanManageCategories = false;
				await invalidateAll();
			} else {
				memberError =
					result?.data?.error ||
					'Failed to add collaborator. Verify that the user has an existing Brickwork account.';
			}
		} catch (err: any) {
			memberError = err?.message || 'Network error.';
		} finally {
			isAddingMember = false;
		}
	}

	async function handleRemoveMember(memberId: string) {
		if (!confirm('Are you sure you want to remove this member from the company?')) return;
		memberError = '';
		memberSuccess = '';

		const form = new FormData();
		form.append('companyId', data.activeCompany.id);
		form.append('memberId', memberId);

		try {
			const res = await fetch('/settings?/removeMember', {
				method: 'POST',
				body: form
			});
			const result = (await res.json().catch(() => null)) as any;
			if (result?.type === 'success' || res.ok) {
				memberSuccess = 'Member removed successfully.';
				await invalidateAll();
			} else {
				memberError = result?.data?.error || 'Failed to remove member.';
			}
		} catch (err: any) {
			memberError = err?.message || 'Network error.';
		}
	}

	async function handleToggleMemberPermission(memberId: string, currentPermission: boolean) {
		memberError = '';
		memberSuccess = '';

		const form = new FormData();
		form.append('companyId', data.activeCompany.id);
		form.append('memberId', memberId);
		form.append('canManageCategories', String(!currentPermission));

		try {
			const res = await fetch('/settings?/toggleMemberCategoryPermission', {
				method: 'POST',
				body: form
			});
			const result = (await res.json().catch(() => null)) as any;
			if (result?.type === 'success' || res.ok) {
				await invalidateAll();
			} else {
				memberError = result?.data?.error || 'Failed to update member permission.';
			}
		} catch (err: any) {
			memberError = err?.message || 'Network error.';
		}
	}

	async function handleCreateCard(e: Event) {
		e.preventDefault();
		if (!newCardName.trim()) return;
		isCreatingCard = true;
		cardError = '';
		cardSuccess = '';

		const form = new FormData();
		form.append('companyId', data.activeCompany.id);
		form.append('name', newCardName.trim());
		form.append('cardNumber', newCardNumber.trim());
		form.append('isDefault', String(newCardIsDefault));

		try {
			const res = await fetch('/settings?/createPaymentAccount', {
				method: 'POST',
				body: form
			});

			const result = (await res.json().catch(() => null)) as any;
			if (result?.type === 'success' || res.ok) {
				showAddCard = false;
				newCardName = '';
				newCardNumber = '';
				newCardIsDefault = false;
				cardSuccess = 'Payment card added successfully!';
				await invalidateAll();
			} else {
				cardError = result?.data?.error || 'Failed to create payment card.';
			}
		} catch (err: any) {
			cardError = err?.message || 'Network error.';
		} finally {
			isCreatingCard = false;
		}
	}

	function startEditCard(card: any) {
		editingCard = card;
		editCardName = card.name;
		editCardNumber = card.cardNumber || '';
		cardError = '';
		cardSuccess = '';
	}

	async function handleUpdateCard(e: Event) {
		e.preventDefault();
		if (!editingCard || !editCardName.trim()) return;
		isUpdatingCard = true;
		cardError = '';
		cardSuccess = '';

		const form = new FormData();
		form.append('id', editingCard.id);
		form.append('name', editCardName.trim());
		form.append('cardNumber', editCardNumber.trim());

		try {
			const res = await fetch('/settings?/updatePaymentAccount', {
				method: 'POST',
				body: form
			});

			const result = (await res.json().catch(() => null)) as any;
			if (result?.type === 'success' || res.ok) {
				editingCard = null;
				cardSuccess = 'Payment card updated successfully!';
				await invalidateAll();
			} else {
				cardError = result?.data?.error || 'Failed to update payment card.';
			}
		} catch (err: any) {
			cardError = err?.message || 'Network error.';
		} finally {
			isUpdatingCard = false;
		}
	}

	async function handleDeleteCard(id: string) {
		if (data.paymentAccounts.length <= 1) {
			alert(
				'Cannot delete the only payment card. Every company or personal profile must maintain at least one payment method.'
			);
			return;
		}

		if (!confirm('Are you sure you want to delete this payment card?')) return;
		cardError = '';
		cardSuccess = '';

		const form = new FormData();
		form.append('id', id);

		try {
			const res = await fetch('/settings?/deletePaymentAccount', {
				method: 'POST',
				body: form
			});

			const result = (await res.json().catch(() => null)) as any;
			if (result?.type === 'success' || res.ok) {
				cardSuccess = 'Payment card removed.';
				await invalidateAll();
			} else {
				cardError = result?.data?.error || 'Failed to delete payment card.';
			}
		} catch (err: any) {
			cardError = err?.message || 'Network error.';
		}
	}

	async function handleSetDefaultCard(id: string) {
		cardError = '';
		cardSuccess = '';

		const form = new FormData();
		form.append('id', id);

		try {
			const res = await fetch('/settings?/setDefaultPaymentAccount', {
				method: 'POST',
				body: form
			});

			const result = (await res.json().catch(() => null)) as any;
			if (result?.type === 'success' || res.ok) {
				cardSuccess = 'Default payment card updated!';
				await invalidateAll();
			} else {
				cardError = result?.data?.error || 'Failed to update default payment card.';
			}
		} catch (err: any) {
			cardError = err?.message || 'Network error.';
		}
	}
</script>

<svelte:head>
	<title>Settings | Brickwork</title>
</svelte:head>

<div class="mx-auto max-w-4xl space-y-8">
	<div>
		<h1 class="text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">
			Settings & Configuration
		</h1>
		<p class="text-xs text-slate-500 dark:text-slate-400">
			Manage entities, billing cycle rules, categories, and account (AC-05, AC-06)
		</p>
	</div>

	<!-- 1. Billing Cycle Configuration (AC-06) -->
	<section
		class="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<div class="border-b border-slate-100 pb-3 dark:border-slate-800">
			<h2 class="text-base font-bold text-slate-900 dark:text-white">
				Monthly Billing Cycle Rollover (SAST)
			</h2>
			<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
				Defines when monthly budget targets reset. Bounded strictly between day 1 and 28 to prevent
				month-end rollover discrepancies.
			</p>
		</div>

		{#if cycleMessage}
			<div
				class="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
			>
				{cycleMessage}
			</div>
		{/if}

		<form onsubmit={handleSaveCycle} class="max-w-md space-y-4">
			<div>
				<label
					for="cycle-day-input"
					class="mb-1 block text-xs font-bold tracking-wider text-slate-700 uppercase dark:text-slate-300"
				>
					Cycle Start Day of Month (1–28)
				</label>
				<div class="flex items-center space-x-3">
					<input
						id="cycle-day-input"
						type="number"
						min="1"
						max="28"
						required
						bind:value={cycleDay}
						class="input-bordered input w-32 text-base font-bold"
					/>
					<PrimaryActionButton
						type="submit"
						loading={isSavingCycle}
						variant="primary"
						class="h-10 px-5 btn-sm"
					>
						Save Cycle Day
					</PrimaryActionButton>
				</div>
			</div>

			<!-- Dynamic Preview Explanation -->
			<div
				class="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-700/60 dark:bg-slate-800/60 dark:text-slate-300"
			>
				<span class="font-bold text-[#0B2240] dark:text-emerald-400">Live Preview:</span>
				{getCyclePreview(cycleDay)}
			</div>
		</form>
	</section>

	<!-- 2. Company / Entity Management (AC-05) -->
	<section
		class="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<div
			class="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800"
		>
			<div>
				<h2 class="text-base font-bold text-slate-900 dark:text-white">
					Company Entities & Profiles
				</h2>
				<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
					Switch between your Personal profile and registered business entities (AC-05).
				</p>
			</div>
		</div>

		{#if companyError}
			<div class="alert rounded-xl p-3 text-xs alert-error">
				<span>{companyError}</span>
			</div>
		{/if}

		<!-- Company Entities List -->
		<div class="divide-y divide-slate-100 dark:divide-slate-800">
			{#each data.companies as comp (comp.id)}
				<div class="flex items-center justify-between gap-3 py-3">
					<div class="flex items-center space-x-3">
						<span class="h-3 w-3 rounded-full {comp.isPersonal ? 'bg-emerald-500' : 'bg-blue-600'}"
						></span>
						<div>
							<div class="flex items-center space-x-2">
								<span class="text-sm font-bold text-slate-900 dark:text-white">{comp.name}</span>
								{#if comp.isPersonal}
									<span
										class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800"
									>
										Personal
									</span>
								{:else if !comp.isOwner}
									<span
										class="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-950 dark:text-purple-300"
									>
										Collaborator
									</span>
								{/if}
								{#if comp.id === data.activeCompany.id}
									<span
										class="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
									>
										Active
									</span>
								{/if}
							</div>
						</div>
					</div>

					<div class="flex items-center space-x-1">
						{#if !comp.isPersonal && comp.isOwner}
							<button
								type="button"
								onclick={() => {
									editingCompany = comp;
									editCompanyName = comp.name;
								}}
								class="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
								aria-label="Edit {comp.name}"
							>
								<svg
									class="h-4 w-4"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
								>
									<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
									<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
								</svg>
							</button>

							<button
								type="button"
								onclick={() => handleDeleteCompany(comp.id)}
								class="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
								aria-label="Delete {comp.name}"
							>
								<svg
									class="h-4 w-4"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
								>
									<polyline points="3 6 5 6 21 6"></polyline>
									<path
										d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
									></path>
								</svg>
							</button>
						{/if}
					</div>
				</div>
			{/each}
		</div>

		<!-- Add Company Form -->
		<form
			onsubmit={handleCreateCompany}
			class="flex flex-col items-center gap-3 border-t border-slate-100 pt-4 sm:flex-row dark:border-slate-800"
		>
			<input
				type="text"
				bind:value={newCompanyName}
				placeholder="New Company Name (e.g. Apex Consulting)"
				required
				class="input-bordered input h-10 w-full text-xs font-semibold input-sm sm:max-w-xs"
			/>
			<button
				type="submit"
				disabled={isCreatingCompany}
				class="btn h-10 w-full bg-[#0B2240] px-4 text-xs font-bold text-white btn-sm hover:bg-[#132f54] sm:w-auto"
			>
				{#if isCreatingCompany}
					<span class="loading loading-xs loading-spinner"></span>
				{/if}
				<span>+ Add Company Entity</span>
			</button>
		</form>
	</section>

	<!-- 3. Spend Categories & Budget Targets (AC-06) -->
	<section
		class="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<div
			class="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800"
		>
			<div>
				<h2 class="text-base font-bold text-slate-900 dark:text-white">
					Categories & Monthly Budget Targets ({data.activeCompany.name})
				</h2>
				<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
					Configure monthly spend thresholds in integer ZAR cents for the active profile (AC-06).
				</p>
			</div>

			{#if data.activeCompany.canManageCategories}
				<button
					type="button"
					onclick={() => (showAddCategory = true)}
					class="btn bg-[#0B2240] text-xs font-bold text-white btn-sm hover:bg-[#132f54]"
				>
					+ Add Category
				</button>
			{/if}
		</div>

		{#if !data.activeCompany.canManageCategories}
			<div
				class="flex items-center space-x-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
			>
				<svg
					class="h-4 w-4 shrink-0 text-amber-600"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line
						x1="12"
						y1="16"
						x2="12.01"
						y2="16"
					></line></svg
				>
				<span
					>View-only: Category & budget target management permission is not granted for your role.
					Contact the company owner.</span
				>
			</div>
		{/if}

		{#if catError}
			<div class="alert rounded-xl p-3 text-xs alert-error">
				<span>{catError}</span>
			</div>
		{/if}

		<!-- Add Category Form Dialog -->
		{#if showAddCategory && data.activeCompany.canManageCategories}
			<form
				onsubmit={handleCreateCategory}
				class="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50"
			>
				<h3 class="text-xs font-bold tracking-wider text-slate-800 uppercase dark:text-slate-200">
					New Category for {data.activeCompany.name}
				</h3>

				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div>
						<label for="new-cat-name" class="mb-1 block text-xs font-semibold">Category Name</label>
						<input
							id="new-cat-name"
							type="text"
							required
							bind:value={newCatName}
							placeholder="e.g. Marketing"
							class="input-bordered input h-10 w-full text-xs input-sm"
						/>
					</div>

					<div>
						<CurrencyInputField
							bind:valueCents={newCatTargetCents}
							label="Monthly Target (ZAR)"
							id="new-cat-target"
							required
						/>
					</div>
				</div>

				<div>
					<span class="mb-1 block text-xs font-semibold">Color Badge</span>
					<div class="flex items-center space-x-2">
						{#each PRESET_COLORS as color}
							<button
								type="button"
								onclick={() => (newCatColor = color)}
								class="h-7 w-7 rounded-full transition-transform {newCatColor === color
									? 'scale-110 ring-2 ring-slate-900 ring-offset-2'
									: ''}"
								style="background-color: {color}"
								aria-label="Select color {color}"
							></button>
						{/each}
					</div>
				</div>

				<div class="flex items-center justify-end space-x-2 pt-2">
					<button
						type="button"
						onclick={() => (showAddCategory = false)}
						class="btn btn-ghost text-xs btn-sm"
					>
						Cancel
					</button>
					<button
						type="submit"
						disabled={isCreatingCat}
						class="btn bg-[#0B2240] text-xs font-bold text-white btn-sm"
					>
						Save Category
					</button>
				</div>
			</form>
		{/if}

		<!-- Category List Table -->
		<div class="divide-y divide-slate-100 dark:divide-slate-800">
			{#each data.categories as cat (cat.id)}
				<div class="flex items-center justify-between gap-3 py-3">
					<div class="flex items-center space-x-3">
						<span class="h-3.5 w-3.5 shrink-0 rounded-full" style="background-color: {cat.colorHex}"
						></span>
						<div>
							<span class="text-sm font-bold text-slate-900 dark:text-white">{cat.name}</span>
						</div>
					</div>

					<div class="flex items-center space-x-4">
						<span
							class="text-xs font-bold text-slate-700 tabular-nums sm:text-sm dark:text-slate-300"
						>
							{centsToZar(cat.monthlyTargetCents)} / mo
						</span>

						{#if data.activeCompany.canManageCategories}
							<div class="flex items-center space-x-1">
								<button
									type="button"
									onclick={() => startEditCat(cat)}
									class="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
									aria-label="Edit {cat.name}"
								>
									<svg
										class="h-4 w-4"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
									>
										<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
										<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
									</svg>
								</button>

								<button
									type="button"
									onclick={() => handleDeleteCategory(cat.id)}
									class="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
									aria-label="Delete {cat.name}"
								>
									<svg
										class="h-4 w-4"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
									>
										<polyline points="3 6 5 6 21 6"></polyline>
										<path
											d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
										></path>
									</svg>
								</button>
							</div>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</section>

	<!-- 4. Payment Cards & Accounts (AC-20) -->
	<section
		class="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<div
			class="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800"
		>
			<div>
				<h2 class="text-base font-bold text-slate-900 dark:text-white">
					Payment Cards & Accounts ({data.activeCompany.name})
				</h2>
				<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
					Manage payment cards and bank accounts for {data.activeCompany.name}. The default card is
					pre-selected when capturing receipts (AC-20).
				</p>
			</div>

			{#if data.activeCompany.isOwner}
				<button
					type="button"
					onclick={() => {
						showAddCard = !showAddCard;
						cardError = '';
						cardSuccess = '';
					}}
					class="btn bg-[#0B2240] text-xs font-bold text-white btn-sm hover:bg-[#132f54]"
				>
					{showAddCard ? 'Cancel' : '+ Add Card'}
				</button>
			{/if}
		</div>

		{#if !data.activeCompany.isOwner}
			<div
				class="flex items-center space-x-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-700/60 dark:bg-slate-800/60 dark:text-slate-300"
			>
				<svg
					class="h-4 w-4 shrink-0 text-blue-500"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line
						x1="12"
						y1="8"
						x2="12.01"
						y2="8"
					></line></svg
				>
				<span>View-only: Only the company owner can manage payment cards and accounts.</span>
			</div>
		{/if}

		{#if cardError}
			<div class="alert rounded-xl p-3 text-xs alert-error">
				<span>{cardError}</span>
			</div>
		{/if}

		{#if cardSuccess}
			<div class="alert rounded-xl p-3 text-xs alert-success">
				<span>{cardSuccess}</span>
			</div>
		{/if}

		<!-- Add Card Form -->
		{#if showAddCard && data.activeCompany.isOwner}
			<form
				onsubmit={handleCreateCard}
				class="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50"
			>
				<h3 class="text-xs font-bold tracking-wider text-slate-800 uppercase dark:text-slate-200">
					Add Payment Card / Account for {data.activeCompany.name}
				</h3>

				<div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
					<div>
						<label for="new-card-name" class="mb-1 block text-xs font-semibold"
							>Card / Account Name</label
						>
						<input
							id="new-card-name"
							type="text"
							required
							bind:value={newCardName}
							placeholder="e.g. FNB Credit Card, Capitec Debit"
							class="input-bordered input h-10 w-full text-xs input-sm"
						/>
					</div>

					<div>
						<label for="new-card-number" class="mb-1 block text-xs font-semibold">
							Card Digits / Number <span class="font-normal text-slate-400">(Optional)</span>
						</label>
						<input
							id="new-card-number"
							type="text"
							bind:value={newCardNumber}
							placeholder="e.g. 5851 or last 4 digits"
							class="input-bordered input h-10 w-full font-mono text-xs input-sm"
						/>
					</div>
				</div>

				<div class="flex items-center space-x-2 py-1">
					<input
						id="new-card-default-toggle"
						type="checkbox"
						bind:checked={newCardIsDefault}
						class="toggle toggle-primary toggle-sm"
					/>
					<label
						for="new-card-default-toggle"
						class="cursor-pointer text-xs font-semibold text-slate-700 select-none dark:text-slate-300"
					>
						Set as default card
					</label>
				</div>

				<div class="flex items-center justify-end space-x-2 pt-2">
					<button
						type="button"
						onclick={() => (showAddCard = false)}
						class="btn btn-ghost text-xs btn-sm"
					>
						Cancel
					</button>
					<button
						type="submit"
						disabled={isCreatingCard}
						class="btn bg-[#0B2240] text-xs font-bold text-white btn-sm"
					>
						{#if isCreatingCard}
							<span class="loading loading-xs loading-spinner"></span>
						{/if}
						Save Card
					</button>
				</div>
			</form>
		{/if}

		<!-- Cards List -->
		<div class="divide-y divide-slate-100 dark:divide-slate-800">
			{#if !data.paymentAccounts || data.paymentAccounts.length === 0}
				<div class="py-4 text-center text-xs text-slate-400">
					No payment cards configured. Click "+ Add Card" above to add one.
				</div>
			{:else}
				{#each data.paymentAccounts as card (card.id)}
					<div class="flex items-center justify-between gap-3 py-3">
						<div class="flex items-center space-x-3">
							<div
								class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
							>
								<svg
									class="h-5 w-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
								>
									<rect width="20" height="14" x="2" y="5" rx="2" />
									<line x1="2" x2="22" y1="10" y2="10" />
								</svg>
							</div>

							<div>
								<div class="flex items-center space-x-2">
									<span class="text-sm font-bold text-slate-900 dark:text-white">{card.name}</span>
									{#if card.cardNumber}
										<span
											class="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
										>
											•••• {card.cardNumber.length > 4
												? card.cardNumber.slice(-4)
												: card.cardNumber}
										</span>
									{/if}
									{#if card.isDefault}
										<span
											class="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
										>
											Default
										</span>
									{/if}
								</div>
							</div>
						</div>

						<div class="flex items-center space-x-2">
							{#if data.activeCompany.isOwner}
								{#if !card.isDefault}
									<button
										type="button"
										onclick={() => handleSetDefaultCard(card.id)}
										class="btn btn-ghost text-[11px] font-semibold text-slate-600 btn-xs hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400"
										title="Set as primary payment method"
									>
										Make Default
									</button>
								{/if}

								<button
									type="button"
									onclick={() => startEditCard(card)}
									class="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
									aria-label="Edit {card.name}"
								>
									<svg
										class="h-4 w-4"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
									>
										<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
										<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
									</svg>
								</button>

								<button
									type="button"
									onclick={() => handleDeleteCard(card.id)}
									disabled={data.paymentAccounts.length <= 1}
									class="rounded-lg p-1.5 {data.paymentAccounts.length <= 1
										? 'cursor-not-allowed text-slate-200 dark:text-slate-700'
										: 'text-slate-400 hover:text-rose-600'}"
									aria-label="Delete {card.name}"
									title={data.paymentAccounts.length <= 1
										? 'Cannot delete the only card for this entity'
										: 'Delete payment card'}
								>
									<svg
										class="h-4 w-4"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
									>
										<polyline points="3 6 5 6 21 6"></polyline>
										<path
											d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
										></path>
									</svg>
								</button>
							{/if}
						</div>
					</div>
				{/each}
			{/if}
		</div>
	</section>

	<!-- 5. Team Collaboration & Members (AC-15) -->
	{#if !data.activeCompany.isPersonal}
		<section
			class="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
		>
			<div
				class="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800"
			>
				<div>
					<h2 class="text-base font-bold text-slate-900 dark:text-white">
						Company Members & Collaboration ({data.activeCompany.name})
					</h2>
					<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
						Add registered team members to capture expenses and view finances for this company
						(AC-15).
					</p>
				</div>
			</div>

			{#if memberError}
				<div class="alert rounded-xl p-3 text-xs alert-error">
					<span>{memberError}</span>
				</div>
			{/if}

			{#if memberSuccess}
				<div class="alert rounded-xl p-3 text-xs alert-success">
					<span>{memberSuccess}</span>
				</div>
			{/if}

			{#if data.activeCompany.isOwner}
				<!-- Add Member Form -->
				<form
					onsubmit={handleAddMember}
					class="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50"
				>
					<h3 class="text-xs font-bold tracking-wider text-slate-800 uppercase dark:text-slate-200">
						Add Collaborator by Email
					</h3>

					<div class="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
						<div class="w-full flex-1">
							<input
								type="email"
								required
								bind:value={newMemberEmail}
								placeholder="colleague@company.co.za"
								class="input-bordered input h-10 w-full text-xs input-sm"
							/>
						</div>

						<div class="flex shrink-0 items-center space-x-2 py-1">
							<input
								id="can-manage-cat-toggle"
								type="checkbox"
								bind:checked={newMemberCanManageCategories}
								class="toggle toggle-primary toggle-sm"
							/>
							<label
								for="can-manage-cat-toggle"
								class="cursor-pointer text-xs font-semibold text-slate-700 select-none dark:text-slate-300"
							>
								Allow managing categories & targets
							</label>
						</div>

						<button
							type="submit"
							disabled={isAddingMember}
							class="btn h-10 w-full shrink-0 bg-[#0B2240] px-4 text-xs font-bold text-white btn-sm hover:bg-[#132f54] sm:w-auto"
						>
							{#if isAddingMember}
								<span class="loading loading-xs loading-spinner"></span>
							{/if}
							<span>+ Add Member</span>
						</button>
					</div>
					<p class="text-[11px] text-slate-500">
						Note: The user must already have a registered account on Brickwork.
					</p>
				</form>
			{:else}
				<div
					class="flex items-center space-x-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-700/60 dark:bg-slate-800/60 dark:text-slate-300"
				>
					<svg
						class="h-4 w-4 shrink-0 text-blue-500"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"
						></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg
					>
					<span
						>You are collaborating on this company as a Member. Only the company owner can add or
						remove team members.</span
					>
				</div>
			{/if}

			<!-- Members List -->
			<div class="divide-y divide-slate-100 dark:divide-slate-800">
				{#if data.members.length === 0}
					<div class="py-4 text-center text-xs text-slate-400">
						No external members added yet. Add a colleague using the form above.
					</div>
				{:else}
					{#each data.members as member (member.id)}
						<div class="flex items-center justify-between gap-3 py-3">
							<div class="flex items-center space-x-3">
								<div
									class="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700 uppercase dark:bg-slate-800 dark:text-slate-300"
								>
									{member.userName.charAt(0) || 'U'}
								</div>
								<div>
									<div class="flex items-center space-x-2">
										<span class="text-sm font-bold text-slate-900 dark:text-white"
											>{member.userName}</span
										>
										<span
											class="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-950 dark:text-purple-300"
										>
											Member
										</span>
									</div>
									<p class="text-xs text-slate-500">{member.userEmail}</p>
								</div>
							</div>

							<div class="flex items-center space-x-3">
								{#if data.activeCompany.isOwner}
									<!-- Owner can toggle permission -->
									<button
										type="button"
										onclick={() =>
											handleToggleMemberPermission(member.id, member.canManageCategories)}
										class="flex items-center space-x-1.5 rounded border px-2 py-1 text-xs font-semibold transition-colors {member.canManageCategories
											? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50'
											: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800'}"
										title="Click to toggle category management permission"
									>
										<span
											class="h-2 w-2 rounded-full {member.canManageCategories
												? 'bg-emerald-500'
												: 'bg-slate-400'}"
										></span>
										<span
											>{member.canManageCategories
												? 'Can Manage Categories'
												: 'Read-Only Categories'}</span
										>
									</button>

									<button
										type="button"
										onclick={() => handleRemoveMember(member.id)}
										class="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
										aria-label="Remove {member.userName}"
									>
										<svg
											class="h-4 w-4"
											viewBox="0 0 24 24"
											fill="none"
											stroke="currentColor"
											stroke-width="2"
										>
											<polyline points="3 6 5 6 21 6"></polyline>
											<path
												d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
											></path>
										</svg>
									</button>
								{:else}
									<span
										class="rounded px-2 py-1 text-xs font-semibold {member.canManageCategories
											? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50'
											: 'bg-slate-100 text-slate-600 dark:bg-slate-800'}"
									>
										{member.canManageCategories ? 'Can Manage Categories' : 'Read-Only Categories'}
									</span>
								{/if}
							</div>
						</div>
					{/each}
				{/if}
			</div>
		</section>
	{/if}

	<!-- 6. AI OCR Extraction Accuracy & Audit Metrics (AC-23) -->
	<section
		class="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<div
			class="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 md:flex-row md:items-center dark:border-slate-800"
		>
			<div>
				<div class="flex items-center space-x-2">
					<h2 class="text-base font-bold text-slate-900 dark:text-white">
						AI Receipt OCR Extraction Accuracy
					</h2>
					<span
						class="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
					>
						AC-23
					</span>
				</div>
				<p class="mt-1 max-w-2xl text-xs text-slate-500 dark:text-slate-400">
					Audits AI receipt parsing accuracy against your saved expense edits. Full Success
					indicates all 4 fields (Vendor, Amount, Date, Category) matched your final submission.
					Partial Fail indicates 1–3 fields were modified, and Total Fail means all 4 fields were
					changed.
				</p>
			</div>

			<!-- Filter tabs -->
			<div
				class="flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800/80"
			>
				<button
					type="button"
					onclick={() => (ocrStatusFilter = 'all')}
					class="rounded-lg px-2.5 py-1 transition-all {ocrStatusFilter === 'all'
						? 'bg-white font-bold text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
						: 'text-slate-500 hover:text-slate-900 dark:hover:text-white'}"
				>
					All ({data.ocrStats?.totalScans ?? 0})
				</button>
				<button
					type="button"
					onclick={() => (ocrStatusFilter = 'full_success')}
					class="rounded-lg px-2.5 py-1 transition-all {ocrStatusFilter === 'full_success'
						? 'bg-emerald-500 font-bold text-white shadow-xs'
						: 'text-emerald-700 hover:text-emerald-900 dark:text-emerald-400'}"
				>
					Success ({data.ocrStats?.fullSuccessCount ?? 0})
				</button>
				<button
					type="button"
					onclick={() => (ocrStatusFilter = 'partial_fail')}
					class="rounded-lg px-2.5 py-1 transition-all {ocrStatusFilter === 'partial_fail'
						? 'bg-amber-500 font-bold text-white shadow-xs'
						: 'text-amber-700 hover:text-amber-900 dark:text-amber-400'}"
				>
					Partial ({data.ocrStats?.partialFailCount ?? 0})
				</button>
				<button
					type="button"
					onclick={() => (ocrStatusFilter = 'total_fail')}
					class="rounded-lg px-2.5 py-1 transition-all {ocrStatusFilter === 'total_fail'
						? 'bg-rose-500 font-bold text-white shadow-xs'
						: 'text-rose-700 hover:text-rose-900 dark:text-rose-400'}"
				>
					Fail ({data.ocrStats?.totalFailCount ?? 0})
				</button>
			</div>
		</div>

		<!-- Aggregate Metric Cards -->
		<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
			<!-- Total Scans -->
			<div
				class="space-y-1 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
			>
				<span
					class="text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400"
					>Total Scans</span
				>
				<div class="text-2xl font-black text-slate-900 dark:text-white">
					{data.ocrStats?.totalScans ?? 0}
				</div>
				<p class="text-[10px] text-slate-500">Historical analyzed receipts</p>
			</div>

			<!-- Full Success Rate -->
			<div
				class="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20"
			>
				<div class="flex items-center justify-between">
					<span
						class="text-[11px] font-bold tracking-wider text-emerald-700 uppercase dark:text-emerald-400"
						>Full Success</span
					>
					<span
						class="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200"
					>
						0 changes
					</span>
				</div>
				<div class="text-2xl font-black text-emerald-700 dark:text-emerald-400">
					{data.ocrStats?.fullSuccessRate ?? 0}%
				</div>
				<p class="text-[10px] text-emerald-600 dark:text-emerald-500">
					{data.ocrStats?.fullSuccessCount ?? 0} of {data.ocrStats?.totalScans ?? 0} receipts accurate
				</p>
			</div>

			<!-- Partial Fail Rate -->
			<div
				class="space-y-1 rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-900/60 dark:bg-amber-950/20"
			>
				<div class="flex items-center justify-between">
					<span
						class="text-[11px] font-bold tracking-wider text-amber-700 uppercase dark:text-amber-400"
						>Partial Fail</span
					>
					<span
						class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-200"
					>
						1–3 changes
					</span>
				</div>
				<div class="text-2xl font-black text-amber-700 dark:text-amber-400">
					{data.ocrStats?.partialFailRate ?? 0}%
				</div>
				<p class="text-[10px] text-amber-600 dark:text-amber-500">
					{data.ocrStats?.partialFailCount ?? 0} of {data.ocrStats?.totalScans ?? 0} required tweaks
				</p>
			</div>

			<!-- Total Fail Rate -->
			<div
				class="space-y-1 rounded-xl border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/60 dark:bg-rose-950/20"
			>
				<div class="flex items-center justify-between">
					<span
						class="text-[11px] font-bold tracking-wider text-rose-700 uppercase dark:text-rose-400"
						>Total Fail</span
					>
					<span
						class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:bg-rose-900 dark:text-rose-200"
					>
						4 changes
					</span>
				</div>
				<div class="text-2xl font-black text-rose-700 dark:text-rose-400">
					{data.ocrStats?.totalFailRate ?? 0}%
				</div>
				<p class="text-[10px] text-rose-600 dark:text-rose-500">
					{data.ocrStats?.totalFailCount ?? 0} of {data.ocrStats?.totalScans ?? 0} all fields changed
				</p>
			</div>
		</div>

		<!-- Field-by-Field Accuracy Rates -->
		<div
			class="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50 p-3 md:grid-cols-4 dark:border-slate-800 dark:bg-slate-800/50"
		>
			<div class="flex items-center justify-between px-2">
				<span class="text-xs font-semibold text-slate-600 dark:text-slate-400">Vendor:</span>
				<span
					class="font-mono text-xs font-bold {(data.ocrStats?.vendorAccuracyRate ?? 0) >= 80
						? 'text-emerald-600 dark:text-emerald-400'
						: 'text-amber-600 dark:text-amber-400'}"
				>
					{data.ocrStats?.vendorAccuracyRate ?? 0}%
				</span>
			</div>
			<div class="flex items-center justify-between px-2">
				<span class="text-xs font-semibold text-slate-600 dark:text-slate-400">Amount:</span>
				<span
					class="font-mono text-xs font-bold {(data.ocrStats?.amountAccuracyRate ?? 0) >= 80
						? 'text-emerald-600 dark:text-emerald-400'
						: 'text-amber-600 dark:text-amber-400'}"
				>
					{data.ocrStats?.amountAccuracyRate ?? 0}%
				</span>
			</div>
			<div class="flex items-center justify-between px-2">
				<span class="text-xs font-semibold text-slate-600 dark:text-slate-400">Date:</span>
				<span
					class="font-mono text-xs font-bold {(data.ocrStats?.dateAccuracyRate ?? 0) >= 80
						? 'text-emerald-600 dark:text-emerald-400'
						: 'text-amber-600 dark:text-amber-400'}"
				>
					{data.ocrStats?.dateAccuracyRate ?? 0}%
				</span>
			</div>
			<div class="flex items-center justify-between px-2">
				<span class="text-xs font-semibold text-slate-600 dark:text-slate-400">Category:</span>
				<span
					class="font-mono text-xs font-bold {(data.ocrStats?.categoryAccuracyRate ?? 0) >= 80
						? 'text-emerald-600 dark:text-emerald-400'
						: 'text-amber-600 dark:text-amber-400'}"
				>
					{data.ocrStats?.categoryAccuracyRate ?? 0}%
				</span>
			</div>
		</div>

		<!-- Historical Audit Log Table -->
		<div class="space-y-2">
			<div class="flex items-center justify-between">
				<h3 class="text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
					Extraction Audit History ({filteredOcrLogs.length} scans)
				</h3>
				<span class="hidden text-[11px] text-slate-400 sm:inline">
					Strike-through indicates fields user modified
				</span>
			</div>

			<div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
				<table class="w-full text-left text-xs">
					<thead
						class="border-b border-slate-200 bg-slate-100/80 text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400"
					>
						<tr>
							<th class="px-3.5 py-3 whitespace-nowrap">Scanned</th>
							<th class="px-3 py-3 whitespace-nowrap">Result</th>
							<th class="px-3 py-3">Vendor</th>
							<th class="px-3 py-3">Amount</th>
							<th class="px-3 py-3">Date</th>
							<th class="px-3 py-3">Category</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-100 dark:divide-slate-800">
						{#if filteredOcrLogs.length === 0}
							<tr>
								<td colspan="6" class="py-8 text-center text-slate-400">
									{#if data.ocrLogs?.length === 0}
										No receipt scans recorded yet for {data.activeCompany.name}. Capture a receipt
										to populate accuracy metrics.
									{:else}
										No receipts found for filter "{ocrStatusFilter}".
									{/if}
								</td>
							</tr>
						{:else}
							{#each filteredOcrLogs as log (log.id)}
								<tr class="transition-colors hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
									<!-- Timestamp -->
									<td
										class="px-3.5 py-3 font-mono text-[11px] whitespace-nowrap text-slate-600 dark:text-slate-400"
									>
										{formatLogTimestamp(log.createdAt)}
									</td>

									<!-- Status Badge -->
									<td class="px-3 py-3 whitespace-nowrap">
										{#if log.status === 'full_success'}
											<span
												class="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
											>
												<svg
													class="h-3 w-3 text-emerald-600"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="2.5"><polyline points="20 6 9 17 4 12" /></svg
												>
												Full Success (0/4)
											</span>
										{:else if log.status === 'partial_fail'}
											<span
												class="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/80 dark:text-amber-300"
											>
												<svg
													class="h-3 w-3 text-amber-600"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="2"
													><path
														d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
													/><line x1="12" y1="9" x2="12" y2="13" /><line
														x1="12"
														y1="17"
														x2="12.01"
														y2="17"
													/></svg
												>
												Partial Fail ({log.fieldsChangedCount}/4)
											</span>
										{:else}
											<span
												class="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:border-rose-800 dark:bg-rose-950/80 dark:text-rose-300"
											>
												<svg
													class="h-3 w-3 text-rose-600"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="2"
													><circle cx="12" cy="12" r="10" /><line
														x1="15"
														y1="9"
														x2="9"
														y2="15"
													/><line x1="9" y1="9" x2="15" y2="15" /></svg
												>
												Total Fail (4/4)
											</span>
										{/if}
									</td>

									<!-- Vendor Name -->
									<td class="max-w-[170px] px-3 py-3">
										{#if log.vendorChanged}
											<div class="space-y-0.5">
												<div
													class="truncate text-[10px] text-slate-400 line-through"
													title="AI Extracted: {log.vendorExtracted || 'Unknown'}"
												>
													{log.vendorExtracted || 'Unknown'}
												</div>
												<div
													class="flex items-center gap-1 truncate font-bold text-amber-700 dark:text-amber-400"
													title="Saved: {log.vendorFinal}"
												>
													<span class="font-normal text-slate-400">→</span>
													{log.vendorFinal}
												</div>
											</div>
										{:else}
											<div
												class="flex items-center gap-1 truncate font-semibold text-emerald-700 dark:text-emerald-400"
												title={log.vendorFinal}
											>
												<svg
													class="h-3 w-3 shrink-0 text-emerald-500"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="2"><polyline points="20 6 9 17 4 12" /></svg
												>
												<span class="truncate">{log.vendorFinal}</span>
											</div>
										{/if}
									</td>

									<!-- Amount -->
									<td class="px-3 py-3 font-mono whitespace-nowrap">
										{#if log.amountChanged}
											<div class="space-y-0.5">
												<div class="text-[10px] text-slate-400 line-through">
													{centsToZar(log.amountExtractedCents ?? 0)}
												</div>
												<div
													class="flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400"
												>
													<span class="font-normal text-slate-400">→</span>
													{centsToZar(log.amountFinalCents)}
												</div>
											</div>
										{:else}
											<div
												class="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400"
											>
												<svg
													class="h-3 w-3 shrink-0 text-emerald-500"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="2"><polyline points="20 6 9 17 4 12" /></svg
												>
												<span>{centsToZar(log.amountFinalCents)}</span>
											</div>
										{/if}
									</td>

									<!-- Date -->
									<td class="px-3 py-3 font-mono whitespace-nowrap">
										{#if log.dateChanged}
											<div class="space-y-0.5">
												<div class="text-[10px] text-slate-400 line-through">
													{log.dateExtracted || 'None'}
												</div>
												<div
													class="flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400"
												>
													<span class="font-normal text-slate-400">→</span>
													{log.dateFinal}
												</div>
											</div>
										{:else}
											<div
												class="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400"
											>
												<svg
													class="h-3 w-3 shrink-0 text-emerald-500"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="2"><polyline points="20 6 9 17 4 12" /></svg
												>
												<span>{log.dateFinal}</span>
											</div>
										{/if}
									</td>

									<!-- Category -->
									<td class="max-w-[160px] px-3 py-3">
										{#if log.categoryChanged}
											<div class="space-y-0.5">
												<div
													class="truncate text-[10px] text-slate-400 line-through"
													title="AI Extracted: {log.categoryExtractedName}"
												>
													{log.categoryExtractedName}
												</div>
												<div
													class="flex items-center gap-1 truncate font-bold text-amber-700 dark:text-amber-400"
													title="Saved: {log.categoryFinalName}"
												>
													<span class="font-normal text-slate-400">→</span>
													{log.categoryFinalName}
												</div>
											</div>
										{:else}
											<div
												class="flex items-center gap-1 truncate font-semibold text-emerald-700 dark:text-emerald-400"
												title={log.categoryFinalName}
											>
												<svg
													class="h-3 w-3 shrink-0 text-emerald-500"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="2"><polyline points="20 6 9 17 4 12" /></svg
												>
												<span class="truncate">{log.categoryFinalName}</span>
											</div>
										{/if}
									</td>
								</tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>
		</div>
	</section>

	<!-- 7. User Profile & Sign Out -->
	<section
		class="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
	>
		<div class="border-b border-slate-100 pb-3 dark:border-slate-800">
			<h2 class="text-base font-bold text-slate-900 dark:text-white">Account & Authentication</h2>
			<p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
				Logged in as {data.user.email} (Role: {data.user.role || 'main_member'})
			</p>
		</div>

		<div class="flex items-center justify-between pt-2">
			<div>
				<p class="text-sm font-bold text-slate-900 dark:text-white">{data.user.name}</p>
				<p class="text-xs text-slate-500">{data.user.email}</p>
			</div>

			<form action="/logout" method="POST">
				<button
					type="submit"
					class="btn border-rose-300 btn-outline text-xs font-bold text-rose-600 btn-sm hover:border-rose-400 hover:bg-rose-50"
				>
					Sign Out of Brickwork
				</button>
			</form>
		</div>
	</section>
</div>

<!-- Edit Category Modal -->
{#if editingCat}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
	>
		<div
			class="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
		>
			<h3 class="text-base font-bold text-slate-900 dark:text-white">
				Edit Category: {editingCat.name}
			</h3>

			<form onsubmit={handleUpdateCategory} class="space-y-4">
				<div>
					<label for="edit-cat-name" class="mb-1 block text-xs font-semibold">Category Name</label>
					<input
						id="edit-cat-name"
						type="text"
						required
						bind:value={editCatName}
						class="input-bordered input h-11 w-full bg-slate-50 text-sm dark:bg-slate-800"
					/>
				</div>

				<div>
					<CurrencyInputField
						bind:valueCents={editCatTargetCents}
						label="Monthly Budget Target (ZAR)"
						id="edit-cat-target"
						required
					/>
				</div>

				<div>
					<span class="mb-1 block text-xs font-semibold">Color Badge</span>
					<div class="flex items-center space-x-2">
						{#each PRESET_COLORS as color}
							<button
								type="button"
								onclick={() => (editCatColor = color)}
								class="h-7 w-7 rounded-full transition-transform {editCatColor === color
									? 'scale-110 ring-2 ring-slate-900 ring-offset-2'
									: ''}"
								style="background-color: {color}"
								aria-label="Select color {color}"
							></button>
						{/each}
					</div>
				</div>

				<div class="flex items-center justify-end space-x-3 pt-2">
					<button type="button" onclick={() => (editingCat = null)} class="btn btn-ghost btn-sm">
						Cancel
					</button>
					<PrimaryActionButton
						type="submit"
						loading={isUpdatingCat}
						variant="primary"
						class="btn-sm"
					>
						Save Changes
					</PrimaryActionButton>
				</div>
			</form>
		</div>
	</div>
{/if}

<!-- Edit Company Modal -->
{#if editingCompany}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
	>
		<div
			class="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
		>
			<h3 class="text-base font-bold text-slate-900 dark:text-white">Rename Company Entity</h3>

			<form onsubmit={handleUpdateCompany} class="space-y-4">
				<div>
					<label for="edit-comp-name" class="mb-1 block text-xs font-semibold">Company Name</label>
					<input
						id="edit-comp-name"
						type="text"
						required
						bind:value={editCompanyName}
						class="input-bordered input h-11 w-full bg-slate-50 text-sm font-semibold dark:bg-slate-800"
					/>
				</div>

				<div class="flex items-center justify-end space-x-3 pt-2">
					<button
						type="button"
						onclick={() => (editingCompany = null)}
						class="btn btn-ghost btn-sm"
					>
						Cancel
					</button>
					<PrimaryActionButton
						type="submit"
						loading={isUpdatingCompany}
						variant="primary"
						class="btn-sm"
					>
						Save
					</PrimaryActionButton>
				</div>
			</form>
		</div>
	</div>
{/if}

<!-- Edit Payment Card Modal -->
{#if editingCard}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
	>
		<div
			class="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
		>
			<h3 class="text-base font-bold text-slate-900 dark:text-white">Rename Payment Card</h3>

			<form onsubmit={handleUpdateCard} class="space-y-4">
				<div>
					<label for="edit-card-name" class="mb-1 block text-xs font-semibold"
						>Card / Account Name</label
					>
					<input
						id="edit-card-name"
						type="text"
						required
						bind:value={editCardName}
						class="input-bordered input h-11 w-full bg-slate-50 text-sm font-semibold dark:bg-slate-800"
					/>
				</div>

				<div>
					<label for="edit-card-number" class="mb-1 block text-xs font-semibold">
						Card Digits / Number <span class="font-normal text-slate-400">(Optional)</span>
					</label>
					<input
						id="edit-card-number"
						type="text"
						bind:value={editCardNumber}
						placeholder="e.g. 5851 or last 4 digits"
						class="input-bordered input h-11 w-full bg-slate-50 font-mono text-sm dark:bg-slate-800"
					/>
				</div>

				<div class="flex items-center justify-end space-x-3 pt-2">
					<button type="button" onclick={() => (editingCard = null)} class="btn btn-ghost btn-sm">
						Cancel
					</button>
					<PrimaryActionButton
						type="submit"
						loading={isUpdatingCard}
						variant="primary"
						class="btn-sm"
					>
						Save
					</PrimaryActionButton>
				</div>
			</form>
		</div>
	</div>
{/if}
