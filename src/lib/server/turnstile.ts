export const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';
export const TURNSTILE_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';
export const TURNSTILE_DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

export type TurnstileAction = 'login' | 'register' | 'forgot-password' | 'reset-password';

/**
 * Checks whether an HTTP origin belongs to local development / CI emulation.
 */
export function isLocalOrigin(originOrUrl: string): boolean {
	try {
		const { hostname } = new URL(originOrUrl);
		return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
	} catch {
		return false;
	}
}

/**
 * Resolves the public Turnstile site key for client forms, allowing Cloudflare's
 * official always-pass test site key strictly on localhost / 127.0.0.1.
 */
export function resolveTurnstileSiteKey(
	env: { PUBLIC_TURNSTILE_SITE_KEY?: string } | undefined,
	origin: string
): string {
	if (env?.PUBLIC_TURNSTILE_SITE_KEY) {
		return env.PUBLIC_TURNSTILE_SITE_KEY;
	}
	if (isLocalOrigin(origin)) {
		return TURNSTILE_TEST_SITE_KEY;
	}
	return '';
}

export interface VerifyTurnstileParams {
	token: string;
	expectedAction: TurnstileAction;
	clientIp: string;
	requestOrigin: string;
	secretKey?: string;
	fetchFn?: typeof fetch;
}

interface SiteverifyResponse {
	success: boolean;
	hostname?: string;
	action?: string;
	'error-codes'?: string[];
}

/**
 * Verifies a Cloudflare Turnstile token against `siteverify` (`DEC-003`).
 * Fails closed in non-local environments if `TURNSTILE_SECRET_KEY` is missing.
 */
export async function verifyTurnstileToken({
	token,
	expectedAction,
	clientIp,
	requestOrigin,
	secretKey,
	fetchFn = fetch
}: VerifyTurnstileParams): Promise<{ success: boolean; error?: string }> {
	const local = isLocalOrigin(requestOrigin);
	const resolvedSecret = secretKey || (local ? TURNSTILE_TEST_SECRET_KEY : '');

	if (!resolvedSecret) {
		console.error('TURNSTILE_SECRET_KEY is missing in a non-local environment.');
		return { success: false, error: 'Bot verification service unavailable.' };
	}

	if (!token.trim()) {
		return { success: false, error: 'Bot verification failed. Please retry.' };
	}

	// Allow offline local/CI test token strictly when using Cloudflare's official dummy test secret on localhost
	if (local && resolvedSecret === TURNSTILE_TEST_SECRET_KEY && token === TURNSTILE_DUMMY_TOKEN) {
		return { success: true };
	}

	let expectedHostname = '';
	try {
		expectedHostname = new URL(requestOrigin).hostname;
	} catch {
		return { success: false, error: 'Bot verification failed. Please retry.' };
	}

	const body = new URLSearchParams({
		secret: resolvedSecret,
		response: token,
		remoteip: clientIp
	});

	try {
		const res = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body,
			signal: AbortSignal.timeout(5000)
		});

		if (!res.ok) {
			return { success: false, error: 'Bot verification failed. Please retry.' };
		}

		const data = (await res.json()) as SiteverifyResponse;
		if (!data.success) {
			return { success: false, error: 'Bot verification failed. Please retry.' };
		}

		// Cloudflare's dummy secret returns hostname 'example.com' and empty action
		const usingTestSecret = local && resolvedSecret === TURNSTILE_TEST_SECRET_KEY;
		const validHostname =
			data.hostname === expectedHostname || (usingTestSecret && data.hostname === 'example.com');
		if (!validHostname) {
			return { success: false, error: 'Bot verification failed. Please retry.' };
		}

		if (!usingTestSecret && data.action !== expectedAction) {
			return { success: false, error: 'Bot verification failed. Please retry.' };
		}

		return { success: true };
	} catch (err) {
		console.error('Turnstile siteverify request failed:', err);
		return { success: false, error: 'Bot verification failed. Please retry.' };
	}
}
