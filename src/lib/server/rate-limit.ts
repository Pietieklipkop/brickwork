/**
 * Extracts the client IP address, preferring Cloudflare's `CF-Connecting-IP` header.
 */
export function getClientIp(request: Request, getClientAddress: () => string): string {
	const cfIp = request.headers.get('CF-Connecting-IP');
	if (cfIp && cfIp.trim()) {
		return cfIp.trim();
	}
	try {
		return getClientAddress() || '127.0.0.1';
	} catch {
		return '127.0.0.1';
	}
}

/**
 * Applies Cloudflare Workers `RATE_LIMITER_AUTH` binding (`20 req / 60s` per PoP)
 * keyed by `${clientIp}:${pathname}`.
 */
export async function enforceAuthRateLimit(
	env: { RATE_LIMITER_AUTH?: RateLimit } | undefined,
	clientIp: string,
	pathname: string
): Promise<{ allowed: boolean }> {
	if (!env?.RATE_LIMITER_AUTH) {
		return { allowed: true };
	}

	try {
		const outcome = await env.RATE_LIMITER_AUTH.limit({
			key: `${clientIp}:${pathname}`
		});
		return { allowed: outcome.success };
	} catch (err) {
		console.error('RATE_LIMITER_AUTH check error:', err);
		return { allowed: true };
	}
}

/**
 * Applies Cloudflare Workers `RATE_LIMITER_OCR` binding (`10 req / 60s` per user)
 * keyed by `ocr:${userId}`.
 */
export async function enforceOcrRateLimit(
	env: { RATE_LIMITER_OCR?: RateLimit } | undefined,
	userId: string
): Promise<{ allowed: boolean }> {
	if (!env?.RATE_LIMITER_OCR) {
		return { allowed: true };
	}

	try {
		const outcome = await env.RATE_LIMITER_OCR.limit({
			key: `ocr:${userId}`
		});
		return { allowed: outcome.success };
	} catch (err) {
		console.error('RATE_LIMITER_OCR check error:', err);
		return { allowed: true };
	}
}
