<script lang="ts">
	import { page } from '$app/state';

	interface NavItem {
		label: string;
		href: string;
		icon: 'dashboard' | 'capture' | 'expenses' | 'settings';
	}

	const navItems: NavItem[] = [
		{ label: 'Dashboard', href: '/dashboard', icon: 'dashboard' },
		{ label: 'Capture', href: '/capture', icon: 'capture' },
		{ label: 'Expenses', href: '/expenses', icon: 'expenses' },
		{ label: 'Settings', href: '/settings', icon: 'settings' }
	];

	function isActive(href: string): boolean {
		const currentPath = page.url.pathname as string;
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
		{#each navItems as item}
			{#if item.icon === 'capture'}
				<!-- Special Prominent Center Shutter Button -->
				<a
					href={item.href}
					class="group relative -top-3 flex flex-col items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
					aria-label="Capture Receipt at Point of Purchase"
				>
					<div
						class="flex h-14 w-14 items-center justify-center rounded-full bg-[#0B2240] text-white shadow-lg ring-4 ring-slate-100 transition-all duration-150 group-hover:scale-105 group-active:scale-95 dark:bg-emerald-600 dark:ring-slate-900"
					>
						<svg
							class="h-7 w-7"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2.2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path
								d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"
							></path>
							<circle cx="12" cy="13" r="3"></circle>
						</svg>
					</div>
					<span class="mt-1 text-[11px] font-bold text-slate-800 dark:text-slate-200">
						Capture
					</span>
				</a>
			{:else}
				<a
					href={item.href}
					class="group flex min-h-[48px] min-w-[56px] flex-col items-center justify-center rounded-lg py-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B2240] {isActive(
						item.href
					)
						? 'font-bold text-[#0B2240] dark:text-emerald-400'
						: 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'}"
				>
					{#if item.icon === 'dashboard'}
						<svg
							class="mb-1 h-6 w-6 transition-transform group-active:scale-95"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width={isActive(item.href) ? '2.5' : '2'}
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<rect width="7" height="9" x="3" y="3" rx="1"></rect>
							<rect width="7" height="5" x="14" y="3" rx="1"></rect>
							<rect width="7" height="9" x="14" y="12" rx="1"></rect>
							<rect width="7" height="5" x="3" y="16" rx="1"></rect>
						</svg>
					{:else if item.icon === 'expenses'}
						<svg
							class="mb-1 h-6 w-6 transition-transform group-active:scale-95"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width={isActive(item.href) ? '2.5' : '2'}
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"
							></path>
							<path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"></path>
							<path d="M12 6v12"></path>
						</svg>
					{:else if item.icon === 'settings'}
						<svg
							class="mb-1 h-6 w-6 transition-transform group-active:scale-95"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width={isActive(item.href) ? '2.5' : '2'}
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<path
								d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
							></path>
							<circle cx="12" cy="12" r="3"></circle>
						</svg>
					{/if}

					<span class="text-[11px] leading-none font-medium">
						{item.label}
					</span>
				</a>
			{/if}
		{/each}
	</div>
</nav>
