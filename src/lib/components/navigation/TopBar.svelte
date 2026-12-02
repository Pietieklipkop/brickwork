<script lang="ts">
	import CompanyDropdown from './CompanyDropdown.svelte';

	interface CompanyOption {
		id: string;
		name: string;
		isPersonal?: boolean;
	}

	interface Props {
		userName?: string;
		companies?: CompanyOption[];
		selectedCompanyId?: string;
		onCompanySelect?: (companyId: string) => void;
	}

	let { userName = '', companies = [], selectedCompanyId = '', onCompanySelect }: Props = $props();
</script>

<header
	class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
>
	<div class="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
		<!-- Left: Brand / Logo -->
		<div class="flex items-center space-x-3">
			<a
				href="/dashboard"
				class="flex items-center space-x-2 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2240]"
			>
				<div
					class="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B2240] text-white shadow-sm"
				>
					<svg
						class="h-4 w-4 text-emerald-400"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.5"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<rect width="18" height="18" x="3" y="3" rx="2" />
						<path d="M3 9h18" />
						<path d="M3 15h18" />
						<path d="M9 3v6" />
						<path d="M15 9v6" />
					</svg>
				</div>
				<span
					class="xs:inline hidden font-mono text-lg font-black tracking-tight text-slate-900 dark:text-slate-100"
				>
					BRICKWORK
				</span>
			</a>

			<!-- Company Dropdown Selector -->
			{#if companies.length > 0}
				<div class="border-l border-slate-200 pl-3 dark:border-slate-800">
					<CompanyDropdown {companies} {selectedCompanyId} onselect={onCompanySelect} />
				</div>
			{/if}
		</div>

		<!-- Right: User Avatar & Logout Action -->
		<div class="flex items-center space-x-2">
			{#if userName}
				<span
					class="hidden max-w-[120px] truncate text-xs font-semibold text-slate-600 sm:inline dark:text-slate-300"
				>
					{userName}
				</span>
			{/if}

			<form action="/logout" method="POST" class="inline">
				<button
					type="submit"
					aria-label="Sign out"
					title="Sign out"
					class="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:hover:bg-slate-800 dark:hover:text-rose-400"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
						<polyline points="16 17 21 12 16 7"></polyline>
						<line x1="21" y1="12" x2="9" y2="12"></line>
					</svg>
				</button>
			</form>
		</div>
	</div>
</header>
