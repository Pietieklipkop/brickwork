<script lang="ts">
	import BillingCycleSection from '$lib/components/settings/BillingCycleSection.svelte';
	import CompaniesSection from '$lib/components/settings/CompaniesSection.svelte';
	import MembersSection from '$lib/components/settings/MembersSection.svelte';
	import CategoriesSection from '$lib/components/settings/CategoriesSection.svelte';
	import PaymentAccountsSection from '$lib/components/settings/PaymentAccountsSection.svelte';
	import OcrAuditSection from '$lib/components/settings/OcrAuditSection.svelte';

	let { data } = $props();
</script>

<svelte:head>
	<title>Settings | Brickwork</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">
			Settings & Administration
		</h1>
		<p class="text-xs text-slate-600 dark:text-slate-400">
			Manage billing cycle boundaries, multi-entity tax profiles, categories, payment cards, and AI
			OCR audit logs.
		</p>
	</div>

	<BillingCycleSection
		monthStartDay={data.user.monthStartDay ?? 1}
		defaultCompanyId={data.user.defaultCompanyId ?? null}
		companies={data.companies}
	/>

	<CompaniesSection companies={data.companies} />

	<MembersSection activeCompany={data.activeCompany} members={data.members} />

	<CategoriesSection activeCompany={data.activeCompany} categories={data.categories} />

	<PaymentAccountsSection
		activeCompany={data.activeCompany}
		paymentAccounts={data.paymentAccounts}
	/>

	<OcrAuditSection
		ocrStats={data.ocrStats}
		ocrLogs={data.ocrLogs}
		ocrPagination={data.ocrPagination}
	/>
</div>
