<script lang="ts">
	import { resolve } from '$app/paths';
	import { BrickWall, LogOut } from '@lucide/svelte';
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
	<div class="mx-auto flex h-16 max-w-[75rem] items-center justify-between gap-3 px-4">
		<!-- Left: Brand / Logo -->
		<div class="flex items-center space-x-3">
			<a
				href={resolve('/dashboard')}
				class="flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-md px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
			>
				<div
					class="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-900 text-white shadow-sm"
				>
					<BrickWall class="h-4 w-4 text-emerald-400" aria-hidden="true" />
				</div>
				<span
					class="hidden font-mono text-lg font-black tracking-tight text-slate-900 xs:inline dark:text-slate-100"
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
					class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
				>
					<LogOut class="h-5 w-5" aria-hidden="true" />
				</button>
			</form>
		</div>
	</div>
</header>
