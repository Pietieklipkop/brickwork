import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import {
	LoginSchema,
	RegisterSchema,
	ResetPasswordSchema,
	Verify2FASchema,
	sanitizeRedirectTo
} from '../schemas';

describe('Auth Valibot Schemas & Redirect Guard (TEST-US-001..004)', () => {
	it('sanitizes redirectTo against open redirects', () => {
		expect(sanitizeRedirectTo('/dashboard')).toBe('/dashboard');
		expect(sanitizeRedirectTo('/expenses?page=2')).toBe('/expenses?page=2');
		expect(sanitizeRedirectTo('https://evil.com')).toBe('/dashboard');
		expect(sanitizeRedirectTo('//evil.com')).toBe('/dashboard');
		expect(sanitizeRedirectTo('/\\evil.com')).toBe('/dashboard');
		expect(sanitizeRedirectTo('')).toBe('/dashboard');
		expect(sanitizeRedirectTo(null)).toBe('/dashboard');
	});

	it('validates LoginSchema and normalizes email', () => {
		const valid = v.safeParse(LoginSchema, {
			email: '  Alice@Example.CO.ZA ',
			password: 'secret-password',
			turnstileToken: 'token-123'
		});
		expect(valid.success).toBe(true);
		if (valid.success) {
			expect(valid.output.email).toBe('alice@example.co.za');
		}

		const missingTurnstile = v.safeParse(LoginSchema, {
			email: 'alice@example.co.za',
			password: 'secret-password',
			turnstileToken: ''
		});
		expect(missingTurnstile.success).toBe(false);
	});

	it('enforces cycle day 1..28 and password >= 8 on RegisterSchema', () => {
		const badDay = v.safeParse(RegisterSchema, {
			name: 'Alice',
			email: 'alice@example.co.za',
			password: 'password123',
			monthStartDay: 31,
			turnstileToken: 'token'
		});
		expect(badDay.success).toBe(false);

		const ok = v.safeParse(RegisterSchema, {
			name: 'Alice',
			email: 'alice@example.co.za',
			password: 'password123',
			monthStartDay: '25',
			turnstileToken: 'token'
		});
		expect(ok.success).toBe(true);
		if (ok.success) {
			expect(ok.output.monthStartDay).toBe(25);
		}
	});

	it('validates Verify2FASchema for TOTP (6 digits) and backup codes', () => {
		expect(
			v.safeParse(Verify2FASchema, { method: 'totp', code: '123456', trustDevice: true }).success
		).toBe(true);
		expect(
			v.safeParse(Verify2FASchema, { method: 'totp', code: '12345', trustDevice: false }).success
		).toBe(false);
		expect(
			v.safeParse(Verify2FASchema, { method: 'backup', code: 'ABCD-1234', trustDevice: false })
				.success
		).toBe(true);
	});

	it('requires matching passwords and hex token on ResetPasswordSchema', () => {
		const mismatch = v.safeParse(ResetPasswordSchema, {
			token: 'abcdef0123456789',
			password: 'password123',
			confirmPassword: 'different123',
			turnstileToken: 'token'
		});
		expect(mismatch.success).toBe(false);

		const match = v.safeParse(ResetPasswordSchema, {
			token: 'abcdef0123456789',
			password: 'password123',
			confirmPassword: 'password123',
			turnstileToken: 'token'
		});
		expect(match.success).toBe(true);
	});
});
