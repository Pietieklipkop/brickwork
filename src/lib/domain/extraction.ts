/**
 * Brickwork Receipt AI Extraction & Category Matching Engine
 * Cleans Workers AI OCR payloads and provides category heuristics
 * Authority: docs/ARCHITECTURE.md Section 3 & docs/SPECIFICATION.md Section 3.1
 */

import { parseDecimalStringToCents } from './currency';
import { formatSastIsoDate, isValidIsoDate } from './billing';

export interface ExtractedReceiptData {
	vendorName: string;
	amountCents: number;
	transactionDate: string; // YYYY-MM-DD
	suggestedCategoryId: string | null;
	suggestedAccountId?: string | null;
	detectedCardDigits?: string | null;
	paymentMethod?: string | null;
	confidence: number; // 0.0 to 1.0
	rawJson?: string;
}

export interface CategoryOption {
	id: string;
	name: string;
}

export interface PaymentAccountOption {
	id: string;
	name: string;
	cardNumber?: string | null;
	isDefault?: boolean;
}

/**
 * Generates an optimized, domain-specific prompt for South African receipt extraction
 * with dynamic category injection and till slip disambiguation rules.
 */
export function buildExtractionPrompt(categoryNames: string[] = []): string {
	const todayDate = formatSastIsoDate();
	const currentYear = todayDate.split('-')[0];

	const categoryDirective =
		categoryNames.length > 0
			? `Choose the closest matching category from this list: ${categoryNames.map((c) => `"${c}"`).join(', ')}.`
			: `Assign an appropriate spending category (e.g. "Groceries", "Fuel & Transport", "Dining & Entertainment", "Office Supplies & Tech", "Utilities & Home").`;

	return `
You are an expert financial OCR receipt parser specializing in South African till slips (e.g. Pick n Pay, Checkers, Woolworths, Spar, Engen, Shell, Total, Spur, Makro, Clicks, Dis-Chem, McDonald's, Crave).
Today's date is ${todayDate} (Year ${currentYear}).
Analyze this receipt image and extract the following:
1. "vendor_name": The clean merchant name in title case (e.g. "Woolworths", "Checkers Hyper", "Engen Quickshop", "Crave And Co", "McDonald's South Africa"). Strip prefixes/suffixes like "TAX INVOICE", "CASH SLIP", "WELCOME TO", "(Pty) Ltd", "PTY LTD", "CC".
2. "amount": The final grand total paid in South African Rand (ZAR) as a decimal number (e.g. 35.00, 119.90).
   - CRITICAL: Distinguish the grand total from the subtotal, 15% VAT breakdown, cash tendered, change, and promotional savings.
   - Look for the primary final total line, labeled "TOTAL DUE", "BALANCE DUE", "TOTAL", "AMOUNT DUE", "CARD SALE", "ELECTRONIC PAYMENT", "CASHLESS", "MASTERCARD", "VISA", or the bottom-most grand total.
   - Double check dot-matrix thermal digits carefully: distinguish 9 from 5, 8 from 0, 3 from 8, 1 from 7.
3. "transaction_date": The transaction date in YYYY-MM-DD format. Look for dates in YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, or Mon DD, YYYY format near the receipt header or register info. Note: The current year is ${currentYear}.
4. "suggested_category": ${categoryDirective}
5. "payment_method": Payment type used if visible, e.g. "Credit Card", "Debit Card", "Visa Credit", "Mastercard", "Cash", "EFT", or null.
6. "card_digits": Only the last 4 digits of the payment card used (e.g. PAN, Visa, Mastercard, Debit, Credit — such as "0855", "5851", "9566"), or null if cash or not shown. Ignore loyalty/rewards cards (e.g. Clicks ClubCard, Smart Shopper, Xtra Savings, WRewards). Never output full card numbers.

Output valid JSON only with keys: vendor_name, amount, transaction_date, suggested_category, payment_method, card_digits.
Example JSON:
{"vendor_name": "Crave And Co", "amount": 35.00, "transaction_date": "${todayDate}", "suggested_category": "Dining & Entertainment", "payment_method": "Visa Credit", "card_digits": "0855"}
`.trim();
}

/**
 * Standard South African merchant keywords mapped to category name patterns
 */
const VENDOR_CATEGORY_KEYWORDS: Record<string, string[]> = {
	'groceries|food|market': [
		'woolworths',
		'checkers',
		'pick n pay',
		'pnp',
		'spar',
		'superspar',
		'food lovers',
		'shoprite',
		'usave',
		'boxer'
	],
	'fuel|transport|travel|petrol': [
		'engen',
		'shell',
		'bp',
		'sasol',
		'total',
		'totalenergies',
		'caltex',
		'astron',
		'uber',
		'bolt',
		'gautrain',
		'airlink',
		'safair'
	],
	'dining|restaurant|entertainment|coffee|takeaway': [
		'spur',
		'nando',
		'nandos',
		'vida e caffe',
		'vida',
		'seattle coffee',
		'starbucks',
		'mcdonald',
		'mcdonalds',
		'kfc',
		'steers',
		'debonairs',
		'wimpy',
		'roco mamas',
		'ocean basket',
		'mug & bean',
		'mugg & bean',
		'doppio zero',
		"col'cacchio",
		'primi'
	],
	'office|supplies|hardware|stationery': [
		'makro',
		'takealot',
		'game',
		'incredible connection',
		'waltons',
		'officebox',
		'leroy merlin',
		'builders warehouse',
		'builders express',
		'chamberlains',
		'hardware'
	],
	'utilities|telecom|home|internet': [
		'vodacom',
		'mtn',
		'telkom',
		'cell c',
		'rain',
		'afrihost',
		'webafrica',
		'cool ideas',
		'eskom',
		'city of',
		'municipality'
	],
	'software|hosting|technology|saas': [
		'github',
		'cloudflare',
		'google',
		'microsoft',
		'aws',
		'adobe',
		'openai',
		'anthropic',
		'jetbrains',
		'cursor',
		'apple'
	]
};

/**
 * Normalizes vendor names by removing noise, legal prefixes/suffixes, and invoice headers
 */
export function cleanVendorName(raw: string): string {
	if (!raw) return 'Unknown Vendor';

	let name = raw.trim();

	// Remove common South African till slip noise headers
	const noiseHeaders = [
		/^TAX\s+INVOICE\s*[:-]?\s*/i,
		/^CASH\s+SLIP\s*[:-]?\s*/i,
		/^RECEIPT\s*[:-]?\s*/i,
		/^WELCOME\s+TO\s+/i,
		/^THANK\s+YOU\s+FOR\s+SHOPPING\s+AT\s+/i
	];

	for (const pattern of noiseHeaders) {
		name = name.replace(pattern, '');
	}

	// Remove legal entities and suffixes (e.g. (Pty) Ltd, PTY LTD, CC, Ltd)
	name = name
		.replace(/[([{]/g, ' ')
		.replace(/[)\]}]/g, ' ')
		.replace(/\s+(pty\s*ltd|pyl\s*ltd|proprietary\s*limited|ltd|cc)\b.*$/i, '')
		.replace(/[^\w\s&'-]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

	if (!name) return 'Unknown Vendor';

	// Title case formatting
	return name
		.split(' ')
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
		.join(' ');
}

const MONTH_MAP: Record<string, string> = {
	jan: '01',
	feb: '02',
	mar: '03',
	apr: '04',
	may: '05',
	jun: '06',
	jul: '07',
	aug: '08',
	sep: '09',
	oct: '10',
	nov: '11',
	dec: '12'
};

function clampToToday(iso: string, today: string): string {
	if (!isValidIsoDate(iso)) return today;
	return iso > today ? today : iso;
}

/**
 * Validates and normalizes date strings to ISO YYYY-MM-DD without timezone drift.
 */
export function normalizeDate(dateStr: string | null | undefined): string {
	const today = formatSastIsoDate();
	if (!dateStr) return today;

	const trimmed = dateStr.trim();

	// YYYY-MM-DD or YYYY/MM/DD (with optional trailing timestamp)
	const ymdMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[T\s].*)?$/);
	if (ymdMatch) {
		const iso = `${ymdMatch[1]}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[3].padStart(2, '0')}`;
		return clampToToday(iso, today);
	}

	// DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
	const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})(?:\s.*)?$/);
	if (dmyMatch) {
		const day = dmyMatch[1].padStart(2, '0');
		const month = dmyMatch[2].padStart(2, '0');
		const year = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
		return clampToToday(`${year}-${month}-${day}`, today);
	}

	// "Mon DD, YYYY" or "DD Mon YYYY"
	const monFirst = trimmed.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
	if (monFirst) {
		const month = MONTH_MAP[monFirst[1].slice(0, 3).toLowerCase()];
		if (month) {
			return clampToToday(`${monFirst[3]}-${month}-${monFirst[2].padStart(2, '0')}`, today);
		}
	}

	const dayFirst = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})$/);
	if (dayFirst) {
		const month = MONTH_MAP[dayFirst[2].slice(0, 3).toLowerCase()];
		if (month) {
			return clampToToday(`${dayFirst[3]}-${month}-${dayFirst[1].padStart(2, '0')}`, today);
		}
	}

	return today;
}

/**
 * Matches a vendor name (and optional model category hint) against available user categories.
 */
export function suggestCategory(
	vendorName: string,
	categories: CategoryOption[],
	modelCategoryHint?: string | null
): string | null {
	if (!categories || categories.length === 0) return null;

	const cleanModelCat =
		typeof modelCategoryHint === 'string' ? modelCategoryHint.trim().toLowerCase() : '';
	if (cleanModelCat.length > 0) {
		const directMatch = categories.find((c) => {
			const catName = c.name.toLowerCase();
			return (
				catName === cleanModelCat ||
				catName.includes(cleanModelCat) ||
				cleanModelCat.includes(catName)
			);
		});
		if (directMatch) return directMatch.id;

		const tokens = cleanModelCat
			.split(/[\s&/,-]+/)
			.filter((t) => t.length > 3 && !['general', 'other', 'misc'].includes(t));
		if (tokens.length > 0) {
			const tokenMatch = categories.find((c) => {
				const catName = c.name.toLowerCase();
				return tokens.some((token) => catName.includes(token));
			});
			if (tokenMatch) return tokenMatch.id;
		}
	}

	if (!vendorName) return null;
	const lowerVendor = vendorName.toLowerCase();

	// 1. Check known South African merchant keywords
	for (const [categoryPattern, merchants] of Object.entries(VENDOR_CATEGORY_KEYWORDS)) {
		const matchesVendor = merchants.some((m) => lowerVendor.includes(m));
		if (matchesVendor) {
			const patternRegex = new RegExp(categoryPattern, 'i');
			const matchedCat = categories.find((c) => patternRegex.test(c.name));
			if (matchedCat) return matchedCat.id;
		}
	}

	// 2. Direct string similarity with category names
	for (const cat of categories) {
		const lowerCat = cat.name.toLowerCase();
		if (lowerVendor.includes(lowerCat) || lowerCat.includes(lowerVendor)) {
			return cat.id;
		}
	}

	// 3. Fallback to first general or miscellaneous category
	const defaultCat = categories.find((c) => /general|other|ad hoc|misc/i.test(c.name));
	if (defaultCat) return defaultCat.id;

	return categories[0]?.id || null;
}

const ACCOUNT_MATCH_KEYWORDS = [
	'credit',
	'debit',
	'visa',
	'fnb',
	'capitec',
	'standard',
	'nedbank',
	'absa'
];

/**
 * Matches detected receipt payment info (last 4 card digits, payment type) to available payment accounts.
 */
export function suggestPaymentAccount(
	detectedCardDigits: string | null | undefined,
	paymentMethod: string | null | undefined,
	accounts: PaymentAccountOption[] = []
): string | null {
	if (!accounts || accounts.length === 0) return null;

	// 1. Strict last-4 match on card digits
	if (detectedCardDigits) {
		const cleanDigits = detectedCardDigits.replace(/\D/g, '');
		if (cleanDigits.length >= 4) {
			const last4 = cleanDigits.slice(-4);
			for (const acc of accounts) {
				if (acc.cardNumber) {
					const cleanAccDigits = acc.cardNumber.replace(/\D/g, '');
					if (cleanAccDigits.length >= 4 && cleanAccDigits.slice(-4) === last4) {
						return acc.id;
					}
				}
			}
		}
	}

	// 2. Text heuristics against account name and card brand/method
	const paymentText = `${paymentMethod || ''} ${detectedCardDigits || ''}`.toLowerCase().trim();
	if (paymentText) {
		for (const acc of accounts) {
			const accName = acc.name.toLowerCase();
			if (ACCOUNT_MATCH_KEYWORDS.some((kw) => accName.includes(kw) && paymentText.includes(kw))) {
				return acc.id;
			}
			if (
				accName.includes('mastercard') &&
				(paymentText.includes('mastercard') ||
					paymentText.includes('master card') ||
					paymentText.includes('mc'))
			) {
				return acc.id;
			}
		}
	}

	return null;
}

/**
 * Parses key-value pairs from conversational Markdown when the vision model omits JSON fences
 */
export function parseMarkdownReceiptFallback(text: string): Record<string, unknown> {
	const result: Record<string, unknown> = {};

	for (const rawLine of text.split('\n')) {
		const cleanLine = rawLine
			.replace(/[*#_`]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
		if (!cleanLine) continue;

		// Vendor Name
		const vendorMatch = cleanLine.match(/^(?:vendor(?:\s*name)?|merchant)\s*[:-]\s*(.+)$/i);
		if (vendorMatch && !result.vendor_name) result.vendor_name = vendorMatch[1].trim();

		// Amount / Grand Total
		const amountMatch = cleanLine.match(
			/^(?:amount|total(?:\s*due)?|balance(?:\s*due)?|grand\s*total|card\s*sale|electronic\s*payment)\s*[:-]?\s*(?:R\s*)?([0-9.,]+)$/i
		);
		if (amountMatch && !result.amount) result.amount = amountMatch[1].trim();

		// Transaction Date
		const dateMatch = cleanLine.match(
			/^(?:transaction\s*date|date|receipt\s*date)\s*[:-]\s*(.+)$/i
		);
		if (dateMatch && !result.transaction_date) result.transaction_date = dateMatch[1].trim();

		// Suggested Category
		const catMatch = cleanLine.match(/^(?:suggested\s*category|category)\s*[:-]\s*(.+)$/i);
		if (catMatch && !result.suggested_category) result.suggested_category = catMatch[1].trim();

		// Payment Method
		const payMatch = cleanLine.match(/^(?:payment\s*method|payment\s*type|tender)\s*[:-]\s*(.+)$/i);
		if (payMatch && !result.payment_method) result.payment_method = payMatch[1].trim();

		// Card Number / Digits
		const cardMatch = rawLine.match(
			/(?:card(?:\s*number)?|card\s*digits|last\s*4(?:\s*digits)?|card\s*no|account)[\s*:]+([0-9*X\s]{4,20})/i
		);
		if (cardMatch && !result.card_digits) result.card_digits = cardMatch[1].trim();
	}

	return result;
}

function parseExtractionPayload(raw: unknown): Record<string, unknown> {
	if (typeof raw === 'string') {
		try {
			const jsonMatch = raw.match(/\{[\s\S]*\}/);
			const candidate = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(raw);
			if (candidate && typeof candidate === 'object') {
				const parsed = candidate as Record<string, unknown>;
				if (!parsed.vendor_name && !parsed.vendor && !parsed.merchant) {
					return { ...parseMarkdownReceiptFallback(raw), ...parsed };
				}
				return parsed;
			}
		} catch {
			return parseMarkdownReceiptFallback(raw);
		}
		return {};
	}
	if (raw && typeof raw === 'object') {
		return raw as Record<string, unknown>;
	}
	return {};
}

function extractCardLast4(parsed: Record<string, unknown>, raw: unknown): string | null {
	let rawCardDigits =
		parsed.card_digits || parsed.card_number || parsed.last_4 || parsed.card || null;
	if (!rawCardDigits && typeof raw === 'string') {
		const slipCardMatch = raw.match(
			/(?:card\s*(?:number|no|#)?|card\s*digits)[\s:]*([0-9*X\s-]{4,24})/i
		);
		if (slipCardMatch) {
			rawCardDigits = slipCardMatch[1].trim();
		}
	}
	const cleanDetectedDigits = rawCardDigits ? String(rawCardDigits).replace(/\D/g, '') : '';
	return cleanDetectedDigits.length >= 4 ? cleanDetectedDigits.slice(-4) : null;
}

/**
 * Masks any 8-19 digit PAN/card sequences in persisted raw AI payloads to `****<last4>`
 * for POPIA data minimization (`docs/ENTERPRISE_SYSTEM_SPECIFICATION.md` §1.1).
 */
function redactRawPayload(raw: unknown): string {
	const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? {});
	const scrubbed = text
		.replace(/\b(?:\d[\s-]?){8,19}\b/g, (match) => {
			const digits = match.replace(/\D/g, '');
			return digits.length >= 8 ? `****${digits.slice(-4)}` : match;
		})
		.replace(
			/("(?:card_digits|card_number|cardNumber|pan)"\s*:\s*")([^"]+)(")/gi,
			(_all, prefix: string, val: string, suffix: string) => {
				const digits = val.replace(/\D/g, '');
				const masked = digits.length >= 4 ? `****${digits.slice(-4)}` : '****';
				return `${prefix}${masked}${suffix}`;
			}
		);
	return scrubbed.slice(0, 8192);
}

/**
 * Cleans, validates, and enhances raw JSON from Workers AI vision model
 */
export function sanitizeExtractedReceipt(
	raw: unknown,
	categories: CategoryOption[] = [],
	paymentAccounts: PaymentAccountOption[] = []
): ExtractedReceiptData {
	const parsed = parseExtractionPayload(raw);

	const rawVendor = String(parsed.vendor || parsed.vendor_name || parsed.merchant || '');
	const vendorName = cleanVendorName(rawVendor);

	let amountCents = 0;
	if (typeof parsed.amount_cents === 'number' && Number.isFinite(parsed.amount_cents)) {
		const rounded = Math.max(0, Math.round(parsed.amount_cents));
		amountCents = Number.isSafeInteger(rounded) ? rounded : 0;
	} else {
		const rawAmount = parsed.amount ?? parsed.total ?? parsed.total_amount;
		if (typeof rawAmount === 'number' && Number.isFinite(rawAmount)) {
			const rounded = Math.max(0, Math.round(rawAmount * 100));
			amountCents = Number.isSafeInteger(rounded) ? rounded : 0;
		} else if (typeof rawAmount === 'string') {
			amountCents = Math.max(0, parseDecimalStringToCents(rawAmount));
		}
	}

	const rawDate =
		typeof (parsed.date || parsed.transaction_date || parsed.receipt_date) === 'string'
			? String(parsed.date || parsed.transaction_date || parsed.receipt_date)
			: null;
	const transactionDate = normalizeDate(rawDate);

	const rawModelCat =
		typeof (parsed.suggested_category || parsed.category) === 'string'
			? String(parsed.suggested_category || parsed.category)
			: null;
	const suggestedCategoryId = suggestCategory(vendorName, categories, rawModelCat);

	const detectedCardDigits = extractCardLast4(parsed, raw);
	const paymentMethod =
		parsed.payment_method || parsed.payment_type
			? String(parsed.payment_method || parsed.payment_type).trim()
			: null;

	const suggestedAccountId = suggestPaymentAccount(
		detectedCardDigits,
		paymentMethod,
		paymentAccounts
	);

	// Compute confidence based on presence of essential fields
	let confidence = 0.5;
	if (vendorName && vendorName !== 'Unknown Vendor') confidence += 0.25;
	if (amountCents > 0) confidence += 0.2;
	if (rawDate) confidence += 0.05;
	confidence = Math.min(1.0, confidence);

	return {
		vendorName,
		amountCents,
		transactionDate,
		suggestedCategoryId,
		suggestedAccountId,
		detectedCardDigits,
		paymentMethod,
		confidence,
		rawJson: redactRawPayload(raw)
	};
}
