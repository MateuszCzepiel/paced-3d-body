// decode.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.
//
// meshoptIndices() below is adapted from meshoptimizer's reference decoder (https://github.com/zeux/meshoptimizer), written by
// Jasper St. Pierre, and used under the MIT License:
//
//   Copyright (c) 2016-2026 Arseny Kapoulkine
//
//   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
//   files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
//   modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
//   Software is furnished to do so, subject to the following conditions:
//
//   The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
//
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
//   WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
//   COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
//   ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

// ═══ The 3D muscle body's files, unpacked ═══
//
// A body file (PB3D: v1, or the smaller v2 made from one) as the
// arrays body3d.js draws from. Worked out in a worker of its own (body.worker.js), so a page is never held by it; where
// there can be none, on the page a step at a time (unpackSteps). It needs no page and no canvas.

const KINDS = 'mnthxc'; // muscle, neutral, tendon, head, hand or foot, contour
/** The muscle groups, in the order a part's key counts them. */
export const BODY3D_KEYS = ['neck', 'chest', 'frontDelts', 'sideDelts', 'rearDelts', 'upperBack', 'lats', 'lowerBack', 'biceps', 'triceps', 'forearms', 'abs', 'glutes', 'quads', 'hamstrings', 'adductors', 'calves', 'shins'];

/** A body file as it came, unzipped. Gzipped when it was packed; a host that marked it gzip has unzipped it already, so
 * look before unzipping. @param {Uint8Array} b @returns {Promise<Uint8Array>} */
export async function unzip(b) {
	if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
	return new Uint8Array(await new Response(new Blob([/** @type {any} */ (b)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// ── The smaller body file (PB3D v2): positions to fewer bits, every point's values predicted from the triangles already
// met (across an edge: a + c − o), normals from the shape itself, each stored as what the prediction missed by (the
// normals' in steps of q.nrm), in byte planes; the triangles in meshoptimizer's index code. ──

/**
 * The triangles from meshoptimizer's index code (its version 1): after the reference decoder in meshoptimizer by Jasper
 * St. Pierre (MIT License, © 2016–2026 Arseny Kapoulkine). @param {Uint8Array} src @param {number} count
 * @returns {Uint32Array}
 */
export function meshoptIndices(src, count) {
	if (src[0] !== 0xe1 || count % 3) throw new Error('body3d: not a triangle stream');
	const dst = new Uint32Array(count), nt = count / 3, ef = new Uint32Array(32), vf = new Uint32Array(16);
	let co = 1, d = 1 + nt, next = 0, last = 0, eo = 0, vo = 0, o = 0;
	const aux = src.length - 16;
	const leb = () => { let n = 0; for (let i = 0; ; i += 7) { const x = src[d++]; n |= (x & 127) << i; if (x < 128) return n >>> 0; } };
	const dz = (/** @type {number} */ v) => (v >>> 1) ^ -(v & 1);
	const re = (/** @type {number} */ n) => ef[(eo - 1 - n) & 31], rv = (/** @type {number} */ n) => vf[(vo - 1 - n) & 15];
	const pe = (/** @type {number} */ n) => { ef[eo] = n; eo = (eo + 1) & 31; }, pv = (/** @type {number} */ n) => { vf[vo] = n; vo = (vo + 1) & 15; };
	for (let i = 0; i < nt; i++) {
		const code = src[co++], b0 = code >>> 4, b1 = code & 15;
		let a = 0, b = 0, c = 0;
		if (b0 < 15) {
			a = re(b0 * 2); b = re(b0 * 2 + 1);
			if (b1 === 0) { c = next++; pv(c); }
			else if (b1 < 13) c = rv(b1);
			else if (b1 === 13) { c = --last; pv(c); }
			else if (b1 === 14) { c = ++last; pv(c); }
			else { c = last += dz(leb()); pv(c); }
			pe(b); pe(c); pe(c); pe(a);
		} else {
			if (b1 < 14) {
				const e = src[aux + b1], z = e >>> 4, w = e & 15;
				a = next++;
				b = z === 0 ? next++ : rv(z - 1);
				c = w === 0 ? next++ : rv(w - 1);
				pv(a); if (z === 0) pv(b); if (w === 0) pv(c);
			} else {
				const e = src[d++];
				if (e === 0) next = 0;
				const z = e >>> 4, w = e & 15;
				a = b1 === 14 ? next++ : (last += dz(leb()));
				b = z === 0 ? next++ : z === 15 ? (last += dz(leb())) : rv(z - 1);
				c = w === 0 ? next++ : w === 15 ? (last += dz(leb())) : rv(w - 1);
				pv(a); if (z === 0 || z === 15) pv(b); if (w === 0 || w === 15) pv(c);
			}
			pe(a); pe(b); pe(b); pe(c); pe(c); pe(a);
		}
		dst[o++] = a; dst[o++] = b; dst[o++] = c;
	}
	return dst;
}

/**
 * What each point is predicted from, as the triangles first reach it (the points numbered in that order, each part
 * afresh): across from a triangle already met on the same edge (its a + c − o), else the edge's middle (o −1), else the
 * one point it shares or the point before (c −1 too), else nothing (a −1). @param {Uint32Array} tri
 * @param {number[][]} parts [points, triangles] in the file's order @returns {{ a: Int32Array, c: Int32Array, o: Int32Array }}
 */
export function pb3dOrder(tri, parts) {
	let NV = 0, most = 1;
	for (const p of parts) { NV += p[0]; most = Math.max(most, p[0], p[1] * 3); }
	const pa = new Int32Array(NV).fill(-1), pc = new Int32Array(NV).fill(-1), po = new Int32Array(NV).fill(-1);
	// Each part's edges met so far: for the lower point of each, its list of (higher point, the third).
	const head = new Int32Array(most), nx = new Int32Array(most), hi = new Int32Array(most), op = new Int32Array(most), q = new Int32Array(3);
	let v0 = 0, t0 = 0;
	for (const [nv, nt] of parts) {
		head.fill(-1, 0, nv);
		const t1 = t0 + nt * 3;
		let ne = 0, next = v0;
		for (let t = t0; t < t1; t += 3) {
			q[0] = tri[t]; q[1] = tri[t + 1]; q[2] = tri[t + 2];
			if (q[0] >= next || q[1] >= next || q[2] >= next) for (let e = 0; e < 3; e++) {
				const v = q[e];
				if (v < next) continue;
				if (v > next) throw new Error('body3d: points out of order');
				const a = q[e === 2 ? 0 : e + 1], c = q[e === 0 ? 2 : e - 1], sa = a < next, sc = c < next;
				if (sa && sc) {
					pa[v] = a; pc[v] = c;
					const u = (a < c ? a : c) - v0, w = a < c ? c : a;
					for (let k = head[u]; k >= 0; k = nx[k]) if (hi[k] === w) { po[v] = op[k]; break; }
				} else pa[v] = sa ? a : sc ? c : v > v0 ? v - 1 : -1;
				next++;
			}
			for (let e = 0; e < 3; e++) {
				const a = q[e], c = q[e === 2 ? 0 : e + 1], u = (a < c ? a : c) - v0, w = a < c ? c : a;
				let k = head[u];
				while (k >= 0 && hi[k] !== w) k = nx[k];
				if (k < 0) { hi[ne] = w; op[ne] = q[e === 0 ? 2 : e - 1]; nx[ne] = head[u]; head[u] = ne++; }
			}
		}
		v0 += nv; t0 = t1;
	}
	return { a: pa, c: pc, o: po };
}

/**
 * The normal (octahedral, two signed bytes) each point has from the shape alone: the triangles' areas summed at each
 * point, the copies at one place within a part sharing the sum. @param {Int16Array} q the positions, 16 bits each
 * @param {Uint32Array} tri @param {number[][]} parts @param {number[]} h the box's half sizes @returns {Int8Array}
 */
export function pb3dNormals(q, tri, parts, h) {
	const NV = q.length / 3, N = new Float64Array(NV * 3), as = new Int32Array(NV), out = new Int8Array(NV * 2), sx = h[0] / 32767, sy = h[1] / 32767, sz = h[2] / 32767;
	for (let t = 0; t < tri.length; t += 3) {
		const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ax = q[a], ay = q[a + 1], az = q[a + 2];
		const ux = (q[b] - ax) * sx, uy = (q[b + 1] - ay) * sy, uz = (q[b + 2] - az) * sz, vx = (q[c] - ax) * sx, vy = (q[c + 1] - ay) * sy, vz = (q[c + 2] - az) * sz;
		const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
		N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
	}
	// Each part's points by place (a table of their indices, open addressing): the first at a place takes the others' sums.
	let most = 16;
	for (const p of parts) while (most < 2 * p[0]) most *= 2;
	const table = new Int32Array(most);
	let v0 = 0;
	for (const [nv] of parts) {
		let cap = 16;
		while (cap < 2 * nv) cap *= 2;
		table.fill(-1, 0, cap);
		for (let i = v0; i < v0 + nv; i++) {
			const k = i * 3, x = q[k], y = q[k + 1], z = q[k + 2];
			let s = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
			s = (s ^ (s >>> 15)) & (cap - 1);
			for (;;) {
				const j = table[s], m = j * 3;
				if (j < 0) { table[s] = i; as[i] = i; break; }
				if (q[m] === x && q[m + 1] === y && q[m + 2] === z) { as[i] = j; N[m] += N[k]; N[m + 1] += N[k + 1]; N[m + 2] += N[k + 2]; break; }
				s = (s + 1) & (cap - 1);
			}
		}
		v0 += nv;
	}
	for (let i = 0; i < NV; i++) {
		const k = as[i] * 3, x = N[k], y = N[k + 1], z = N[k + 2], l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
		let u = x / l, w = y / l;
		if (z < 0) { const pu = u; u = (1 - Math.abs(w)) * (pu < 0 ? -1 : 1); w = (1 - Math.abs(pu)) * (w < 0 ? -1 : 1); }
		out[i * 2] = Math.round(u * 127); out[i * 2 + 1] = Math.round(w * 127);
	}
	return out;
}

/**
 * A body file's streams as whole values: the points' positions (16 bits, signed), normals (two signed bytes), fibre (s, t:
 * 16 bits), tendon, openness and sky (a byte each, null where the file has none), and the triangles in the file's order.
 * @typedef {{ qp: Int16Array, qn: Int8Array, qf: Uint16Array, qw: Uint8Array, qo: Uint8Array | null, qa: Uint8Array | null, tri: Uint32Array }} Streams
 */

/** A v2 file's. @param {Uint8Array} b @param {any} meta @param {number} base @returns {Generator<void, Streams>} */
function* pb3dUnpack(b, meta, base) {
	/** @param {string} n */
	const raw = (n) => { const [o, l] = meta.streams[n]; return b.subarray(base + o, base + o + l); };
	const NV = meta.verts, parts = meta.parts.map((/** @type {any[]} */ p) => [p[4], p[5]]), q = meta.q, val = new Uint16Array(NV);
	const tri = meshoptIndices(raw('tri'), meta.tris * 3);
	yield;
	const { a: pa, c: pc, o: po } = pb3dOrder(tri, parts);
	yield;
	/** One channel's whole values (into val) from the k-th of its stream's byte planes: what each point's prediction missed
	 * by, zigzag, added to the prediction. @param {Uint8Array} s @param {number} k @param {boolean} wide 16 bits: a low and a high plane */
	const channel = (s, k, wide) => {
		const lo = (wide ? 2 * k : k) * NV, hi = lo + NV, m = wide ? 0xffff : 0xff;
		for (let v = 0; v < NV; v++) {
			const z = wide ? s[lo + v] | (s[hi + v] << 8) : s[lo + v], a = pa[v], c = pc[v], o = po[v];
			const pr = o >= 0 ? val[a] + val[c] - val[o] : c >= 0 ? (val[a] + val[c]) >>> 1 : a >= 0 ? val[a] : 0;
			val[v] = (pr + ((z >>> 1) ^ -(z & 1))) & m;
		}
	};
	// Positions back to a whole 16 bits (each was rounded to the nearest of q.pos bits when packed).
	const qp = new Int16Array(NV * 3), up = 1 << (16 - q.pos), P = raw('pos');
	for (let k = 0; k < 3; k++) {
		channel(P, k, true);
		for (let v = 0, i = k; v < NV; v++, i += 3) { const x = ((val[v] << 16) >> 16) * up; qp[i] = x > 32767 ? 32767 : x < -32767 ? -32767 : x; }
	}
	yield;
	const qn = pb3dNormals(qp, tri, parts, meta.box.slice(3)), R = raw('nrm'), step = q.nrm || 1;
	for (let k = 0; k < 2; k++) for (let v = 0, i = k; v < NV; v++, i += 2) { const z = R[k * NV + v], x = qn[i] + ((z >>> 1) ^ -(z & 1)) * step; qn[i] = x > 127 ? 127 : x < -127 ? -127 : x; }
	yield;
	/** A channel back to its whole width, if packed with fewer bits: its values' table. @param {number | undefined} bits @param {number} full */
	const widen = (bits, full) => { const n = bits && bits < full ? bits : full, m = 2 ** full - 1, k = m / (2 ** n - 1), t = new Uint16Array(2 ** n); for (let i = 0; i < t.length; i++) t[i] = Math.round(i * k); return t; };
	const qf = new Uint16Array(NV * 2), F = raw('fib');
	for (let k = 0; k < 2; k++) { channel(F, k, true); const w = widen(k ? q.t : q.s, 16); for (let v = 0, i = k; v < NV; v++, i += 2) qf[i] = w[val[v]]; }
	/** @param {string} n @param {number | undefined} bits */
	const byte = (n, bits) => { const o = new Uint8Array(NV), w = widen(bits, 8); channel(raw(n), 0, false); for (let v = 0; v < NV; v++) o[v] = w[val[v]]; return o; };
	const qw = byte('ten', q.ten), qo = meta.streams.opn ? byte('opn', q.opn) : null, qa = meta.streams.ao ? byte('ao', q.ao) : null;
	yield;
	return { qp, qn, qf, qw, qo, qa, tri };
}

/** A v1 file's: each part's values in steps from the point before, its triangles against the highest point seen so far
 * + 1. @param {Uint8Array} b @param {any} meta @param {number} base @returns {Streams} */
function pb3dSteps(b, meta, base) {
	/** @param {string} n @param {any} T */
	const stream = (n, T) => { const [o, l] = meta.streams[n]; return new T(b.buffer.slice(b.byteOffset + base + o, b.byteOffset + base + o + l)); };
	const dp = stream('pos', Uint16Array), dn = stream('nrm', Uint8Array), df = stream('fib', Uint16Array), dw = stream('ten', Uint8Array), di = stream('idx', Uint16Array);
	const dop = meta.streams.opn ? stream('opn', Uint8Array) : null, da = meta.streams.ao ? stream('ao', Uint8Array) : null;
	const NV = meta.verts, qp = new Int16Array(NV * 3), qn = new Int8Array(NV * 2), qf = new Uint16Array(NV * 2), qw = new Uint8Array(NV);
	const qo = dop ? new Uint8Array(NV) : null, qa = da ? new Uint8Array(NV) : null, tri = new Uint32Array(meta.tris * 3);
	let v = 0, k = 0;
	for (const p of meta.parts) {
		const nv = p[4], nt = p[5];
		let x = 0, y = 0, z = 0, ox = 0, oy = 0, s = 0, t = 0, w = 0, op = 0, ao = 0;
		for (let j = v; j < v + nv; j++) {
			qp[j * 3] = x = (x + dp[j * 3]) & 0xffff; qp[j * 3 + 1] = y = (y + dp[j * 3 + 1]) & 0xffff; qp[j * 3 + 2] = z = (z + dp[j * 3 + 2]) & 0xffff;
			qn[j * 2] = ox = (ox + dn[j * 2]) & 0xff; qn[j * 2 + 1] = oy = (oy + dn[j * 2 + 1]) & 0xff;
			qf[j * 2] = s = (s + df[j * 2]) & 0xffff; qf[j * 2 + 1] = t = (t + df[j * 2 + 1]) & 0xffff; qw[j] = w = (w + dw[j]) & 0xff;
			if (qo && dop) qo[j] = op = (op + dop[j]) & 0xff;
			if (qa && da) qa[j] = ao = (ao + da[j]) & 0xff;
		}
		let next = 0;
		for (let j = 0; j < nt * 3; j++, k++) { const c = next - di[k]; if (c === next) next++; tri[k] = v + c; }
		v += nv;
	}
	return { qp, qn, qf, qw, qo, qa, tri };
}

// ── The cores ──
// What stays dark where a pose opens a hole right through the body, instead of the page behind it: solid black, inside the
// body, and a part of its slot floor, so they move with the muscles round them. Drawn last and as far back as can be
// (body3d.js), so a core is seen through such a hole and nowhere else, whatever lies in front of it; no other pass, nor a
// finger, meets one. Metres, standing: each one's middle, then half its size each way; one to the left has its twin on the
// right. Before her shoulder blades' outer edges, where a raised arm parts the chest from the small muscles behind it; and
// inside the pelvis, which the light would come through from the side. (One in a knee or an ankle would show past the leg.)
/** @type {Record<string, number[][]>} */
const CORES = {
	f: [[0.104, 1.208, -0.035, 0.03, 0.026, 0.045], [0, 0.925, 0.025, 0.08, 0.055, 0.04]],
	m: [[0, 0.965, 0.025, 0.075, 0.055, 0.04]]
};
/** Their part's name; a core's rings from its top to its bottom, and the points round each. */
const CORE = 'Slot floor core', CORE_RINGS = 6, CORE_ROUND = 10;

/** A body's streams with its cores after them, as one more part. @param {any} meta @param {Streams} s @returns {Streams} */
function withCores(meta, s) {
	const cores = (CORES[meta.sex] || []).flatMap((c) => (c[0] ? [c, [-c[0], ...c.slice(1)]] : [c]));
	if (!cores.length) return s;
	const n = (CORE_RINGS + 1) * CORE_ROUND, nv = cores.length * n, nt = cores.length * CORE_RINGS * CORE_ROUND * 2, NV = meta.verts, box = meta.box;
	// (The new points' openness, light and fibres are 0: black, as the floor deep in a gap.)
	const grow = (/** @type {any} */ a, /** @type {number} */ len) => { const o = new a.constructor(len); o.set(a); return o; };
	const qp = grow(s.qp, (NV + nv) * 3), qn = grow(s.qn, (NV + nv) * 2), tri = grow(s.tri, (meta.tris + nt) * 3);
	let v = NV, k = meta.tris * 3;
	for (const c of cores) {
		for (let i = 0; i <= CORE_RINGS; i++) for (let j = 0; j < CORE_ROUND; j++, v++) {
			const a = (i / CORE_RINGS) * Math.PI, b = (j / CORE_ROUND) * 2 * Math.PI, u = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
			for (let e = 0; e < 3; e++) qp[v * 3 + e] = Math.round(((c[e] + u[e] * c[e + 3] - box[e]) / box[e + 3]) * 32767);
			const d = [u[0] / c[3], u[1] / c[4], u[2] / c[5]], l = Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]), x = d[0] / l, y = d[1] / l;
			qn[v * 2] = Math.round((d[2] < 0 ? (1 - Math.abs(y)) * (x < 0 ? -1 : 1) : x) * 127); qn[v * 2 + 1] = Math.round((d[2] < 0 ? (1 - Math.abs(x)) * (y < 0 ? -1 : 1) : y) * 127);
			if (i === CORE_RINGS) continue;
			const w = v - j + ((j + 1) % CORE_ROUND);
			tri[k++] = v; tri[k++] = w; tri[k++] = v + CORE_ROUND; tri[k++] = w; tri[k++] = w + CORE_ROUND; tri[k++] = v + CORE_ROUND;
		}
	}
	meta.parts.push([CORE, -1, 'c', 'n', nv, nt]);
	meta.verts += nv; meta.tris += nt;
	return { qp, qn, tri, qf: grow(s.qf, meta.verts * 2), qw: grow(s.qw, meta.verts), qo: s.qo && grow(s.qo, meta.verts), qa: s.qa && grow(s.qa, meta.verts) };
}

/** A body file, unzipped → arrays ready for the GPU, and of a light body its surface for finding what lies under a point
 * (hitData; the detailed one is only ever drawn), a step at a time (each a few hundredths of a second on a phone at the
 * most). @param {Uint8Array} b @param {boolean} [light] @returns {Generator<void, any>} */
export function* unpackSteps(b, light = true) {
	const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), ver = dv.getUint32(4, true);
	if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'PB3D' || (ver !== 1 && ver !== 2)) throw new Error('body3d: not a body file');
	const hl = dv.getUint32(8, true), meta = JSON.parse(new TextDecoder().decode(b.subarray(12, 12 + hl))), base = 12 + hl;
	// Every point's whole values, and the triangles in the file's order. How open each point is (0 at a border, 1
	// mid-belly) and how much sky the rest of the body leaves it, if the file has them.
	const { qp, qn, qf, qw, qo, qa, tri } = withCores(meta, ver === 2 ? yield* pb3dUnpack(b, meta, base) : pb3dSteps(b, meta, base));
	const NV = meta.verts, pos = new Int16Array(NV * 4), nrm = new Int8Array(NV * 4), fib = new Uint16Array(NV * 2), ext = new Int8Array(NV * 4);
	const parts = meta.parts.map((/** @type {any[]} */ p, /** @type {number} */ i) => ({ i, name: p[0], key: p[1], side: p[2], kind: KINDS.indexOf(p[3]), nv: p[4], nt: p[5], v0: 0, i0: 0, mat: 0 }));
	// The sculpt's material for a part, where its kind alone doesn't say: 1 skin (the head, hands and feet: matte
	// graphite, no lines), 2 pale (the breastbone, as a tendon is), 3 a breast (skin, laid over the chest and faded into it).
	for (const p of parts) p.mat = /^Breast/.test(p.name) ? 3 : p.name === 'Sternum' ? 2 : /^Slot floor/.test(p.name) ? 4 : p.kind === 3 || p.kind === 4 ? 1 : 0;
	// Last, in this order: a breast (never drawn: her chest is the pec) and the cores (drawn by themselves), then the
	// contours (kind 'c'); so every pass stops short of them, and the sculpt lays the contours over the body.
	const rank = (/** @type {any} */ p) => (p.kind === 5 ? 2 : p.mat === 3 || p.name === CORE ? 1 : 0);
	const order = [...parts].sort((a, b) => rank(a) - rank(b));
	const idx = new Uint32Array(meta.tris * 3);
	let v = 0, k = 0;
	for (const p of parts) {
		p.v0 = v;
		for (let j = v, e = v + p.nv; j < e; j++) {
			const a = j * 4, c = j * 3, d = j * 2;
			pos[a] = qp[c]; pos[a + 1] = qp[c + 1]; pos[a + 2] = qp[c + 2]; pos[a + 3] = Math.round((qf[d] / 65535) * 65534 - 32767);
			nrm[a] = qn[d]; nrm[a + 1] = qn[d + 1]; nrm[a + 2] = Math.round((qw[j] / 255) * 127); nrm[a + 3] = qo ? Math.round((qo[j] / 255) * 127) : 127;
			fib[d] = qf[d + 1]; fib[d + 1] = p.i;
			ext[a + 3] = qa ? Math.round((qa[j] / 255) * 127) : 127;
		}
		v += p.nv;
	}
	const at = new Uint32Array(parts.length);
	for (let j = 0, o = 0; j < parts.length; j++) { at[j] = o; o += parts[j].nt * 3; }
	for (const p of order) {
		p.i0 = k;
		idx.set(tri.subarray(at[p.i], at[p.i] + p.nt * 3), k);
		k += p.nt * 3;
	}
	yield;
	smoothTendon(nrm, idx);
	yield;
	fibreAcross(meta.box, pos, fib, idx, ext);
	yield;
	standOff(meta.box, pos, nrm, parts);
	const head = parts.find((/** @type {any} */ p) => p.kind === 3);
	let hy = [0, 0];
	if (head) {
		let lo = Infinity, hi = -Infinity;
		for (let j = head.v0; j < head.v0 + head.nv; j++) { const y = meta.box[1] + (pos[j * 4 + 1] / 32767) * meta.box[4]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
		hy = [lo, hi];
	}
	const upTo = (/** @type {number} */ r) => order.filter((p) => rank(p) <= r).reduce((a, p) => a + p.nt * 3, 0);
	// Each foot's footprint on the floor, from above: its middle (x, z) and half its size each way.
	const feet = parts.filter((/** @type {any} */ p) => p.name === 'Foot').slice(0, 2).map((/** @type {any} */ p) => {
		let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
		for (let j = p.v0; j < p.v0 + p.nv; j++) {
			const x = meta.box[0] + (pos[j * 4] / 32767) * meta.box[3], z = meta.box[2] + (pos[j * 4 + 2] / 32767) * meta.box[5];
			x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
		}
		return [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2];
	});
	const core = parts.find((/** @type {any} */ p) => p.name === CORE);
	const body = { meta, parts, pos, nrm, fib, ext, idx, mainEnd: upTo(0), partEnd: upTo(1), cores: core ? [core.i0, core.nt * 3] : null, headY: hy, hasAO: !!qa, feet, boxes: boxesOf(meta.box, pos, parts), hit: null, patches: /** @type {any} */ (null) };
	yield;
	if (light) hitData(body); else body.patches = patchesOf(body);
	return body;
}

// ── The detailed body's patches ── the triangles of the list as they lie in it, cut into stretches a few centimetres across (ended where the list
// jumps elsewhere), so a frame can leave out what it has no use for a patch at a time (seen.js).
/** The most triangles in one; the fewest it is ended at where the next would make it wider than the third (metres). */
const PATCH = [256, 64, 0.08];
/**
 * A body's patches in the list's order, each within one part: where each ends in the index list, the middle of its box at rest (metres, as the
 * shaders place a point) and a sum of where they end, for a table made for them to know them by. Plain sums of whole numbers, so every browser
 * cuts them alike. @param {any} body @returns {{ ends: Uint32Array, mid: Float32Array, sum: number }}
 */
export function patchesOf(body) {
	const { pos, idx, parts, mainEnd, meta: { box } } = body, [most, least, wide] = PATCH, kx = box[3] / 32767, ky = box[4] / 32767, kz = box[5] / 32767, WW = wide * wide;
	/** @type {number[]} */ const ends = [];
	/** @type {number[]} */ const mid = [];
	let sum = 0;
	for (const p of [...parts].sort((a, b) => a.i0 - b.i0)) {
		if (!p.nt || p.i0 >= mainEnd) continue;
		let n = 0, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0;
		const end = (/** @type {number} */ k) => { ends.push(k); mid.push(box[0] + ((ax + bx) / 2) * kx, box[1] + ((ay + by) / 2) * ky, box[2] + ((az + bz) / 2) * kz); sum = (Math.imul(sum, 31) + k) >>> 0; };
		for (let k = p.i0, e = k + p.nt * 3; k < e; k += 3) {
			const i = idx[k] * 4, j = idx[k + 1] * 4, l = idx[k + 2] * 4, x0 = Math.min(pos[i], pos[j], pos[l]), x1 = Math.max(pos[i], pos[j], pos[l]), y0 = Math.min(pos[i + 1], pos[j + 1], pos[l + 1]), y1 = Math.max(pos[i + 1], pos[j + 1], pos[l + 1]), z0 = Math.min(pos[i + 2], pos[j + 2], pos[l + 2]), z1 = Math.max(pos[i + 2], pos[j + 2], pos[l + 2]);
			if (n) {
				const cx = Math.min(ax, x0), cy = Math.min(ay, y0), cz = Math.min(az, z0), dx = Math.max(bx, x1), dy = Math.max(by, y1), dz = Math.max(bz, z1), ux = (dx - cx) * kx, uy = (dy - cy) * ky, uz = (dz - cz) * kz;
				if (n < most && (n < least || ux * ux + uy * uy + uz * uz <= WW)) { ax = cx; ay = cy; az = cz; bx = dx; by = dy; bz = dz; n++; continue; }
				end(k);
			}
			ax = x0; ay = y0; az = z0; bx = x1; by = y1; bz = z1; n = 1;
		}
		end(p.i0 + p.nt * 3);
	}
	return { ends: Uint32Array.from(ends), mid: Float32Array.from(mid), sum };
}

/** A body file, unzipped, unpacked in one go. @param {Uint8Array} b @param {boolean} [light] @returns {any} */
export function decodeBody(b, light = true) {
	const g = unpackSteps(b, light);
	for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** The arrays a body holds (handed over whole, not copied, from the worker to the page). @param {any} body @returns {ArrayBuffer[]} */
export const heldBy = (body) => [body.pos, body.nrm, body.fib, body.ext, body.idx, ...(body.patches ? [body.patches.ends, body.patches.mid] : []), ...(body.hit ? [body.hit.P, body.hit.S] : [])].map((a) => a.buffer);

/** Each part's box, its lowest and highest corner, in the body's own space from its pivot (metres: x as the file has it, y
 * and z from the body's middle). @param {number[]} box @param {Int16Array} pos @param {any[]} parts @returns {number[][][]} */
const boxesOf = (box, pos, parts) => parts.map((p) => {
	let ax = 32767, ay = 32767, az = 32767, bx = -32767, by = -32767, bz = -32767;
	for (let j = p.v0 * 4, e = j + p.nv * 4; j < e; j += 4) {
		const x = pos[j], y = pos[j + 1], z = pos[j + 2];
		if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y; if (z < az) az = z; if (z > bz) bz = z;
	}
	const kx = box[3] / 32767, ky = box[4] / 32767, kz = box[5] / 32767;
	return [[box[0] + ax * kx, ay * ky, az * kz], [box[0] + bx * kx, by * ky, bz * kz]];
});

/**
 * The tendon weight (nrm's third byte) eased toward its neighbours' twice, half and half: a lone pale point fades out and
 * a ragged edge between tendon and belly comes out smooth, while a tendon a few points across keeps its whole width.
 * @param {Int8Array} nrm @param {Uint32Array} idx
 */
function smoothTendon(nrm, idx) {
	const NV = nrm.length / 4, w = new Float32Array(NV), sum = new Float32Array(NV), n = new Float32Array(NV);
	for (let j = 0; j < NV; j++) w[j] = nrm[j * 4 + 2];
	for (let k = 0; k < idx.length; k++) n[idx[k]] += 2;
	for (let pass = 0; pass < 2; pass++) {
		sum.fill(0);
		for (let k = 0; k < idx.length; k += 3) {
			const a = idx[k], b = idx[k + 1], c = idx[k + 2], x = w[a], y = w[b], z = w[c];
			sum[a] += y + z; sum[b] += x + z; sum[c] += x + y;
		}
		for (let j = 0; j < NV; j++) if (n[j]) w[j] = 0.5 * w[j] + (0.5 * sum[j]) / n[j];
	}
	for (let j = 0; j < NV; j++) nrm[j * 4 + 2] = Math.round(w[j]);
}

/**
 * How far each point of a part laid over the body (a breast, a contour) stands off the rest of it, into its openness
 * byte (full at 3 cm): the sculpt fades it in from where it meets the chest. Only the body's points near it are looked at,
 * in a grid of 3 cm cells.
 * @param {number[]} box @param {Int16Array} pos @param {Int8Array} nrm @param {any[]} parts
 */
function standOff(box, pos, nrm, parts) {
	const over = parts.filter((p) => p.mat === 3 || p.kind === 5);
	if (!over.length) return;
	const D = 0.03, sc = [box[3] / 32767, box[4] / 32767, box[5] / 32767], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
	const at = (/** @type {number} */ j, /** @type {number} */ a) => pos[j * 4 + a] * sc[a];
	for (const p of over) for (let j = p.v0; j < p.v0 + p.nv; j++) for (let a = 0; a < 3; a++) { const x = at(j, a); if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
	const cell = (/** @type {number} */ x, /** @type {number} */ a) => Math.floor((x - lo[a] + D) / D);
	/** @type {Map<number, number[]>} */ const grid = new Map();
	for (const p of parts) {
		if (p.mat === 3 || p.kind === 5) continue;
		for (let j = p.v0; j < p.v0 + p.nv; j++) {
			const x = at(j, 0), y = at(j, 1), z = at(j, 2);
			if (x < lo[0] - D || x > hi[0] + D || y < lo[1] - D || y > hi[1] + D || z < lo[2] - D || z > hi[2] + D) continue;
			const key = (cell(x, 0) * 256 + cell(y, 1)) * 256 + cell(z, 2);
			let c = grid.get(key);
			if (!c) grid.set(key, (c = []));
			c.push(x, y, z);
		}
	}
	for (const p of over) {
		for (let j = p.v0; j < p.v0 + p.nv; j++) {
			const x = at(j, 0), y = at(j, 1), z = at(j, 2), cx = cell(x, 0), cy = cell(y, 1), cz = cell(z, 2);
			let best = D * D;
			for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (let m = -1; m <= 1; m++) {
				const c = grid.get(((cx + i) * 256 + cy + k) * 256 + cz + m);
				if (c) for (let q = 0; q < c.length; q += 3) { const dx = c[q] - x, dy = c[q + 1] - y, dz = c[q + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < best) best = d; }
			}
			nrm[j * 4 + 3] = Math.round((Math.sqrt(best) / D) * 127);
		}
	}
}

/**
 * Each point's direction across its fibres (the way the fibre lanes, t, grow), from the triangles round it, into ext's
 * first three bytes: the sculpt draws the fibres' relief and the satin highlight from it. 0 where there are no fibres.
 * @param {number[]} box @param {Int16Array} pos @param {Uint16Array} fib @param {Uint32Array} idx @param {Int8Array} ext
 */
function fibreAcross(box, pos, fib, idx, ext) {
	const NV = pos.length / 4, acc = new Float32Array(NV * 3), sx = box[3] / 32767, sy = box[4] / 32767, sz = box[5] / 32767;
	for (let k = 0; k < idx.length; k += 3) {
		const ia = idx[k], ib = idx[k + 1], ic = idx[k + 2], d1 = (fib[ib * 2] - fib[ia * 2]) / 256, d2 = (fib[ic * 2] - fib[ia * 2]) / 256;
		if (!d1 && !d2) continue;
		const a = ia * 4, b = ib * 4, c = ic * 4, ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
		const e1x = (pos[b] - ax) * sx, e1y = (pos[b + 1] - ay) * sy, e1z = (pos[b + 2] - az) * sz;
		const e2x = (pos[c] - ax) * sx, e2y = (pos[c + 1] - ay) * sy, e2z = (pos[c + 2] - az) * sz;
		const g11 = e1x * e1x + e1y * e1y + e1z * e1z, g12 = e1x * e2x + e1y * e2y + e1z * e2z, g22 = e2x * e2x + e2y * e2y + e2z * e2z, det = g11 * g22 - g12 * g12;
		if (det <= 1e-18) continue;
		// The gradient of t in the triangle's plane: g · e1 = d1, g · e2 = d2.
		const al = (d1 * g22 - d2 * g12) / det, be = (d2 * g11 - d1 * g12) / det;
		const gx = al * e1x + be * e2x, gy = al * e1y + be * e2y, gz = al * e1z + be * e2z, gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
		if (!gl) continue;
		// Its direction, by the triangle's area (a seam's steep triangle counts no more than its size).
		const m = (0.5 * Math.sqrt(det)) / gl, mx = gx * m, my = gy * m, mz = gz * m, A = ia * 3, B = ib * 3, C = ic * 3;
		acc[A] += mx; acc[A + 1] += my; acc[A + 2] += mz; acc[B] += mx; acc[B + 1] += my; acc[B + 2] += mz; acc[C] += mx; acc[C + 1] += my; acc[C + 2] += mz;
	}
	for (let j = 0; j < NV; j++) {
		const x = acc[j * 3], y = acc[j * 3 + 1], z = acc[j * 3 + 2], l = Math.sqrt(x * x + y * y + z * z);
		if (l > 0) { ext[j * 4] = Math.round((x / l) * 127); ext[j * 4 + 1] = Math.round((y / l) * 127); ext[j * 4 + 2] = Math.round((z / l) * 127); }
	}
}

/**
 * The body's surface for finding what lies under a point: every point (not its contours') in the body's own space from
 * its pivot, each part's box, and a few thousand points spread over it (S, and the muscle each is of, K) for keeping it in view and for
 * what stands in front of what. Worked out once a body.
 * @param {any} body
 */
export function hitData(body) {
	if (body.hit) return body.hit;
	const b = body.meta.box, pos = body.pos, NV = pos.length / 4, P = new Float32Array(NV * 3), kx = b[3] / 32767, ky = b[4] / 32767, kz = b[5] / 32767;
	for (let j = 0, i = 0, a = 0; j < NV; j++, i += 3, a += 4) { P[i] = b[0] + pos[a] * kx; P[i + 1] = pos[a + 1] * ky; P[i + 2] = pos[a + 2] * kz; }
	const step = Math.max(1, Math.ceil(NV / 3000)), S = [], K = [];
	for (const p of body.parts) if (p.kind !== 5 && p.name !== CORE) for (let j = p.v0; j < p.v0 + p.nv; j += step) { S.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]); K.push(p.key); }
	body.hit = { P, boxes: body.boxes, S: new Float32Array(S), K: new Int8Array(K) };
	return body.hit;
}
/**
 * The nearest point of the body (not its contours) along a ray from o in direction d (both in the body's space from its
 * pivot), and its part; or null. far: no further along it than that (in lengths of d).
 * @param {any} body @param {number[]} o @param {number[]} d @param {number} [far] @returns {null | { at: number[], part: any }}
 */
export function castRay(body, o, d, far = Infinity) {
	const { P, boxes } = hitData(body), idx = body.idx;
	let best = far, hit = null;
	for (const p of body.parts) {
		if (p.kind === 5) continue;
		// The part's box first: most parts are nowhere near the ray.
		const [lo, hi] = boxes[p.i];
		let t0 = 0, t1 = best;
		for (let a = 0; a < 3 && t0 <= t1; a++) {
			if (Math.abs(d[a]) < 1e-12) { if (o[a] < lo[a] || o[a] > hi[a]) t0 = Infinity; continue; }
			const ta = (lo[a] - o[a]) / d[a], tb = (hi[a] - o[a]) / d[a];
			t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
		}
		if (t0 > t1) continue;
		for (let k = p.i0, e = p.i0 + p.nt * 3; k < e; k += 3) {
			const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
			const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
			const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
			if (Math.abs(det) < 1e-14) continue;
			const inv = 1 / det, tx = o[0] - P[a], ty = o[1] - P[a + 1], tz = o[2] - P[a + 2], u = (tx * px + ty * py + tz * pz) * inv;
			if (u < 0 || u > 1) continue;
			const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
			if (w < 0 || u + w > 1) continue;
			const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
			if (t > 1e-4 && t < best) { best = t; hit = p; }
		}
	}
	return hit ? { at: [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best], part: hit } : null;
}
