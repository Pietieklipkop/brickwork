<script lang="ts">
	let { children } = $props();
</script>

<div
	class="flex min-h-screen flex-col justify-center bg-slate-50 py-12 sm:px-6 lg:px-8 dark:bg-slate-950"
>
	<div class="mb-6 px-4 text-center sm:mx-auto sm:w-full sm:max-w-md">
		<div
			class="bg-navy-900 mb-3 inline-flex h-14 w-14 items-center justify-center rounded-xl bg-[#0B2240] text-white shadow-md"
		>
			<svg
				xmlns="http://www.w3.org/2000/svg"
				class="h-8 w-8 text-emerald-400"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<rect width="18" height="18" x="3" y="3" rx="2" />
				<path d="M3 9h18" />
				<path d="M3 15h18" />
				<path d="M9 3v6" />
				<path d="M15 9v6" />
				<path d="M9 15v6" />
			</svg>
		</div>
		<h1 class="font-mono text-3xl font-black tracking-tight text-slate-900 dark:text-slate-100">
			BRICKWORK
		</h1>
		<p class="mt-1 text-sm text-slate-600 dark:text-slate-400">
			Point-of-Purchase Real-Time Expense & Budget Platform
		</p>
	</div>

	<div class="px-4 sm:mx-auto sm:w-full sm:max-w-md sm:px-0">
		<div
			class="rounded-2xl border border-slate-200/80 bg-white px-6 py-8 shadow-xl sm:px-10 dark:border-slate-800 dark:bg-slate-900"
		>
			{@render children()}
		</div>
	</div>
</div>
