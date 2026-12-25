// orbit.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ The way round the body, by hand ═══
//
// The movement has to be smooth and never lock on to anything, and whoever moves all across the body and back has to end up at
// exactly the same view.
//
// So, zoomed in, the camera goes round the body's own upright axis, as at its resting size, and is always as far from the body itself:
// out with the chest, in with the waist, as the body is there once it is rounded until it has no corner (Track). A finger across only
// turns it, at one steady pace all the way round; a finger up or down only moves it up or down; by as much wherever it is put down
// (moveBy). Two fingers hold what is under them (holdAt): what that takes aside of the axis (x) goes as the body is turned away from
// where they were (b), and is there again as it is turned back. The view is worked out from those few numbers and from nothing else
// (viewAt), so the same place is always the same view, whichever way it was come to.

/** The lens at its widest (its half height over the distance); the nearest the camera comes to the point it goes round (metres; past that
 * the lens narrows). */
const FOV = 0.3, DMIN = 0.9;
export const T2 = Math.tan(FOV / 2);
/** The camera's distance from what it goes round at a zoom: nearer as it zooms in, never under DMIN (a smooth floor). F: the distance at
 * which the whole body fits. @param {number} F @param {number} m */
export const distAt = (F, m) => { const k = F / m - DMIN; return DMIN + 0.5 * (k + Math.sqrt(k * k + 0.01)); };
/** How many times the lens is narrowed at a zoom: only once the camera can come no nearer. @param {number} F @param {number} m */
export const lensAt = (F, m) => (m * distAt(F, m)) / F;

/** How far out the body is, each way at each height: kept as 14 waves round, in rows so far apart (metres), of the points so near a row and so near the middle
 * of the frame (metres; one further aside counts as that much less far out), looked for so many ways; rounded up and down and round (metres, radians: one standard
 * deviation). */
const WAVES = 14, ROW = 0.02, NEAR = 0.03, MIDDLE = 0.06, WAYS = 48, UP = 0.06, ROUND = (16 * Math.PI) / 180;
/** How far in from there the point the camera goes round lies (metres): about as far as the body's front lies from its axis, so zooming in from the front
 * sets off just as the turntable would. */
const IN = 0.14;
/** How far out the body is on the whole (metres): half of the pace a finger turns it at goes by this, half by how far out it is at the height it is at. */
const EVEN = 0.17;
const DEG = Math.PI / 180;
/** @param {number} x @param {number} a @param {number} b */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** @typedef {{ c: Float64Array, n: number, y0: number, B: number }} Track */
/**
 * How far out the body is at every height, all the way round, worked out in steps of a few milliseconds at the most. P: its points (3 a point: x as
 * the asset has it, y and z from the box's middle); box: its box (meta.box). @param {ArrayLike<number>} P @param {number[]} box @returns {Generator<void, Track>}
 */
export function* trackSteps(P, box) {
	const B = box[4], y0 = -B - 0.2, n = Math.ceil((2 * B + 0.4) / ROW) + 1, raw = new Float64Array(n * WAYS).fill(-Infinity), step = 3 * Math.max(1, Math.round(P.length / 3 / 11000));
	const sn = Array.from({ length: WAYS }, (_, i) => Math.sin((2 * Math.PI * i) / WAYS)), cs = Array.from({ length: WAYS }, (_, i) => Math.cos((2 * Math.PI * i) / WAYS));
	for (let j = 0, i0 = 0; j < P.length; j += step, i0++) {
		if (i0 % 400 === 399) yield;
		const x = P[j] - box[0], y = P[j + 1], z = P[j + 2], r1 = Math.min(n - 1, Math.floor((y + NEAR - y0) / ROW));
		for (let r = Math.max(0, Math.ceil((y - NEAR - y0) / ROW)); r <= r1; r++) for (let i = 0, k = r * WAYS; i < WAYS; i++, k++) { const v = x * sn[i] + z * cs[i] - Math.max(0, Math.abs(x * cs[i] - z * sn[i]) - MIDDLE); if (v > raw[k]) raw[k] = v; }
	}
	// Over the head and under the feet, as the last row that has any of it.
	let first = 0, end = n - 1;
	while (first < n - 1 && raw[first * WAYS] === -Infinity) first++;
	while (end > first && raw[end * WAYS] === -Infinity) end--;
	for (let r = 0; r < n; r++) if (raw[r * WAYS] === -Infinity) { const from = r < first ? first : r > end ? end : r - 1; raw.copyWithin(r * WAYS, from * WAYS, (from + 1) * WAYS); }
	// Rounded up and down, then taken as waves round, rounded round.
	const size = 2 * WAVES + 1, c = new Float64Array(n * size), far = Math.ceil((3 * UP) / ROW), even = new Float64Array(WAYS);
	for (let r = 0; r < n; r++) {
		if (r % 12 === 11) yield;
		even.fill(0);
		let sum = 0;
		for (let d = -far; d <= far; d++) { const g = Math.exp(-((d * ROW) ** 2) / (2 * UP * UP)), k = clamp(r + d, 0, n - 1) * WAYS; sum += g; for (let i = 0; i < WAYS; i++) even[i] += g * raw[k + i]; }
		for (let k = 0; k <= WAVES; k++) {
			let a = 0, b = 0;
			for (let i = 0; i < WAYS; i++) { a += even[i] * cs[(i * k) % WAYS]; b += even[i] * sn[(i * k) % WAYS]; }
			const g = (Math.exp((-k * k * ROUND * ROUND) / 2) * (k ? 2 : 1)) / (WAYS * sum);
			if (k) { c[r * size + 2 * k - 1] = a * g; c[r * size + 2 * k] = b * g; } else c[r * size] = a * g;
		}
	}
	return { c, n, y0, B };
}
/** All of it at once. @param {ArrayLike<number>} P @param {number[]} box @returns {Track} */
export function trackOf(P, box) { const it = trackSteps(P, box); for (;;) { const r = it.next(); if (r.done) return r.value; } }
/** @typedef {{ a: number, h: number, m: number, t: number, x: number, b: number }} Spot Where the view is: how far round (radians), how high (metres from the
 * body's middle), the zoom, its tilt at the resting size (radians: a mouse's), and how far aside two fingers took it (metres) as it was turned so far (radians). */
/** The frame: the distance at which the whole body fits (F) and its size on the page (CSS pixels). @typedef {{ F: number, w: number, h: number }} Frame */

/** How far out the body is at a height: facing a way, or (null) all the way round on the whole. Between rows by a cubic's four shares, none of them under nothing:
 * no bend, no corner. @param {Track} T @param {number | null} a @param {number} h */
function outAt(T, a, h) {
	const size = 2 * WAVES + 1, y = clamp((h - T.y0) / ROW, 1, T.n - 3.001), r = Math.floor(y), t = y - r, u = 1 - t;
	const w = [(u * u * u) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * u * u * u - 6 * u * u + 4) / 6, (t * t * t) / 6], s1 = a === null ? 0 : Math.sin(a), c1 = a === null ? 1 : Math.cos(a);
	let out = 0;
	for (let j = 0; j < 4; j++) {
		let q = (r - 1 + j) * size, s = 0, c = 1, v = T.c[q];
		if (a !== null) for (let k = 1; k <= WAVES; k++) { const s2 = s * c1 + c * s1; c = c * c1 - s * s1; s = s2; v += T.c[q + 1] * c + T.c[q + 2] * s; q += 2; }
		out += w[j] * v;
	}
	return out;
}
/** How far the view goes by the body (1) rather than round the middle of its axis (0): not at all at the resting size, all but wholly from twice. @param {number} m */
const by = (m) => (m > 1 ? 1 - m ** -6 : 0);
/** The heights a zoom reaches: none but the middle at the resting size, close up to a hand's breadth from the top of the head and the soles. @param {Track | null} T @param {number} m */
export const reachAt = (T, m) => (T && m > 1 ? (T.B - 0.05) * (1 - 1 / (m * m)) : 0);
/** How the camera looks down at a height: a touch at the middle, more toward the head, and down on the feet. @param {number} B @param {number} h */
const downAt = (B, h) => (2 + (h > 0 ? 12 : 8) * Math.min(1, (h / B) ** 2)) * DEG;
/** How much of what is aside is left, turned so far from where it was taken: all but nothing from a quarter turn, all of it again right round. @param {number} d */
const left = (d) => ((1 + Math.cos(d)) / 2) ** 3;
const A = [0, 0];
/** How far aside of the axis the middle of the frame is in a place, never past the body's own side as it is seen from there (A[0]), and how far out the body is there (A[1]: on
 * a curve from its middle to that side). @param {Track} T @param {Spot} s @param {number} h */
function asideAt(T, s, h) {
	A[0] = 0; A[1] = outAt(T, s.a, h);
	const x = s.x * left(s.a - s.b);
	if (!x) return;
	const side = Math.max(0.05, outAt(T, s.a + (Math.sign(x) * Math.PI) / 2, h)), u = Math.min(Math.abs(x) / side, (1 - 1 / (s.m * s.m)) / by(s.m));
	A[0] = Math.sign(x) * u * side; A[1] *= 1 - u * u;
}
/** The same place, what is aside in it taken as from another turn (b). @param {Spot} s @param {number} b */
export function asideFrom(s, b) { if (s.x) s.x *= left(s.a - s.b) / Math.max(0.01, left(s.a - b)); s.b = b; return s; }

/** The view from a place (its turn and tilt in radians, its zoom, and the point it goes round: metres from the body's axis and middle), into out.
 * At the resting size it needs no Track (null). @param {Track | null} T @param {Spot} s @param {any} out */
export function viewAt(T, s, out) {
	const w = by(s.m);
	out.yaw = s.a; out.mag = s.m; out.ox = 0;
	if (!T || !w) { out.pitch = s.t; out.px = out.py = out.pz = 0; return out; }
	const k = reachAt(T, s.m), h = clamp(s.h, -k, k), p = (1 - w) * s.t + w * downAt(T.B, h), sa = Math.sin(s.a), ca = Math.cos(s.a);
	asideAt(T, s, h);
	const deep = A[1] - IN * Math.cos(p);
	out.pitch = p;
	out.px = w * (deep * sa + A[0] * ca);
	out.py = h - w * IN * Math.sin(p);
	out.pz = w * (deep * ca - A[0] * sa);
	return out;
}
/** How far the camera is from the body at a zoom (metres), all the way round and up and down. @param {number} F @param {number} m */
export const awayAt = (F, m) => distAt(F, m) - IN;
/** How many CSS pixels a metre of the body takes in the middle of the frame. @param {Frame} V @param {number} m */
export const scaleAt = (V, m) => (V.h / 2) * (lensAt(V.F, m) / T2) / awayAt(V.F, m);
/** How many CSS pixels across turn the view by a radian, the same all the way round: at rest a swipe across turns the body most of the way round; the closer up, the more nearly
 * the body goes with the finger. @param {Track | null} T @param {Frame} V @param {number} h @param {number} m */
function perTurn(T, V, h, m) {
	const rest = Math.max(240, V.w) / (1.6 * Math.PI), w = by(m);
	return T && w ? Math.hypot(rest, (w * scaleAt(V, m) * (outAt(T, null, h) + EVEN)) / 2) : rest;
}
/**
 * One finger's move, CSS pixels across and down: the body goes with it, round and along, the camera as far from it as before. In small steps, so the same way
 * back ends where it began. @param {Track | null} T @param {Spot} s changed @param {number} dx @param {number} dy @param {Frame} V
 */
export function moveBy(T, s, dx, dy, V) {
	const n = Math.max(1, Math.ceil((Math.abs(dx) + Math.abs(dy)) / 4)), k = reachAt(T, s.m), up = s.m > 1 ? dy / scaleAt(V, s.m) / n : 0;
	for (let i = 0; i < n; i++) {
		const h1 = clamp(s.h + up, -k, k);
		s.a -= dx / n / perTurn(T, V, (s.h + h1) / 2, s.m);
		s.h = h1;
	}
	return s;
}
const W = { yaw: 0, pitch: 0, mag: 1, ox: 0, px: 0, py: 0, pz: 0 };
/** Where a point of the body (metres from its axis and middle) is seen from a place: across and up the frame in half heights, and its depth. @param {Track | null} T @param {Spot} s @param {ArrayLike<number>} q @param {number} F */
function seenAt(T, s, q, F) {
	viewAt(T, s, W);
	const cy = Math.cos(W.yaw), sy = Math.sin(W.yaw), cp = Math.cos(W.pitch), sp = Math.sin(W.pitch), x = q[0] - W.px, y = q[1] - W.py, z = q[2] - W.pz;
	const f = lensAt(F, s.m) / T2, back = sy * x + cy * z, d = distAt(F, s.m) - (cp * back + sp * y);
	return [(f * (cy * x - sy * z)) / d, (f * (cp * y - sp * back)) / d, d, f, cp];
}
/**
 * Two fingers' (or a wheel's) zoom: the place moved, the body not turned, so that q (metres from the body's axis and middle) is seen at (x, y), across and up
 * the frame in half heights; as near to there as the body's own sides, top and soles let the middle of the frame go. @param {Track | null} T
 * @param {Spot} s its zoom already the new one; changed @param {ArrayLike<number>} q @param {number} x @param {number} y @param {number} F
 */
export function holdAt(T, s, q, x, y, F) {
	const w = by(s.m), k = reachAt(T, s.m);
	asideFrom(s, s.a);
	if (!T || !w) { s.h = s.x = 0; return s; }
	s.h = clamp(s.h, -k, k);
	for (let i = 0; i < 6; i++) {
		const [X, Y, d, f, cp] = seenAt(T, s, q, F);
		s.x = A[0] + ((X - x) * d) / (f * w);
		s.h = clamp(s.h + ((Y - y) * d) / (f * cp), -k, k);
	}
	// (No more kept than the place makes of it: the first move back moves it at once.)
	asideAt(T, s, s.h); s.x = A[0];
	return s;
}
/** Where a place has a point of the body on the frame, in half heights from its middle, across and up. @param {Track | null} T @param {Spot} s @param {ArrayLike<number>} q @param {number} F */
export const spotAt = (T, s, q, F) => { const r = seenAt(T, s, q, F); return [r[0], r[1]]; };
/**
 * The place nearest to a view from anywhere (the showcase's, as a finger takes it over): turned as it is, with the same of the body in the middle and as large.
 * @param {Track | null} T @param {{ yaw: number, pitch: number, mag: number, px: number, py: number, pz: number, ox: number, wide?: number }} v @param {number} F @param {number} most the closest zoom @returns {Spot}
 */
export function nearestTo(T, v, F, most) {
	const s = { a: v.yaw, h: 0, m: 1, t: 0, x: 0, b: v.yaw }, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), across = v.ox + cy * v.px - sy * v.pz, deep = sy * v.px + cy * v.pz;
	if (!T || v.mag <= 1) return s;
	s.h = v.py; s.m = v.mag;
	const wide = v.wide || 1;
	for (let i = 0; i < 4; i++) {
		const w = by(s.m);
		s.x = w ? across / w : 0;
		asideAt(T, s, s.h);
		// How far nearer than its own middle the body lies in the view, so what of it is in the middle and how large it is there.
		const near = A[1] - deep, size = lensAt(F, v.mag) / wide / Math.max(0.2, distAt(F, v.mag) / wide - near / Math.cos(v.pitch));
		let lo = 1, hi = most;
		for (let j = 0; j < 30; j++) { const m = Math.sqrt(lo * hi); if (lensAt(F, m) / awayAt(F, m) < size) lo = m; else hi = m; }
		s.m = lo;
		const k = reachAt(T, s.m);
		s.h = clamp(v.py + near * Math.tan(v.pitch), -k, k);
	}
	asideAt(T, s, s.h); s.x = A[0];
	return s;
}
