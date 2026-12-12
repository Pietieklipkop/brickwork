import { describe, expect, it, vi } from 'vitest';
import {
	TURNSTILE_DUMMY_TOKEN,
	TURNSTILE_TEST_SITE_KEY,
	isLocalOrigin,
	resolveTurnstileSiteKey,
	verifyTurnstileToken
} from '../turnstile';

describe('Turnstile Server Verification (TEST-US-001, TEST-US-003)', () => {
	it('identifies local origins vs production origins', () => {
		expect(isLocalOrigin('http://localhost:5173')).toBe(true);
		expect(isLocalOrigin('http://127.0.0.1:4173')).toBe(true);
		expect(isLocalOrigin('https://brickwork.dialogdev.net')).toBe(false);
	});

	it('resolves site key strictly for localhost test key vs non-local env override', () => {
		expect(resolveTurnstileSiteKey(undefined, 'http://localhost:4173')).toBe(
			TURNSTILE_TEST_SITE_KEY
		);
		expect(
			resolveTurnstileSiteKey(
				{ PUBLIC_TURNSTILE_SITE_KEY: '0xProdSiteKey' },
				'http://localhost:4173'
			)
		).toBe(TURNSTILE_TEST_SITE_KEY);
		expect(resolveTurnstileSiteKey(undefined, 'https://brickwork.dialogdev.net')).toBe('');
		expect(
			resolveTurnstileSiteKey(
				{ PUBLIC_TURNSTILE_SITE_KEY: '0xProdSiteKey' },
				'https://brickwork.dialogdev.net'
			)
		).toBe('0xProdSiteKey');
	});

	it('fails closed when TURNSTILE_SECRET_KEY is missing in non-local env', async () => {
		const res = await verifyTurnstileToken({
			token: 'some-token',
			expectedAction: 'login',
			clientIp: '1.2.3.4',
			requestOrigin: 'https://brickwork.dialogdev.net'
		});
		expect(res.success).toBe(false);
	});

	it('accepts offline dummy token strictly on localhost even when a prod secretKey is supplied', async () => {
		const res = await verifyTurnstileToken({
			token: TURNSTILE_DUMMY_TOKEN,
			expectedAction: 'login',
			clientIp: '127.0.0.1',
			requestOrigin: 'http://127.0.0.1:4173',
			secretKey: '0xRealSecret'
		});
		expect(res.success).toBe(true);
	});

	it('verifies hostname and action against siteverify response in production', async () => {
		const mockFetch = vi.fn().mockImplementation(() =>
			Promise.resolve(
				new Response(
					JSON.stringify({
						success: true,
						hostname: 'brickwork.dialogdev.net',
						action: 'login'
					}),
					{ status: 200 }
				)
			)
		);

		const ok = await verifyTurnstileToken({
			token: 'live-token',
			expectedAction: 'login',
			clientIp: '1.2.3.4',
			requestOrigin: 'https://brickwork.dialogdev.net',
			secretKey: '0xRealSecret',
			fetchFn: mockFetch
		});
		expect(ok.success).toBe(true);

		const wrongAction = await verifyTurnstileToken({
			token: 'live-token',
			expectedAction: 'register',
			clientIp: '1.2.3.4',
			requestOrigin: 'https://brickwork.dialogdev.net',
			secretKey: '0xRealSecret',
			fetchFn: mockFetch
		});
		expect(wrongAction.success).toBe(false);

		const wrongHostname = await verifyTurnstileToken({
			token: 'live-token',
			expectedAction: 'login',
			clientIp: '1.2.3.4',
			requestOrigin: 'https://evil.example',
			secretKey: '0xRealSecret',
			fetchFn: mockFetch
		});
		expect(wrongHostname.success).toBe(false);
	});
});
