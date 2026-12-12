<script lang="ts">
	import { Search } from '@lucide/svelte';
	import { formatExpenseDateShort, type CategoryOption, type CompanyOption } from './types';

	interface Props {
		companies: CompanyOption[];
		categories: CategoryOption[];
		cycleWindow: { startDate: string; endDate: string };
		selectedCompany: string;
		dateFilterMode: string;
		fromDate: string;
		toDate: string;
		vendorSearch: string;
		selectedCategory: string;
		selectedReimbursementStatus: string;
		onApply: () => void;
		onReset: () => void;
	}

	let {
		companies,
		categories,
		cycleWindow,
		selectedCompany = $bindable(''),
		dateFilterMode = $bindable('current_cycle'),
		fromDate = $bindable(''),
		toDate = $bindable(''),
		vendorSearch = $bindable(''),
		selectedCategory = $bindable(''),
		selectedReimbursementStatus = $bindable('all'),
		onApply,
		onReset
	}: Props = $props();

	let dateRangeError = $state('');

	function handleApplyClick() {
		dateRangeError = '';
		if (dateFilterMode === 'custom' && fromDate && toDate && fromDate > toDate) {
			dateRangeError = 'From Date must be on or before To Date.';
			return;
		}
		onApply();
	}
</script>

<div
	class="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
>
	<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
		<!-- Company Scope -->
		<div>
			<label
				for="filter-company"
				class="mb-1 block text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
			>
				Profile / Entity
			</label>
			<select
				id="filter-company"
				bind:value={selectedCompany}
				onchange={onApply}
				class="select-bordered select h-12 w-full bg-slate-50 text-xs font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100"
			>
				<option value="all">All Profiles</option>
				{#each companies as comp (comp.id)}
					<option value={comp.id}>{comp.name}</option>
				{/each}
			</select>
		</div>

		<!-- Date Range Filter Mode -->
		<div>
			<label
				for="filter-date-mode"
				class="mb-1 block text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
			>
				Date Window
			</label>
			<select
				id="filter-date-mode"
				bind:value={dateFilterMode}
				onchange={onApply}
				class="select-bordered select h-12 w-full bg-slate-50 text-xs font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100"
			>
				<option value="current_cycle">
					Current Cycle ({formatExpenseDateShort(cycleWindow.startDate)} – {formatExpenseDateShort(
						cycleWindow.endDate
					)})
				</option>
				<option value="custom">Custom Date Range</option>
				<option value="all">All Dates</option>
			</select>
		</div>

		<!-- Vendor Search Input -->
		<div>
			<label
				for="filter-vendor"
				class="mb-1 block text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
			>
				Vendor / Merchant
			</label>
			<div class="relative flex items-center">
				<Search
					class="pointer-events-none absolute left-3 h-4 w-4 text-slate-500 dark:text-slate-400"
					aria-hidden="true"
				/>
				<input
					id="filter-vendor"
					type="text"
					bind:value={vendorSearch}
					placeholder="Search merchant..."
					onkeydown={(e) => e.key === 'Enter' && onApply()}
					class="input-bordered input h-12 w-full bg-slate-50 pl-9 text-xs text-slate-900 dark:bg-slate-800 dark:text-slate-100"
				/>
			</div>
		</div>

		<!-- Category Filter Dropdown -->
		<div>
			<label
				for="filter-category"
				class="mb-1 block text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
			>
				Category
			</label>
			<select
				id="filter-category"
				bind:value={selectedCategory}
				onchange={onApply}
				class="select-bordered select h-12 w-full bg-slate-50 text-xs font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100"
			>
				<option value="">All Categories</option>
				{#each categories as cat (cat.id)}
					<option value={cat.id}>{cat.name}</option>
				{/each}
			</select>
		</div>

		<!-- Reimbursement Status Filter -->
		<div>
			<label
				for="filter-reimbursement"
				class="mb-1 block text-xs font-bold tracking-wider text-slate-600 uppercase dark:text-slate-400"
			>
				Reimbursement
			</label>
			<select
				id="filter-reimbursement"
				bind:value={selectedReimbursementStatus}
				onchange={onApply}
				class="select-bordered select h-12 w-full bg-slate-50 text-xs font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-100"
			>
				<option value="all">All Claims</option>
				<option value="pending">Pending Review</option>
				<option value="approved">Approved</option>
				<option value="rejected">Rejected</option>
				<option value="settled">Settled</option>
				<option value="none">Non-Reimbursable</option>
			</select>
		</div>
	</div>

	{#if dateFilterMode === 'custom'}
		<div
			class="grid max-w-md grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-slate-800"
		>
			{#if dateRangeError}
				<div
					role="alert"
					class="col-span-full rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
				>
					{dateRangeError}
				</div>
			{/if}
			<div>
				<label
					for="filter-from"
					class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
				>
					From Date
				</label>
				<input
					id="filter-from"
					type="date"
					bind:value={fromDate}
					class="input-bordered input h-12 w-full bg-slate-50 font-mono text-xs dark:bg-slate-800"
				/>
			</div>
			<div>
				<label
					for="filter-to"
					class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
				>
					To Date
				</label>
				<input
					id="filter-to"
					type="date"
					bind:value={toDate}
					class="input-bordered input h-12 w-full bg-slate-50 font-mono text-xs dark:bg-slate-800"
				/>
			</div>
		</div>
	{/if}

	<div
		class="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800"
	>
		<button
			type="button"
			onclick={onReset}
			class="btn min-h-12 btn-ghost px-4 text-xs text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:text-slate-400 dark:hover:text-slate-200"
		>
			Reset
		</button>
		<button
			type="button"
			onclick={handleApplyClick}
			class="btn min-h-12 bg-navy-900 px-6 text-xs font-bold text-white hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
		>
			Apply Filters
		</button>
	</div>
</div>
