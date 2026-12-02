<script lang="ts">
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

	function select(id: string) {
		selectedCompanyId = id;
		isOpen = false;
		onselect?.(id);
	}
</script>

<div class="relative inline-block text-left">
	<button
		type="button"
		onclick={() => (isOpen = !isOpen)}
		class="inline-flex items-center space-x-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2240] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
		aria-haspopup="true"
		aria-expanded={isOpen}
	>
		<span
			class="h-2.5 w-2.5 rounded-full {selectedCompany?.isPersonal
				? 'bg-emerald-500'
				: 'bg-blue-600'}"
			aria-hidden="true"
		></span>
		<span class="max-w-[140px] truncate">{selectedCompany?.name || 'Select Company'}</span>
		<svg
			class="h-4 w-4 text-slate-400"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<polyline points="6 9 12 15 18 9"></polyline>
		</svg>
	</button>

	{#if isOpen}
		<!-- Backdrop -->
		<div class="fixed inset-0 z-20" onclick={() => (isOpen = false)} role="presentation"></div>

		<!-- Dropdown Menu -->
		<div
			class="absolute left-0 z-30 mt-2 w-56 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"
			role="menu"
		>
			<div class="px-3 py-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
				Switch Profile
			</div>
			<div class="py-1">
				{#each companies as comp}
					<button
						type="button"
						role="menuitem"
						onclick={() => select(comp.id)}
						class="flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 {comp.id ===
						selectedCompanyId
							? 'bg-slate-50 font-bold text-[#0B2240] dark:bg-slate-800/80 dark:text-emerald-400'
							: 'text-slate-700 dark:text-slate-300'}"
					>
						<div class="flex items-center space-x-2 truncate">
							<span
								class="h-2 w-2 rounded-full {comp.isPersonal
									? 'bg-emerald-500'
									: 'bg-blue-600'} shrink-0"
							></span>
							<span class="truncate">{comp.name}</span>
						</div>
						{#if comp.isPersonal}
							<span
								class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800"
							>
								Personal
							</span>
						{/if}
					</button>
				{/each}
			</div>
			<div class="py-1">
				<a
					href="/settings"
					class="block px-3 py-2 text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
					onclick={() => (isOpen = false)}
				>
					+ Manage companies in Settings
				</a>
			</div>
		</div>
	{/if}
</div>
