import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockHasCompanyAccess } = vi.hoisted(() => ({
	mockHasCompanyAccess: vi.fn()
}));

vi.mock('$lib/server/db', () => ({
	getDb: vi.fn(() => ({}))
}));

vi.mock('$lib/server/authz', () => ({
	hasCompanyAccess: mockHasCompanyAccess
}));

import { POST } from '../+server';

const VALID_COMPANY_ID = '11111111-1111-4111-8111-111111111111';

function makeEvent(
	body: unknown,
	options: {
		user?: { id: string; twoFactorEnabled?: boolean } | null;
		origin?: string;
		hasDb?: boolean;
		rawBody?: string;
	} = {}
) {
	const {
		user = { id: 'u1', twoFactorEnabled: true },
		origin = 'https://brickwork.dialogdev.net',
		hasDb = true,
		rawBody
	} = options;
	const cookiesSet = vi.fn();
	const url = new URL(`${origin}/api/active-company`);
	return {
		event: {
			locals: { user },
			platform: hasDb ? { env: { DB: {} } } : { env: {} },
			request: new Request(url.toString(), {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: rawBody ?? JSON.stringify(body)
			}),
			cookies: { set: cookiesSet },
			url
		} as unknown as Parameters<typeof POST>[0],
		cookiesSet
	};
}

describe('POST /api/active-company (TEST-US-018)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('returns 401 when unauthenticated and 403 when 2FA is not enrolled', async () => {
		const unauth = await POST(makeEvent({ companyId: VALID_COMPANY_ID }, { user: null }).event);
		expect(unauth.status).toBe(401);

		const no2fa = await POST(
			makeEvent({ companyId: VALID_COMPANY_ID }, { user: { id: 'u1', twoFactorEnabled: false } })
				.event
		);
		expect(no2fa.status).toBe(403);
	});

	it('returns 400 on invalid companyId UUID and 403 when access is denied', async () => {
		const invalid = await POST(makeEvent({ companyId: 'not-a-uuid' }).event);
		expect(invalid.status).toBe(400);

		mockHasCompanyAccess.mockResolvedValue(false);
		const forbidden = await POST(makeEvent({ companyId: VALID_COMPANY_ID }).event);
		expect(forbidden.status).toBe(403);
	});

	it('returns 503 when DB binding is missing and 400 on malformed JSON body', async () => {
		const noDb = await POST(makeEvent({ companyId: VALID_COMPANY_ID }, { hasDb: false }).event);
		expect(noDb.status).toBe(503);

		const badJson = await POST(makeEvent(null, { rawBody: '{invalid-json' }).event);
		expect(badJson.status).toBe(400);
	});

	it('sets HttpOnly Secure cookie on HTTPS and non-Secure cookie on localhost', async () => {
		mockHasCompanyAccess.mockResolvedValue(true);
		const { event, cookiesSet } = makeEvent({ companyId: VALID_COMPANY_ID });
		const res = await POST(event);

		expect(res.status).toBe(200);
		expect(cookiesSet).toHaveBeenCalledWith(
			'brickwork_active_company',
			VALID_COMPANY_ID,
			expect.objectContaining({
				path: '/',
				httpOnly: true,
				sameSite: 'lax',
				secure: true
			})
		);

		const local = makeEvent({ companyId: VALID_COMPANY_ID }, { origin: 'http://localhost:5173' });
		const localRes = await POST(local.event);
		expect(localRes.status).toBe(200);
		expect(local.cookiesSet).toHaveBeenCalledWith(
			'brickwork_active_company',
			VALID_COMPANY_ID,
			expect.objectContaining({
				path: '/',
				httpOnly: true,
				sameSite: 'lax',
				secure: false
			})
		);
	});
});
