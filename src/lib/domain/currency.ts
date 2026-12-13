/**
 * Brickwork Currency & Financial Arithmetic Engine
 * Enforces Zero Floating-Point Financial Mathematics (Integer ZAR Cents)
 * Authority: docs/ENTERPRISE_SYSTEM_SPECIFICATION.md Section 4.3
 */

/**
 * Formats integer cents into South African Rand currency display.
 * Example: 34950 -> "R 349.50"
 */
export function formatZAR(cents: number): string {
	if (!Number.isFinite(cents)) {
		return 'R 0.00';
	}
	const isNegative = cents < 0;
	const absoluteCents = Math.abs(Math.round(cents));
	const rands = Math.floor(absoluteCents / 100);
	const remainderCents = absoluteCents % 100;

	// Format rands with standard space or comma thousand separator
	const formattedRands = new Intl.NumberFormat('en-ZA', {
		useGrouping: true
	}).format(rands);

	const formattedCents = remainderCents.toString().padStart(2, '0');
	const sign = isNegative ? '-' : '';

	return `${sign}R ${formattedRands}.${formattedCents}`;
}

/**
 * Formats integer cents into a compact human-readable format for cards/dashboards.
 * Example: 1540000 -> "R 15.4k", 45000 -> "R 450"
 */
export function formatZARCompact(cents: number): string {
	if (!Number.isFinite(cents)) {
		return 'R 0';
	}
	const isNegative = cents < 0;
	const absRands = Math.round(Math.abs(cents) / 100);
	const sign = isNegative && absRands > 0 ? '-' : '';
	if (absRands >= 1_000_000) {
		return `${sign}R ${(absRands / 1_000_000).toFixed(1)}M`;
	}
	if (absRands >= 10_000) {
		return `${sign}R ${(absRands / 1_000).toFixed(0)}k`;
	}
	return formatZAR(cents).replace(/\.00$/, '');
}

/**
 * Converts a decimal monetary string (e.g. from OCR or text input "349.50", "R 349,50")
 * into exact integer cents without floating-point precision loss.
 */
export function parseDecimalStringToCents(input: string | number | null | undefined): number {
	if (input === null || input === undefined) return 0;
	if (typeof input === 'number') {
		if (!Number.isFinite(input)) return 0;
		const rounded = Math.round(input * 100);
		return Number.isSafeInteger(rounded) ? rounded : 0;
	}

	const compact = input.trim().replace(/\s+/g, '');
	if (!compact) return 0;

	const isNegative = compact.startsWith('-') || /^R-/i.test(compact);
	const positiveStr = compact.replace(/^-?R?-?/i, '');
	if (!positiveStr) return 0;

	// Disambiguate thousands separators (e.g. "1,234.50", "1.234,50", "1,234") vs decimal separator ("349,50")
	const hasComma = positiveStr.includes(',');
	const hasDot = positiveStr.includes('.');
	let normalized = positiveStr;

	if (hasComma && hasDot) {
		const lastComma = positiveStr.lastIndexOf(',');
		const lastDot = positiveStr.lastIndexOf('.');
		normalized =
			lastComma > lastDot
				? positiveStr.replace(/\./g, '').replace(',', '.')
				: positiveStr.replace(/,/g, '');
	} else if (hasComma) {
		normalized = /,\d{3}(?:,\d{3})*$/.test(positiveStr)
			? positiveStr.replace(/,/g, '')
			: positiveStr.replace(/,/g, '.');
	}

	if (!normalized.includes('.')) {
		const randsOnly = parseInt(normalized.replace(/[^\d]/g, ''), 10);
		if (isNaN(randsOnly)) return 0;
		const totalCents = randsOnly * 100;
		if (!Number.isSafeInteger(totalCents)) return 0;
		return isNegative ? -totalCents : totalCents;
	}

	const parts = normalized.split('.');
	const integerSegments = parts.length > 2 ? parts.slice(0, -1).join('') : parts[0];
	const decimalSegment = parts.length > 2 ? parts[parts.length - 1] : parts[1] || '';
	const randsPart = parseInt(integerSegments.replace(/[^\d]/g, '') || '0', 10);
	const centsPartStr = decimalSegment.replace(/[^\d]/g, '');

	// Ensure 2-digit cents precision (e.g. "5" -> 50, "50" -> 50, "505" -> 51)
	let centsPart: number;
	if (centsPartStr.length === 0) {
		centsPart = 0;
	} else if (centsPartStr.length === 1) {
		centsPart = parseInt(centsPartStr, 10) * 10;
	} else if (centsPartStr.length === 2) {
		centsPart = parseInt(centsPartStr, 10);
	} else {
		// Round sub-cent fractional digits
		centsPart = Math.round(parseInt(centsPartStr.slice(0, 3), 10) / 10);
	}

	const totalCents = randsPart * 100 + centsPart;
	if (!Number.isSafeInteger(totalCents)) return 0;
	return isNegative ? -totalCents : totalCents;
}

/**
 * Keypad accumulator parser: converts raw keystrokes to cents.
 * e.g. typing "3" -> 3 cents (R 0.03)
 * typing "34" -> 34 cents (R 0.34)
 * typing "349" -> 349 cents (R 3.49)
 * typing "34950" -> 34950 cents (R 349.50)
 */
export function parseKeypadToCents(rawDigits: string): number {
	const clean = rawDigits.replace(/[^\d]/g, '').slice(0, 15);
	if (!clean) return 0;
	return parseInt(clean, 10);
}

/**
 * Calculates budget percentage (spent vs target).
 * Returns integer 0..100+
 */
export function calculateBudgetPercentage(spentCents: number, targetCents: number): number {
	if (targetCents <= 0) return spentCents > 0 ? 100 : 0;
	if (spentCents <= 0) return 0;
	return Math.round((spentCents / targetCents) * 100);
}

export type BudgetStatus = 'normal' | 'warning' | 'exceeded';

/**
 * Evaluates budget threshold status:
 * - normal: < 80%
 * - warning: >= 80% and <= 100%
 * - exceeded: > 100%
 */
export function getBudgetStatus(spentCents: number, targetCents: number): BudgetStatus {
	if (targetCents <= 0) return spentCents > 0 ? 'exceeded' : 'normal';
	const percentage = (spentCents / targetCents) * 100;
	if (percentage > 100) return 'exceeded';
	if (percentage >= 80) return 'warning';
	return 'normal';
}

/**
 * Convenience alias for formatZAR
 */
export const centsToZar = formatZAR;

/**
 * Calculates budget status and percentage together
 */
export function calculateBudgetStatus(
	spentCents: number,
	targetCents: number
): { percentage: number; status: BudgetStatus } {
	return {
		percentage: calculateBudgetPercentage(spentCents, targetCents),
		status: getBudgetStatus(spentCents, targetCents)
	};
}
