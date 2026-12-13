import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import CornerAdjustModal from './CornerAdjustModal.svelte';
import type { Quad } from '$lib/domain/image-filters';

const TINY_PNG_DATA_URL =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFElEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC';

describe('CornerAdjustModal.svelte', () => {
	const initialQuad: Quad = [
		{ x: 0.2, y: 0.2 },
		{ x: 0.8, y: 0.2 },
		{ x: 0.8, y: 0.8 },
		{ x: 0.2, y: 0.8 }
	];

	it('renders 4 accessible corner handles, supports Full Frame/Reset, and applies convex quad', async () => {
		const onapply = vi.fn();
		const oncancel = vi.fn();

		render(CornerAdjustModal, {
			imageUrl: TINY_PNG_DATA_URL,
			initialQuad,
			onapply,
			oncancel
		});

		await expect.element(page.getByRole('dialog')).toBeInTheDocument();
		await expect.element(page.getByText('Adjust Receipt Corners')).toBeInTheDocument();

		const tlHandle = page.getByRole('button', { name: 'Top-Left corner handle' });
		await expect.element(tlHandle).toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Top-Right corner handle' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Bottom-Right corner handle' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Bottom-Left corner handle' }))
			.toBeInTheDocument();

		// Keyboard Arrow nudge moves Top-Left handle slightly right
		await tlHandle.click();
		await userEvent.keyboard('{ArrowRight}');

		await page.getByRole('button', { name: 'Full Frame' }).click();
		await page.getByRole('button', { name: 'Apply Crop & Re-Scan' }).click();

		expect(onapply).toHaveBeenCalledTimes(1);
		expect(onapply).toHaveBeenCalledWith([
			{ x: 0.02, y: 0.02 },
			{ x: 0.98, y: 0.02 },
			{ x: 0.98, y: 0.98 },
			{ x: 0.02, y: 0.98 }
		]);

		// Escape closes the modal cleanly
		await userEvent.keyboard('{Escape}');
		expect(oncancel).toHaveBeenCalledTimes(1);
	});
});
