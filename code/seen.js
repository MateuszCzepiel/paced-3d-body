// seen.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ What a frame needs of the detailed body ═══
//
// It is muscles under muscles: 550,000 triangles, of which a frame shows about one in ten. The rest lies
// out of the frame, on the side turned away or under something else, and the phone's graphics would work it all out, twice a frame, for
// nothing. So each patch of it (decode.js patchesOf) is drawn only
// where it can be seen:
//   – in the frame: a patch is a ball that one bone carries, wide enough for all of it in every pose and on every way between two
//     (nothing in the frame is ever left out);
//   – from where the camera is: a table of the sides each patch shows from in any of the poses, with every side near one of those
//     counted in, and a patch counted wherever it lies just under one that shows (a script that is not part of this project makes it, from 2,560 looks a
//     pose). Made of looks, it has been checked dot by dot, at a phone's own canvas, in views as the app's camera has
//     them. Not for the outlines, as a hidden muscle's may show past the one over it, nor on the way between two poses: there the frame
//     alone says.
// Without its table (not in yet, it could not be had, or it was made for another body or by other ink parts) the detailed body is drawn as
// the light one always is (body3d.js): whole, or close up the parts that reach into the frame.

import { RIG_N } from './rig.js';
import { INK_LEFT_OUT, INK_ODD, INK_PUSH } from './inkParts.js';

/** The sides: an octahedron laid flat, in so many squares each way. */
export const SIDES = 8;
/** Which side a direction is on. @param {number} x @param {number} y @param {number} z @param {number} [n] */
export function sideOf(x, y, z, n = SIDES) {
	const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
	let a = x / s, b = y / s;
	if (z < 0) { const t = a; a = (1 - Math.abs(b)) * (a < 0 ? -1 : 1); b = (1 - Math.abs(t)) * (b < 0 ? -1 : 1); }
	const i = Math.floor((a + 1) * 0.5 * n), j = Math.floor((b + 1) * 0.5 * n);
	return (i < n ? i : n - 1) + n * (j < n ? j : n - 1);
}

/** A reach of so many millimetres or more: nothing is left out for lying outside the frame. */
const FAR = 255;
/** Two stretches this near each other in the list (indices: 96 triangles) are drawn as one. */
const NEAR = 288;
/** What a table was made by besides its body: the parts the ink look never draws, those it sets back and how far (inkParts.js), as a number.
 *  A table made by others is refused, as one made for another body is. */
export const SEEN_KEY = [...`${INK_LEFT_OUT.source}|${INK_ODD.join('|')}|${INK_PUSH}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
/**
 * @typedef {{ n: number, ends: Uint32Array, mid: Float32Array, bone: Uint8Array, reach: Uint8Array, sides: Uint32Array }} Seen a body's
 *   patches (decode.js patchesOf: where each ends, its middle at rest), the bone that carries each, how far it reaches from its middle (mm;
 *   0: of a part the ink look never draws) and the sides it shows from (two words a patch)
 */
/** A body's table out of its file (how many patches and their sum, what made it, then the bones, the reaches and the sides); null if it was
 * made for another body or by other ink parts. @param {Uint8Array} bytes @param {{ ends: Uint32Array, mid: Float32Array, sum: number }} patches @returns {Seen | null} */
export function seenOf(bytes, patches) {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const n = patches.ends.length;
	if (bytes.length !== 16 + n * 10 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'PBSN' || dv.getUint32(4, true) !== n || dv.getUint32(8, true) !== patches.sum || dv.getUint32(12, true) !== SEEN_KEY) return null;
	const sides = new Uint32Array(n * 2);
	for (let i = 0, o = 16 + n * 2; i < n * 2; i++, o += 4) sides[i] = dv.getUint32(o, true);
	return { n, ends: patches.ends, mid: patches.mid, bone: bytes.slice(16, 16 + n), reach: bytes.slice(16 + n, 16 + n * 2), sides };
}
/** A table as its file holds it, unzipped. @param {number} sum @param {Uint8Array} bone @param {Uint8Array} reach @param {Uint32Array} sides @returns {Uint8Array} */
export function seenFile(sum, bone, reach, sides) {
	const n = bone.length, out = new Uint8Array(16 + n * 10), dv = new DataView(out.buffer);
	out.set([0x50, 0x42, 0x53, 0x4e]); dv.setUint32(4, n, true); dv.setUint32(8, sum, true); dv.setUint32(12, SEEN_KEY, true);
	out.set(bone, 16); out.set(reach, 16 + n);
	for (let i = 0; i < n * 2; i++) dv.setUint32(16 + n * 2 + i * 4, sides[i], true);
	return out;
}

const edges = new Float64Array(RIG_N * 16), eyes = new Float64Array(RIG_N * 3);
/** Stretches of a body's triangles, as a draw takes them: how many, each one's count of indices and where it begins (bytes), whether a sheet
 * left out lies before it (cut: never drawn through); and where the last ends.
 * @typedef {{ n: number, counts: Int32Array, starts: Int32Array, cut: Uint8Array, last: number, open: boolean }} Runs */
/** @param {number} most @returns {Runs} */
export const runsOf = (most) => ({ n: 0, counts: new Int32Array(most), starts: new Int32Array(most), cut: new Uint8Array(most), last: 0, open: false });
/** One more stretch. @param {Runs} r @param {number} from @param {number} to */
function add(r, from, to) {
	if (r.open && from - r.last <= NEAR) r.counts[r.n - 1] = to - r.starts[r.n - 1] / 4; else { r.cut[r.n] = r.open ? 0 : 1; r.starts[r.n] = from * 4; r.counts[r.n++] = to - from; r.open = true; }
	r.last = to;
}
let GAPS = new Float64Array(64);
/**
 * At most `most` stretches, where a browser draws each with a call of its own (no WEBGL_multi_draw: there would be some hundreds
 * a frame): the shortest gaps between two drawn through, never over a sheet left out, as a call costs more than the few triangles it saves.
 * Never less is drawn. @param {Runs} r @param {number} most
 */
export function fewer(r, most) {
	if (r.n <= most) return;
	if (GAPS.length < r.n) GAPS = new Float64Array(r.n * 2);
	let m = 0;
	for (let i = 1; i < r.n; i++) if (!r.cut[i]) GAPS[m++] = r.starts[i] / 4 - r.starts[i - 1] / 4 - r.counts[i - 1];
	const need = Math.min(m, r.n - most);
	if (!need) return;
	const by = GAPS.subarray(0, m).sort(), t = by[need - 1];
	// (As many of the gaps just that long as make up the number.)
	let ties = need;
	for (let i = 0; i < need; i++) if (by[i] < t) ties--;
	let w = 0, end = r.starts[0] / 4 + r.counts[0];
	for (let i = 1; i < r.n; i++) {
		const s = r.starts[i] / 4, e = s + r.counts[i], gap = s - end;
		end = e;
		if (!r.cut[i] && (gap < t || (gap === t && ties > 0))) { if (gap === t) ties--; r.counts[w] = e - r.starts[w] / 4; }
		else { w++; r.starts[w] = s * 4; r.counts[w] = e - s; r.cut[w] = r.cut[i]; }
	}
	r.n = w + 1;
}
let JOIN = new Float64Array(64), BY = new Float64Array(64);
/**
 * No more than `bytes` asked of the phone's graphics by the calls of a program with flat values (the body's own): WebGL takes a triangle's
 * flat value from its last corner and Metal from its first, so on an iPhone (WebKit's ANGLE, iOS 27.2) each such call has its indices copied
 * anew first, into a buffer as long as the list from its start to the call's end: (start + count) × 4 bytes a call. Stretches drawn through
 * until the calls' ends add up to no more, where the gap drawn is least for what it saves first; never over a sheet left out (as near as can
 * be, where those alone are more). Never less is drawn. @param {Runs} r @param {number} bytes
 */
export function within(r, bytes) {
	let all = 0;
	for (let i = 0; i < r.n; i++) all += r.starts[i] + 4 * r.counts[i];
	if (all <= bytes || r.n < 2) return;
	if (JOIN.length < r.n) { JOIN = new Float64Array(r.n * 2); BY = new Float64Array(r.n * 2); }
	// Each join: the gap it draws for the end it saves (bytes).
	let m = 0;
	for (let i = 1; i < r.n; i++) {
		const end = r.starts[i - 1] + 4 * r.counts[i - 1];
		JOIN[i] = r.cut[i] ? Infinity : (r.starts[i] - end) / end;
		if (!r.cut[i]) BY[m++] = JOIN[i];
	}
	if (!m) return;
	const by = BY.subarray(0, m).sort(), need = all - bytes;
	/** What the joins no dearer than t save. @param {number} t */
	const saves = (t) => { let s = 0; for (let i = 1; i < r.n; i++) if (JOIN[i] <= t) s += r.starts[i - 1] + 4 * r.counts[i - 1]; return s; };
	// The least dear that saves enough (the dearest, where none does).
	let lo = 0, hi = m - 1;
	while (lo < hi) { const k = (lo + hi) >> 1; if (saves(by[k]) >= need) hi = k; else lo = k + 1; }
	const t = by[lo];
	// Those cheaper, then as many of those just that dear as are needed, in order.
	let left = need;
	for (let i = 1; i < r.n; i++) if (JOIN[i] < t) left -= r.starts[i - 1] + 4 * r.counts[i - 1];
	let w = 0, end = r.starts[0] + 4 * r.counts[0];
	for (let i = 1; i < r.n; i++) {
		const s = r.starts[i], e = s + 4 * r.counts[i], k = JOIN[i], join = k < t || (k === t && left > 0);
		if (join && k === t) left -= end;
		if (join) r.counts[w] = (e - r.starts[w]) / 4;
		else { w++; r.starts[w] = s; r.counts[w] = (e - s) / 4; r.cut[w] = r.cut[i]; }
		end = e;
	}
	r.n = w + 1;
}
/**
 * The stretches a frame needs: for the outlines (line: what lies in the frame) and for the body itself (own: what shows from there too).
 * @param {Seen} T @param {ArrayLike<number>} dq the bones as they stand (rig.js rigDq) @param {ArrayLike<number>} frame the frame's four edges in the
 * body's own space: each a direction out of the frame and how far along it the edge lies (x y z and −that), one after another @param {ArrayLike<number>} eye
 * where the camera is @param {number} more how far past its own reach a patch may draw (metres: a line's width) @param {boolean} still in a pose, not
 * on its way between two @param {Runs} line @param {Runs} own
 */
export function seenDraws(T, dq, frame, eye, more, still, line, own) {
	// The edges and the eye as each bone has them at rest: every patch then stays where it lies at rest.
	for (let b = 0; b < RIG_N; b++) {
		const o = b * 8, x = dq[o], y = dq[o + 1], z = dq[o + 2], w = dq[o + 3], a = dq[o + 4], c = dq[o + 5], e = dq[o + 6], d = dq[o + 7];
		const tx = 2 * (w * a - d * x + y * e - z * c), ty = 2 * (w * c - d * y + z * a - x * e), tz = 2 * (w * e - d * z + x * c - y * a);
		const m0 = 1 - 2 * (y * y + z * z), m1 = 2 * (x * y + w * z), m2 = 2 * (x * z - w * y), m3 = 2 * (x * y - w * z), m4 = 1 - 2 * (x * x + z * z), m5 = 2 * (y * z + w * x), m6 = 2 * (x * z + w * y), m7 = 2 * (y * z - w * x), m8 = 1 - 2 * (x * x + y * y);
		for (let q = 0; q < 16; q += 4) {
			const X = frame[q], Y = frame[q + 1], Z = frame[q + 2], p = b * 16 + q;
			edges[p] = m0 * X + m1 * Y + m2 * Z; edges[p + 1] = m3 * X + m4 * Y + m5 * Z; edges[p + 2] = m6 * X + m7 * Y + m8 * Z; edges[p + 3] = frame[q + 3] + X * tx + Y * ty + Z * tz;
		}
		const X = eye[0] - tx, Y = eye[1] - ty, Z = eye[2] - tz;
		eyes[b * 3] = m0 * X + m1 * Y + m2 * Z; eyes[b * 3 + 1] = m3 * X + m4 * Y + m5 * Z; eyes[b * 3 + 2] = m6 * X + m7 * Y + m8 * Z;
	}
	const { n, ends, mid, bone, reach, sides } = T;
	line.n = own.n = 0; line.open = own.open = false;
	for (let g = 0, from = 0; g < n; from = ends[g++]) {
		// (Never drawn, nor drawn through.)
		if (!reach[g]) { line.open = own.open = false; continue; }
		const b = bone[g], x = mid[g * 3], y = mid[g * 3 + 1], z = mid[g * 3 + 2];
		if (reach[g] < FAR) {
			const r = reach[g] / 1000 + more, e = b * 16;
			if (edges[e] * x + edges[e + 1] * y + edges[e + 2] * z + edges[e + 3] > r || edges[e + 4] * x + edges[e + 5] * y + edges[e + 6] * z + edges[e + 7] > r
				|| edges[e + 8] * x + edges[e + 9] * y + edges[e + 10] * z + edges[e + 11] > r || edges[e + 12] * x + edges[e + 13] * y + edges[e + 14] * z + edges[e + 15] > r) continue;
		}
		add(line, from, ends[g]);
		if (still) { const s = sideOf(eyes[b * 3] - x, eyes[b * 3 + 1] - y, eyes[b * 3 + 2] - z); if (!((sides[g * 2 + (s >> 5)] >>> (s & 31)) & 1)) continue; }
		add(own, from, ends[g]);
	}
}
