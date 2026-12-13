<script lang="ts">
	import { resolve } from '$app/paths';
	import { ChevronDown } from '@lucide/svelte';

	interface CompanyOption {
		id: string;
		name: string;
		isPersonal?: boolean;
	}

	interface Props {
		companies: CompanyOption[];
		selectedCompanyId: string;
		onselect?: (companyId: string) => void;
	}

	let { companies = [], selectedCompanyId = $bindable(''), onselect }: Props = $props();

	let selectedCompany = $derived(companies.find((c) => c.id === selectedCompanyId) || companies[0]);

	let isOpen = $state(false);
	let containerRef = $state<HTMLDivElement | null>(null);
	let triggerRef = $state<HTMLButtonElement | null>(null);

	function closeAndRestoreFocus() {
		isOpen = false;
		triggerRef?.focus();
	}

	function select(id: string) {
		closeAndRestoreFocus();
		onselect?.(id);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && isOpen) {
			e.preventDefault();
			closeAndRestoreFocus();
		}
	}

	function handleFocusOut(e: FocusEvent) {
		if (!isOpen) return;
		const nextTarget = e.relatedTarget as Node | null;
		if (!nextTarget || containerRef?.contains(nextTarget)) return;
		isOpen = false;
	}

	function handleWindowFocusIn(e: FocusEvent) {
		if (!isOpen) return;
		if (containerRef && !containerRef.contains(e.target as Node)) {
			isOpen = false;
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} onfocusin={handleWindowFocusIn} />

<div bind:this={containerRef} onfocusout={handleFocusOut} class="relative inline-block text-left">
	<button
		bind:this={triggerRef}
		type="button"
		onclick={() => (isOpen = !isOpen)}
		class="inline-flex min-h-12 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
		aria-haspopup="true"
		aria-expanded={isOpen}
	>
		<span
			class="h-2.5 w-2.5 rounded-full {selectedCompany?.isPersonal
				? 'bg-emerald-600'
				: 'bg-blue-600'}"
			aria-hidden="true"
		></span>
		<span class="max-w-36 truncate">{selectedCompany?.name || 'Select Company'}</span>
		<ChevronDown class="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
	</button>

	{#if isOpen}
		<!-- Backdrop -->
		<div class="fixed inset-0 z-20" onclick={() => (isOpen = false)} role="presentation"></div>

		<!-- Dropdown Panel -->
		<div
			class="absolute left-0 z-30 mt-2 w-60 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
		>
			<div
				class="px-3 py-2 text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
			>
				Switch Profile
			</div>
			<div class="flex flex-col gap-2 p-1.5">
				{#each companies as comp (comp.id)}
					<button
						type="button"
						onclick={() => select(comp.id)}
						aria-current={comp.id === selectedCompanyId ? 'true' : undefined}
						class="flex min-h-12 w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:hover:bg-slate-800 {comp.id ===
						selectedCompanyId
							? 'bg-slate-50 font-bold text-navy-900 dark:bg-slate-800/80 dark:text-emerald-400'
							: 'text-slate-700 dark:text-slate-300'}"
					>
						<div class="flex items-center gap-2 truncate">
							<span
								class="h-2 w-2 shrink-0 rounded-full {comp.isPersonal
									? 'bg-emerald-600'
									: 'bg-blue-600'}"
								aria-hidden="true"
							></span>
							<span class="truncate">{comp.name}</span>
						</div>
						{#if comp.isPersonal}
							<span
								class="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
							>
								Personal
							</span>
						{/if}
					</button>
				{/each}
			</div>
			<div class="p-1.5">
				<a
					href={resolve('/settings')}
					class="flex min-h-12 items-center rounded-lg px-3 py-2 text-xs font-medium text-emerald-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-emerald-400"
					onclick={() => (isOpen = false)}
				>
					+ Manage companies in Settings
				</a>
			</div>
		</div>
	{/if}
</div>
