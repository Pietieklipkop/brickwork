<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Camera, LayoutDashboard, Receipt, Settings } from '@lucide/svelte';

	type TabHref = '/dashboard' | '/capture' | '/expenses' | '/settings';

	interface NavItem {
		label: string;
		href: TabHref;
		icon: 'dashboard' | 'capture' | 'expenses' | 'settings';
	}

	const navItems: NavItem[] = [
		{ label: 'Dashboard', href: '/dashboard', icon: 'dashboard' },
		{ label: 'Capture', href: '/capture', icon: 'capture' },
		{ label: 'Expenses', href: '/expenses', icon: 'expenses' },
		{ label: 'Settings', href: '/settings', icon: 'settings' }
	];

	function isActive(href: string): boolean {
		const currentPath = page.url.pathname;
		if (href === '/dashboard') {
			return currentPath === '/dashboard' || currentPath === '/';
		}
		return currentPath.startsWith(href);
	}
</script>

<nav
	class="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
	aria-label="Mobile application navigation"
>
	<div class="mx-auto flex h-16 max-w-md items-center justify-around px-4">
		{#each navItems as item (item.href)}
			{#if item.icon === 'capture'}
				<!-- Special Prominent Center Shutter Button -->
				<a
					href={resolve(item.href)}
					aria-current={isActive(item.href) ? 'page' : undefined}
					class="group relative -top-3 flex min-h-12 min-w-14 flex-col items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
					aria-label="Capture Receipt at Point of Purchase"
				>
					<div
						class="flex h-14 w-14 items-center justify-center rounded-full bg-navy-900 text-white shadow-lg ring-4 ring-slate-100 transition-all duration-150 group-hover:scale-105 group-active:scale-95 dark:bg-emerald-600 dark:ring-slate-900"
					>
						<Camera class="h-7 w-7" aria-hidden="true" />
					</div>
					<span class="mt-1 text-xs font-bold text-slate-800 dark:text-slate-200"> Capture </span>
				</a>
			{:else}
				<a
					href={resolve(item.href)}
					aria-current={isActive(item.href) ? 'page' : undefined}
					class="group flex min-h-12 min-w-14 flex-col items-center justify-center rounded-lg py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {isActive(
						item.href
					)
						? 'font-bold text-navy-900 dark:text-emerald-400'
						: 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'}"
				>
					{#if item.icon === 'dashboard'}
						<LayoutDashboard
							class="mb-1 h-6 w-6 transition-transform group-active:scale-95"
							aria-hidden="true"
						/>
					{:else if item.icon === 'expenses'}
						<Receipt
							class="mb-1 h-6 w-6 transition-transform group-active:scale-95"
							aria-hidden="true"
						/>
					{:else if item.icon === 'settings'}
						<Settings
							class="mb-1 h-6 w-6 transition-transform group-active:scale-95"
							aria-hidden="true"
						/>
					{/if}

					<span class="text-xs leading-none font-medium">
						{item.label}
					</span>
				</a>
			{/if}
		{/each}
	</div>
</nav>
