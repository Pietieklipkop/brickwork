export type ReimbursementStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'settled';

export interface ExpenseListItem {
	id: string;
	userId: string;
	vendorName: string;
	amountCents: number;
	transactionDate: string;
	receiptImageKey: string | null;
	ocrImageKey: string | null;
	notes: string | null;
	categoryId: string;
	categoryName: string | null;
	categoryColor: string | null;
	companyId: string;
	accountId: string | null;
	accountName: string | null;
	isReimbursable: boolean;
	reimbursableCompanyId: string | null;
	reimbursableCompanyName: string | null;
	reimbursementStatus: string;
	reimbursementNotes: string | null;
}

export interface CategoryOption {
	id: string;
	name: string;
	colorHex?: string;
	companyId?: string;
}

export interface CompanyOption {
	id: string;
	name: string;
	isPersonal?: boolean;
	isOwner?: boolean;
}

export function formatExpenseDateShort(isoDate: string): string {
	const parts = isoDate.split('-');
	if (parts.length !== 3) return isoDate;
	const [year, month, day] = parts;
	const months = [
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'May',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Oct',
		'Nov',
		'Dec'
	];
	const monthName = months[parseInt(month, 10) - 1] || month;
	return `${parseInt(day, 10)} ${monthName} ${year}`;
}
