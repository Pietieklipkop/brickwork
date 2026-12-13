import { goto, invalidateAll } from '$app/navigation';
import { deserialize } from '$app/forms';

export interface SettingsCompany {
	id: string;
	name: string;
	isPersonal: boolean;
	isOwner: boolean;
	canManageCategories: boolean;
	role: 'owner' | 'member';
}

export interface SettingsCategory {
	id: string;
	companyId: string;
	name: string;
	monthlyTargetCents: number;
	colorHex: string;
}

export interface SettingsMember {
	id: string;
	userId: string;
	role: string;
	canManageCategories: boolean;
	userName: string;
	userEmail: string;
}

export interface SettingsPaymentAccount {
	id: string;
	companyId: string;
	name: string;
	cardNumber: string | null;
	isDefault: boolean;
}

export interface SettingsOcrLog {
	id: string;
	status: string;
	fieldsChangedCount: number;
	vendorExtracted: string | null;
	vendorFinal: string;
	vendorChanged: boolean;
	amountExtractedCents: number | null;
	amountFinalCents: number;
	amountChanged: boolean;
	dateExtracted: string | null;
	dateFinal: string;
	dateChanged: boolean;
	categoryExtractedName: string;
	categoryFinalName: string;
	categoryChanged: boolean;
}

export interface SettingsOcrStats {
	totalScans: number;
	fullSuccessCount: number;
	fullSuccessRate: number;
	partialFailCount: number;
	partialFailRate: number;
	totalFailCount: number;
	totalFailRate: number;
	vendorAccuracyRate: number;
	amountAccuracyRate: number;
	dateAccuracyRate: number;
	categoryAccuracyRate: number;
}

export interface SettingsOcrPagination {
	page: number;
	pageSize: number;
	totalCount: number;
	totalPages: number;
	status: 'all' | 'full_success' | 'partial_fail' | 'total_fail';
}

export const CATEGORY_COLOR_SWATCHES = [
	{ label: 'Navy', hex: '#0B2240' },
	{ label: 'Blue', hex: '#2563EB' },
	{ label: 'Emerald', hex: '#059669' },
	{ label: 'Amber', hex: '#D97706' },
	{ label: 'Rose', hex: '#DC2626' },
	{ label: 'Violet', hex: '#7C3AED' },
	{ label: 'Cyan', hex: '#0891B2' },
	{ label: 'Slate', hex: '#475569' }
] as const;

export async function submitSettingsAction(
	actionName: string,
	formData: FormData
): Promise<{ ok: boolean; error?: string }> {
	try {
		const res = await fetch(`/settings?/${actionName}`, {
			method: 'POST',
			body: formData,
			headers: { accept: 'application/json' }
		});
		const result = deserialize(await res.text());
		if (result.type === 'redirect') {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- server action redirect target is already resolved
			await goto(result.location);
			return { ok: true };
		}
		if (result.type === 'success') {
			await invalidateAll();
			return { ok: true };
		}
		if (result.type === 'failure') {
			const err = (result.data as { error?: string } | undefined)?.error;
			return { ok: false, error: err || 'Action failed. Please check your input.' };
		}
		return { ok: false, error: 'An unexpected server error occurred.' };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : 'Network error. Please try again.'
		};
	}
}
