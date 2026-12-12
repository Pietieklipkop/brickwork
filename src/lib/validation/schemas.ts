import * as v from 'valibot';
import { formatSastIsoDate, isValidIsoDate } from '$lib/domain/billing';

const SAFE_REDIRECT_REGEX = /^\/[^/\\]/;

/**
 * Validates a relative post-auth redirect target and falls back to `/dashboard`
 * to prevent open-redirect vulnerabilities (`US-003`).
 */
export function sanitizeRedirectTo(raw: string | null | undefined): string {
	if (!raw) return '/dashboard';
	const trimmed = raw.trim();
	if (!SAFE_REDIRECT_REGEX.test(trimmed)) {
		return '/dashboard';
	}
	return trimmed;
}

const EmailSchema = v.pipe(
	v.string('Please enter a valid email address.'),
	v.trim(),
	v.toLowerCase(),
	v.email('Please enter a valid email address.')
);

const TurnstileTokenSchema = v.pipe(
	v.string('Bot verification is required.'),
	v.trim(),
	v.minLength(1, 'Bot verification is required. Please wait for the check to complete.')
);

const PasswordSchema = v.pipe(
	v.string('Password is required.'),
	v.minLength(8, 'Password must be at least 8 characters long.'),
	v.maxLength(128, 'Password must be 128 characters or fewer.')
);

export const LoginSchema = v.object({
	email: EmailSchema,
	password: v.pipe(v.string('Password is required.'), v.minLength(1, 'Password is required.')),
	turnstileToken: TurnstileTokenSchema,
	redirectTo: v.optional(
		v.pipe(
			v.string(),
			v.transform((val: string) => sanitizeRedirectTo(val))
		)
	)
});

function parseStrictNumber(val: unknown): number {
	if (typeof val === 'number') return val;
	if (typeof val === 'string') {
		const trimmed = val.trim();
		if (!trimmed) return Number.NaN;
		return Number(trimmed);
	}
	return Number.NaN;
}

const MonthStartDaySchema = v.pipe(
	v.unknown(),
	v.transform(parseStrictNumber),
	v.number('Cycle start day must be a number between 1 and 28.'),
	v.safeInteger('Cycle start day must be a whole number.'),
	v.minValue(1, 'Cycle start day must be between 1 and 28.'),
	v.maxValue(28, 'Cycle start day must be between 1 and 28.')
);

export const RegisterSchema = v.object({
	name: v.pipe(
		v.string('Full name is required.'),
		v.trim(),
		v.minLength(2, 'Please enter your full name (at least 2 characters).'),
		v.maxLength(100, 'Full name must be 100 characters or fewer.')
	),
	email: EmailSchema,
	password: PasswordSchema,
	monthStartDay: MonthStartDaySchema,
	turnstileToken: TurnstileTokenSchema
});

export const Enable2FAPasswordSchema = v.object({
	password: PasswordSchema
});

export const Verify2FACodeSchema = v.object({
	code: v.pipe(
		v.string('Verification code is required.'),
		v.trim(),
		v.regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app.')
	)
});

export const Verify2FASchema = v.pipe(
	v.object({
		method: v.picklist(['totp', 'backup'], 'Invalid verification method.'),
		code: v.pipe(
			v.string('Verification code is required.'),
			v.trim(),
			v.minLength(1, 'Verification code is required.')
		),
		trustDevice: v.boolean()
	}),
	v.check((input) => {
		if (input.method === 'totp') {
			return /^\d{6}$/.test(input.code);
		}
		return /^[a-zA-Z0-9-]{8,16}$/.test(input.code);
	}, 'Enter a valid 6-digit authenticator code or 8-16 character backup code.')
);

export const ForgotPasswordSchema = v.object({
	email: EmailSchema,
	turnstileToken: TurnstileTokenSchema
});

export const ResetPasswordSchema = v.pipe(
	v.object({
		token: v.pipe(
			v.string('Missing reset token.'),
			v.trim(),
			v.minLength(1, 'Missing reset token.'),
			v.regex(/^[0-9a-f]+$/i, 'Invalid reset token format.')
		),
		password: PasswordSchema,
		confirmPassword: v.string('Please confirm your new password.'),
		turnstileToken: TurnstileTokenSchema
	}),
	v.forward(
		v.check((input) => input.password === input.confirmPassword, 'Passwords do not match.'),
		['confirmPassword']
	)
);

// ---------------------------------------------------------------------------
// Shared Domain & Route Validation Schemas (`docs/api-and-security.md` §3)
// ---------------------------------------------------------------------------

export const UuidSchema = v.pipe(
	v.string('Invalid identifier.'),
	v.trim(),
	v.uuid('Invalid identifier format.')
);

export const IsoDateSchema = v.pipe(
	v.string('Date is required.'),
	v.trim(),
	v.check(isValidIsoDate, 'Date must be a valid calendar date in YYYY-MM-DD format.')
);

export const SastPastOrTodayDateSchema = v.pipe(
	IsoDateSchema,
	v.check((val) => val <= formatSastIsoDate(), 'Transaction date cannot be in the future (SAST).')
);

export const HexColorSchema = v.pipe(
	v.string('Color is required.'),
	v.trim(),
	v.regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex value (e.g. #0B2240).')
);

export const CardLast4Schema = v.pipe(
	v.string(),
	v.trim(),
	v.regex(/^\d{4}$/, 'Card number must be the last 4 digits only.')
);

const OptionalIsoDateSchema = v.optional(
	v.pipe(
		v.union([v.string(), v.undefined_()]),
		v.transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : undefined)),
		v.optional(IsoDateSchema)
	)
);

const OptionalUuidSchema = v.optional(
	v.pipe(
		v.union([v.string(), v.null_()]),
		v.transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : null)),
		v.nullable(UuidSchema)
	)
);

const OptionalNotesSchema = v.optional(
	v.pipe(
		v.union([v.string(), v.null_()]),
		v.transform((val) => (typeof val === 'string' ? val.trim() : '')),
		v.maxLength(500, 'Notes must be 500 characters or fewer.')
	),
	''
);

const PositivePageSchema = v.optional(
	v.pipe(
		v.unknown(),
		v.transform((val) => {
			const n = parseStrictNumber(val);
			return Number.isSafeInteger(n) && n >= 1 ? Math.min(n, 100_000) : 1;
		})
	),
	1
);

export const ExtractReceiptSchema = v.object({
	companyId: UuidSchema,
	image: v.pipe(
		v.file('Receipt image is required.'),
		v.mimeType(['image/jpeg', 'image/png', 'image/webp'], 'Unsupported receipt image format.'),
		v.maxSize(2 * 1024 * 1024, 'OCR image must be 2 MB or smaller.')
	)
});

const ExpenseCoreFields = {
	vendorName: v.pipe(
		v.string('Vendor name is required.'),
		v.trim(),
		v.minLength(1, 'Vendor name is required.'),
		v.maxLength(120, 'Vendor name must be 120 characters or fewer.')
	),
	amountCents: v.pipe(
		v.unknown(),
		v.transform(parseStrictNumber),
		v.number('Amount must be a valid number.'),
		v.safeInteger('Amount must be expressed in safe integer cents.'),
		v.minValue(1, 'Amount must be greater than R 0.00.')
	),
	transactionDate: SastPastOrTodayDateSchema,
	categoryId: UuidSchema,
	accountId: OptionalUuidSchema,
	notes: OptionalNotesSchema,
	isReimbursable: v.optional(v.boolean(), false),
	reimbursableCompanyId: OptionalUuidSchema
};

export const CreateExpenseSchema = v.pipe(
	v.object({
		...ExpenseCoreFields,
		rawAiExtraction: v.optional(
			v.pipe(
				v.union([v.string(), v.null_()]),
				v.transform((val) => (typeof val === 'string' ? val.slice(0, 8192) : null))
			),
			null
		),
		vendorExtracted: v.optional(
			v.pipe(
				v.union([v.string(), v.null_()]),
				v.transform((val) => (typeof val === 'string' ? val.trim().slice(0, 120) : null))
			),
			null
		),
		amountExtractedCents: v.optional(
			v.pipe(
				v.unknown(),
				v.transform((val) => {
					const n = Math.round(parseStrictNumber(val));
					return Number.isSafeInteger(n) && n >= 0 ? n : 0;
				})
			),
			0
		),
		dateExtracted: v.optional(
			v.pipe(
				v.union([v.string(), v.null_()]),
				v.transform((val) =>
					typeof val === 'string' && isValidIsoDate(val.trim()) ? val.trim() : null
				)
			),
			null
		),
		categoryExtractedId: OptionalUuidSchema
	}),
	v.check(
		(input) => !input.isReimbursable || Boolean(input.reimbursableCompanyId),
		'Select a target business entity for reimbursable expenses.'
	)
);

export const UpdateExpenseSchema = v.pipe(
	v.object({
		id: UuidSchema,
		...ExpenseCoreFields,
		actionType: v.optional(v.picklist(['save', 'resubmit', 'cancel_reimbursement']), 'save')
	}),
	v.check(
		(input) => !input.isReimbursable || Boolean(input.reimbursableCompanyId),
		'Select a target business entity for reimbursable expenses.'
	)
);

export const DeleteExpenseSchema = v.object({
	id: UuidSchema
});

export const ExpenseFilterSchema = v.pipe(
	v.object({
		company: v.optional(v.union([v.literal('all'), UuidSchema]), 'all'),
		dateFilter: v.optional(v.picklist(['current_cycle', 'custom', 'all']), 'current_cycle'),
		from: OptionalIsoDateSchema,
		to: OptionalIsoDateSchema,
		vendor: v.optional(
			v.pipe(
				v.string(),
				v.trim(),
				v.maxLength(100, 'Vendor filter must be 100 characters or fewer.')
			),
			''
		),
		category: v.optional(v.union([v.literal('all'), UuidSchema]), 'all'),
		reimbursementStatus: v.optional(
			v.picklist(['all', 'none', 'pending', 'approved', 'rejected', 'settled']),
			'all'
		),
		page: PositivePageSchema
	}),
	v.check(
		(input) => !input.from || !input.to || input.from <= input.to,
		'Start date must be on or before end date.'
	)
);

export const ReimbursementReviewSchema = v.pipe(
	v.object({
		expenseId: UuidSchema,
		decision: v.picklist(['approved', 'rejected', 'settled'], 'Invalid reimbursement decision.'),
		reimbursementNotes: OptionalNotesSchema
	}),
	v.forward(
		v.check(
			(input) => input.decision !== 'rejected' || input.reimbursementNotes.length > 0,
			'Rejection notes are required when rejecting a reimbursement.'
		),
		['reimbursementNotes']
	)
);

export const DashboardFilterSchema = v.pipe(
	v.object({
		from: OptionalIsoDateSchema,
		to: OptionalIsoDateSchema
	}),
	v.check(
		(input) => !input.from || !input.to || input.from <= input.to,
		'Start date must be on or before end date.'
	)
);

export const SwitchCompanySchema = v.object({
	companyId: UuidSchema
});

export const CycleDaySchema = v.object({
	monthStartDay: MonthStartDaySchema
});

export const DefaultCompanySchema = v.object({
	companyId: UuidSchema
});

const CompanyNameSchema = v.pipe(
	v.string('Company name is required.'),
	v.trim(),
	v.minLength(2, 'Company name must be at least 2 characters.'),
	v.maxLength(80, 'Company name must be 80 characters or fewer.')
);

export const CreateCompanySchema = v.object({
	name: CompanyNameSchema
});

export const UpdateCompanySchema = v.object({
	id: UuidSchema,
	name: CompanyNameSchema
});

export const DeleteCompanySchema = v.object({
	id: UuidSchema
});

export const InviteMemberSchema = v.object({
	companyId: UuidSchema,
	email: EmailSchema,
	canManageCategories: v.optional(v.boolean(), false)
});

export const UpdateMemberSchema = v.object({
	companyId: UuidSchema,
	memberId: UuidSchema,
	canManageCategories: v.boolean()
});

export const RemoveMemberSchema = v.object({
	companyId: UuidSchema,
	memberId: UuidSchema
});

const CategoryNameSchema = v.pipe(
	v.string('Category name is required.'),
	v.trim(),
	v.minLength(1, 'Category name is required.'),
	v.maxLength(60, 'Category name must be 60 characters or fewer.')
);

const NonNegativeCentsSchema = v.pipe(
	v.unknown(),
	v.transform(parseStrictNumber),
	v.number('Monthly target must be a valid number.'),
	v.safeInteger('Monthly target must be a safe integer in cents.'),
	v.minValue(0, 'Monthly target cannot be negative.')
);

export const CreateCategorySchema = v.object({
	companyId: UuidSchema,
	name: CategoryNameSchema,
	monthlyTargetCents: NonNegativeCentsSchema,
	colorHex: HexColorSchema
});

export const UpdateCategorySchema = v.object({
	id: UuidSchema,
	companyId: UuidSchema,
	name: CategoryNameSchema,
	monthlyTargetCents: NonNegativeCentsSchema,
	colorHex: HexColorSchema
});

export const DeleteCategorySchema = v.object({
	id: UuidSchema,
	companyId: UuidSchema
});

const CardNameSchema = v.pipe(
	v.string('Card or account name is required.'),
	v.trim(),
	v.minLength(1, 'Card or account name is required.'),
	v.maxLength(60, 'Card or account name must be 60 characters or fewer.')
);

const OptionalCardLast4Schema = v.optional(
	v.pipe(
		v.union([v.string(), v.null_()]),
		v.transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : null)),
		v.nullable(CardLast4Schema)
	),
	null
);

export const CreateCardSchema = v.object({
	companyId: UuidSchema,
	name: CardNameSchema,
	cardNumber: OptionalCardLast4Schema,
	isDefault: v.optional(v.boolean(), false)
});

export const UpdateCardSchema = v.object({
	id: UuidSchema,
	companyId: UuidSchema,
	name: CardNameSchema,
	cardNumber: OptionalCardLast4Schema,
	isDefault: v.optional(v.boolean(), false)
});

export const SetDefaultCardSchema = v.object({
	id: UuidSchema,
	companyId: UuidSchema
});

export const DeleteCardSchema = v.object({
	id: UuidSchema,
	companyId: UuidSchema
});

export const OcrAuditFilterSchema = v.object({
	ocrStatus: v.optional(v.picklist(['all', 'full_success', 'partial_fail', 'total_fail']), 'all'),
	ocrPage: PositivePageSchema
});
