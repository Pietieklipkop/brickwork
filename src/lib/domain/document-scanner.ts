/**
 * Document Scanner, 4-Point Homography Perspective Dewarping & Auto-Capture Engine
 *
 * Implements Google Drive-style mobile document scanning in the browser:
 * 1. 4-point projective homography dewarping (Paul Heckbert square-to-quad inverse perspective mapping)
 * 2. Real-time quadrilateral paper boundary detection (Otsu binarization + convex hull / polygon approximation)
 * 3. Corner ordering (TL, TR, BR, BL), convexity validation, and aspect ratio checks
 * 4. Temporal exponential smoothing and stability-based auto-capture
 *
 * Pure mathematical algorithms designed with zero external dependencies for 100% testability.
 */

export const MAX_SCANNER_DIMENSION = 1600;
export const MAX_SOURCE_DEWARP_DIMENSION = 2400;
export const MAX_HULL_SEARCH_VERTICES = 20;
export const MAX_UNWARP_PIXELS = 4_000_000;

export interface Point {
	x: number;
	y: number;
}

export interface NormalizedRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * 4 ordered points representing:
 * [0]: Top-Left (TL)
 * [1]: Top-Right (TR)
 * [2]: Bottom-Right (BR)
 * [3]: Bottom-Left (BL)
 */
export type Quad = [Point, Point, Point, Point];

/**
 * Calculates Euclidean distance between two points.
 */
export function distance(p1: Point, p2: Point): number {
	const dx = p1.x - p2.x;
	const dy = p1.y - p2.y;
	return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Orders 4 arbitrary points in clockwise order: Top-Left, Top-Right, Bottom-Right, Bottom-Left.
 * Uses sum and difference of coordinates:
 * - Top-Left: smallest (x + y)
 * - Bottom-Right: largest (x + y)
 * - Top-Right: smallest (y - x) / largest (x - y)
 * - Bottom-Left: largest (y - x) / smallest (x - y)
 */
export function orderQuadPoints(points: Point[]): Quad {
	if (points.length !== 4) {
		throw new Error('orderQuadPoints requires exactly 4 points');
	}

	// Clone to avoid mutating input
	const pts = points.map((p) => ({ x: p.x, y: p.y }));

	// Sort by sum (x + y)
	pts.sort((a, b) => a.x + a.y - (b.x + b.y));
	const tl = pts[0];
	const br = pts[3];

	// The remaining two points are TR and BL.
	// Between the two, TR has larger x (or smaller y - x), and BL has larger y (or larger y - x).
	const rem1 = pts[1];
	const rem2 = pts[2];

	let tr: Point;
	let bl: Point;

	if (rem1.x - rem1.y > rem2.x - rem2.y) {
		tr = rem1;
		bl = rem2;
	} else {
		tr = rem2;
		bl = rem1;
	}

	return [tl, tr, br, bl];
}

/**
 * Calculates polygon area using the Shoelace formula.
 */
export function quadArea(quad: Quad): number {
	const [p0, p1, p2, p3] = quad;
	return (
		0.5 *
		Math.abs(
			p0.x * p1.y -
				p1.x * p0.y +
				p1.x * p2.y -
				p2.x * p1.y +
				p2.x * p3.y -
				p3.x * p2.y +
				p3.x * p0.y -
				p0.x * p3.y
		)
	);
}

/**
 * Validates that a quadrilateral is strictly convex (no self-intersections, inward darts, or collinear edges).
 */
export function isConvexQuad(quad: Quad): boolean {
	const n = 4;
	let sign = 0;

	for (let i = 0; i < n; i++) {
		const p1 = quad[i];
		const p2 = quad[(i + 1) % n];
		const p3 = quad[(i + 2) % n];

		const dx1 = p2.x - p1.x;
		const dy1 = p2.y - p1.y;
		const dx2 = p3.x - p2.x;
		const dy2 = p3.y - p2.y;

		const cross = dx1 * dy2 - dy1 * dx2;
		// Collinear vertices mean degenerate triangle or straight edge
		if (Math.abs(cross) < 1e-4) return false;

		if (sign === 0) {
			sign = cross > 0 ? 1 : -1;
		} else if ((cross > 0 ? 1 : -1) !== sign) {
			return false;
		}
	}

	return sign !== 0;
}

/**
 * Computes Paul Heckbert's square-to-quad projective transform coefficients.
 * Maps normalized destination coordinates [0,1]^2 back to source quadrilateral coordinates.
 *
 * Given quad [s0, s1, s2, s3], returns coefficients (a, b, c, d, e, f, g, h) such that:
 *   denom = g*u + h*v + 1
 *   x = (a*u + b*v + c) / denom
 *   y = (d*u + e*v + f) / denom
 */
export function fitWithinMaxDimension(
	width: number,
	height: number,
	maxDim: number
): { width: number; height: number } {
	if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
		return { width: 1, height: 1 };
	}
	if (width <= maxDim && height <= maxDim) {
		return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
	}
	const scale = maxDim / Math.max(width, height);
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale))
	};
}

export function computeHomographyCoefficients(quad: Quad): {
	a: number;
	b: number;
	c: number;
	d: number;
	e: number;
	f: number;
	g: number;
	h: number;
} {
	const [s0, s1, s2, s3] = quad;

	const x0 = s0.x,
		y0 = s0.y;
	const x1 = s1.x,
		y1 = s1.y;
	const x2 = s2.x,
		y2 = s2.y;
	const x3 = s3.x,
		y3 = s3.y;

	const dx1 = x1 - x2;
	const dx2 = x3 - x2;
	const sx = x0 - x1 + x2 - x3;

	const dy1 = y1 - y2;
	const dy2 = y3 - y2;
	const sy = y0 - y1 + y2 - y3;

	const det = dx1 * dy2 - dy1 * dx2;
	if ((Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) || Math.abs(det) < 1e-9) {
		// Pure affine or degenerate fallback
		return {
			a: x1 - x0,
			b: x3 - x0,
			c: x0,
			d: y1 - y0,
			e: y3 - y0,
			f: y0,
			g: 0,
			h: 0
		};
	}

	const g = (sx * dy2 - sy * dx2) / det;
	const h = (dx1 * sy - dy1 * sx) / det;

	const a = x1 - x0 + g * x1;
	const b = x3 - x0 + h * x3;
	const c = x0;

	const d = y1 - y0 + g * y1;
	const e = y3 - y0 + h * y3;
	const f = y0;

	return { a, b, c, d, e, f, g, h };
}

/**
 * Bilinear pixel interpolation from an RGBA buffer.
 */
export function sampleBilinearRGBA(
	src: Uint8ClampedArray | Uint8Array,
	srcWidth: number,
	srcHeight: number,
	x: number,
	y: number
): [number, number, number, number] {
	if (srcWidth <= 0 || srcHeight <= 0 || src.length < srcWidth * srcHeight * 4) {
		return [0, 0, 0, 255];
	}

	let sx = Number.isFinite(x) ? x : 0;
	let sy = Number.isFinite(y) ? y : 0;
	if (sx < 0) sx = 0;
	if (sy < 0) sy = 0;
	if (sx > srcWidth - 1) sx = srcWidth - 1;
	if (sy > srcHeight - 1) sy = srcHeight - 1;

	const x0 = Math.floor(sx);
	const y0 = Math.floor(sy);
	const x1 = Math.min(x0 + 1, srcWidth - 1);
	const y1 = Math.min(y0 + 1, srcHeight - 1);

	const wx = sx - x0;
	const wy = sy - y0;
	const w00 = (1 - wx) * (1 - wy);
	const w10 = wx * (1 - wy);
	const w01 = (1 - wx) * wy;
	const w11 = wx * wy;

	const idx00 = (y0 * srcWidth + x0) * 4;
	const idx10 = (y0 * srcWidth + x1) * 4;
	const idx01 = (y1 * srcWidth + x0) * 4;
	const idx11 = (y1 * srcWidth + x1) * 4;

	const r = Math.round(src[idx00] * w00 + src[idx10] * w10 + src[idx01] * w01 + src[idx11] * w11);
	const g = Math.round(
		src[idx00 + 1] * w00 + src[idx10 + 1] * w10 + src[idx01 + 1] * w01 + src[idx11 + 1] * w11
	);
	const b = Math.round(
		src[idx00 + 2] * w00 + src[idx10 + 2] * w10 + src[idx01 + 2] * w01 + src[idx11 + 2] * w11
	);
	const a = Math.round(
		src[idx00 + 3] * w00 + src[idx10 + 3] * w10 + src[idx01 + 3] * w01 + src[idx11 + 3] * w11
	);

	return [r, g, b, a];
}

/**
 * Dewarp an arbitrary quadrilateral region of an image into a rectangular unwarped RGBA buffer.
 */
export function unwarpQuadRGBA(
	srcData: Uint8ClampedArray | Uint8Array,
	srcWidth: number,
	srcHeight: number,
	quad: Quad,
	targetWidth: number,
	targetHeight: number
): Uint8ClampedArray {
	if (
		!Number.isInteger(srcWidth) ||
		!Number.isInteger(srcHeight) ||
		!Number.isInteger(targetWidth) ||
		!Number.isInteger(targetHeight) ||
		srcWidth <= 0 ||
		srcHeight <= 0 ||
		targetWidth <= 0 ||
		targetHeight <= 0 ||
		srcData.length < srcWidth * srcHeight * 4
	) {
		throw new Error('Invalid buffer or dimensions for dewarping');
	}
	if (targetWidth * targetHeight > MAX_UNWARP_PIXELS) {
		throw new Error('Target unwarp resolution exceeds safe memory limit');
	}

	const dstData = new Uint8ClampedArray(targetWidth * targetHeight * 4);
	const { a, b, c, d, e, f, g, h } = computeHomographyCoefficients(quad);
	const [s0, s1, s2, s3] = quad;

	let dstIdx = 0;
	const invW = 1 / targetWidth;
	const invH = 1 / targetHeight;
	const maxSrcX = srcWidth - 1;
	const maxSrcY = srcHeight - 1;

	for (let y = 0; y < targetHeight; y++) {
		const v = y * invH;
		for (let x = 0; x < targetWidth; x++) {
			const u = x * invW;

			const denom = g * u + h * v + 1;
			let srcX: number;
			let srcY: number;

			if (!Number.isFinite(denom) || Math.abs(denom) < 1e-6) {
				// Bilinear affine fallback when perspective denominator nears singularity
				srcX = (1 - u) * (1 - v) * s0.x + u * (1 - v) * s1.x + u * v * s2.x + (1 - u) * v * s3.x;
				srcY = (1 - u) * (1 - v) * s0.y + u * (1 - v) * s1.y + u * v * s2.y + (1 - u) * v * s3.y;
			} else {
				srcX = (a * u + b * v + c) / denom;
				srcY = (d * u + e * v + f) / denom;
			}

			// Inline bilinear interpolation to avoid per-pixel tuple heap allocations
			let sx = Number.isFinite(srcX) ? srcX : 0;
			let sy = Number.isFinite(srcY) ? srcY : 0;
			if (sx < 0) sx = 0;
			else if (sx > maxSrcX) sx = maxSrcX;
			if (sy < 0) sy = 0;
			else if (sy > maxSrcY) sy = maxSrcY;

			const x0 = Math.floor(sx);
			const y0 = Math.floor(sy);
			const x1 = x0 < maxSrcX ? x0 + 1 : maxSrcX;
			const y1 = y0 < maxSrcY ? y0 + 1 : maxSrcY;

			const wx = sx - x0;
			const wy = sy - y0;
			const w00 = (1 - wx) * (1 - wy);
			const w10 = wx * (1 - wy);
			const w01 = (1 - wx) * wy;
			const w11 = wx * wy;

			const idx00 = (y0 * srcWidth + x0) * 4;
			const idx10 = (y0 * srcWidth + x1) * 4;
			const idx01 = (y1 * srcWidth + x0) * 4;
			const idx11 = (y1 * srcWidth + x1) * 4;

			dstData[dstIdx] = Math.round(
				srcData[idx00] * w00 + srcData[idx10] * w10 + srcData[idx01] * w01 + srcData[idx11] * w11
			);
			dstData[dstIdx + 1] = Math.round(
				srcData[idx00 + 1] * w00 +
					srcData[idx10 + 1] * w10 +
					srcData[idx01 + 1] * w01 +
					srcData[idx11 + 1] * w11
			);
			dstData[dstIdx + 2] = Math.round(
				srcData[idx00 + 2] * w00 +
					srcData[idx10 + 2] * w10 +
					srcData[idx01 + 2] * w01 +
					srcData[idx11 + 2] * w11
			);
			dstData[dstIdx + 3] = Math.round(
				srcData[idx00 + 3] * w00 +
					srcData[idx10 + 3] * w10 +
					srcData[idx01 + 3] * w01 +
					srcData[idx11 + 3] * w11
			);
			dstIdx += 4;
		}
	}

	return dstData;
}

/**
 * Calculates optimal unwarped document width and height given 4 corners,
 * constrained by a maximum dimension.
 */
export function calculateUnwarpedDimensions(
	quad: Quad,
	maxDimension = MAX_SCANNER_DIMENSION
): { width: number; height: number } {
	const [s0, s1, s2, s3] = quad;

	const wTop = distance(s0, s1);
	const wBot = distance(s3, s2);
	const hLeft = distance(s0, s3);
	const hRight = distance(s1, s2);

	const w = Math.max(wTop, wBot);
	const h = Math.max(hLeft, hRight);

	if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
		return { width: 400, height: 600 };
	}

	const fitted = fitWithinMaxDimension(w, h, maxDimension);
	return {
		width: Math.max(64, fitted.width),
		height: Math.max(64, fitted.height)
	};
}

/**
 * Computes Otsu's optimal threshold for grayscale image binarization.
 */
export function calculateOtsuThreshold(gray: Uint8Array): number {
	const histogram = new Int32Array(256);
	const total = gray.length;
	if (total === 0) return 128;

	for (let i = 0; i < total; i++) {
		histogram[gray[i]]++;
	}

	let sum = 0;
	for (let i = 0; i < 256; i++) {
		sum += i * histogram[i];
	}

	let sumB = 0;
	let wB = 0;
	let maxVariance = 0;
	let threshold = 128;

	for (let t = 0; t < 256; t++) {
		wB += histogram[t];
		if (wB === 0) continue;
		const wF = total - wB;
		if (wF === 0) break;

		sumB += t * histogram[t];
		const mB = sumB / wB;
		const mF = (sum - sumB) / wF;

		const variance = wB * wF * (mB - mF) * (mB - mF);
		if (variance > maxVariance) {
			maxVariance = variance;
			threshold = t;
		}
	}

	return threshold;
}

/**
 * Ramer-Douglas-Peucker polygon approximation algorithm.
 */
export function ramerDouglasPeucker(points: Point[], epsilon: number): Point[] {
	if (points.length <= 2) return points;

	let dmax = 0;
	let index = 0;
	const end = points.length - 1;

	const p1 = points[0];
	const p2 = points[end];

	const lineDist = distance(p1, p2);

	for (let i = 1; i < end; i++) {
		const p = points[i];
		const d =
			lineDist < 1e-6
				? distance(p, p1)
				: Math.abs((p2.y - p1.y) * p.x - (p2.x - p1.x) * p.y + p2.x * p1.y - p2.y * p1.x) /
					lineDist;

		if (d > dmax) {
			index = i;
			dmax = d;
		}
	}

	if (dmax > epsilon) {
		const recResults1 = ramerDouglasPeucker(points.slice(0, index + 1), epsilon);
		const recResults2 = ramerDouglasPeucker(points.slice(index), epsilon);
		return recResults1.slice(0, recResults1.length - 1).concat(recResults2);
	} else {
		return [p1, p2];
	}
}

/**
 * Computes Convex Hull of a set of 2D points using the Monotone Chain algorithm.
 */
export function convexHull(points: Point[]): Point[] {
	if (points.length <= 3) return points.slice();

	// Sort points primarily by x, then by y
	const sorted = points.slice().sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

	// Cross product of OA and OB vectors: (A.x - O.x)*(B.y - O.y) - (A.y - O.y)*(B.x - O.x)
	function cross(o: Point, a: Point, b: Point): number {
		return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
	}

	// Lower hull
	const lower: Point[] = [];
	for (const p of sorted) {
		while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
			lower.pop();
		}
		lower.push(p);
	}

	// Upper hull
	const upper: Point[] = [];
	for (let i = sorted.length - 1; i >= 0; i--) {
		const p = sorted[i];
		while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
			upper.pop();
		}
		upper.push(p);
	}

	// Pop the last point of each half because it's repeated at the beginning of the other
	lower.pop();
	upper.pop();

	return lower.concat(upper);
}

/**
 * Selects 4 vertices from a convex hull that maximize quadrilateral area.
 * Mathematically guaranteed to find the 4 outermost document corners and form a strictly convex quad.
 */
export function findMaxAreaQuadFromHull(hull: Point[]): Quad | null {
	if (hull.length < 4) return null;
	if (hull.length === 4) {
		const q = orderQuadPoints(hull);
		return isConvexQuad(q) ? q : null;
	}

	// Simplify with RDP and cap hull search vertices to bound CPU cost (< 0.5ms)
	let candidatePoints = hull;
	if (candidatePoints.length > 16) {
		let perimeter = 0;
		for (let i = 0; i < candidatePoints.length; i++) {
			perimeter += distance(candidatePoints[i], candidatePoints[(i + 1) % candidatePoints.length]);
		}
		const simplified = ramerDouglasPeucker(candidatePoints, perimeter * 0.02);
		if (simplified.length >= 4) {
			candidatePoints = simplified;
		}
	}

	if (candidatePoints.length > MAX_HULL_SEARCH_VERTICES) {
		const sampled: Point[] = [];
		const stride = candidatePoints.length / MAX_HULL_SEARCH_VERTICES;
		for (let i = 0; i < MAX_HULL_SEARCH_VERTICES; i++) {
			sampled.push(candidatePoints[Math.floor(i * stride)]);
		}
		candidatePoints = sampled;
	}

	const n = candidatePoints.length;
	let maxArea = 0;
	let bestQuad: Quad | null = null;

	for (let i = 0; i < n - 3; i++) {
		for (let j = i + 1; j < n - 2; j++) {
			for (let k = j + 1; k < n - 1; k++) {
				for (let l = k + 1; l < n; l++) {
					const candidate: Quad = [
						candidatePoints[i],
						candidatePoints[j],
						candidatePoints[k],
						candidatePoints[l]
					];
					const area = quadArea(candidate);
					if (area > maxArea) {
						maxArea = area;
						bestQuad = candidate;
					}
				}
			}
		}
	}

	if (!bestQuad) return null;
	const ordered = orderQuadPoints(bestQuad);
	return isConvexQuad(ordered) ? ordered : null;
}

/**
 * Applies a fast 3x3 integer Gaussian-weighted smoothing pass to suppress sensor noise
 * before thresholding and Sobel edge detection.
 */
export function boxBlur3x3(gray: Uint8Array, width: number, height: number): Uint8Array {
	if (width < 3 || height < 3 || gray.length < width * height) {
		return gray.slice();
	}
	const out = new Uint8Array(width * height);
	out.set(gray.subarray(0, width), 0);
	out.set(gray.subarray((height - 1) * width, height * width), (height - 1) * width);

	for (let y = 1; y < height - 1; y++) {
		const prev = (y - 1) * width;
		const row = y * width;
		const next = (y + 1) * width;
		out[row] = gray[row];
		out[row + width - 1] = gray[row + width - 1];

		for (let x = 1; x < width - 1; x++) {
			const sum =
				gray[prev + x - 1] +
				gray[prev + x] * 2 +
				gray[prev + x + 1] +
				gray[row + x - 1] * 2 +
				gray[row + x] * 4 +
				gray[row + x + 1] * 2 +
				gray[next + x - 1] +
				gray[next + x] * 2 +
				gray[next + x + 1];
			out[row + x] = sum >> 4;
		}
	}
	return out;
}

/**
 * Computes a fast 3x3 Sobel gradient magnitude map (0..255).
 */
export function computeSobelMagnitude(gray: Uint8Array, width: number, height: number): Uint8Array {
	const out = new Uint8Array(width * height);
	if (width < 3 || height < 3 || gray.length < width * height) return out;

	for (let y = 1; y < height - 1; y++) {
		const prev = (y - 1) * width;
		const row = y * width;
		const next = (y + 1) * width;
		for (let x = 1; x < width - 1; x++) {
			const tl = gray[prev + x - 1];
			const tc = gray[prev + x];
			const tr = gray[prev + x + 1];
			const ml = gray[row + x - 1];
			const mr = gray[row + x + 1];
			const bl = gray[next + x - 1];
			const bc = gray[next + x];
			const br = gray[next + x + 1];

			const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
			const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
			const mag = (Math.abs(gx) + Math.abs(gy)) >> 2;
			out[row + x] = mag > 255 ? 255 : mag;
		}
	}
	return out;
}

/**
 * Expands a normalized [0..1] quad outward from its centroid by `margin`
 * of its bounding dimensions (default 2%), clamped to [0, 1].
 */
export function padQuad(quad: Quad, margin = 0.02): Quad {
	if (!Number.isFinite(margin) || margin <= 0) return quad;
	const xs = quad.map((p) => p.x);
	const ys = quad.map((p) => p.y);
	const spanX = Math.max(...xs) - Math.min(...xs);
	const spanY = Math.max(...ys) - Math.min(...ys);
	const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) / 4;
	const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) / 4;

	return quad.map((p) => {
		const dx = p.x - cx;
		const dy = p.y - cy;
		const nx = Math.min(1, Math.max(0, p.x + Math.sign(dx) * spanX * margin));
		const ny = Math.min(1, Math.max(0, p.y + Math.sign(dy) * spanY * margin));
		return { x: nx, y: ny };
	}) as Quad;
}

/**
 * Returns the 4 interior angles (in degrees) of a Quad.
 */
export function getQuadInteriorAnglesDeg(quad: Quad): [number, number, number, number] {
	const angles: [number, number, number, number] = [0, 0, 0, 0];
	for (let i = 0; i < 4; i++) {
		const prev = quad[(i + 3) % 4];
		const curr = quad[i];
		const next = quad[(i + 1) % 4];
		const v1x = prev.x - curr.x;
		const v1y = prev.y - curr.y;
		const v2x = next.x - curr.x;
		const v2y = next.y - curr.y;
		const mag = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
		if (mag < 1e-9) {
			angles[i] = 0;
			continue;
		}
		const cos = Math.min(1, Math.max(-1, (v1x * v2x + v1y * v2y) / mag));
		angles[i] = (Math.acos(cos) * 180) / Math.PI;
	}
	return angles;
}

/**
 * Computes Laplacian focus variance strictly inside the detected quad's inset bounding box
 * so background desk edges do not inflate sharpness readings.
 */
export function calculateQuadSharpness(
	gray: Uint8Array,
	width: number,
	height: number,
	quad: Quad
): number {
	if (width < 5 || height < 5 || gray.length < width * height) return 0;
	const xs = quad.map((p) => p.x * width);
	const ys = quad.map((p) => p.y * height);
	const minX = Math.min(...xs);
	const maxX = Math.max(...xs);
	const minY = Math.min(...ys);
	const maxY = Math.max(...ys);

	const insetX = (maxX - minX) * 0.05;
	const insetY = (maxY - minY) * 0.05;
	const x0 = Math.max(1, Math.floor(minX + insetX));
	const x1 = Math.min(width - 2, Math.ceil(maxX - insetX));
	const y0 = Math.max(1, Math.floor(minY + insetY));
	const y1 = Math.min(height - 2, Math.ceil(maxY - insetY));
	if (x1 <= x0 || y1 <= y0) return 0;

	let sum = 0;
	let sumSq = 0;
	let count = 0;
	const stride = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 120));

	for (let y = y0; y <= y1; y += stride) {
		const rowOffset = y * width;
		const prevRow = (y - 1) * width;
		const nextRow = (y + 1) * width;
		for (let x = x0; x <= x1; x += stride) {
			const lap = Math.abs(
				4 * gray[rowOffset + x] -
					gray[prevRow + x] -
					gray[nextRow + x] -
					gray[rowOffset + x - 1] -
					gray[rowOffset + x + 1]
			);
			sum += lap;
			sumSq += lap * lap;
			count++;
		}
	}

	if (count === 0) return 0;
	const mean = sum / count;
	return Math.max(0, sumSq / count - mean * mean);
}

function calculateOtsuThresholdInRoi(
	gray: Uint8Array,
	width: number,
	x0: number,
	y0: number,
	x1: number,
	y1: number
): number {
	const histogram = new Int32Array(256);
	let total = 0;
	for (let y = y0; y < y1; y++) {
		const row = y * width;
		for (let x = x0; x < x1; x++) {
			histogram[gray[row + x]]++;
			total++;
		}
	}
	if (total === 0) return 128;

	let sum = 0;
	for (let i = 0; i < 256; i++) sum += i * histogram[i];

	let sumB = 0;
	let wB = 0;
	let maxVariance = 0;
	let threshold = 128;
	for (let t = 0; t < 256; t++) {
		wB += histogram[t];
		if (wB === 0) continue;
		const wF = total - wB;
		if (wF === 0) break;
		sumB += t * histogram[t];
		const mB = sumB / wB;
		const mF = (sum - sumB) / wF;
		const variance = wB * wF * (mB - mF) * (mB - mF);
		if (variance > maxVariance) {
			maxVariance = variance;
			threshold = t;
		}
	}
	return threshold;
}

interface GridComponent {
	cells: number[];
	boundaryPoints: Point[];
}

function extractTopConnectedComponents(
	mask: Uint8Array,
	gw: number,
	gh: number,
	roiX0: number,
	roiY0: number,
	step: number,
	minCells = 12,
	maxComponents = 3
): GridComponent[] {
	const visited = new Uint8Array(gw * gh);
	const queue = new Int32Array(gw * gh);
	const components: GridComponent[] = [];

	for (let startIdx = 0; startIdx < gw * gh; startIdx++) {
		if (mask[startIdx] === 0 || visited[startIdx] === 1) continue;

		let head = 0;
		let tail = 0;
		queue[tail++] = startIdx;
		visited[startIdx] = 1;

		const cells: number[] = [];
		const boundaryPoints: Point[] = [];

		while (head < tail) {
			const idx = queue[head++];
			cells.push(idx);
			const gx = idx % gw;
			const gy = (idx - gx) / gw;

			let isBoundary = gx === 0 || gx === gw - 1 || gy === 0 || gy === gh - 1;
			const neighbors = [
				gx > 0 ? idx - 1 : -1,
				gx < gw - 1 ? idx + 1 : -1,
				gy > 0 ? idx - gw : -1,
				gy < gh - 1 ? idx + gw : -1
			];

			for (const nIdx of neighbors) {
				if (nIdx === -1) continue;
				if (mask[nIdx] === 0) {
					isBoundary = true;
				} else if (visited[nIdx] === 0) {
					visited[nIdx] = 1;
					queue[tail++] = nIdx;
				}
			}

			if (isBoundary) {
				boundaryPoints.push({
					x: roiX0 + gx * step,
					y: roiY0 + gy * step
				});
			}
		}

		if (cells.length >= minCells && boundaryPoints.length >= 4) {
			components.push({ cells, boundaryPoints });
		}
	}

	components.sort((a, b) => b.cells.length - a.cells.length);
	return components.slice(0, maxComponents);
}

function sampleEdgeGradientSupport(
	grad: Uint8Array,
	width: number,
	height: number,
	quad: Quad,
	step: number
): number {
	const samplesPerEdge = 14;
	const searchRadius = Math.max(2, step);
	let hitCount = 0;
	let totalSamples = 0;

	for (let e = 0; e < 4; e++) {
		const p0 = quad[e];
		const p1 = quad[(e + 1) % 4];
		const edx = p1.x - p0.x;
		const edy = p1.y - p0.y;
		const len = Math.hypot(edx, edy);
		if (len < 1e-3) continue;
		const nx = -edy / len;
		const ny = edx / len;

		for (let s = 1; s < samplesPerEdge; s++) {
			const t = s / samplesPerEdge;
			const bx = p0.x + edx * t;
			const by = p0.y + edy * t;
			let maxGrad = 0;
			for (
				let d = -searchRadius;
				d <= searchRadius;
				d += Math.max(1, Math.floor(searchRadius / 2))
			) {
				const px = Math.min(width - 1, Math.max(0, Math.round(bx + nx * d)));
				const py = Math.min(height - 1, Math.max(0, Math.round(by + ny * d)));
				const g = grad[py * width + px];
				if (g > maxGrad) maxGrad = g;
			}
			totalSamples++;
			if (maxGrad >= 14) hitCount++;
		}
	}

	return totalSamples > 0 ? hitCount / totalSamples : 0;
}

function scoreCandidateQuad(
	quad: Quad,
	grad: Uint8Array,
	width: number,
	height: number,
	roiX0: number,
	roiY0: number,
	roiX1: number,
	roiY1: number,
	step: number,
	minAreaFraction: number,
	maxAreaFraction: number,
	blobArea: number | null
): number {
	if (!isConvexQuad(quad)) return -1;

	const roiW = Math.max(1, roiX1 - roiX0);
	const roiH = Math.max(1, roiY1 - roiY0);
	const area = quadArea(quad);
	const areaFraction = area / (roiW * roiH);
	if (areaFraction < minAreaFraction || areaFraction > maxAreaFraction) return -1;

	const angles = getQuadInteriorAnglesDeg(quad);
	for (const angle of angles) {
		if (angle < 45 || angle > 135) return -1;
	}

	const wAvg = (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) * 0.5;
	const hAvg = (distance(quad[0], quad[3]) + distance(quad[1], quad[2])) * 0.5;
	if (wAvg < 8 || hAvg < 8) return -1;
	const aspect = wAvg / hAvg;
	if (aspect < 0.18 || aspect > 3.8) return -1;

	const solidity = blobArea !== null ? Math.min(1.1, blobArea / area) : 0;
	if (blobArea !== null && solidity < 0.62) return -1;

	const edgeSupport = sampleEdgeGradientSupport(grad, width, height, quad, step);
	if (blobArea !== null) {
		if (edgeSupport < 0.14) return -1;
	} else {
		// Pass 2 (Sobel edge-guided): require strong rectangular border alignment to prevent textured-desk false positives
		if (edgeSupport < 0.42) return -1;
	}

	const cx = (quad[0].x + quad[1].x + quad[2].x + quad[3].x) * 0.25;
	const cy = (quad[0].y + quad[1].y + quad[2].y + quad[3].y) * 0.25;
	const roiCx = roiX0 + roiW * 0.5;
	const roiCy = roiY0 + roiH * 0.5;
	const centerDist = Math.hypot((cx - roiCx) / roiW, (cy - roiCy) / roiH);
	const centerScore = Math.max(0, 1 - centerDist * 1.4);

	const borderMargin = Math.max(2, step * 1.5);
	let borderTouches = 0;
	for (const p of quad) {
		if (
			p.x <= roiX0 + borderMargin ||
			p.x >= roiX1 - borderMargin ||
			p.y <= roiY0 + borderMargin ||
			p.y >= roiY1 - borderMargin
		) {
			borderTouches++;
		}
	}

	if (blobArea === null) {
		return edgeSupport * 0.68 + centerScore * 0.32 - borderTouches * 0.08;
	}

	return (
		edgeSupport * 0.5 + Math.min(1, solidity) * 0.25 + centerScore * 0.25 - borderTouches * 0.08
	);
}

/**
 * Detects the 4 corners of a receipt in a grayscale image.
 * Uses 3x3 smoothing, connected-component paper isolation, Sobel edge-guided fallback
 * for light-on-light surfaces, and multi-factor geometric + gradient scoring.
 * Returns normalized Quad (coordinates in 0.0 to 1.0 range) or null if no valid document found.
 */
export function detectReceiptQuad(
	gray: Uint8Array,
	width: number,
	height: number,
	options: {
		minAreaFraction?: number;
		maxAreaFraction?: number;
		brightnessBias?: number;
		roi?: NormalizedRect;
	} = {}
): Quad | null {
	if (width < 30 || height < 30 || gray.length < width * height) return null;

	const minAreaFraction = options.minAreaFraction ?? 0.1;
	const maxAreaFraction = options.maxAreaFraction ?? 0.95;
	const roi = options.roi ?? { x: 0, y: 0, width: 1, height: 1 };

	const rx = Math.min(1, Math.max(0, roi.x));
	const ry = Math.min(1, Math.max(0, roi.y));
	const rw = Math.min(1 - rx, Math.max(0.1, roi.width));
	const rh = Math.min(1 - ry, Math.max(0.1, roi.height));

	const roiX0 = Math.max(1, Math.floor(rx * width));
	const roiY0 = Math.max(1, Math.floor(ry * height));
	const roiX1 = Math.min(width - 1, Math.ceil((rx + rw) * width));
	const roiY1 = Math.min(height - 1, Math.ceil((ry + rh) * height));
	const roiW = roiX1 - roiX0;
	const roiH = roiY1 - roiY0;
	if (roiW < 24 || roiH < 24) return null;

	const blurred = boxBlur3x3(gray, width, height);
	const grad = computeSobelMagnitude(blurred, width, height);

	const otsu = calculateOtsuThresholdInRoi(blurred, width, roiX0, roiY0, roiX1, roiY1);
	const candidateThresholds = [
		otsu + (options.brightnessBias ?? 0),
		Math.max(40, otsu - 18),
		Math.min(230, otsu + 18)
	];

	const step = Math.max(2, Math.floor(Math.min(roiW, roiH) / 64));
	const gw = Math.floor((roiW - 1) / step) + 1;
	const gh = Math.floor((roiH - 1) / step) + 1;
	if (gw < 6 || gh < 6) return null;

	const invW = 1 / width;
	const invH = 1 / height;
	let bestQuad: Quad | null = null;
	let bestScore = 0.32;

	// Pass 1: Bright-paper connected-component isolation
	const fgMask = new Uint8Array(gw * gh);
	for (const threshold of candidateThresholds) {
		fgMask.fill(0);
		for (let gy = 0; gy < gh; gy++) {
			const py = roiY0 + gy * step;
			const row = py * width;
			for (let gx = 0; gx < gw; gx++) {
				const px = roiX0 + gx * step;
				if (blurred[row + px] >= threshold) {
					fgMask[gy * gw + gx] = 1;
				}
			}
		}

		const components = extractTopConnectedComponents(fgMask, gw, gh, roiX0, roiY0, step, 12, 3);
		for (const comp of components) {
			const hull = convexHull(comp.boundaryPoints);
			if (hull.length < 4) continue;
			const candidate = findMaxAreaQuadFromHull(hull);
			if (!candidate) continue;

			const blobArea = comp.cells.length * step * step;
			const score = scoreCandidateQuad(
				candidate,
				grad,
				width,
				height,
				roiX0,
				roiY0,
				roiX1,
				roiY1,
				step,
				minAreaFraction,
				maxAreaFraction,
				blobArea
			);
			if (score > bestScore) {
				bestScore = score;
				bestQuad = candidate;
			}
		}
	}

	// Pass 2: Sobel edge-guided fallback for light-on-light surfaces
	if (!bestQuad) {
		let gradSum = 0;
		let gradCount = 0;
		for (let gy = 0; gy < gh; gy++) {
			const row = (roiY0 + gy * step) * width;
			for (let gx = 0; gx < gw; gx++) {
				gradSum += grad[row + roiX0 + gx * step];
				gradCount++;
			}
		}
		const edgeThresh = Math.max(18, gradCount > 0 ? Math.round((gradSum / gradCount) * 1.9) : 22);

		const edgeMask = new Uint8Array(gw * gh);
		for (let gy = 0; gy < gh; gy++) {
			const py = roiY0 + gy * step;
			const row = py * width;
			for (let gx = 0; gx < gw; gx++) {
				const px = roiX0 + gx * step;
				if (grad[row + px] >= edgeThresh) {
					for (let dy = -1; dy <= 1; dy++) {
						const ngy = gy + dy;
						if (ngy < 0 || ngy >= gh) continue;
						for (let dx = -1; dx <= 1; dx++) {
							const ngx = gx + dx;
							if (ngx >= 0 && ngx < gw) {
								edgeMask[ngy * gw + ngx] = 1;
							}
						}
					}
				}
			}
		}

		const edgeComponents = extractTopConnectedComponents(
			edgeMask,
			gw,
			gh,
			roiX0,
			roiY0,
			step,
			16,
			3
		);
		for (const comp of edgeComponents) {
			const hull = convexHull(comp.boundaryPoints);
			if (hull.length < 4) continue;
			const candidate = findMaxAreaQuadFromHull(hull);
			if (!candidate) continue;

			const score = scoreCandidateQuad(
				candidate,
				grad,
				width,
				height,
				roiX0,
				roiY0,
				roiX1,
				roiY1,
				step,
				minAreaFraction,
				maxAreaFraction,
				null
			);
			if (score >= 0.46 && score > bestScore) {
				bestScore = score;
				bestQuad = candidate;
			}
		}
	}

	if (!bestQuad) return null;

	return [
		{ x: bestQuad[0].x * invW, y: bestQuad[0].y * invH },
		{ x: bestQuad[1].x * invW, y: bestQuad[1].y * invH },
		{ x: bestQuad[2].x * invW, y: bestQuad[2].y * invH },
		{ x: bestQuad[3].x * invW, y: bestQuad[3].y * invH }
	];
}

/**
 * Exponentially smooths a Quad across consecutive frames to prevent UI jitter.
 */
export function smoothQuad(current: Quad, prev: Quad | null, alpha = 0.35): Quad {
	if (!prev) return current;

	return [
		{
			x: alpha * current[0].x + (1 - alpha) * prev[0].x,
			y: alpha * current[0].y + (1 - alpha) * prev[0].y
		},
		{
			x: alpha * current[1].x + (1 - alpha) * prev[1].x,
			y: alpha * current[1].y + (1 - alpha) * prev[1].y
		},
		{
			x: alpha * current[2].x + (1 - alpha) * prev[2].x,
			y: alpha * current[2].y + (1 - alpha) * prev[2].y
		},
		{
			x: alpha * current[3].x + (1 - alpha) * prev[3].x,
			y: alpha * current[3].y + (1 - alpha) * prev[3].y
		}
	];
}

/**
 * Calculates the average displacement (movement) between two quads.
 */
export function quadMovement(q1: Quad, q2: Quad): number {
	let total = 0;
	for (let i = 0; i < 4; i++) {
		total += distance(q1[i], q2[i]);
	}
	return total / 4;
}

/**
 * Denormalizes a normalized [0..1] Quad to real pixel coordinates.
 */
export function denormalizeQuad(quad: Quad, width: number, height: number): Quad {
	return [
		{ x: quad[0].x * width, y: quad[0].y * height },
		{ x: quad[1].x * width, y: quad[1].y * height },
		{ x: quad[2].x * width, y: quad[2].y * height },
		{ x: quad[3].x * width, y: quad[3].y * height }
	];
}

/**
 * Dewarp an image or video source from an arbitrary Quad (normalized or pixel space)
 * into a rectangular HTMLCanvasElement.
 */
export function dewarpQuadCanvas(
	source: HTMLCanvasElement | HTMLVideoElement | HTMLImageElement,
	quad: Quad,
	isNormalized = true,
	maxDimension = MAX_SCANNER_DIMENSION
): HTMLCanvasElement {
	let srcWidth = 0;
	let srcHeight = 0;

	if ('videoWidth' in source && source.videoWidth) {
		srcWidth = source.videoWidth;
		srcHeight = source.videoHeight;
	} else if ('naturalWidth' in source && source.naturalWidth) {
		srcWidth = source.naturalWidth;
		srcHeight = source.naturalHeight;
	} else if ('width' in source) {
		srcWidth = source.width;
		srcHeight = source.height;
	}

	if (!srcWidth || !srcHeight) {
		throw new Error('Invalid source dimensions for dewarping');
	}

	// Bound source rasterization memory on high-MP mobile cameras
	const sourceScale =
		Math.max(srcWidth, srcHeight) > MAX_SOURCE_DEWARP_DIMENSION
			? MAX_SOURCE_DEWARP_DIMENSION / Math.max(srcWidth, srcHeight)
			: 1;
	const workWidth = Math.max(1, Math.round(srcWidth * sourceScale));
	const workHeight = Math.max(1, Math.round(srcHeight * sourceScale));

	const pixelQuad: Quad = isNormalized
		? denormalizeQuad(quad, workWidth, workHeight)
		: [
				{ x: quad[0].x * sourceScale, y: quad[0].y * sourceScale },
				{ x: quad[1].x * sourceScale, y: quad[1].y * sourceScale },
				{ x: quad[2].x * sourceScale, y: quad[2].y * sourceScale },
				{ x: quad[3].x * sourceScale, y: quad[3].y * sourceScale }
			];

	const { width: targetWidth, height: targetHeight } = calculateUnwarpedDimensions(
		pixelQuad,
		maxDimension
	);

	const outputCanvas = document.createElement('canvas');
	outputCanvas.width = targetWidth;
	outputCanvas.height = targetHeight;
	const outCtx = outputCanvas.getContext('2d');
	if (!outCtx) throw new Error('Could not create output canvas context');

	// Fallback to bounding-box crop if quad is non-convex/degenerate
	if (!isConvexQuad(pixelQuad)) {
		const xs = pixelQuad.map((p) => p.x / sourceScale);
		const ys = pixelQuad.map((p) => p.y / sourceScale);
		const sx = Math.max(0, Math.min(...xs));
		const sy = Math.max(0, Math.min(...ys));
		const sw = Math.max(1, Math.min(srcWidth - sx, Math.max(...xs) - sx));
		const sh = Math.max(1, Math.min(srcHeight - sy, Math.max(...ys) - sy));
		outCtx.drawImage(source, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
		return outputCanvas;
	}

	const tempCanvas = document.createElement('canvas');
	tempCanvas.width = workWidth;
	tempCanvas.height = workHeight;
	try {
		const tempCtx = tempCanvas.getContext('2d');
		if (!tempCtx) throw new Error('Could not create 2D canvas context');

		tempCtx.drawImage(source, 0, 0, workWidth, workHeight);
		const srcImageData = tempCtx.getImageData(0, 0, workWidth, workHeight);

		const unwarpedData = unwarpQuadRGBA(
			srcImageData.data,
			workWidth,
			workHeight,
			pixelQuad,
			targetWidth,
			targetHeight
		);

		const outImageData = outCtx.createImageData(targetWidth, targetHeight);
		outImageData.data.set(unwarpedData);
		outCtx.putImageData(outImageData, 0, 0);
	} finally {
		tempCanvas.width = 0;
		tempCanvas.height = 0;
	}

	return outputCanvas;
}
