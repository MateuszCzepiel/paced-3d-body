// edit.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ The 3D body's edit: its camera ═══
//
// It never ends: one pass after another (editTake), each worked out from just where the last one is, by a seed of its own, so no two are
// alike; and each calm and quick by turns (rhythm). Calm: a shot or two held long, drifting slowly. The camera closes in on a muscle and
// drifts on round it; then it gathers speed, swings to the next one, seen from another side, and slows down there, still drifting, on round
// the body the same way for as long as it can. Quick: three to five short shots on the beat, each faster, each the next by a hard cut
// (there at once, nothing between), the last held a beat longer; out of them it cuts or swings to the calm again. All of it is close up
// but a look or two at the whole body. In two or three of its calm shots, never two in a row, the body stands to the left and what the page says of that muscle is at the right of it (a tag:
// BodyCalls.svelte draws it, its line to one point of the muscle, which stays just where it is on the page meanwhile: the camera
// turns about that very point).
//
// It is worked out from the body as it stands in each pose, how worked each muscle is and the frame alone, with no canvas, so all of it
// can be checked; and it is a smooth function of time (editAt), so it is drawn at the display's own rate, however quick that is.
//
// Nothing silly:
// no frame from 1.5 times in has the cleft of the seat (seen from behind it) or the groin (from in front) in its inner half, none looks up at
// the hips, the hips are never seen close from straight behind, and the groin from in front, and the seat from further round behind, are out of
// every close view, or at its very edge (editWrong). The seat is seen from three quarters behind and to its side, framed with the lower back, never closer than HIP; the inner thigh
// from in front, low on it, never closer than INNER; the thighs at mid-thigh or lower; the belly at the navel or above. A swing
// that would pass them close pulls out further on its way.

import { hitData, castRay, BODY3D_KEYS as KEYS } from './decode.js';
import { T2, distAt, lensAt } from './orbit.js';
import { bigAt, BIG_H } from './calls.js';

const DEG = Math.PI / 180;
/** @param {number} x @param {number} a @param {number} b */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** @param {number[]} v */
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @param {number} t @returns {number[]} */
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** An angle, taken to −π … π. @param {number} a */
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** A point turned by t about the body's upright axis (to its left, as a pose turns it). @param {ArrayLike<number>} q @param {number} t */
const spun = (q, t) => { const c = Math.cos(t), s = Math.sin(t); return [c * q[0] + s * q[2], q[1], c * q[2] - s * q[0]]; };
/** 0 … 1 smoothly, with no speed and no change of speed at either end. @param {number} x */
export const smoother = (x) => { const t = clamp(x, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
/** One of 0 … 1 for three numbers, always the same one. @param {number} a @param {number} b @param {number} c */
const pick = (a, b, c) => { const x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return x - Math.floor(x); };
/** Numbers of 0 … 1 one after another from a seed, always the same run for the same seed (mulberry32). @param {number} seed @returns {() => number} */
export function luck(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** How worked a muscle must be to be featured. */
export const EDIT_WORKED = 0.12;
/** The closest any of it comes (the drawn strokes read best up to about there), and the closest the seat and the inner thigh are seen. */
export const EDIT_MAX = 5.4, HIP = 1.45, INNER = 3.1;
/** Which way each muscle is best seen (radians from the front; toward its own side for one of a pair): the seat from three
 * quarters behind and to its side, the backs of the thighs from three quarters behind, the inner thigh from in front, a
 * little from the other leg's side (its own leg hides it from further round). @type {Record<string, number>} */
const FACE = { neck: 0.5, chest: 0, frontDelts: 0.5, sideDelts: 1.25, rearDelts: 2.5, upperBack: Math.PI, lats: Math.PI, lowerBack: Math.PI, biceps: 0.45, triceps: 2.6, forearms: 0.35, abs: 0, glutes: Math.PI - 1.22, quads: 0.2, hamstrings: Math.PI - 0.7, adductors: -0.26, calves: Math.PI - 0.35, shins: 0.3 };
/** Seen as one (a pair lying close about the middle line); the others one side at a time. The seat and the inner thigh: once each at most. */
const ONE = ['neck', 'chest', 'abs', 'upperBack', 'lowerBack'], HIPS = ['glutes', 'adductors'];
/** What each kind of close shot suits: from below, looking up (the front of the upper body alone); from above, looking down it; along its
 * fibres (those gone up; the rest are gone down); against the light. */
const BELOW = ['chest', 'frontDelts', 'sideDelts', 'biceps', 'neck'], ABOVE = ['chest', 'frontDelts', 'sideDelts', 'biceps', 'triceps', 'forearms', 'upperBack', 'quads'];
const UPWARD = ['neck', 'abs', 'upperBack', 'lats', 'lowerBack'], ALONG = [...UPWARD, 'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'calves', 'shins'];
const RIM = ['rearDelts', 'sideDelts', 'upperBack', 'lats', 'triceps', 'forearms', 'hamstrings', 'calves'];
/** The kinds of close shot a muscle suits (the seat seen from its side, the inner thigh pushed in on, no other way). @param {string} name */
const kindsOf = (name) => (name === 'glutes' ? ['side'] : name === 'adductors' ? ['push'] : ['push', ...(BELOW.includes(name) ? ['low'] : []), ...(ALONG.includes(name) ? ['along'] : []), ...(ABOVE.includes(name) ? ['high'] : []), ...(RIM.includes(name) ? ['rim'] : [])]);
/** The whole body gone over a muscle at a time: those with something said of them first, then on from here. */
const ROUND = ['chest', 'sideDelts', 'upperBack', 'quads', 'biceps', 'lats', 'calves', 'abs', 'triceps', 'hamstrings', 'frontDelts', 'forearms', 'rearDelts', 'shins'];
/** How near the camera is to what a close shot looks at (metres): near enough that what is closer looks larger, as it does to an eye beside
 * a person; and from below, nearer still. The lens widened so much for that at the most. */
const NEAR = 1, NEARER = 0.85, WIDEST = 2.1;

/** The distance at which the whole body fits the widest lens with room to spare (room: the frame's height over the body's
 * at rest; aspect: the frame's width over its height). @param {number[]} box @param {number} room @param {number} aspect */
export const editFit = (box, room, aspect) => Math.max((box[4] * room) / T2, 0.52 / (T2 * aspect));
/** A view's turn, column by column (as GL takes it). @param {{ yaw: number, pitch: number }} c */
export function turnOfView(c) {
	const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
	return [cy, -sp * sy, cp * sy, 0, cp, sp, -sy, -sp * cy, cp * cy];
}
/**
 * Where points of a body (in its space, as hitData's: 3 a point) fall seen from c, on a canvas of that aspect (its width
 * over its height) with that room round the whole body at rest: −1 … 1 across it (up positive) and their depth from the
 * camera, for each in turn (fn returning true stops it); roll: the frame's own tilt about its middle.
 * @param {number[]} box @param {number} aspect @param {number} room @param {{ yaw: number, pitch: number, mag: number, py: number, ox: number, px?: number, pz?: number, wide?: number }} c
 * @param {ArrayLike<number>} S @param {(x: number, y: number, z: number) => boolean | void} fn @param {number} [roll]
 */
export function projectWith(box, aspect, room, c, S, fn, roll = 0) {
	const F = editFit(box, room, aspect), R = turnOfView(c), b0 = box[0] + (c.px || 0), z0 = c.pz || 0, w = c.wide || 1, D = distAt(F, c.mag) / w, f = lensAt(F, c.mag) / (T2 * w), rc = Math.cos(roll), rs = Math.sin(roll);
	for (let j = 0; j < S.length; j += 3) {
		const x = S[j] - b0, y = S[j + 1] - c.py, z = S[j + 2] - z0;
		const vx = R[0] * x + R[3] * y + R[6] * z, vy = R[1] * x + R[4] * y + R[7] * z, d = D - (R[2] * x + R[5] * y + R[8] * z);
		const X = (f * (vx - c.ox)) / d, Y = (f * vy) / d;
		if (fn((rc * X - rs * Y) / aspect, rs * X + rc * Y, d)) return;
	}
}
/**
 * Where a point q (metres from the body's middle, x from its axis) falls seen from a view with its frame tilted by roll:
 * across and up the frame (−1 … 1), and its depth from the camera. F: the fit (editFit); aspect: the frame's width over
 * its height. @param {{ yaw: number, pitch: number, mag: number, py: number, ox: number, px?: number, pz?: number, wide?: number }} v @param {number} roll
 * @param {number} F @param {number} aspect @param {ArrayLike<number>} q @returns {number[]}
 */
export function editSeen(v, roll, F, aspect, q) {
	const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), w = v.wide || 1, f = lensAt(F, v.mag) / (T2 * w);
	const x = q[0] - (v.px || 0), y = q[1] - v.py, z = q[2] - (v.pz || 0), d = distAt(F, v.mag) / w - (cp * sy * x + sp * y + cp * cy * z);
	const X = (f * (cy * x - sy * z - v.ox)) / d, Y = (f * (-sp * sy * x + cp * y - sp * cy * z)) / d, c = Math.cos(roll), s = Math.sin(roll);
	return [(c * X - s * Y) / aspect, s * X + c * Y, d];
}

/** A muscle's surface for its call-outs, each side of it by itself: some 90 of its facets spread over it, their middles (C, in
 * the body's space, as locate() takes it) and their outward normals as long as twice their area (N), its middle (q), and the most of it any
 * view can face (most). @param {any} body @param {number} k @returns {{ C: Float32Array, N: Float32Array, q: number[], most: number }[]} */
function spotsOf(body, k) {
	const { P } = hitData(body), idx = body.idx, ps = body.parts.filter((/** @type {any} */ p) => p.key === k && p.kind !== 5);
	const sided = ['l', 'r'].map((s) => ps.filter((/** @type {any} */ p) => p.side === s)).filter((l) => l.length);
	return (sided.length ? sided : ps.length ? [ps] : []).map((list) => {
		const step = Math.max(1, Math.floor(list.reduce((/** @type {number} */ a, /** @type {any} */ p) => a + p.nt, 0) / 90));
		/** @type {number[]} */ const C = [], N = [];
		let vol = 0;
		for (const p of list) for (let t = 0; t < p.nt; t += step) {
			const i = p.i0 + t * 3, a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
			const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
			const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], m = [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3];
			C.push(...m); N.push(...n);
		}
		// Outward, whichever way round the file has them: a closed surface's normals come to a volume above nothing.
		const q = [0, 1, 2].map((e) => C.reduce((s, x, i) => (i % 3 === e ? s + x : s), 0) / (C.length / 3));
		for (let i = 0; i < C.length; i++) vol += (C[i] - q[i % 3]) * N[i];
		const out = { C: new Float32Array(C), N: new Float32Array(vol < 0 ? N.map((x) => -x) : N), q, most: 1e-9 };
		for (let w = 0; w < 24; w++) {
			const dx = Math.sin((w * Math.PI) / 12), dz = Math.cos((w * Math.PI) / 12);
			let s = 0;
			for (let i = 0; i < C.length; i += 3) s += Math.max(0, out.N[i] * dx + out.N[i + 2] * dz);
			out.most = Math.max(out.most, s);
		}
		return out;
	});
}
/** … worked out once, and kept with the body (in a pose, with that). @param {any} b @param {number} k @returns {ReturnType<typeof spotsOf>} */
export function spotsIn(b, k) {
	if (!Object.hasOwn(b, 'spots') || !b.spots) b.spots = {};
	return (b.spots[k] ??= spotsOf(b, k));
}
/**
 * Where each muscle lies, worked out once a body: for each key the whole of it (both) and each side (l, r); each its
 * middle (q), the upper and lower ends of its long axis (up, down: the way its fibres lie, near enough, a seventh in from
 * its ends) and its half size (half), in metres from the body's middle (x from its upright axis). Worked out only for the
 * keys asked for (all of them if none are named), each once a body; the rest left null.
 * @param {any} body @param {number[]} [keys] @returns {any[]}
 */
export function editPlaces(body, keys) {
	const out = body.places || (body.places = KEYS.map(() => null));
	const want = (keys || KEYS.map((_, i) => i)).filter((k) => !out[k]);
	if (!want.length) return out;
	const P = hitData(body).P, x0 = body.meta.box[0], sc = body.meta.box[4] / 0.855;
	/** @param {any[]} list */
	const one = (list) => {
		let n = 0, mx = 0, my = 0, mz = 0;
		for (const p of list) for (let j = p.v0; j < p.v0 + p.nv; j += 3) { mx += P[j * 3] - x0; my += P[j * 3 + 1]; mz += P[j * 3 + 2]; n++; }
		if (n < 8) return null;
		mx /= n; my /= n; mz /= n;
		let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
		for (const p of list) for (let j = p.v0; j < p.v0 + p.nv; j += 3) {
			const dx = P[j * 3] - x0 - mx, dy = P[j * 3 + 1] - my, dz = P[j * 3 + 2] - mz;
			xx += dx * dx; xy += dx * dy; xz += dx * dz; yy += dy * dy; yz += dy * dz; zz += dz * dz;
		}
		// Its long axis: the spread's first direction, by products taken again and again from upright.
		let e = [0, 1, 0];
		for (let i = 0; i < 24; i++) e = unit([xx * e[0] + xy * e[1] + xz * e[2], xy * e[0] + yy * e[1] + yz * e[2], xz * e[0] + yz * e[1] + zz * e[2]]);
		const s = new Float32Array(n);
		let i = 0, r2 = 0;
		for (const p of list) for (let j = p.v0; j < p.v0 + p.nv; j += 3) {
			const dx = P[j * 3] - x0 - mx, dy = P[j * 3 + 1] - my, dz = P[j * 3 + 2] - mz, t = dx * e[0] + dy * e[1] + dz * e[2];
			s[i++] = t; r2 += dx * dx + dy * dy + dz * dz - t * t;
		}
		s.sort();
		const lo = s[Math.floor(n * 0.15)], hi = s[Math.floor(n * 0.85)];
		const a = [mx + e[0] * lo, my + e[1] * lo, mz + e[2] * lo], z = [mx + e[0] * hi, my + e[1] * hi, mz + e[2] * hi];
		return { q: [mx, my, mz], up: a[1] > z[1] ? a : z, down: a[1] > z[1] ? z : a, half: clamp(Math.max((hi - lo) / 1.4, 1.5 * Math.sqrt(Math.max(0, r2) / n)), 0.05 * sc, 0.4 * sc) };
	};
	for (const k of want) {
		const ps = body.parts.filter((/** @type {any} */ p) => p.key === k && p.kind !== 5);
		out[k] = { both: one(ps), l: one(ps.filter((/** @type {any} */ p) => p.side === 'l')), r: one(ps.filter((/** @type {any} */ p) => p.side === 'r')) };
	}
	return out;
}
/**
 * What no close view may have near the middle of its frame (points): the middle of the cleft of the seat, the middle of
 * the floor of the pelvis, the groin; then the cleft's lower and upper ends, which no view from behind may have in its
 * frame from 1.25 times in; and the navel (the belly is framed at it or above), in metres as editPlaces gives points.
 * @param {any} body
 */
export function editNogo(body) {
	if (body.nogo) return body.nogo;
	const gk = KEYS.indexOf('glutes'), ak = KEYS.indexOf('adductors'), pl = editPlaces(body, [gk, ak]);
	const P = hitData(body).P, x0 = body.meta.box[0], sc = body.meta.box[4] / 0.855, g = pl[gk].both, ad = pl[ak].both;
	/** A part's middle. @param {RegExp} re @returns {number[] | null} */
	const mid = (re) => {
		const p = body.parts.find((/** @type {any} */ x) => re.test(x.name));
		if (!p || !p.nv) return null;
		let x = 0, y = 0, z = 0;
		for (let j = p.v0; j < p.v0 + p.nv; j++) { x += P[j * 3] - x0; y += P[j * 3 + 1]; z += P[j * 3 + 2]; }
		return [x / p.nv, y / p.nv, z / p.nv];
	};
	// The cleft: at the seat's middle height, as far back as the seat goes near the middle line; its ends 8 cm below and
	// 6 cm above (for a man's height).
	const y = g ? g.q[1] : -0.05 * sc;
	/** As far back as the seat goes near the middle line, about a height. @param {number} yy */
	const back = (yy) => {
		let zb = Infinity;
		for (const p of body.parts) {
			if (p.key !== gk || p.kind === 5) continue;
			for (let j = p.v0; j < p.v0 + p.nv; j++) if (Math.abs(P[j * 3] - x0) < 0.05 * sc && Math.abs(P[j * 3 + 1] - yy) < 0.06 * sc) zb = Math.min(zb, P[j * 3 + 2]);
		}
		return zb;
	};
	const zb = back(y), yl = y - 0.08 * sc, yh = y + 0.06 * sc, zl = back(yl), zh = back(yh);
	const zc = zb < Infinity ? zb : g ? g.q[2] - 0.05 * sc : -0.12 * sc, top = mid(/^Iliococcygeus muscle$/), pub = mid(/^Pubic region$/);
	const groin = pub ? [0, pub[1], pub[2]] : ad ? [0, ad.up[1], ad.up[2] + 0.03 * sc] : [0, -0.1 * sc, 0.1 * sc];
	return (body.nogo = { points: [[0, y, zc], [0, top ? top[1] : y + 0.07 * sc, zc], groin, [0, yl, zl < Infinity ? zl : zc], [0, yh, zh < Infinity ? zh : zc]], navel: mid(/^Umbilicus$/) });
}
/** What is wrong with a view, if anything: its kind, which of the points (editNogo) it is, whether that lies over the middle, and to which side of it (−1, 1).
 * passing: in the quick of a swing, where what is at the frame's edge, or no closer than the whole body nearly, is gone again before it is seen. @param {any} v @param {number} roll @param {number[][]} points
 * @param {number} F @param {number} aspect @param {boolean} [passing] */
export function editWrong(v, roll, points, F, aspect, passing = false) {
	const back = -Math.cos(v.yaw), inner = passing ? 0.46 : 0.58, near = passing ? 0.58 : 0.74;
	for (let i = 0; i < points.length; i++) {
		// (The cleft is not to be seen from in front, nor the groin from behind.)
		if ((i === 2 ? -back : back) < 0.12) continue;
		const p = editSeen(v, roll, F, aspect, points[i]);
		if (p[2] < 0.05) continue;
		const ax = Math.abs(p[0]), ay = Math.abs(p[1]), above = p[1] > 0, side = p[0] < 0 ? -1 : 1;
		if (i < 3 && v.mag >= 1.5 && ax < inner && ay < inner) return { kind: 'close', i, above, side };
		if (i < 3 && v.pitch < -DEG && ax < 1.05 && ay < 1.05) return { kind: 'look', i, above, side };
		// From behind: no part of the cleft near the frame's middle from 1.25 times in, nor (as it holds) anywhere in it, but under its
		// fades, from 1.55 times in.
		if (i === 2 && !passing && back < -0.643 && v.mag >= 2 && ax < 1 && ay < 0.74) return { kind: 'edge', i, above, side };
		if ((i === 0 || i === 3) && !passing && back <= 0.643 && v.mag >= 2 && ax < 1 && ay < 0.74) return { kind: 'edge', i, above, side };
		if (i !== 2 && back > 0.643 && ((v.mag >= (passing ? 1.4 : 1.25) && ax < near && ay < near) || (!passing && v.mag >= 1.55 && ax < 1 && ay < 0.95))) return { kind: 'rear', i, above, side };
	}
	return null;
}

/**
 * The camera at one moment: its turn and tilt (radians), its zoom (a logarithm), what it looks at (q: metres from the body's axis and middle, the body
 * facing the front) and where on the frame that stands (fx, fy: half the frame's heights across and up from its middle), the frame's own tilt (roll), and
 * how much wider than the widest lens it is seen through from so much nearer (wide: a logarithm).
 * @typedef {{ yaw: number, pitch: number, ln: number, q: number[], roll: number, wide: number, fx: number, fy: number }} At
 * @typedef {{ key: string, x: number, y: number, left: number, top: number }} Tag a muscle's tag beside the body: the place its line goes to and the tag's own corner (CSS pixels)
 * @typedef {{ type: string, k: number, at: At, by: At, hold: number, swing: number, len: number, t0: number, tm: number, out: number, lift: number, soon: boolean, bank: number, pose: string, turn: number,
 *   lk: number, L: number[] | null, light: string, sweep: number, flare: boolean, tag: Tag | null, points: number[][], sd: number, cut: boolean }} Shot one shot: what it is of (k: its muscle, −1 the whole body), how the
 *   camera stands at the middle of its hold and how it goes on from there (by, a second), how long it holds after its swing in, when that begins (t0, s) and when the
 *   hold's middle is (tm, s after that), how far its swing pulls out (out), rises or dips (lift, m) and tilts on its way, whether it is out there sooner and for longer, and only then goes over (soon: past the hips), the pose it is of and how far that turns the body, how much of its own
 *   light it has (none: the look's own; L: the light it comes in with, as it stood, if not one of these), what it must keep clear of (editNogo), and whether it is cut to (no swing: there at once)
 * @typedef {{ shots: Shot[], from: Shot, len: number, tour?: Stop[], beats?: Beat[] }} Take a pass: its shots, the one it goes on from (the view it came in from, or the last of the pass
 *   before), how long it is, and the places and the rhythm it was worked out from
 */
/** @type {('yaw' | 'pitch' | 'ln' | 'roll' | 'wide' | 'fx' | 'fy')[]} */
const PLAIN = ['yaw', 'pitch', 'ln', 'roll', 'wide', 'fx', 'fy'];
/** @param {Partial<At>} [o] @returns {At} */
const at = (o) => ({ yaw: 0, pitch: 0, ln: 0, q: [0, 0, 0], roll: 0, wide: 0, fx: 0, fy: 0, ...o });
/** @param {Partial<Shot>} o @returns {Shot} */
const shot = (o) => ({ type: 'body', k: -1, at: at(), by: at(), hold: 1.5, swing: 0, len: 0, t0: 0, tm: 0, out: 0, lift: 0, soon: false, bank: 0, pose: 'stand', turn: 0, lk: 1, L: null, light: 'key', sweep: 0, flare: false, tag: null, points: [], sd: 1, cut: false, ...o });
/** A shot's camera ts seconds after its swing began (or before that, or past its end: it goes on as it was going). @param {Shot} s @param {number} ts @param {At} out */
function stand(s, ts, out) {
	const d = ts - s.tm;
	for (const n of PLAIN) out[n] = s.at[n] + s.by[n] * d;
	for (let i = 0; i < 3; i++) out.q[i] = s.at.q[i] + s.by.q[i] * d;
	return out;
}
/** The view the camera gives (into v), the body turned by so much. @param {At} a @param {number} turn @param {number} F @param {any} v */
function viewOf(a, turn, F, v) {
	const h = F * T2 * Math.exp(-a.ln), cy = Math.cos(a.yaw), sy = Math.sin(a.yaw), cp = Math.cos(a.pitch), sp = Math.sin(a.pitch), rc = Math.cos(a.roll), rs = Math.sin(a.roll);
	// What it looks at stands at (fx, fy): the point it goes round is so much of the frame to the other side of it.
	const X = h * (rc * a.fx + rs * a.fy), Y = h * (rc * a.fy - rs * a.fx), p = spun([a.q[0] - X * cy + Y * sp * sy, a.q[1] - Y * cp, a.q[2] + X * sy + Y * sp * cy], turn);
	v.yaw = a.yaw + turn; v.pitch = a.pitch; v.mag = Math.exp(a.ln); v.wide = Math.exp(a.wide); v.ox = 0; v.px = p[0]; v.py = p[1]; v.pz = p[2];
	return v;
}
const A0 = at(), B0 = at();
/** How a swing goes: quicker to its full speed than it slows down from it. @param {number} u */
const gather = (u) => u + 0.22 * u * (1 - u);
/** How long before its swing is over a shot's red begins to flare, how long that takes to come, and to go (s). */
const FLARE = [0.28, 0.2, 0.5];
/**
 * A shot of the take ts seconds after its swing began, from the one before it: the camera goes on along the one as it was going, and along the other as
 * it will be going, and from the first to the second smoothly, so its speed never jumps; pulled out a little on its way, and tilted into the turn.
 * Into out: the view (v) and the frame's tilt (roll), the body's turn, how far the swing has come (w, 0 … 1), the red that flares (fx) and how much of the
 * shot's own light there is (lk).
 * @param {Shot} s @param {Shot} p @param {number} ts @param {number} F @param {any} out
 */
export function editIn(s, p, ts, F, out) {
	const u = s.swing > 0 ? clamp(ts / s.swing, 0, 1) : 1, b = stand(s, ts, B0);
	let w = 1;
	if (u < 1) {
		const x = gather(u), a = stand(p, p.len + ts, A0), h = 64 * (x * (1 - x)) ** 3, level = (1 - h) ** 3;
		w = smoother(x);
		// (Level before it has pulled out far: what comes into the frame from below is never looked up at.)
		if (a.pitch < 0) a.pitch *= level;
		if (b.pitch < 0) b.pitch *= level;
		for (const n of PLAIN) b[n] = a[n] + (b[n] - a[n]) * w;
		const far = s.soon ? smoother(x / 0.48) * smoother((1 - x) / 0.48) : h, go = s.soon ? smoother((x - 0.12) / 0.76) : w;
		for (let i = 0; i < 3; i++) b.q[i] = a.q[i] + (b.q[i] - a.q[i]) * go;
		b.ln -= s.out * far; b.q[1] += s.lift * far; b.roll += s.bank * h;
	}
	out.w = w; out.turn = p.turn + (s.turn - p.turn) * w;
	viewOf(b, out.turn, F, out.v);
	out.roll = b.roll;
	out.lk = p.lk + (s.lk - p.lk) * w;
	// (Cut to, it comes as the shot does, never there at once.)
	const f = s.swing > 0 ? ts - s.swing + FLARE[0] : ts;
	out.fx.flareK = s.flare && f > 0 ? s.k : -1;
	out.fx.flare = s.flare && f > 0 ? smoother(f / FLARE[1]) * Math.exp(-Math.max(0, f - FLARE[1]) / FLARE[2]) : 0;
	return out;
}
/** Which shot of a take is on t seconds in. @param {Take} take @param {number} t */
export function editOn(take, t) {
	let i = 0;
	while (i < take.shots.length - 1 && t >= take.shots[i + 1].t0) i++;
	return i;
}
/** The take t seconds in: the number of the shot that is on, and its view (editIn). @param {Take} take @param {number} t @param {number} F @param {any} out */
export function editAt(take, t, F, out) {
	const i = editOn(take, t), s = take.shots[i];
	editIn(s, take.shots[i - 1] || take.from, t - s.t0, F, out);
	return i;
}
/** What editAt fills in. */
export const editOut = () => ({ v: { yaw: 0, pitch: 0, mag: 1, wide: 1, py: 0, ox: 0, px: 0, pz: 0 }, roll: 0, turn: 0, w: 1, lk: 1, fx: { flareK: -1, flare: 0 } });
/** A shot by itself at the middle of its hold (d: so many seconds on from there), as a still of it has it. @param {Shot} s @param {number} F @param {any} out @param {number} [d] */
export function editStill(s, F, out, d = 0) {
	stand(s, s.tm + d, B0);
	viewOf(B0, s.turn, F, out.v);
	out.roll = B0.roll; out.turn = s.turn; out.w = 1; out.lk = s.lk; out.fx.flareK = -1; out.fx.flare = 0;
	return out;
}
/** How close a shot comes while it holds. @param {Shot} s */
export const editMost = (s) => Math.exp(s.at.ln + (Math.abs(s.by.ln) * s.hold) / 2);
/** A shot's light as the eye has it (key: the look's own; from above; from behind, against it), going slowly across as it holds. @param {Shot} s @param {number} ts @param {number[]} key */
function lit(s, ts, key) {
	const L = s.light === 'top' ? [-0.3, 0.9, 0.3] : s.light === 'rim' ? [s.sd * 0.5, 0.45, -0.74] : key, a = s.sweep * (ts - s.tm), c = Math.cos(a), n = Math.sin(a);
	return unit([c * L[0] + n * L[2], L[1], c * L[2] - n * L[0]]);
}
/** The take's light in a shot, on its way from the one before it as the camera is. @param {Shot} s @param {Shot} p @param {number} ts @param {number} w @param {number[]} key */
export function editLight(s, p, ts, w, key) {
	const b = lit(s, ts, key);
	if (w >= 1) return b;
	const a = p.L || (p.lk ? lit(p, p.len + ts, key) : key), m = [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
	return Math.hypot(m[0], m[1], m[2]) > 0.15 ? unit(m) : unit([m[0], m[1] + 0.3, m[2]]);
}

/** What the plan works from: how worked each muscle is and its pattern (4 or more: a colour of its own, not one worked), the frame's size (CSS pixels) and its
 * room, the turn at rest, what something is said of (their keys, the most important first), whether it goes over the whole body, whatever is worked, and
 * whether each shot is to be a still of it (reduced motion: nothing quick, nothing cut to).
 * @typedef {{ fills: ArrayLike<number>, pats: ArrayLike<number>, w: number, h: number, room: number, start: number, calls: string[], whole: boolean, still?: boolean }} Ctx
 * @typedef {{ k: number, name: string, sd: number, yaw: number, q: number[], type: string, tag: boolean, g: number, way: number, beat: Beat }} Stop one of the places the take goes to: a muscle, which side
 *   of it, the way that is seen from, how it is shown, whether with its tag, which way it drifts on and which way round the camera is going, and its place in the rhythm
 * @typedef {{ n: string, b: any, turn: number, seen: number[] }} Posed the body in a pose: its name, its points there, how far it turns the body, and from where the whole of it is seen well (radians round from its own front, and either side of that)
 */
/** The muscles a take goes to, the most worked first (over the whole body: those something is said of, then others, others each time). @param {any} body @param {Ctx} ctx @param {number} seed */
function featured(body, ctx, seed) {
	const there = (/** @type {number[]} */ ks) => { const pl = editPlaces(body, ks); return ks.filter((k) => !!pl[k].both); };
	if (!ctx.whole) return there(KEYS.map((_, i) => i).filter((i) => (ctx.fills[i] || 0) >= EDIT_WORKED && (ctx.pats[i] || 0) < 4).sort((a, b) => ctx.fills[b] - ctx.fills[a]).slice(0, 7));
	const said = ctx.calls.map((c) => KEYS.indexOf(c)).filter((k) => k >= 0).slice(0, 5), n = ROUND.length;
	return there([...said, ...ROUND.map((_, i) => KEYS.indexOf(ROUND[(i + seed * 5) % n])).filter((k) => !said.includes(k))].slice(0, 8));
}
/** How many places a pass goes to for so many muscles (over the whole body, 10): room for a calm run and a quick one, and another calm one. @param {number} n @param {Ctx} ctx */
const placesFor = (n, ctx) => (ctx.whole ? 10 : Math.min(11, 6 + n));
/** The edit's beat (s): a quick shot holds two of them, the last of a quick run three. */
export const BEAT = 0.46;
/** A calm shot holds so many times as long as its kind of shot is given, and no less and no more than so long (s), drifting on so much slower; a quick one
 * drifts faster, the last of its run a little less so (each as far over its hold as its kind of shot is given: as safe). */
const CALM = [1.7, 2.4, 3.2], SLOW = 0.6, FAST = 1.5, LANDS = 1.1;
/**
 * A place in a pass and how it is come to: calm or quick, cut to (there at once) or swung to, whether it is the last of a quick run, a look at the whole body, and
 * whether a tag may stand beside it there (calm and swung to: the camera then all but still as it comes).
 * @typedef {{ quick: boolean, cut: boolean, land: boolean, body: boolean, say: boolean }} Beat
 */
/**
 * The rhythm of a pass: calm and quick by turns, so many places of muscles at the least (n; a run is never cut short), and a look or two at the whole body among
 * them. Calm: one to three shots, swung from one to the next (the first pass opens on two, swung to from the view as it stood), some begun by a look at the whole
 * body; out of a quick run cut or swung to. Quick: three to five shots, each cut to, now and then one of the whole body among them. A pass goes on from the one
 * before it the other way (after a calm end, quick), and has one look at the whole body at the least. still: nothing quick and nothing cut to (each shot a still of
 * it: reduced motion).
 * @param {() => number} r @param {number} n @param {Beat | null} after the last of the pass before (null: the first pass) @param {boolean} still @returns {Beat[]}
 */
export function rhythm(r, n, after, still) {
	/** @type {Beat[]} */ const out = [];
	/** @param {Partial<Beat>} o */
	const put = (o) => { out.push({ quick: false, cut: false, land: false, body: false, say: false, ...o }); };
	let left = n, quick = !still && !!after && !after.quick, bodies = 0;
	for (let run = 0; left > 0; run++, quick = !still && !quick) {
		if (!quick) {
			const opening = !after && !run, m = opening ? 2 : 1 + (r() < 0.6 ? 1 : 0) + (r() < 0.2 ? 1 : 0);
			let cut = !still && !!(out.at(-1) || after)?.quick && r() < 0.3;
			if (!opening && r() < 0.3) { put({ body: true, cut }); bodies++; cut = false; }
			for (let i = 0; i < m; i++) put({ cut: !i && cut, say: !(!i && cut) });
			left -= m;
		} else {
			const m = 3 + Math.floor(r() * 3), at = r() < 0.35 ? 1 + Math.floor(r() * (m - 1)) : -1;
			for (let i = 0; i < m; i++) {
				if (i === at) { put({ quick: true, cut: true, body: true }); bodies++; }
				put({ quick: true, cut: true, land: i === m - 1 });
			}
			left -= m;
		}
	}
	if (!bodies) put({ body: true, cut: !still && !!out.at(-1)?.quick && r() < 0.3 });
	return out;
}
/** A shot's pace as its place in the rhythm has it: how long it holds, how fast it drifts on and its light goes round (a quick one too short for its red to flare
 * and go again). @param {Shot} s @param {Beat} b */
function paced(s, b) {
	const k = b.quick ? (b.land ? LANDS : FAST) : SLOW;
	s.hold = b.quick ? BEAT * (b.land ? 3 : 2) : clamp(s.hold * CALM[0], CALM[1], CALM[2]);
	for (const n of PLAIN) s.by[n] *= k;
	s.by.q = s.by.q.map((x) => x * k);
	if (b.quick) s.flare = false;
	else s.sweep *= SLOW;
	return s;
}
/** Where the muscles of the upper body end and those of the lower begin (metres from the body's middle): a swing across the hips pulls out far. */
const WAIST = -0.02;
/**
 * The order a pass goes in, a place for each of its beats: on round the body the same way for as long as it can, from each muscle to one near it that is best seen
 * from another side, every one of them once before any is seen again, and then from its other side and shown another way; cut to, any but one only a little way
 * round from where it was (a cut is to another view). With two or three of them, never two in a row, their tags: those that stand at the right of the body as it
 * is seen, each of a calm shot swung to, two others at the least between them, in a pass and from one to the next. The same for a body in any of its poses. The first
 * pass opens on the most worked; another on any but the one the last ended on.
 * @param {any} body @param {Ctx} ctx @param {number} seed @param {number} yaw where the view stands @param {Beat[]} beats those of muscles
 * @param {Stop[] | null} [prev] the places of the pass before @returns {Stop[]}
 */
export function editTour(body, ctx, seed, yaw, beats, prev = null) {
	const ks = featured(body, ctx, seed), pl = editPlaces(body, ks), sc = body.meta.box[4] / 0.855;
	if (!ks.length) return [];
	/** @type {Stop[]} */ const all = ks.flatMap((k) => [1, -1].map((sd) => {
		const name = KEYS[k], one = ONE.includes(name) || !pl[k].l || !pl[k].r, base = FACE[name] ?? 0, it = one ? pl[k].both : (pl[k].l.q[0] > pl[k].r.q[0]) === sd > 0 ? pl[k].l : pl[k].r;
		// (One seen as one: from either side of straight on.)
		return { k, name, sd, yaw: wrapPi(one ? (base > 2 || base < 0.1 ? base + sd * 24 * DEG : sd * base) : Math.sign(it.q[0] || sd) * base), q: it.q, type: '', tag: false, g: 1, way: 1, beat: beats[0] };
	}));
	// It opens on the most worked that may be seen close.
	const opens = ks.find((k) => !HIPS.includes(KEYS[k])) ?? ks[0];
	const most = ctx.calls.length ? (ctx.whole ? 3 : 2) : 0, count = beats.length;
	/** How often each has been shown, and each kind of shot been used. @type {Record<string, number>} */ const times = {};
	/** @type {Record<string, number>} */ const used = {};
	/** @type {Stop[]} */ const out = [];
	// (How many places ago the pass before had its last tag.)
	const last = prev?.length ? prev[prev.length - 1] : null;
	let ago = 1;
	while (prev && ago <= prev.length && !prev[prev.length - ago].tag) ago++;
	let turn = yaw, g = last ? last.way : seed % 2 ? -1 : 1, said = last ? -ago : -Infinity, tags = 0;
	/** Whether its tag can stand beside it: it is at the right of the body as that is seen from its side, or in the middle (and the seat or the inner thigh only where
	 * nothing is said of any other). @param {Stop} s */
	const others = ks.some((k) => ctx.calls.includes(KEYS[k]) && !HIPS.includes(KEYS[k])), sayable = (s) => ctx.calls.includes(s.name) && !(others && HIPS.includes(s.name)) && !out.some((x) => x.tag && x.k === s.k) && (ONE.includes(s.name) || s.q[0] * Math.cos(s.yaw) - s.q[2] * Math.sin(s.yaw) > -0.03 * sc);
	for (let n = 0; n < count; n++) {
		const before = out[n - 1], beat = beats[n], cut = beat.cut, due = tags < most && (n >= 2 || !!last) && n - said >= 3 && beat.say;
		let best = null, least = Infinity;
		for (const s of all) {
			if (!n && !last && s.k !== opens) continue;
			const d = wrapPi(s.yaw - turn), on = (((d * g) / DEG) + 360) % 360, shown = times[s.k] || 0, far = before ? Math.hypot(s.q[0] - before.q[0], s.q[1] - before.q[1], s.q[2] - before.q[2]) / sc : 0, side = s.sd > 0 ? 1 : 0;
			// (The seat and the inner thigh once each.)
			if (HIPS.includes(s.name) && shown) continue;
			let cost = 0.06 * ks.indexOf(s.k) + 0.3 * pick(seed + 1, n, s.k * 2 + side);
			// (Cut to, it is to another view: never just a little way round from where it was.)
			const jump = cut ? (Math.abs(d) < 35 * DEG ? 0.9 : 0) + 0.6 * pick(seed + 2, n, s.k * 2 + side) : 0;
			if (!n) cost = !last ? Math.abs(d) : cost + jump + (cut ? 0 : 0.5 * Math.abs(d)) + (last.k === s.k ? (last.sd === s.sd ? 4 : 1.2) : 0);
			else {
				cost += 4 * shown + (times[s.k + (side ? 'l' : 'r')] ? 0.8 : 0) + (cut ? 0.4 * far + jump : 1.1 * far + (on < 25 ? 0.9 - 1.2 * Math.min(0.5, far) : on <= 125 ? 0 : on <= 190 ? 0.35 : on <= 330 ? 0.8 : 0.6));
				if (before.k === s.k) cost += before.sd === s.sd ? 4 : 0.9;
				if (s.q[1] > WAIST !== before.q[1] > WAIST) cost += cut ? 0.2 : 0.9;
				if (due && sayable(s)) cost -= 1;
			}
			if (cost < least) { least = cost; best = s; }
		}
		if (!best) break;
		const d = wrapPi(best.yaw - turn), tag = due && sayable(best);
		// The way it goes round from now on: the way the first turn goes, and the other way only where the next is behind it (a cut goes no way round).
		if (!cut) { if (!n && !last) { if (Math.abs(d) > 12 * DEG) g = Math.sign(d); } else if (d * g < -20 * DEG && Math.abs(d) < 165 * DEG) g = -g; }
		const kinds = kindsOf(best.name);
		// (The kind used least, and not one this muscle has been shown by.)
		const cost1 = (/** @type {string} */ x) => (used[x] || 0) + 0.8 * pick(seed, n, x.length) + 2 * (used[best.name + x] || 0);
		const type = !n && !last && kinds.length > 1 ? 'push' : tag && best.name !== 'glutes' ? 'tag' : kinds.filter((x) => x !== before?.type || kinds.length < 2).sort((x, y) => cost1(x) - cost1(y))[0];
		// (Cut to, now and then drifting the other way.)
		out.push({ ...best, type, tag, g: cut && pick(seed + 3, n, 5) < 0.35 ? -g : g, way: g, beat });
		for (const x of [best.k, best.k + (best.sd > 0 ? 'l' : 'r')]) times[x] = (times[x] || 0) + 1;
		for (const x of [type, best.name + type]) used[x] = (used[x] || 0) + 1;
		if (tag) { tags++; said = n; }
		turn = best.yaw;
	}
	return out;
}

/** The small squares of the frame, so many a side, each with how near the body is there and which muscle that is. @param {any} b @param {any} v @param {number} roll @param {number} aspect @param {number} room @param {number} n */
function nearest(b, v, roll, aspect, room, n) {
	const { S, K } = hitData(b), near = new Float32Array(n * n).fill(Infinity), key = new Int8Array(n * n);
	/** @param {number} x @param {number} y */ const cell = (x, y) => (Math.abs(x) >= 1 || Math.abs(y) >= 1 ? -1 : Math.floor(((y + 1) / 2) * n) * n + Math.floor(((x + 1) / 2) * n));
	let j = 0;
	projectWith(b.meta.box, aspect, room, v, S, (x, y, d) => { const k = K[j++], i = cell(x, y); if (i >= 0 && d < near[i]) { near[i] = d; key[i] = k; } }, roll);
	return { near, key, cell };
}
const OUT1 = editOut();
/**
 * How much of its muscle a shot shows as it holds: what is seen of the side of it seen best, in the frame and
 * with nothing in front, over the most any view could show of it. b: the body as it stands, in a pose or not.
 * @param {any} b @param {Shot} s @param {number} F @param {number} room @param {number} aspect
 */
export function editShows(b, s, F, room, aspect) {
	editStill(s, F, OUT1);
	const v = OUT1.v, n = clamp(Math.round(52 / Math.max(1, v.mag)), 8, 52), { near, key, cell } = nearest(b, v, OUT1.roll, aspect, room, n), R = turnOfView(v);
	let most = 0;
	// (The one of a pair that the shot is of, not whichever shows the better.)
	const at1 = spun(s.at.q, s.turn), off = (/** @type {{ q: number[] }} */ x) => Math.hypot(x.q[0] - b.meta.box[0] - at1[0], x.q[1] - at1[1], x.q[2] - at1[2]), all = spotsIn(b, s.k), own = ONE.includes(KEYS[s.k]) ? all : [...all].sort((x, y) => off(x) - off(y)).slice(0, 1);
	for (const side of own) {
		let i = 0, area = 0;
		projectWith(b.meta.box, aspect, room, v, side.C, (x, y, d) => {
			const f = side.N[i] * R[2] + side.N[i + 1] * R[5] + side.N[i + 2] * R[8], c = cell(x, y);
			i += 3;
			if (f > 0 && c >= 0 && (key[c] === s.k || near[c] >= d - 0.004)) area += f;
		}, OUT1.roll);
		most = Math.max(most, area / side.most);
	}
	return most;
}

/** How far the body keeps from a tag beside it over the tag's own height (CSS pixels); how near the page's left edge the tag's point may stand, and how much
 * of the body may be past that edge (of the page's width; beside a forearm, which hangs at its side, more), for as long as it is no further out than so many times. */
const CLEAR = 16, LEFT = 0.2, PAST = 0.1, PAST_ARM = 0.24, SMALL = 1.7;
/** Where its point may stand: so far to the left of the frame's middle (of half its width), and so far up it (of half its height); the first of them that does. */
const LEFTS = [0.12, 0.3, 0.42], UPS = [0, -0.2, 0.2, -0.42, 0.42];
/**
 * A shot's tag beside the body: the point of its muscle that faces the eye best (the one at the right, of a pair) and that the eye does meet there as it holds, with nothing
 * over it; the camera turning about that, and the body stood to the left, as close as it can be with nothing of it behind the tag; a little up or down the frame, or further left, where it keeps clear of the hips only so. False
 * where there is no such place.
 * @param {Posed} P @param {Shot} s @param {number} F @param {Ctx} ctx
 */
function* beside(P, s, F, ctx) {
	const b = P.b, box = b.meta.box, aspect = ctx.w / ctx.h, px = ctx.h / 2, T = bigAt(ctx.w, ctx.h), free = T.x - CLEAR, spots = spotsIn(b, s.k), half = s.hold / 2 + 0.1;
	s.at.roll = 0; s.at.fx = s.at.fy = 0;
	// The point: in the thick of what is seen of it, as it is before the body is moved aside.
	editStill(s, F, OUT1);
	const v = OUT1.v, n = clamp(Math.round(70 / Math.max(1, v.mag)), 10, 60), R = turnOfView(v);
	/** Each such point there is, and how good a one. @type {{ q: number[], good: number }[]} */ const points = [];
	{
		const { near, key, cell } = nearest(b, v, 0, aspect, ctx.room, n);
		for (const side of spots) {
			/** @type {number[][]} */ const ok = [];
			let i = 0, sx = 0, sy = 0, sw = 0;
			projectWith(box, aspect, ctx.room, v, side.C, (x, y, d) => {
				const l = Math.hypot(side.N[i], side.N[i + 1], side.N[i + 2]) || 1, f = (side.N[i] * R[2] + side.N[i + 1] * R[5] + side.N[i + 2] * R[8]) / l, c = cell(x, y);
				if (f > 0.35 && c >= 0 && (key[c] === s.k || near[c] >= d - 0.01)) { ok.push([i, x, y, f]); sx += x * l * f; sy += y * l * f; sw += l * f; }
				i += 3;
			});
			if (ok.length < 4) continue;
			const mx = sx / sw, my = sy / sw;
			for (const [j, x, y, f] of ok) { points.push({ q: [side.C[j] - box[0], side.C[j + 1], side.C[j + 2]], good: 0.5 * x * aspect + 0.35 * f - Math.hypot((x - mx) * aspect, y - my) * 1.6 }); }
		}
	}
	points.sort((a, c) => c.good - a.good);
	s.by.q = [0, 0, 0];
	/** Whether the first thing the eye meets toward a point is the muscle itself, at these moments of the hold (s from its middle). @param {number[]} q @param {number[]} when */
	const met = (q, when) => when.every((d) => {
		editStill(s, F, OUT1, d);
		const e = OUT1.v, T = turnOfView(e), D = distAt(F, e.mag) / e.wide, o = [box[0] + e.px + T[0] * e.ox + T[2] * D, e.py + T[3] * e.ox + T[5] * D, e.pz + T[6] * e.ox + T[8] * D];
		return castRay(b, o, [box[0] + q[0] - o[0], q[1] - o[1], q[2] - o[2]], 1.01)?.part.key === s.k;
	});
	// The body's points as the camera has them at the hold's beginning, its middle and its end, round the body's middle, once: nearer, further, aside or round
	// another point only moves and sizes those.
	const S = hitData(b).S, seen = [-half, 0, half].map((d) => {
		const R1 = turnOfView({ yaw: s.at.yaw + s.by.yaw * d + s.turn, pitch: s.at.pitch + s.by.pitch * d }), at1 = new Float32Array(S.length);
		for (let j = 0; j < S.length; j += 3) { const x = S[j] - box[0], y = S[j + 1], z = S[j + 2]; at1[j] = R1[0] * x + R1[3] * y + R1[6] * z; at1[j + 1] = R1[1] * x + R1[4] * y + R1[7] * z; at1[j + 2] = R1[2] * x + R1[5] * y + R1[8] * z; }
		return { R: R1, at: at1 };
	});
	/** How one of those three has them now: what is taken off each way, the camera's distance and its lens. @param {{ R: number[] }} o */
	const as = ({ R: R1 }) => {
		const m = Math.exp(s.at.ln), w = Math.exp(s.at.wide), h = (F * T2) / m, q = spun(s.at.q, s.turn);
		return { x: R1[0] * q[0] + R1[3] * q[1] + R1[6] * q[2] - h * s.at.fx, y: R1[1] * q[0] + R1[4] * q[1] + R1[7] * q[2] - h * s.at.fy, d: distAt(F, m) / w + R1[2] * q[0] + R1[5] * q[1] + R1[8] * q[2], f: lensAt(F, m) / (T2 * w) };
	};
	/** How far right the body reaches over the tag's height, from where its turn begins to where it ends (CSS pixels). */
	const reach = () => {
		let r = -Infinity;
		const top = 1 - (2 * (T.y - 12)) / ctx.h, foot = 1 - (2 * (T.y + BIG_H + 12)) / ctx.h;
		for (const o of seen) {
			const { x, y, d, f } = as(o), P1 = o.at;
			for (let j = 0; j < P1.length; j += 3) { const k = f / (d - P1[j + 2]), Y = (P1[j + 1] - y) * k; if (Y < top && Y > foot) { const X = (P1[j] - x) * k; if (X > r) r = X; } }
		}
		return Math.max(0, ((r / aspect + 1) / 2) * ctx.w);
	};
	/** How far past the page's left edge the body goes, in the middle of the frame's height (CSS pixels). */
	const past = () => {
		let l = Infinity;
		const { x, y, d, f } = as(seen[1]), P1 = seen[1].at;
		for (let j = 0; j < P1.length; j += 3) { const k = f / (d - P1[j + 2]); if (Math.abs((P1[j + 1] - y) * k) < 0.6) l = Math.min(l, (P1[j] - x) * k); }
		return Math.max(0, -((l / aspect + 1) / 2) * ctx.w);
	};
	const stood = { ...s.at };
	let tries = 0;
	for (const { q } of points.slice(0, 30)) {
		Object.assign(s.at, stood);
		if (tries > 3) break;
		yield;
		if (!met(q, [0])) continue;
		tries++;
		s.at.q = spun(q, -s.turn);
		if ((yield* place()) && met(q, [-half, 0, half])) return true;
		s.tag = null;
		yield;
	}
	return false;
	/** It stood there, the point as it is now: as close as it can be. */
	function* place() {
		for (; s.at.ln > Math.log(1.2); s.at.ln -= 0.06) {
			yield;
			for (const left of LEFTS) for (const up of UPS) {
				s.at.fx = -left * aspect; s.at.fy = up;
				if (editHeld(s, F, aspect)) continue;
				for (let i = 0; i < 5; i++) { const over = reach() - free; if (over < 1 && over > -6) break; s.at.fx = Math.min(-left * aspect, s.at.fx - over / px); }
				const x = ctx.w / 2 + s.at.fx * px;
				if (x < LEFT * ctx.w || reach() > free + 2 || (s.at.ln > Math.log(SMALL) && past() > (KEYS[s.k] === 'forearms' ? PAST_ARM : PAST) * ctx.w)) break;
				if (editHeld(s, F, aspect)) continue;
				s.tag = { key: KEYS[s.k], x, y: (ctx.h / 2) * (1 - up), left: T.x, top: T.y };
				return true;
			}
		}
		return false;
	}
}

/** What is wrong with a shot as it holds, and a little before and after that, if anything (editWrong). @param {Shot} s @param {number} F @param {number} aspect */
export function editHeld(s, F, aspect) {
	const h = s.hold / 2 + 0.15;
	for (let i = 0; i <= 12; i++) { stand(s, s.tm - h + (h * i) / 6, B0); const w = editWrong(viewOf(B0, 0, F, OUT1.v), B0.roll, s.points, F, aspect); if (w) return w; }
	return null;
}
/**
 * The shots of the take's stops for the body in one of its poses (each planned as that faces the front: a pose that turns the body turns the camera with it), each
 * made safe as it holds (above): where it is not, level instead of looking up, off straight behind, its middle moved off what it must keep clear of (up or down, of an
 * arm out to its own side; never so far that the muscle leaves the middle of the frame), and further out. @param {Posed} P @param {Ctx} ctx @param {Stop[]} tour @returns {Generator<void, Shot[]>} a muscle a step
 */
export function* editShots(P, ctx, tour) {
	const b = P.b.straight || P.b, ng = editNogo(b), box = b.meta.box, sc = box[4] / 0.855, aspect = ctx.w / ctx.h, F = editFit(box, ctx.room, aspect), navel = ng.navel ? ng.navel[1] : -Infinity, pl = editPlaces(b, tour.map((s) => s.k));
	/** The zoom (a logarithm) at which a point ext metres from the middle of the frame lies frac of the way to its nearer edge. @param {number} ext @param {number} frac @param {number} lo @param {number} hi */
	const zoomFor = (ext, frac, lo, hi) => Math.log(clamp((F * T2 * frac * Math.min(1, aspect)) / Math.max(ext, 0.02), lo, hi));
	/** @param {Stop} t @returns {Generator<void, Shot>} */
	const of = function* (t) {
		const p = pl[t.k], one = ONE.includes(t.name) || !p.l || !p.r, it = one ? p.both : (p.l.q[0] > p.r.q[0]) === t.sd > 0 ? p.l : p.r, g = t.g, hip = t.name === 'glutes', inner = t.name === 'adductors';
		let q = it.q;
		if (t.name === 'glutes') q = [it.q[0] + Math.sign(it.q[0] || 1) * 0.03 * sc, it.q[1] + 0.1 * sc, it.q[2]];
		else if (t.name === 'hamstrings') q = lerp3(it.q, it.down, 0.5);
		else if (inner) { q = lerp3(it.q, it.down, 0.8); q[1] -= 0.06 * sc; } // (The hips above the frame.)
		else if (t.name === 'quads') q = lerp3(it.q, it.down, 0.2);
		else if (t.name === 'abs') q = [q[0], Math.max(q[1], navel + 0.02 * sc), q[2]];
		const d3 = (/** @type {number[]} */ a, /** @type {number[]} */ c) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), ext = Math.max(d3(q, it.up), d3(q, it.down), 0.6 * it.half), low = q[1] < navel;
		/** @param {Partial<At>} a @param {Partial<At>} by @param {Partial<Shot>} o */
		const make = (a, by, o) => shot({ type: t.type, k: t.k, sd: g, pose: P.n, turn: P.turn, points: ng.points, at: at({ q, ...a }), by: at(by), cut: t.beat.cut, ...o });
		/** @type {Shot} */ let s;
		// (As long beside its tag as any other is: time to read it.)
		if (hip) s = make({ yaw: t.yaw, pitch: 3 * DEG, ln: Math.log(HIP * 0.97) }, { yaw: g * (t.tag ? 2.5 : 5) * DEG }, { hold: t.tag ? 3 : 1.5 });
		// (The forearm closer: it hangs beside the hips, which are then out of the frame.)
		else if (t.type === 'tag') s = make({ yaw: t.yaw, pitch: 4 * DEG, ln: zoomFor(ext, 0.62, 1.9, t.name === 'forearms' ? 4.2 : 3) }, { yaw: g * 3.5 * DEG }, { hold: 3, sweep: g * 0.12 });
		else if (t.type === 'low') s = make({ yaw: t.yaw + g * 14 * DEG, pitch: -10.5 * DEG, ln: zoomFor(ext, 0.82, 3.4, 4.9), roll: g * 6 * DEG }, { yaw: g * 8 * DEG, pitch: 1.4 * DEG, ln: 0.03 }, { hold: 1.5, light: 'top', sweep: g * 0.2 });
		else if (t.type === 'high') {
			const tor = ['neck', 'chest'].includes(t.name), on = t.name === 'quads' ? lerp3(it.q, it.down, 0.5) : lerp3(it.up, q, 0.6);
			// (The forearm from its own side: the hips are then out of the way.)
			s = make({ yaw: tor ? t.sd * 15 * DEG : t.name === 'forearms' ? Math.sign(it.q[0]) * 57 * DEG : t.yaw + g * 20 * DEG, pitch: (tor ? 40 : 33) * DEG, ln: zoomFor(ext, 0.72, 3, 4.4), q: on, roll: -g * 5 * DEG }, { yaw: g * 7 * DEG, pitch: -2.5 * DEG, ln: 0.03 }, { hold: 1.5 });
		} else if (t.type === 'along') {
			// Along its fibres: up the trunk, down the limbs from a little way down.
			const up = UPWARD.includes(t.name), a = up ? it.down : it.up, c = up ? it.up : it.down, hold = 1.9;
			let from = lerp3(a, c, up ? 0.1 : 0.32), to = lerp3(a, c, 0.9);
			if (t.name === 'abs') { const y = navel + 0.02 * sc; from = [from[0], Math.max(from[1], y), from[2]]; to = [to[0], Math.max(to[1], y), to[2]]; }
			const k = 0.7 / hold;
			s = make({ yaw: t.yaw + g * 8 * DEG, pitch: (up ? 2 : 8) * DEG, ln: zoomFor(ext, 0.85, 3.6, 5), q: lerp3(from, to, 0.5), roll: g * 5 * DEG }, { yaw: g * 4.5 * DEG, q: [(to[0] - from[0]) * k, (to[1] - from[1]) * k, (to[2] - from[2]) * k] }, { hold, sweep: g * 0.25 });
		} else if (t.type === 'rim') s = make({ yaw: t.yaw + g * 12 * DEG, pitch: 3 * DEG, ln: zoomFor(ext, 0.74, 3, 4.6), roll: g * 3 * DEG }, { yaw: g * 8 * DEG, ln: 0.05 }, { hold: 1.5, light: 'rim' });
		else s = make({ yaw: t.yaw + g * 9 * DEG, pitch: (low ? 2 : 4) * DEG, ln: zoomFor(ext, 0.95, 3.2, EDIT_MAX) - 0.05 }, { yaw: g * 8 * DEG, ln: 0.075 }, { hold: 1.5, flare: true });
		// Held and drifting as its place in the rhythm has it (beside its tag as ever: calm already).
		if (t.type !== 'tag' && !(hip && t.tag)) paced(s, t.beat);
		const cap = Math.log(hip ? HIP : inner ? INNER : EDIT_MAX), close = hip ? 1 : 1.8, ln0 = Math.min(s.at.ln, cap);
		s.at.ln = Math.min(s.at.ln, cap - (s.by.ln * s.hold) / 2);
		s.at.wide = Math.log(clamp(distAt(F, Math.exp(s.at.ln)) / (t.type === 'low' ? NEARER : NEAR), 1, WIDEST)) * (hip ? 0.5 : t.type === 'tag' ? 0.75 : 1);
		const fault = () => editHeld(s, F, aspect);
		const safe = () => {
			const arm = Math.abs(it.q[0]) > 0.16 * sc;
			let moved = 0, aside = 0, f = fault();
			for (let i = 0; f && i < 40; i++, f = fault()) {
				const span = F * T2 * Math.exp(-s.at.ln) * Math.min(1, aspect), dy = (f.above ? -0.02 : 0.02) * sc;
				if (f.kind === 'look') { s.at.pitch = 3 * DEG; s.by.pitch = 0; }
				else if (f.kind === 'rear') { const d = wrapPi(s.at.yaw - Math.PI), h = Math.abs(s.by.yaw) * (s.hold / 2 + 0.2); s.at.yaw += (Math.sign(d) || g) * (52 * DEG + h) - d; }
				else if (arm && Math.abs(aside) < 0.34 * span) { const d = -f.side * 0.015 * sc; s.at.q = [s.at.q[0] + d * Math.cos(s.at.yaw), s.at.q[1], s.at.q[2] - d * Math.sin(s.at.yaw)]; aside += d; }
				else if (Math.abs(moved + dy) <= 0.3 * span) { s.at.q = [s.at.q[0], s.at.q[1] + dy, s.at.q[2]]; moved += dy; }
				else s.at.ln -= 0.1;
			}
			return !f;
		};
		/** … and a limb that only being far off would keep clear, seen from its own side instead, the hips out of its way. */
		const clear = () => {
			const from = { ...s.at, q: [...s.at.q] }, by = { ...s.by }, ok = safe();
			if (hip || Math.abs(it.q[0]) <= 0.16 * sc || s.at.ln > Math.log(close)) return ok;
			const far = { at: s.at, by: s.by };
			s.at = { ...from, yaw: Math.sign(it.q[0]) * 57 * DEG }; s.by = by;
			const ok1 = safe();
			if (ok1 && s.at.ln > far.at.ln) return ok1;
			s.at = far.at; s.by = far.by;
			return ok;
		};
		const zoom0 = s.at.ln, held = clear();
		if (t.type === 'tag' || (hip && t.tag)) {
			// Beside its tag; or, where there is no room for that (or it would not be safe there), without it, closer.
			const was = { at: { ...s.at, q: [...s.at.q] }, by: { ...s.by } };
			// (From as close as it was to be: moved aside, it keeps clear of what it did not in the middle.)
			if (!hip) s.at.ln = zoom0;
			if (held && (yield* beside(P, s, F, ctx))) return s;
			s.tag = null; s.at = was.at; s.by = was.by;
			if (hip) { s.hold = 1.5; s.by.yaw *= 2; paced(s, t.beat); }
			else { s.type = 'push'; s.hold = 1.6; s.flare = true; s.at.ln = Math.min(cap - 0.06, Math.max(ln0, zoomFor(ext, 0.85, 3, EDIT_MAX))); s.by.yaw = g * 8 * DEG; paced(s, t.beat); s.at.wide = Math.log(clamp(distAt(F, Math.exp(s.at.ln)) / NEAR, 1, WIDEST)); clear(); }
		}
		if (Math.exp(s.at.ln) < close && !hip) s.type = 'side';
		return s;
	};
	/** @type {Shot[]} */ const out = [];
	for (const t of tour) {
		let s = yield* of(t);
		// (One kept clear only from further off: another kind of shot of it, or drifting the other way, where one comes closer.)
		if (s.type === 'side' && t.name !== 'glutes') for (const [type, g] of kindsOf(t.name).flatMap((x) => [[x, t.g], [x, -t.g]])) {
			if (Math.exp(s.at.ln) >= 1.8) break;
			if (type === t.type && g === t.g) continue;
			const s1 = yield* of({ ...t, type: /** @type {string} */ (type), g: /** @type {number} */ (g) });
			if (s1.at.ln > s.at.ln) s = s1;
		}
		out.push(s); yield;
	}
	return out;
}

/** How long a swing takes (s): by how far it turns, how far it goes and how much its zoom changes. @param {number} turn @param {number} far @param {number} ln */
const swingFor = (turn, far, ln) => clamp(0.62 + (0.22 * Math.abs(turn)) / (60 * DEG) + 0.55 * far + 0.12 * Math.abs(ln), 0.9, 1.45);
/** The ways a swing may go round the hips: how much further out than it would (a logarithm), and how far over or under them (m); the least of them first. */
const WAYS = [0, 0.15, 0.3, 0.5, 0.75, 1, 1.3].flatMap((o) => [0, 0.08, -0.08, 0.16, -0.16, 0.25, -0.25, 0.35, -0.35].map((l) => [o, l])).sort((a, b) => a[0] + 3 * Math.abs(a[1]) - b[0] - 3 * Math.abs(b[1]));
/**
 * The shots one after another: each turned the way the take is going round (the other way only where it is far the shorter), the time of each, and how far each swing pulls out on its
 * way: by how far it goes, and further, or over or under them, where it would pass the hips close; one cut to there at once, with nothing between. from: the view it comes in
 * from (the first pass), or the last shot of the pass before (going on as it was going).
 * @param {Shot[]} shots @param {Shot} from @param {number} F @param {number} aspect @param {number} [sc] the body's height over a man's @returns {Generator<void, Take>} a shot a step
 */
export function* editJoin(shots, from, F, aspect, sc = 1) {
	let p = from, t = 0;
	for (const s of shots) {
		const ends = p.at.yaw + (p.by.yaw * p.hold) / 2, way = Math.sign(p.by.yaw || s.by.yaw || 1);
		const time = () => { s.tm = s.swing + s.hold / 2; s.len = s.swing + s.hold; s.t0 = t; };
		if (s.cut) {
			// Cut to: there at once, nothing between (round the near way, so the turn never mounts up pass after pass).
			s.at.yaw = ends + wrapPi(s.at.yaw - ends);
			s.swing = 0; s.out = s.lift = s.bank = 0; s.soon = false;
			time();
			t += s.len; p = s;
			yield;
			continue;
		}
		for (let i = 0; i < 2; i++) {
			let d = wrapPi(s.at.yaw - (s.by.yaw * s.hold) / 2 - ends);
			if (d * way < -20 * DEG && Math.abs(d) > 165 * DEG) d += way * 2 * Math.PI;
			s.at.yaw = ends + d + (s.by.yaw * s.hold) / 2;
			// It drifts on the way it has swung (where it keeps clear of the hips so).
			if (i || Math.abs(d) < 20 * DEG || d * s.by.yaw >= 0) break;
			s.by.yaw = -s.by.yaw;
			if (s.type !== 'body' && !editHeld({ ...s, by: { ...s.by, yaw: -s.by.yaw } }, F, aspect) && editHeld(s, F, aspect)) s.by.yaw = -s.by.yaw;
		}
		const d = s.at.yaw - (s.by.yaw * s.hold) / 2 - ends, qa = stand(p, p.len, A0).q.slice(), qb = stand(s, s.tm - s.hold / 2, B0).q, far = Math.hypot(qb[0] - qa[0], qb[1] - qa[1], qb[2] - qa[2]), la = p.at.ln, lb = s.at.ln;
		s.swing = Math.max(swingFor(d, far, lb - la), p.type === 'from' ? 1.5 : 0, s.pose !== p.pose ? 1.15 : 0, Math.abs(s.turn - p.turn) > 1 ? 1.35 : 0);
		time();
		s.bank = clamp(d / (90 * DEG), -1.2, 1.2) * 3 * DEG;
		const mid = Math.exp((la + lb) / 2), most = Math.max(0, (la + lb) / 2 - Math.log(0.92));
		s.out = Math.min(most, 0.5 * Math.log(1 + (far * mid) / (F * T2)) + 0.12 * Math.min(1.5, Math.abs(d) / (90 * DEG)));
		/** How much of the swing is wrong (none: 0), and whether it looks up there. */
		const wrong = () => {
			let n = 0, look = false;
			for (let i = 1; i < 40; i++) {
				editIn(s, p, (s.swing * i) / 40, F, OUT1);
				const w = OUT1.w, f = editWrong({ ...viewBack(OUT1), pitch: OUT1.v.pitch }, OUT1.roll, s.points.map((q, j) => lerp3((p.points[j] || q), q, w)), F, aspect, i > 3 && i < 37);
				if (f) { n++; if (f.kind === 'look') look = true; }
			}
			return { n, look };
		};
		const out = s.out, long = s.swing;
		/** The least of a way round them that keeps clear, or that comes nearest to it. */
		const round = function* () {
			let best = null;
			for (const soon of [false, true]) for (const [o, l] of WAYS) {
				if ((best && !best.f.n) || (o && out + o > most + 0.1) || (soon && !o)) continue;
				s.out = Math.min(Math.max(out, most), out + o); s.lift = l * sc; s.soon = soon; s.swing = Math.min(Math.max(long, 1.6), long + 0.22 * o + 0.5 * Math.abs(l)); time();
				const f = wrong();
				yield;
				if (!best || f.n < best.f.n) best = { f, out: s.out, lift: s.lift, soon, swing: s.swing };
			}
			if (best) { s.out = best.out; s.lift = best.lift; s.soon = best.soon; s.swing = best.swing; time(); }
			return best?.f;
		};
		// (Where nothing but looking up is wrong with it, it comes in level, and so does what it comes from.)
		if ((yield* round())?.look && (s.at.pitch < 0 || p.at.pitch < 0) && p !== from) { for (const x of [p, s]) if (x.at.pitch < 0) { x.at.pitch = 2.5 * DEG; x.by.pitch = 0; } yield* round(); }
		t += s.len; p = s;
		yield;
	}
	return { shots, from, len: t };
}
/** A view with the body's own turn taken out of it again: as it is seen with the body facing the front. @param {any} o */
function viewBack(o) {
	const q = spun([o.v.px, 0, o.v.pz], -o.turn);
	return { ...o.v, yaw: o.v.yaw - o.turn, px: q[0], pz: q[2] };
}

/** How much less of its muscle a pose may show than the best of them and still be taken; what another pose costs (on a cut a little less); what standing as ever does. */
const SHOWS = 0.72, CHANGE = 0.42, CHANGE_CUT = 0.3, PLAIN_POSE = 0.16;
/**
 * A pass of the edit. bodies: the body standing, first, then in each pose it may strike; view: the view as it stands (and how far the pose it is in turns it), which
 * the first pass comes in from; prev: the pass before, whose last shot this one goes on from just as that is going (none: the first pass). Calm and quick by turns
 * (rhythm). Each shot is of the body in a pose that shows its muscle as well as any, or nearly, held for as long as it does (a pose is only ever changed between
 * shots: in a swing, or at once on a cut); the whole body in one it is seen well in.
 * @param {Posed[]} bodies @param {Ctx} ctx @param {number} seed @param {any} view @param {Take | null} [prev] @returns {Generator<void, Take>} a little at a time, its steps short
 */
export function* editTakeSteps(bodies, ctx, seed, view, prev = null) {
	const [own] = bodies, box = own.b.meta.box, sc = box[4] / 0.855, aspect = ctx.w / ctx.h, F = editFit(box, ctx.room, aspect), points = editNogo(own.b).points, r = luck(seed), on = !!prev?.shots?.length;
	/** A view as the camera stands in it: nothing aside of what it looks at, the body facing the front. @param {any} v @param {number} turn */
	const taken = (v, turn) => { const c = Math.cos(v.yaw), s = Math.sin(v.yaw), q = spun([v.px + v.ox * c, v.py, v.pz - v.ox * s], -turn); return at({ yaw: v.yaw - turn, pitch: v.pitch, ln: Math.log(v.mag), q, roll: v.roll || 0, wide: Math.log(v.wide || 1) }); };
	// (Where each muscle lies, one at a time: the tour then has them all.)
	for (const k of KEYS.keys()) if (ctx.whole || (ctx.fills[k] || 0) >= EDIT_WORKED) { editPlaces(own.b, [k]); yield; }
	/** What it comes in from: the view as it stands, or the last shot of the pass before. @type {Shot} */
	const from = on && prev ? prev.shots[prev.shots.length - 1] : shot({ type: 'from', at: taken(view, view.turn || 0), hold: 0, lk: view.L ? 1 : 0, L: view.L || null, pose: view.pose || 'stand', turn: view.turn || 0, points });
	// Its rhythm, and a place for each of its muscles' beats (none worked: the whole body alone, in turn).
	const n = featured(own.b, ctx, seed).length, after = (on && prev?.beats?.at(-1)) || null, all = rhythm(r, n ? placesFor(n, ctx) : 5, after, !!ctx.still).map((b) => (n ? b : { ...b, body: true, say: false }));
	const tour = editTour(own.b, ctx, seed, from.at.yaw + (from.by.yaw * from.hold) / 2, all.filter((b) => !b.body), (on && prev?.tour) || null);
	// Each shot in each pose, and how well each shows what it is of.
	/** @type {{ P: Posed, shots: Shot[] }[]} */ const sets = [];
	/** @type {number[][]} */ const shows = [];
	yield;
	for (const P of bodies.filter((_, i) => !i || (!ctx.whole && tour.length))) {
		/** @type {Shot[]} */ const shots = yield* editShots(P, ctx, tour);
		/** @type {number[]} */ const row = [];
		for (const [j, s] of shots.entries()) { row.push((s.tag || !tour[j].tag ? 1 : 0.8) * editShows(P.b, s, F, ctx.room, aspect)); yield; }
		sets.push({ P, shots }); shows.push(row);
	}
	// (As close as it is in any of them: from far off none of a muscle is ever cut off.)
	for (let j = 0; j < tour.length; j++) { const ln = Math.max(...sets.map((x) => x.shots[j].at.ln)); for (const [i, x] of sets.entries()) shows[i][j] *= Math.exp(1.5 * (x.shots[j].at.ln - ln)); }
	// The best way through them: how well each shows its muscle, less what each change costs (on a cut a little less). The first pass opens standing; another in the
	// pose the last one ended in, or in another for what that costs.
	/** @type {number[][]} */ const back = [];
	/** @type {number[]} */ let cost = [];
	for (let j = 0; j < tour.length; j++) {
		const most = Math.max(...shows.map((x) => x[j]), 1e-6), change = tour[j].beat.cut ? CHANGE_CUT : CHANGE;
		back[j] = [];
		cost = sets.map(({ P }, i) => {
			const q = shows[i][j] / most;
			let from0 = 0, least = Infinity;
			if (j) cost.forEach((c, h) => { const x = c + (h === i ? 0 : change); if (x < least) { least = x; from0 = h; } });
			else if (!on) return i ? Infinity : 0;
			else least = P.n === from.pose ? 0 : change;
			back[j][i] = from0;
			return q < SHOWS && i ? Infinity : least + (1 - q) + (P === own ? PLAIN_POSE : 0.1 * pick(seed, i, 7));
		});
	}
	let i = cost.indexOf(Math.min(...cost));
	/** @type {Shot[]} */ const chosen = [];
	for (let j = tour.length - 1; j >= 0; j--) { chosen[j] = sets[i].shots[j]; if (j) i = back[j][i]; }
	// The whole body, from where it is seen well in its pose, a little above it, turning slowly (in a quick run fast): in a pose it is seen well in (swung to, the one it
	// is in already, if it may be), or standing where it strikes none; none worked, in any of them.
	const whole = bodies.length > 1 ? bodies.filter((P) => P.n !== 'lookBack' && P !== own) : [], wides = !n ? bodies : whole.length ? whole : [own];
	/** @param {Posed} P @param {number} yaw from where it is seen best @param {number} g1 the way it turns @param {Beat} b */
	const wide = (P, yaw, g1, b) => {
		const k = b.quick ? FAST : SLOW, hold = b.quick ? 2 * BEAT : 2.6, by = g1 * 13 * DEG * k, half = Math.max(0, P.seen[1] - (Math.abs(by) * hold) / 2);
		return shot({ type: 'body', sd: g1, pose: P.n, turn: P.turn, points: editNogo(P.b.straight || P.b).points, hold, light: 'key', sweep: g1 * 0.2 * (b.quick ? 1 : SLOW), cut: b.cut, at: at({ yaw: P.seen[0] + clamp(yaw, -half, half), pitch: 4 * DEG, ln: Math.log(0.84 * ctx.room), q: [0, 0.01 * sc, 0], roll: g1 * 1.5 * DEG }), by: at({ yaw: by, ln: 0.02 * k }) });
	};
	/** @type {Shot[]} */ const shots = [];
	/** @type {Beat[]} */ const beats = [];
	let j = 0;
	for (const b of all) {
		if (!b.body) { if (j < chosen.length) { shots.push(chosen[j++]); beats.push(b); } continue; }
		const p = shots[shots.length - 1] || from, end = p.at.yaw + (p.by.yaw * p.hold) / 2 + p.turn, P = (!b.cut && wides.find((x) => x.n === p.pose)) || wides[Math.floor(r() * wides.length)], g1 = r() < 0.5 ? -1 : 1, here = wrapPi(end - P.turn - P.seen[0]);
		// (Swung to, from about where the camera is; cut to, from the other side of where it is seen well: another view.)
		shots.push(wide(P, b.cut ? -(Math.sign(here) || g1) * (0.5 + 0.5 * r()) * P.seen[1] : here, g1, b)); beats.push(b);
	}
	const take = yield* editJoin(shots, from, F, aspect, sc);
	take.tour = tour; take.beats = beats;
	return take;
}
/** … the whole of it at once. @param {Parameters<typeof editTakeSteps>} as @returns {Take} */
export function editTake(...as) { const steps = editTakeSteps(...as); for (;;) { const r = steps.next(); if (r.done) return r.value; } }
