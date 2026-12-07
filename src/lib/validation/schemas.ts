import * as v from 'valibot';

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

export const RegisterSchema = v.object({
	name: v.pipe(
		v.string('Full name is required.'),
		v.trim(),
		v.minLength(2, 'Please enter your full name (at least 2 characters).'),
		v.maxLength(100, 'Full name must be 100 characters or fewer.')
	),
	email: EmailSchema,
	password: PasswordSchema,
	monthStartDay: v.pipe(
		v.unknown(),
		v.transform((val) => Number(val)),
		v.number('Cycle start day must be a number between 1 and 28.'),
		v.integer('Cycle start day must be a whole number.'),
		v.minValue(1, 'Cycle start day must be between 1 and 28.'),
		v.maxValue(28, 'Cycle start day must be between 1 and 28.')
	),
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
