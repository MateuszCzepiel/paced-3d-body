// rig.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ The 3D body's skeleton, skin weights and poses ═══
//
// A skeleton of 28 bones per body (pelvis, lumbar, thoracic, chest, neck, head; per side the clavicle, the scapula,
// the upper arm, the forearm, the forearm's turn, the hand and its fingers (two); the thigh, the shin and the foot), its joint centres taken
// from Z-Anatomy's bones (the humeral and femoral heads by sphere fits, the elbow and knee axes through the epicondyles,
// the ankle under the malleoli, the spine at its discs: SKELETONS).
//
// The weights are worked out from a body file's own parts and positions and the skeleton, at load (rigWeights), so they
// fit any build of the meshes: each part has a rule (RULES) naming the bones it may move with, and blends between them
// smoothly across each joint (by planes through the joint centres, or by the distance to where a muscle inserts or to
// the shoulder girdle); the slot floor (the filler between muscles) takes the weights of
// the muscles round it. At most four bones a point, normally two.
//
// Poses (RIG_POSES) are joint rotations from the rest pose (the anatomical position the asset stands in): the spine
// bent and turned, the hands placed by a two-bone solve (wrist targets, the elbow towards a pole), the girdle taking a
// third of the arm's elevation (the scapula's upward turn) and a little of the clavicle's, the feet kept planted by the
// same solve for the legs. rigPose(name) → local rotations; rigWorld → each bone's rigid transform; rigDq → the dual
// quaternions the shaders skin with. Deterministic: the same name gives the same numbers.
//
// posesOf (at the end) is a view's side of it: what body3d.js asks for at its hooks, each marked "Pose:" there. Only the showcase ever
// stands a body in one.

import { hitData, unzip } from './decode.js';

/** The bones, parents before children: [name, parent, pivot joint]. */
/** @type {[string, number, string][]} */
export const RIG_BONES = [
	['pelvis', -1, 'hipMid'], ['lumbar', 0, 'L5S1'], ['thoracic', 1, 'T12L1'], ['chest', 2, 'T6T7'], ['neck', 3, 'C7T1'], ['head', 4, 'C0C1'],
	['clavL', 3, 'SCL'], ['scapL', 6, 'ACL'], ['armL', 7, 'GHL'], ['foreL', 8, 'ELL'], ['twistL', 9, 'radHeadL'], ['handL', 10, 'WRL'],
	['clavR', 3, 'SCR'], ['scapR', 12, 'ACR'], ['armR', 13, 'GHR'], ['foreR', 14, 'ELR'], ['twistR', 15, 'radHeadR'], ['handR', 16, 'WRR'],
	['thighL', 0, 'HIPL'], ['shinL', 18, 'KNL'], ['footL', 19, 'ANL'], ['thighR', 0, 'HIPR'], ['shinR', 21, 'KNR'], ['footR', 22, 'ANR'],
	// The fist's: the four fingers bent at their knuckles, and again at their middle joints.
	['fingersL', 11, 'MCPL'], ['tipsL', 24, 'PIPL'], ['fingersR', 17, 'MCPR'], ['tipsR', 26, 'PIPR'],
];
export const RIG_N = RIG_BONES.length;
const B = Object.fromEntries(RIG_BONES.map((b, i) => [b[0], i]));
/** The right side's bone for a left one (the arm's chain is 6 on, the leg's 3, the fingers' 2). */
const mirrorBone = (/** @type {any} */ i) => (i >= 6 && i <= 11 ? i + 6 : i >= 18 && i <= 20 ? i + 3 : i === 24 || i === 25 ? i + 2 : i);

// Joint centres (metres; x the body's left, y up, z forwards), from Z-Anatomy's bones (CC BY-SA 4.0). The woman's are
// the man's carried onto her body by the warp between the two (a local fit of their parts' centres round each joint).
// The fist's joints are measured on each body file's own hand (rigSkeleton). ball: where a lifted
// heel turns, metres on from the ankle in the man's measure (carried by the leg, as the poses' leg offsets are), found on each
// body file so that its toes neither sink into the floor nor stand off it.
/** @type {Record<string, { joints: Record<string, number[]>, [k: string]: any }>} */
export const SKELETONS = {
	m: { joints: {
		L5S1: [0, 0.9726, -0.0199], T12L1: [0, 1.1294, -0.0084], T6T7: [0, 1.3092, -0.0436], C7T1: [0, 1.4462, -0.0263], C0C1: [0, 1.5505, -0.0185], headTop: [0, 1.6952, -0.0244],
		SCL: [0.0167, 1.4011, 0.0347], CLmidL: [0.0848, 1.4098, 0.0086], ACL: [0.1496, 1.4172, -0.0357], GHL: [0.1681, 1.3819, -0.0267], ELL: [0.2174, 1.1013, -0.0353],
		radHeadL: [0.2381, 1.0879, -0.029], ulnHeadL: [0.2461, 0.8617, 0.0131], WRL: [0.2586, 0.8522, 0.0185],
		HIPL: [0.0841, 0.8596, -0.0052], KNL: [0.0733, 0.4481, -0.0427], ANL: [0.076, 0.0703, -0.0496],
	}, axes: { elbowL: [0.9892, 0.088, -0.1173], pronL: [0.0345, -0.9825, 0.1829], kneeL: [0.9957, -0.082, 0.0421], ankleL: [0.9318, -0.113, -0.3448] }, ball: 0.175,
	scap: { L: { inf: [0.0935, 1.2543, -0.1011], sup: [0.0801, 1.4094, -0.0794], acr: [0.1733, 1.4137, -0.0444], cor: [0.1355, 1.3911, 0.0013], glen: [0.1474, 1.3827, -0.0404], root: [0.064, 1.3688, -0.1018] } } },
	f: { joints: {
		L5S1: [0, 0.9124, -0.0176], T12L1: [0, 1.0598, -0.0073], T6T7: [0, 1.2168, -0.0385], C7T1: [0, 1.3377, -0.0237], C0C1: [0, 1.4333, -0.0169], headTop: [0, 1.5666, -0.0218],
		SCL: [0.0137, 1.2991, 0.0299], CLmidL: [0.07, 1.3064, 0.0066], ACL: [0.1241, 1.3121, -0.0322], GHL: [0.1397, 1.2802, -0.0244], ELL: [0.1876, 1.0224, -0.0325],
		radHeadL: [0.2059, 1.0098, -0.0273], ulnHeadL: [0.2255, 0.8057, 0.0114], WRL: [0.2368, 0.7973, 0.0164],
		HIPL: [0.082, 0.8061, -0.0043], KNL: [0.0693, 0.4198, -0.0375], ANL: [0.0701, 0.0625, -0.0457],
	}, axes: { elbowL: [0.9905, 0.0443, -0.1298], pronL: [0.0692, -0.9826, 0.1722], kneeL: [0.9951, -0.0903, 0.0394], ankleL: [0.9307, -0.1375, -0.339] }, ball: 0.165,
	scap: { L: { inf: [0.0786, 1.1661, -0.0884], sup: [0.0663, 1.3041, -0.07], acr: [0.1441, 1.3088, -0.0398], cor: [0.1123, 1.2894, 0], glen: [0.1223, 1.2808, -0.0362], root: [0.053, 1.2678, -0.0893] } } },
};

// ── Small vector and quaternion helpers (quaternions [x, y, z, w]) ──
const add = (/** @type {any} */ a, /** @type {any} */ b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (/** @type {any} */ a, /** @type {any} */ b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (/** @type {any} */ a, /** @type {any} */ k) => [a[0] * k, a[1] * k, a[2] * k], dot = (/** @type {any} */ a, /** @type {any} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (/** @type {any} */ a, /** @type {any} */ b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (/** @type {any} */ a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = (/** @type {any} */ a, /** @type {any} */ b) => scl(add(a, b), 0.5);
const mirV = (/** @type {any} */ v) => [-v[0], v[1], v[2]];
const D2R = Math.PI / 180;
/** @param {number[]} ax @param {number} deg */
export function qAxis(ax, deg) { const a = nrm(ax), h = (deg * D2R) / 2, s = Math.sin(h); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(h)]; }
export function qMul(/** @type {any} */ a, /** @type {any} */ b) {
	return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
const qInv = (/** @type {any} */ q) => [-q[0], -q[1], -q[2], q[3]];
export function qRot(/** @type {any} */ q, /** @type {any} */ v) { const u = [q[0], q[1], q[2]], t = scl(crs(u, v), 2); return add(add(v, scl(t, q[3])), crs(u, t)); }
const qMir = (/** @type {any} */ q) => [q[0], -q[1], -q[2], q[3]];
/** The shortest turn taking direction a to direction b. */
function qFromTo(/** @type {any} */ a, /** @type {any} */ b) {
	const u = nrm(a), v = nrm(b), c = dot(u, v);
	if (c < -0.999999) { const o = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const ax = nrm(crs(u, o)); return [ax[0], ax[1], ax[2], 0]; }
	const x = crs(u, v), q = [x[0], x[1], x[2], 1 + c], l = Math.hypot(...q);
	return q.map((e) => e / l);
}
export function qSlerp(/** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ t) {
	let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], bb = b;
	if (c < 0) { c = -c; bb = b.map((/** @type {any} */ e) => -e); }
	if (c > 0.9995) { const q = a.map((/** @type {any} */ e, /** @type {any} */ i) => e + (bb[i] - e) * t), l = Math.hypot(...q); return q.map((/** @type {any} */ e) => e / l); }
	const th = Math.acos(c), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
	return a.map((/** @type {any} */ e, /** @type {any} */ i) => e * wa + bb[i] * wb);
}
/** A turn's angle, degrees. */
export const qAngle = (/** @type {any} */ q) => (2 * Math.acos(Math.min(1, Math.abs(q[3]))) * 180) / Math.PI;
const smooth = (/** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ── The skeleton a body file uses: its joints, the bones' pivots and the frames the poses turn in ──
/** @param {any} body a decoded body (body3d.js decodeBody) @param {string} [sex] */
export function rigSkeleton(body, sex) {
	const S = SKELETONS[/** @type {'m'|'f'} */ (sex || body.meta.sex)] || SKELETONS.m;
	const J = { ...S.joints }, ax = { ...S.axes };
	// The right side mirrors the left (the atlas is symmetric).
	for (const [k, v] of Object.entries(S.joints)) if (k.endsWith('L') && !(k.slice(0, -1) + 'R' in J)) J[k.slice(0, -1) + 'R'] = mirV(v);
	J.hipMid = mid(J.HIPL, J.HIPR);
	const sc = S.scap.L;
	// The hand's direction: from the wrist to the middle of the body file's own hand.
	const hand = body.parts.find((/** @type {any} */ p) => p.name === 'Hand' && p.side === 'l');
	const P = body.pos, bx = body.meta.box;
	let hc = [J.WRL[0], J.WRL[1] - 0.08, J.WRL[2]];
	if (hand) { let x = 0, y = 0, z = 0; for (let j = hand.v0; j < hand.v0 + hand.nv; j++) { x += P[j * 4]; y += P[j * 4 + 1]; z += P[j * 4 + 2]; } const n = hand.nv; hc = [bx[0] + (x / n / 32767) * bx[3], bx[1] + (y / n / 32767) * bx[4], bx[2] + (z / n / 32767) * bx[5]]; }
	const uH = nrm(sub(J.ELL, J.GHL)), uF = nrm(sub(J.WRL, J.ELL)), uHand = nrm(sub(hc, J.WRL)), uT = nrm(sub(J.KNL, J.HIPL)), uS = nrm(sub(J.ANL, J.KNL));
	const eAx = ax.elbowL, pAx = ax.pronL, wAx = nrm(sub(eAx, scl(pAx, dot(eAx, pAx)))), pN = nrm(crs(pAx, wAx));
	// The scapula's plane: its normal forwards (the axis it turns upwards round).
	let sN = nrm(crs(sub(sc.inf, sc.sup), sub(sc.glen, sc.sup))); if (sN[2] < 0) sN = scl(sN, -1);
	const fist = hand ? fistFrame(body, hand, J.WRL, uHand, pN) : fistGuess(J.WRL, uHand, pN);
	J.MCPL = fist.mcp; J.PIPL = fist.pip; J.MCPR = mirV(fist.mcp); J.PIPR = mirV(fist.pip);
	const pivots = RIG_BONES.map((b) => J[b[2]]);
	return {
		J, pivots, uH, uF, uHand, uT, uS, eAx, pAx, wAx, pN, kAx: ax.kneeL, aAx: ax.ankleL, sN, sc,
		lenArm: Math.hypot(...sub(J.ELL, J.GHL)), lenFore: Math.hypot(...sub(J.WRL, J.ELL)), lenThigh: Math.hypot(...sub(J.KNL, J.HIPL)), lenShin: Math.hypot(...sub(J.ANL, J.KNL)),
		handC: hc, fist, ball: S.ball,
		// The upright axis the body turns round on the spot: the middle of the body file's box, as the view's is.
		mid: [bx[0], bx[2]],
	};
}

/**
 * The fist's frame on a body file's own hand (left): along the fingers (the hand's longest spread, away from the wrist), out
 * of the palm (its thinnest, as the rest pose's palm faces: forwards) and across; how far the fingers reach; the fingers'
 * band across (where the hand is beyond 70% of that reach: the four fingers, the thumb ending short of it) and the
 * thumb's side (where the hand spreads past that band nearer the wrist). The knuckles' line 58% of the way out and the
 * middle joints' 81%, each slanting so the index's is a little further on than the little finger's (as a hand's are),
 * through the hand's mid thickness there. @param {any} body @param {any} hand @param {number[]} WR @param {number[]} uHand @param {number[]} pN
 */
function fistFrame(body, hand, WR, uHand, pN) {
	const P = body.pos, bx = body.meta.box, n = hand.nv, pts = new Float64Array(n * 3), c = [0, 0, 0];
	for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) { const x = bx[a] + (P[(hand.v0 + k) * 4 + a] / 32767) * bx[3 + a]; pts[k * 3 + a] = x; c[a] += x / n; }
	const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
	for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += (pts[k * 3 + a] - c[a]) * (pts[k * 3 + b] - c[b]);
	const [e1, e3] = spreads(C);
	const u = dot(e1, uHand) < 0 ? scl(e1, -1) : e1;
	let nn = nrm(sub(e3, scl(u, dot(e3, u)))); if (dot(nn, pN) < 0) nn = scl(nn, -1);
	const a = crs(u, nn), pu = new Float64Array(n), pa = new Float64Array(n), pn = new Float64Array(n);
	let reach = 0;
	for (let k = 0; k < n; k++) { const d = [pts[k * 3] - WR[0], pts[k * 3 + 1] - WR[1], pts[k * 3 + 2] - WR[2]]; pu[k] = dot(d, u); pa[k] = dot(d, a); pn[k] = dot(d, nn); reach = Math.max(reach, pu[k]); }
	let lo = Infinity, hi = -Infinity, mlo = Infinity, mhi = -Infinity;
	for (let k = 0; k < n; k++) { if (pu[k] > 0.7 * reach) { lo = Math.min(lo, pa[k]); hi = Math.max(hi, pa[k]); } else if (pu[k] > 0.3 * reach) { mlo = Math.min(mlo, pa[k]); mhi = Math.max(mhi, pa[k]); } }
	const side = lo - mlo > mhi - hi ? -1 : 1, mid = (lo + hi) / 2, edge = side < 0 ? lo : hi, slant = 0.18;
	const thick = (/** @type {number} */ at) => { let s = 0, m = 0; for (let k = 0; k < n; k++) if (Math.abs(pu[k] - at) < 0.006 && pa[k] >= lo && pa[k] <= hi) { s += pn[k]; m++; } return m ? s / m : 0; };
	const uK = 0.58 * reach, uP = 0.81 * reach;
	const at = (/** @type {number} */ along) => add(add(WR, scl(u, along)), add(scl(a, mid), scl(nn, thick(along))));
	return { wr: WR, u, a, n: nn, reach, mid, edge, side, slant, uK, uP, mcp: at(uK), pip: at(uP), ax: nrm(add(a, scl(u, slant * side))) };
}
/** Without a hand in the file: the lines where an average hand's are. */
function fistGuess(/** @type {any} */ WR, /** @type {any} */ uHand, /** @type {any} */ pN) {
	const a = nrm(crs(uHand, pN)), reach = 0.18;
	return { wr: WR, u: uHand, a, n: pN, reach, mid: 0, edge: -0.04, side: -1, slant: 0, uK: 0.58 * reach, uP: 0.81 * reach, mcp: add(WR, scl(uHand, 0.58 * reach)), pip: add(WR, scl(uHand, 0.81 * reach)), ax: a };
}
/** A symmetric 3×3's largest and smallest spreads' directions (Jacobi). @param {number[][]} M */
function spreads(M) {
	const A = M.map((r) => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
	for (let sweep = 0; sweep < 30; sweep++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
		if (Math.abs(A[p][q]) < 1e-14) continue;
		const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), cs = 1 / Math.sqrt(t * t + 1), sn = t * cs;
		for (let k = 0; k < 3; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = cs * akp - sn * akq; A[k][q] = sn * akp + cs * akq; }
		for (let k = 0; k < 3; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = cs * apk - sn * aqk; A[q][k] = sn * apk + cs * aqk; }
		for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = cs * vkp - sn * vkq; V[k][q] = sn * vkp + cs * vkq; }
	}
	const ev = [0, 1, 2].sort((i, j) => A[j][j] - A[i][i]), col = (/** @type {number} */ i) => nrm([V[0][i], V[1][i], V[2][i]]);
	return [col(ev[0]), col(ev[2])];
}
/** Of a hand's weight at x (the left side's frame), the shares bent at the knuckles and, of those, at the middle joints. */
function fistShare(/** @type {any} */ F, /** @type {any} */ x) {
	const d = sub(x, F.wr), pu = dot(d, F.u), pa = dot(d, F.a), s = (pa - F.mid) * F.side;
	const band = 1 - smooth(-0.004, 0.004, (pa - F.edge) * F.side);
	return [band * smooth(-0.006, 0.012, pu - F.uK - F.slant * s), smooth(-0.005, 0.01, pu - F.uP - F.slant * s)];
}
/**
 * The hand's weights split onto the fingers' bones, points from to to (after the rest are final: the fist's lines are
 * finer than the weights' cells). @param {any} body @param {any} K @param {Uint8Array} bi @param {Uint8Array} bw
 */
export function rigFingers(body, K, bi, bw, from = 0, to = body.pos.length / 4) {
	const P = body.pos, bx = body.meta.box, acc = new Float32Array(RIG_N), F = K.fist;
	for (const p of body.parts) if (ruleOf(p)[0] === 'arm') for (let j = Math.max(from, p.v0), end = Math.min(to, p.v0 + p.nv); j < end; j++) {
		let e = 0; for (; e < 4; e++) if ((bi[j * 4 + e] === B.handL || bi[j * 4 + e] === B.handR) && bw[j * 4 + e]) break;
		if (e === 4) continue;
		const right = bi[j * 4 + e] === B.handR, x = [bx[0] + (P[j * 4] / 32767) * bx[3], bx[1] + (P[j * 4 + 1] / 32767) * bx[4], bx[2] + (P[j * 4 + 2] / 32767) * bx[5]];
		if (right) x[0] = -x[0];
		const [k, t] = fistShare(F, x);
		if (k <= 1e-4) continue;
		acc.fill(0);
		for (let q = 0; q < 4; q++) { const w = bw[j * 4 + q] / 255, b = bi[j * 4 + q]; if (w) acc[right ? leftOf(b) : b] += w; }
		const h = acc[B.handL]; acc[B.handL] = h * (1 - k); acc[B.fingersL] += h * k * (1 - t); acc[B.tipsL] += h * k * t;
		packInto(acc, bi, bw, j, right);
	}
}
/** The left side's bone for a right one. @param {number} i */
const leftOf = (i) => LEFT_OF[i];
const LEFT_OF = RIG_BONES.map((_, i) => { for (let b = 0; b < RIG_N; b++) if (mirrorBone(b) === i && b !== i) return b; return i; });
/** The four largest of acc into point j's slots (summing to 255), a mirrored point's bones swapped to the right. */
function packInto(/** @type {any} */ acc, /** @type {any} */ bi, /** @type {any} */ bw, /** @type {any} */ j, /** @type {any} */ flip) {
	const top = [-1, -1, -1, -1], tw = [0, 0, 0, 0];
	for (let b = 0; b < RIG_N; b++) {
		const w = acc[b];
		if (w <= 1e-4) continue;
		for (let e = 0; e < 4; e++) if (w > tw[e]) { for (let f = 3; f > e; f--) { tw[f] = tw[f - 1]; top[f] = top[f - 1]; } tw[e] = w; top[e] = b; break; }
	}
	const sum = tw[0] + tw[1] + tw[2] + tw[3];
	if (!(sum > 0)) { bi.fill(0, j * 4, j * 4 + 4); bw.fill(0, j * 4, j * 4 + 4); bw[j * 4] = 255; return; }
	let left = 255;
	for (let e = 0; e < 4; e++) {
		if (top[e] < 0) { bi[j * 4 + e] = 0; bw[j * 4 + e] = 0; continue; }
		const q = Math.min(left, Math.round((tw[e] / sum) * 255));
		bi[j * 4 + e] = flip ? mirrorBone(top[e]) : top[e]; bw[j * 4 + e] = q; left -= q;
	}
	// Any rounding left over goes to the largest.
	bw[j * 4] += left;
}

// ── Weights ──
// Each part's rule. 'axial': the spine's bones by height; 'girdle': as axial, and the clavicle or scapula near them;
// 'cuff': the scapula, and the upper arm near the shoulder's centre; 'ins': the trunk and girdle, and the upper arm near
// where it inserts on the humerus (r: how far that reaches); 'delt': the girdle at its origin, the upper arm below the
// shoulder's centre; 'arm', 'leg': their limb's bones along it; 'hip': the pelvis, and the thigh near the femur's top;
// 'head'; 'clav', 'scap': that bone alone; 'fill': the weights of the muscles round it; 'core': the trunk's where it lies,
// adding nothing to them (so no field changes with one), and never torn.
/** @type {[RegExp, string, any?][]} */
const RULES = [
	[/^(Clavicular|Acromial|Scapular spinal) part of deltoid/, 'delt'],
	[/^(Supraspinatus|Infraspinatus|Teres minor|Subscapularis)/, 'cuff'],
	[/^Latissimus dorsi/, 'ins', { r: [0.02, 0.09], at: [0.03, 0.09], wing: [0.02, 0.16, 0.85] }],
	[/^Teres major/, 'ins', { r: [0.02, 0.07], at: [0.035, 0.08] }],
	[/^(Clavicular|Sternocostal) head of pectoralis major|^Abdominal part of pectoralis/, 'ins', { r: [0, 0.1], at: [0.04, 0.1], via: [0.08, 0.22, 0.01, 0.07], under: 1 }],
	[/^((Descending|Transverse|Ascending) part of trapezius|Rhomboid|Levator scapulae|Sternocleidomastoid|Omohyoid|Pectoralis minor|Subclavius)/, 'girdle'],
	[/^Clavicle$/, 'clav'], [/^Scapula$/, 'scap'],
	[/^(Gluteus (maximus|medius|minimus)|Tensor fasciae latae|Iliacus|Psoas|Pectineus)/, 'hip'],
	[/biceps brachii|triceps brachii|^Brachialis|^Coracobrachialis|^Anconeus|^Brachioradialis|carpi|^Extensor digitorum$|^Extensor (digiti|pollicis)|^Abductor pollicis|^Palmaris|flexor digitorum superficialis|^Flexor digitorum profundus|^Flexor pollicis|pronator teres|^Supinator|retinaculum of wrist|^Wrist tendon sheath|^Olecranon cap|^Arm floor|^Forearm floor|^Hand$|^Humerus$|^Ulna$|^Radius$/, 'arm'],
	[/^Rectus femoris|^Vastus|biceps femoris|^Semitendinosus|^Semimembranosus|^Adductor|^Gracilis|^Sartorius|^Iliotibial|gastrocnemius|^Soleus|^Plantaris|^Tibialis|^Fibularis|^Extensor (digitorum|hallucis) longus|^Flexor (digitorum|hallucis) longus|^Calcaneal|retinaculum of ankle|fibular retinaculum|^Patellar|^Ankle tendon sheath|^Leg floor|^Foot$|^Femur$|^Patella$|^Tibia$|^Fibula$/, 'leg'],
	[/^Slot floor core/, 'core'], [/^Slot floor/, 'fill'],
];
/** @param {any} p a part */
export function ruleOf(p) {
	if (p.kind === 3) return ['head', null];
	for (const [re, r, o] of RULES) if (re.test(p.name)) return [r, o || null];
	return ['axial', null];
}
/** Whether a body's slot floor is in three parts, the trunk's (.c) and each arm's own (.l, .r). @param {any} body */
const splitFloor = (body) => body.parts.some((/** @type {any} */ p) => p.side === 'l' && /^Slot floor/.test(p.name));
/**
 * The groups a slot floor's points never take their weights from, as bits (1 trunk and deltoids, 2 and 3 the arms, 4 and 5
 * the legs): an arm's own floor takes its arm's and its deltoid's alone, the trunk's never an arm's. A floor in one part, as
 * an older body file has, takes whatever is round it. @param {any} p @param {boolean} split
 */
const floorNot = (p, split) => (!split ? 0 : p.side === 'l' ? 0b111000 : p.side === 'r' ? 0b110100 : 0b001100);
/** The distance from x to the segment a–b. */
function segD(/** @type {any} */ x0, /** @type {any} */ x1, /** @type {any} */ x2, /** @type {any} */ a, /** @type {any} */ b) {
	const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], px = x0 - a[0], py = x1 - a[1], pz = x2 - a[2];
	const t = Math.min(1, Math.max(0, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez)));
	return Math.hypot(px - ex * t, py - ey * t, pz - ez * t);
}
/** The distance from x to the triangle a b c (the scapula's blade). */
function triD(/** @type {any} */ x, /** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ c) {
	const ab = sub(b, a), ac = sub(c, a), n = nrm(crs(ab, ac)), ap = sub(x, a), h = dot(ap, n), q = sub(x, scl(n, h));
	// Inside the triangle (barycentric), the plane's distance; else the nearest edge's.
	const v0 = ab, v1 = ac, v2 = sub(q, a), d00 = dot(v0, v0), d01 = dot(v0, v1), d11 = dot(v1, v1), d20 = dot(v2, v0), d21 = dot(v2, v1), den = d00 * d11 - d01 * d01;
	const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
	if (v >= 0 && w >= 0 && v + w <= 1) return Math.abs(h);
	return Math.min(segD(x[0], x[1], x[2], a, b), segD(x[0], x[1], x[2], b, c), segD(x[0], x[1], x[2], c, a));
}

/**
 * Each point's bones and weights: { bi: Uint8Array (4 a point), bw: Uint8Array (4 a point, summing to 255), tear, ms }.
 * @param {any} body @param {any} [K] rigSkeleton(body) @param {any[] | null} [keep] given, each group's grid is kept in it (rigBake)
 */
export function rigWeights(body, K = rigSkeleton(body), keep = null) {
	const t0 = now();
	const P = body.pos, bx = body.meta.box, NV = P.length / 4, J = K.J;
	const sx = bx[3] / 32767, sy = bx[4] / 32767, sz = bx[5] / 32767;
	const acc = new Float32Array(RIG_N), bi = new Uint8Array(NV * 4), bw = new Uint8Array(NV * 4);
	// How far each point of a part marked 'under' is from the deltoid on its side (5 cm cells; Infinity past 5 cm).
	const DC = 0.05, delt = new Map(), under = new Float32Array(NV).fill(Infinity);
	const key = (/** @type {number} */ side, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => ((side * 64 + Math.floor(z / DC) + 32) * 128 + Math.floor(y / DC)) * 64 + Math.floor(x / DC) + 32;
	const at = (/** @type {number} */ j) => [bx[0] + P[j * 4] * sx, bx[1] + P[j * 4 + 1] * sy, bx[2] + P[j * 4 + 2] * sz];
	for (const p of body.parts) if (/part of deltoid/.test(p.name)) for (let j = p.v0; j < p.v0 + p.nv; j++) {
		const v = at(j), k = key(p.side === 'r' ? 1 : 0, v[0], v[1], v[2]);
		let c = delt.get(k); if (!c) delt.set(k, (c = [])); c.push(j);
	}
	for (const p of body.parts) if (ruleOf(p)[1]?.under) for (let j = p.v0; j < p.v0 + p.nv; j++) {
		const v = at(j), side = p.side === 'r' ? 1 : 0;
		let best = Infinity;
		for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
			const c = delt.get(key(side, v[0] + dx * DC, v[1] + dy * DC, v[2] + dz * DC));
			if (c) for (const q of c) { const w = at(q), d = Math.hypot(w[0] - v[0], w[1] - v[1], w[2] - v[2]); if (d < best) best = d; }
		}
		if (best < DC) under[j] = best;
	}
	/** The four largest of acc into point j's slots, summing to 255; a mirrored point's bones swapped to the right. */
	const pack = (/** @type {number} */ j, /** @type {boolean} */ flip) => packInto(acc, bi, bw, j, flip);
	// The spine's planes: each joint, the spine's direction through it, how far either side it blends.
	const spineJ = [J.L5S1, J.T12L1, J.T6T7, J.C7T1, J.C0C1], spineB = [0.05, 0.06, 0.06, 0.03, 0.025];
	const spineN = spineJ.map((j, i) => nrm(sub(spineJ[Math.min(4, i + 1)], spineJ[Math.max(0, i - 1)])));
	const s = new Float32Array(5);
	/** The spine's bones by height, k of the weight. */
	function axial(/** @type {any} */ x, /** @type {any} */ y, /** @type {any} */ z, /** @type {any} */ k) {
		for (let i = 0; i < 5; i++) { const j = spineJ[i], n = spineN[i]; s[i] = smooth(-spineB[i], spineB[i], (x - j[0]) * n[0] + (y - j[1]) * n[1] + (z - j[2]) * n[2]); }
		acc[0] += k * (1 - s[0]); acc[1] += k * s[0] * (1 - s[1]); acc[2] += k * s[1] * (1 - s[2]); acc[3] += k * s[2] * (1 - s[3]); acc[4] += k * s[3] * (1 - s[4]); acc[5] += k * s[4];
	}
	// Per side, all worked on the left: a right point is mirrored first (x → −x) and its bones swapped after.
	const L = { GH: J.GHL, EL: J.ELL, WR: J.WRL, SC: J.SCL, CM: J.CLmidL, AC: J.ACL, HIP: J.HIPL, KN: J.KNL, AN: J.ANL };
	const nE = nrm(add(K.uH, K.uF)), nK = nrm(add(K.uT, K.uS)), sc = K.sc;
	/** Distances to the clavicle and to the scapula. */
	function girdleD(/** @type {any} */ x) { return [Math.min(segD(x[0], x[1], x[2], L.SC, L.CM), segD(x[0], x[1], x[2], L.CM, L.AC)), Math.min(triD(x, sc.sup, sc.inf, sc.glen), segD(x[0], x[1], x[2], sc.root, sc.acr), segD(x[0], x[1], x[2], sc.glen, sc.cor), segD(x[0], x[1], x[2], sc.glen, sc.acr))]; }
	/** k of the weight to the girdle by its two bones' nearness. */
	function girdle(/** @type {any} */ dc, /** @type {any} */ ds, /** @type {any} */ k) { const ec = Math.exp(-dc / 0.012), es = Math.exp(-ds / 0.012), wc = ec / (ec + es || 1); acc[B.clavL] += k * wc; acc[B.scapL] += k * (1 - wc); }
	/** The deltoid's share on the upper arm: none at its origin, all of it 13 cm down the arm. @param {number[]} x @param {number} dc @param {number} ds */
	function delt0(x, dc, ds) { return smooth(-0.045, 0.13, dot(sub(x, L.GH), K.uH)) * smooth(0, 0.03, Math.min(dc, ds)); }
	/** The arm's bones along it, k of the weight; `top` the share at the shoulder that stays with the scapula. */
	function arm(/** @type {any} */ x, /** @type {any} */ k) {
		const hG = dot(sub(x, L.GH), K.uH), a = smooth(-0.02, 0.05, hG);
		const e = smooth(-0.03, 0.03, dot(sub(x, L.EL), nE));
		const tf = Math.min(1, Math.max(0, dot(sub(x, L.EL), K.uF) / K.lenFore)), tw = smooth(0.1, 0.95, tf);
		const w = smooth(-0.012, 0.015, dot(sub(x, L.WR), K.uHand));
		acc[B.scapL] += k * (1 - a); acc[B.armL] += k * a * (1 - e);
		acc[B.foreL] += k * a * e * (1 - w) * (1 - tw); acc[B.twistL] += k * a * e * (1 - w) * tw; acc[B.handL] += k * a * e * w;
	}
	/** The leg's bones along it, k of the weight; above the hip the pelvis. */
	function leg(/** @type {any} */ x, /** @type {any} */ k, /** @type {any} */ near) {
		const hH = dot(sub(x, L.HIP), K.uT);
		let p = smooth(-0.03, 0.07, hH);
		if (near) p *= 1 - smooth(near[0], near[1], segD(x[0], x[1], x[2], L.HIP, add(L.HIP, scl(K.uT, 0.16))));
		const kk = smooth(-0.035, 0.035, dot(sub(x, L.KN), nK)), f = smooth(-0.015, 0.02, dot(sub(x, L.AN), K.uS));
		acc[0] += k * (1 - p); acc[B.thighL] += k * p * (1 - kk); acc[B.shinL] += k * p * kk * (1 - f); acc[B.footL] += k * p * kk * f;
	}
	// Each carrier's group: 1 + side for an arm's part, 3 + side for a leg's, 0 the trunk (the fill keeps to one).
	const carrier = new Uint8Array(NV), fills = [], cores = [];
	for (const p of body.parts) {
		const [rule, o] = ruleOf(p);
		if (rule === 'fill') { fills.push(p); continue; }
		if (rule === 'core') { cores.push(p); continue; }
		const right = p.side === 'r';
		for (let j = p.v0; j < p.v0 + p.nv; j++) {
			acc.fill(0);
			let x0 = bx[0] + P[j * 4] * sx; const x1 = bx[1] + P[j * 4 + 1] * sy, x2 = bx[2] + P[j * 4 + 2] * sz;
			// A midline part: each half as its side (only the girdle's rule reads the side).
			const flip = right || (p.side === 'c' && x0 < 0 && rule === 'girdle');
			if (flip) x0 = -x0;
			const x = [x0, x1, x2];
			if (rule === 'axial') axial(x0, x1, x2, 1);
			else if (rule === 'head') acc[5] = 1;
			else if (rule === 'clav') acc[B.clavL] = 1;
			else if (rule === 'scap') acc[B.scapL] = 1;
			else if (rule === 'arm') arm(x, 1);
			else if (rule === 'leg') leg(x, 1, null);
			else if (rule === 'hip') leg(x, 1, [0.06, 0.15]);
			else if (rule === 'girdle') { const [dc, ds] = girdleD(x), g = 1 - smooth(0.008, 0.05, Math.min(dc, ds)); girdle(dc, ds, g); axial(x0, x1, x2, 1 - g); }
			else if (rule === 'cuff') { const a = 1 - smooth(0.035, 0.085, Math.hypot(...sub(x, L.GH))); acc[B.armL] += a; acc[B.scapL] += 1 - a; }
			else if (rule === 'delt') {
				const [dc, ds] = girdleD(x), a = delt0(x, dc, ds);
				acc[B.armL] += a; girdle(dc, ds, 1 - a);
			} else if (rule === 'ins') {
				const i0 = add(L.GH, scl(K.uH, o.at[0])), i1 = add(L.GH, scl(K.uH, o.at[1])), far = segD(x0, x1, x2, i0, i1), a = 1 - smooth(o.r[0], o.r[1], far);
				// The lat's outer edge, below and outside the blade's lower angle, swings out with the blade as it turns (wing: how near
				// the blade that begins and ends, and the most of it), so a lat spread and raised arms open it into a V. The chest goes from
				// the trunk to the arm by way of the blade (via: from where it inserts, how far out that begins and ends; from the
				// breastbone, how far out it starts): straight from one to the other, an arm raised over the head would turn its outer edge
				// inside out, a crumple of 130 square centimetres on the man.
				const [dc, ds] = girdleD(x), wing = o.wing ? o.wing[2] * (1 - smooth(o.wing[0], o.wing[1], ds)) * smooth(sc.inf[0] - 0.03, sc.inf[0] + 0.04, x0)
					: o.via ? (1 - smooth(o.via[0], o.via[1], far)) * smooth(o.via[2], o.via[3], x0) : 0;
				const g = (1 - a) * Math.max(1 - smooth(0.008, 0.05, Math.min(dc, ds)), wing);
				// Within 5 cm of the deltoid, its weights more and more (all of them by 1.5 cm), so the deltoid keeps covering it.
				const u = smooth(0.015, 0.05, under[j]), ad = (1 - u) * delt0(x, dc, ds);
				acc[B.armL] += u * a + ad; girdle(dc, ds, u * g + (1 - u) - ad); axial(x0, x1, x2, u * (1 - a - g));
			}
			pack(j, flip);
			carrier[j] = rule === 'arm' ? (right ? 3 : 2) : rule === 'leg' ? (right ? 5 : 4) : 1;
		}
	}
	// The slot floor: the weights of the muscles within 2.5 cm (a Gaussian of 1 cm), from a grid of 2 cm cells.
	if (fills.length) {
		// Each point's bit in floorNot's groups; a deltoid's, in the trunk's group, only its own arm's floor takes (6 left, 7 right).
		const split = splitFloor(body), kin = new Uint8Array(NV);
		for (const q of body.parts) { const d = /part of deltoid/.test(q.name); for (let j = q.v0; j < q.v0 + q.nv; j++) kin[j] = d ? (q.side === 'r' ? 7 : 6) : carrier[j]; }
		const C = 0.02, ox = -0.4, oy = -0.05, oz = -0.25, nx = 40, ny = 95, nz = 25, cell = (/** @type {any} */ a, /** @type {any} */ o0, /** @type {any} */ n) => Math.min(n - 1, Math.max(0, Math.floor((a - o0) / C)));
		const head = new Int32Array(nx * ny * nz).fill(-1), next = new Int32Array(NV).fill(-1);
		for (let j = 0; j < NV; j++) if (carrier[j]) {
			const c = (cell(bx[2] + P[j * 4 + 2] * sz, oz, nz) * ny + cell(bx[1] + P[j * 4 + 1] * sy, oy, ny)) * nx + cell(bx[0] + P[j * 4] * sx, ox, nx);
			next[j] = head[c]; head[c] = j;
		}
		for (const p of fills) {
			// An arm's own floor: never the trunk's muscles but its deltoid, nor the other's.
			const not = floorNot(p, split) | (split && p.side === 'l' ? 0b10000010 : split && p.side === 'r' ? 0b01000010 : 0);
			for (let j = p.v0; j < p.v0 + p.nv; j++) {
			const x0 = bx[0] + P[j * 4] * sx, x1 = bx[1] + P[j * 4 + 1] * sy, x2 = bx[2] + P[j * 4 + 2] * sz;
			acc.fill(0);
			let tot = 0, grp = 0, best = Infinity;
			for (let reach = 0.025; reach <= 0.1 && tot < 1e-6; reach *= 2) {
				const r = Math.ceil(reach / C), cx = cell(x0, ox, nx), cy = cell(x1, oy, ny), cz = cell(x2, oz, nz);
				// The nearest muscle's group first.
				for (let k = Math.max(0, cz - r); k <= Math.min(nz - 1, cz + r); k++) for (let m = Math.max(0, cy - r); m <= Math.min(ny - 1, cy + r); m++) for (let i = Math.max(0, cx - r); i <= Math.min(nx - 1, cx + r); i++) {
					for (let q = head[(k * ny + m) * nx + i]; q >= 0; q = next[q]) {
						const dx = bx[0] + P[q * 4] * sx - x0, dy = bx[1] + P[q * 4 + 1] * sy - x1, dz = bx[2] + P[q * 4 + 2] * sz - x2, d2 = dx * dx + dy * dy + dz * dz;
						if (d2 < best && !((not >> kin[q]) & 1)) { best = d2; grp = carrier[q]; }
					}
				}
				for (let k = Math.max(0, cz - r); k <= Math.min(nz - 1, cz + r); k++) for (let m = Math.max(0, cy - r); m <= Math.min(ny - 1, cy + r); m++) for (let i = Math.max(0, cx - r); i <= Math.min(nx - 1, cx + r); i++) {
					for (let q = head[(k * ny + m) * nx + i]; q >= 0; q = next[q]) {
						const dx = bx[0] + P[q * 4] * sx - x0, dy = bx[1] + P[q * 4 + 1] * sy - x1, dz = bx[2] + P[q * 4 + 2] * sz - x2, d2 = dx * dx + dy * dy + dz * dz;
						if (d2 > reach * reach || carrier[q] !== grp || (not >> kin[q]) & 1) continue;
						const g = Math.exp(-d2 / (2 * 0.01 * 0.01 * (reach / 0.025) ** 2));
						for (let e = 0; e < 4; e++) { const wq = bw[q * 4 + e]; if (wq) acc[bi[q * 4 + e]] += (g * wq) / 255; }
						tot += g;
					}
				}
			}
			if (tot < 1e-6) axial(x0, x1, x2, 1);
			pack(j, false);
			carrier[j] = grp || 1;
			}
		}
	}
	// Then smoothed in space within each group (2 cm cells, splatted and read back trilinearly): neighbouring parts of one
	// group move as one, and no blend across a joint is steeper than a cell or two.
	const SC = FIELD_CELL;
	for (let g = 1; g <= 5; g++) {
		const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
		let any = false;
		for (let j = 0; j < NV; j++) if (carrier[j] === g) { any = true; const v = [bx[0] + P[j * 4] * sx, bx[1] + P[j * 4 + 1] * sy, bx[2] + P[j * 4 + 2] * sz]; for (let a = 0; a < 3; a++) { if (v[a] < lo[a]) lo[a] = v[a]; if (v[a] > hi[a]) hi[a] = v[a]; } }
		if (!any) continue;
		const nx = Math.floor((hi[0] - lo[0]) / SC) + 2, ny = Math.floor((hi[1] - lo[1]) / SC) + 2, nz = Math.floor((hi[2] - lo[2]) / SC) + 2, grid = new Float32Array(nx * ny * nz * RIG_N);
		const corner = (/** @type {any} */ j, /** @type {any} */ f) => {
			const fx = (bx[0] + P[j * 4] * sx - lo[0]) / SC, fy = (bx[1] + P[j * 4 + 1] * sy - lo[1]) / SC, fz = (bx[2] + P[j * 4 + 2] * sz - lo[2]) / SC;
			const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz), tx = fx - ix, ty = fy - iy, tz = fz - iz;
			for (let c = 0; c < 8; c++) { const dx = c & 1, dy = (c >> 1) & 1, dz = c >> 2; f(((iz + dz) * ny + iy + dy) * nx + ix + dx, (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz)); }
		};
		for (let j = 0; j < NV; j++) if (carrier[j] === g) corner(j, (/** @type {any} */ c, /** @type {any} */ w) => { for (let e = 0; e < 4; e++) { const q = bw[j * 4 + e]; if (q) grid[c * RIG_N + bi[j * 4 + e]] += (w * q) / 255; } });
		if (keep) keep.push({ g, lo: lo.slice(), nx, ny, nz, grid });
		const read = (/** @type {number} */ j) => { acc.fill(0); corner(j, (/** @type {any} */ c, /** @type {any} */ w) => { for (let b = 0; b < RIG_N; b++) acc[b] += w * grid[c * RIG_N + b]; }); pack(j, false); };
		for (let j = 0; j < NV; j++) if (carrier[j] === g) read(j);
		if (g === 1) for (const p of cores) for (let j = p.v0; j < p.v0 + p.nv; j++) read(j);
	}
	// The fist's: the hand's weight shared with the fingers' two bones.
	rigFingers(body, K, bi, bw);
	return { bi, bw, tear: atOnce(tearSteps(body, fills, carrier, bi, bw)), ms: now() - t0 };
}
/**
 * The slot floor's triangles that would tear in a pose: weights more than 40% apart, or, in a floor in one part, corners in
 * two groups (an arm's and the trunk's). Drawn as nothing in a pose (rigTorn), whole at rest. @param {any} body @param {any[]} fills
 * @param {Uint8Array} grp each point's group @param {Uint8Array} bi @param {Uint8Array} bw @returns {Generator<void, Uint32Array>}
 */
function* tearSteps(body, fills, grp, bi, bw) {
	const tear = [], split = splitFloor(body);
	// Two points' weights apart (L1, 0 … 2), over their four slots alone.
	const l1 = (/** @type {number} */ a, /** @type {number} */ b) => {
		let d = 0;
		if (bi[a * 4] === bi[b * 4] && bi[a * 4 + 1] === bi[b * 4 + 1] && bi[a * 4 + 2] === bi[b * 4 + 2] && bi[a * 4 + 3] === bi[b * 4 + 3]) {
			for (let e = 0; e < 4; e++) d += Math.abs(bw[a * 4 + e] - bw[b * 4 + e]);
			return d / 255;
		}
		for (let e = 0; e < 4; e++) {
			const wa = bw[a * 4 + e];
			if (!wa) continue;
			let wb = 0;
			for (let f = 0; f < 4; f++) if (bi[b * 4 + f] === bi[a * 4 + e] && bw[b * 4 + f]) wb += bw[b * 4 + f];
			d += Math.abs(wa - wb);
		}
		for (let f = 0; f < 4; f++) {
			const wb = bw[b * 4 + f];
			if (!wb) continue;
			let wa = 0;
			for (let e = 0; e < 4; e++) if (bi[a * 4 + e] === bi[b * 4 + f] && bw[a * 4 + e]) wa = 1;
			if (!wa) d += wb;
		}
		return d / 255;
	};
	let n = 0;
	for (const p of fills) for (let k = p.i0; k < p.i0 + p.nt * 3; k += 3) {
		if (++n % FEW === 0) yield;
		const a = body.idx[k], b = body.idx[k + 1], c = body.idx[k + 2];
		// An arm's own floor goes over from its arm's muscles to its deltoid's where the two move alike: torn by the weights alone.
		if ((!split && (grp[a] !== grp[b] || grp[b] !== grp[c])) || l1(a, b) > 0.8 || l1(b, c) > 0.8 || l1(a, c) > 0.8) tear.push(k);
	}
	return Uint32Array.from(tear);
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
// What takes more than a moment is written as steps (a generator), worked through at once, or a bit at a time between the
// page's own work (bitByBit): so no task is long, on a computer or a phone.
/** Points, or triangles, a step. */
const FEW = 2048;
/** Steps worked through at once. @template T @param {Generator<void, T>} steps @returns {T} */
function atOnce(steps) { for (;;) { const r = steps.next(); if (r.done) return r.value; } }
/** Each group's cells (metres). */
const FIELD_CELL = 0.02;

// ── The weight field: what ships ──
// The weights' last step (each group's grid of 2 cm cells, splatted and read back trilinearly) makes the grids the
// weights: baked once a sex from the light body (rigBake; gzipped in its file) and read at load for any build of that body,
// light or detailed (rigFieldWeights, or a range at a time so no task is long), the fist's split and the slot floor's
// tears worked out after, as rigWeights does. Each cell keeps its four largest bones and how much of the body lay in it
// (a log scale, a 14th of an octave a step), so a point at a group's edge leans on the fuller cells as before. Layout:
// 'PBRG', version 1, the cell (mm), the groups, the bones; per group its number, size (3 × u16) and corner (3 × f32);
// then four streams, each its length first: every cell's fullness (0 empty), each full cell's bone count (+8: the same
// bones as the full cell before), the bones where they change, and each full cell's weights but its last.

/** The field for a body (its light build): rigBake(body) → bytes. @param {any} body @param {any} [K] */
export function rigBake(body, K = rigSkeleton(body)) {
	/** @type {any[]} */ const keep = [];
	rigWeights(body, K, keep);
	/** @type {number[]} */ const D = [], H = [], I = [], W = [];
	for (const G of keep) {
		const nC = G.nx * G.ny * G.nz;
		let prev = '';
		for (let c = 0; c < nC; c++) {
			let d = 0;
			for (let b = 0; b < RIG_N; b++) d += G.grid[c * RIG_N + b];
			if (!(d > 1e-6)) { D.push(0); continue; }
			D.push(Math.max(1, Math.min(255, 1 + Math.round(14 * (Math.log2(d) + 10)))));
			/** @type {number[][]} */ const top = [];
			for (let b = 0; b < RIG_N; b++) { const w = G.grid[c * RIG_N + b]; if (w > d * 1e-3) top.push([w, b]); }
			top.sort((x, y) => y[0] - x[0] || x[1] - y[1]);
			top.length = Math.min(4, top.length);
			top.sort((x, y) => x[1] - y[1]);
			const sum = top.reduce((t, x) => t + x[0], 0), key = top.map((x) => x[1]).join();
			H.push(top.length | (key === prev ? 8 : 0));
			if (key !== prev) for (const x of top) I.push(x[1]);
			prev = key;
			let left = 255;
			for (let e = 0; e < top.length - 1; e++) { const w = Math.min(left, Math.round((top[e][0] / sum) * 255)); W.push(w); left -= w; }
		}
	}
	const head = 8 + keep.length * 20, out = new Uint8Array(head + 16 + D.length + H.length + I.length + W.length), dv = new DataView(out.buffer);
	out.set([80, 66, 82, 71, 1, Math.round(FIELD_CELL * 1000), keep.length, RIG_N]);
	keep.forEach((G, k) => {
		const o = 8 + k * 20;
		out[o] = G.g; dv.setUint16(o + 2, G.nx, true); dv.setUint16(o + 4, G.ny, true); dv.setUint16(o + 6, G.nz, true);
		for (let a = 0; a < 3; a++) dv.setFloat32(o + 8 + a * 4, G.lo[a], true);
	});
	let o = head;
	for (const t of [D, H, I, W]) { dv.setUint32(o, t.length, true); o += 4; }
	for (const t of [D, H, I, W]) { out.set(t, o); o += t.length; }
	return out;
}
/** A baked field's bytes, read for rigFieldWeights. @param {Uint8Array} bytes */
export const rigField = (bytes) => atOnce(fieldSteps(bytes));
/** @param {Uint8Array} bytes @returns {Generator<void, any>} */
function* fieldSteps(bytes) {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'PBRG' || bytes[4] !== 1) throw new Error('rig: not a weight field');
	if (bytes[7] > RIG_N) throw new Error('rig: a field for more bones than the rig has');
	const C = bytes[5] / 1000, ng = bytes[6];
	/** @type {any[]} */ const groups = [];
	let o = 8 + ng * 20;
	const len = [0, 1, 2, 3].map((k) => dv.getUint32(o + k * 4, true));
	o += 16;
	const D = bytes.subarray(o, (o += len[0])), H = bytes.subarray(o, (o += len[1])), I = bytes.subarray(o, (o += len[2])), W = bytes.subarray(o, o + len[3]), shade = shadeOf(bytes, o + len[3]);
	let di = 0, hi = 0, ii = 0, wi = 0;
	const cur = [0, 0, 0, 0];
	for (let k = 0; k < ng; k++) {
		yield;
		const h = 8 + k * 20, nx = dv.getUint16(h + 2, true), ny = dv.getUint16(h + 4, true), nz = dv.getUint16(h + 6, true);
		const lo = [0, 1, 2].map((a) => dv.getFloat32(h + 8 + a * 4, true)), nC = nx * ny * nz;
		const n = new Uint8Array(nC), ids = new Uint8Array(nC * 4), p = new Float32Array(nC * 4), den = new Float32Array(nC);
		for (let c = 0; c < nC; c++) {
			const q = D[di++];
			if (!q) continue;
			const d = 2 ** ((q - 1) / 14 - 10), hd = H[hi++], m = hd & 7;
			if (!(hd & 8)) for (let e = 0; e < m; e++) cur[e] = I[ii++];
			n[c] = m; den[c] = d;
			let left = 255;
			for (let e = 0; e < m; e++) { const w = e === m - 1 ? left : W[wi++]; left -= w; ids[c * 4 + e] = cur[e]; p[c * 4 + e] = (d * w) / 255; }
		}
		groups[bytes[h]] = { nx, ny, nz, lo, n, ids, p, den, blk: new Int32Array(nC).fill(-1), nb: 0, bPure: new Int16Array(1024), bNu: new Uint8Array(1024), bU: new Uint8Array(1024 * 8), bM: new Float32Array(1024 * 64) };
	}
	return { C, groups, shade };
}

// ── What each pose opens and hides ── (made by a script that is not part of this project and kept at the end of
// the weight field's file, where shadeOf reads it): how much more of the sky each point has in a pose than standing. One 3D texture a sex, the poses one after another along its depth.
/** The shading's steps: 1 / SHADE_STEP of the whole sky. */
export const SHADE_STEP = 16;
/** How many of a byte's values a step is, on the GPU (128 none). */
const SHADE_BYTE = 7;
/** The texture unit it stays on (body3d.js uses 0 to 3). */
const SHADE_UNIT = 4;
/** The shading that follows a weight field in its file, if any. @param {Uint8Array} bytes @param {number} at where the weights end
 * @returns {null | { sign: number, cell: number, n: number[], lo: number[], count: number, data: Int8Array, at: number }} */
export function shadeOf(bytes, at) {
	if (bytes.length < at + 32 || String.fromCharCode(...bytes.subarray(at, at + 4)) !== 'PBSH' || bytes[at + 4] !== 1) return null;
	const dv = new DataView(bytes.buffer, bytes.byteOffset + at, bytes.byteLength - at), count = bytes[at + 6], n = [0, 1, 2].map((i) => dv.getUint16(12 + i * 2, true)), size = count * n[0] * n[1] * n[2];
	if (count !== RIG_POSE_NAMES.length - 1 || bytes.length < at + 32 + size) return null;
	// (Each node but the lowest is its difference from the one under it.)
	const data = new Int8Array(size);
	for (let o = 0; o < size; o++) data[o] = dv.getInt8(32 + o) + (Math.floor(o / n[0]) % n[1] ? data[o - n[0]] : 0);
	return { sign: dv.getUint32(8, true), cell: bytes[at + 5] / 1000, n, lo: [0, 1, 2].map((i) => dv.getFloat32(20 + i * 4, true)), count, data, at };
}
/** @type {Record<string, any>} */
const FIELDS = {};
/** A sex's field (rigBake's bytes; null to forget it) for the bodies of that sex read after. @param {string} sex @param {Uint8Array | null} bytes */
export function rigUseField(sex, bytes) { FIELDS[sex] = bytes ? rigField(bytes) : null; }
/** @param {string} sex */
export const rigFieldOf = (sex) => FIELDS[sex] || null;
/** Weights from a field all at once: { bi, bw, tear, ms }. @param {any} body @param {any} K @param {any} F rigField(...) */
export function rigFieldWeights(body, K, F) {
	const job = rigFieldStart(body, K, F);
	rigFieldRange(job, 0, body.pos.length / 4);
	return rigFieldEnd(job);
}
/** A field's weights a range of points at a time: start, then ranges (any order), then end. @param {any} body @param {any} K @param {any} F */
export function rigFieldStart(body, K, F) {
	const NV = body.pos.length / 4;
	return { body, K, F, bi: new Uint8Array(NV * 4), bw: new Uint8Array(NV * 4), grp: new Uint8Array(NV), acc: new Float32Array(RIG_N), tch: new Int32Array(40), ms: 0 };
}
/**
 * Points from to to: each one's group and where it lies in that group's cells, then its weights from the block of 8 cells
 * round it (each block's bones and shares worked out the first time a point needs them, and kept with the field). @param {any} job rigFieldStart(...) @param {number} from @param {number} to
 */
export function rigFieldRange(job, from, to) {
	const t0 = now(), { body, F, bi, bw, grp } = job, P = body.pos, bx = body.meta.box, sx = bx[3] / 32767, sy = bx[4] / 32767, sz = bx[5] / 32767, C = F.C;
	if (!job.pg) job.pg = body.parts.map((/** @type {any} */ p) => { const r = ruleOf(p)[0], right = p.side === 'r'; return r === 'arm' ? (right ? 3 : 2) : r === 'leg' ? (right ? 5 : 4) : r === 'fill' ? 0 : 1; });
	if (job.split === undefined) job.split = splitFloor(body);
	/** @type {number[]} */ const lost = [];
	for (let pi = 0; pi < body.parts.length; pi++) {
		const p = body.parts[pi], a = Math.max(from, p.v0), b = Math.min(to, p.v0 + p.nv), g0 = job.pg[pi], not = g0 ? 0 : floorNot(p, job.split);
		for (let j = a; j < b; j++) {
			const x0 = bx[0] + P[j * 4] * sx, x1 = bx[1] + P[j * 4 + 1] * sy, x2 = bx[2] + P[j * 4 + 2] * sz;
			let g = g0 || fieldGroup(F, x0, x1, x2, not);
			if (!F.groups[g]) g = 1;
			grp[j] = g;
			const G = F.groups[g], mx = G.nx - 1.000001, my = G.ny - 1.000001, mz = G.nz - 1.000001;
			let u = (x0 - G.lo[0]) / C, v = (x1 - G.lo[1]) / C, w = (x2 - G.lo[2]) / C;
			u = u < 0 ? 0 : u > mx ? mx : u; v = v < 0 ? 0 : v > my ? my : v; w = w < 0 ? 0 : w > mz ? mz : w;
			if (!blockRead(G, u, v, w, j * 4, bi, bw)) lost.push(j);
		}
	}
	// None of the body in the 8 cells round it: the trunk's, then the cells further round.
	for (const j of lost) {
		const x0 = bx[0] + P[j * 4] * sx, x1 = bx[1] + P[j * 4 + 1] * sy, x2 = bx[2] + P[j * 4 + 2] * sz, g = F.groups[grp[j]] ? grp[j] : 1;
		const at = (/** @type {any} */ G) => [Math.min(G.nx - 1.000001, Math.max(0, (x0 - G.lo[0]) / C)), Math.min(G.ny - 1.000001, Math.max(0, (x1 - G.lo[1]) / C)), Math.min(G.nz - 1.000001, Math.max(0, (x2 - G.lo[2]) / C))];
		const T = F.groups[1], a = at(T), b = at(F.groups[g]);
		if ((g !== 1 && fieldPoint(job, T, a[0], a[1], a[2], j, 1)) || fieldPoint(job, F.groups[g], b[0], b[1], b[2], j, 3)) continue;
		bi[j * 4] = bi[j * 4 + 1] = bi[j * 4 + 2] = bi[j * 4 + 3] = 0; bw[j * 4] = 255; bw[j * 4 + 1] = bw[j * 4 + 2] = bw[j * 4 + 3] = 0;
		job.lost = (job.lost || 0) + 1;
	}
	job.ms += now() - t0;
}
/** The ranges in: the fist's split and the floor's tears. @param {any} job */
export const rigFieldEnd = (job) => atOnce(endSteps(job));
/** @param {any} job @returns {Generator<void, any>} */
function* endSteps(job) {
	const { body, K, bi, bw, grp } = job, NV = body.pos.length / 4;
	for (let a = 0; a < NV; a += 4 * FEW) { rigFingers(body, K, bi, bw, a, Math.min(NV, a + 4 * FEW)); yield; }
	const fills = body.parts.filter((/** @type {any} */ p) => ruleOf(p)[0] === 'fill'), tear = yield* tearSteps(body, fills, grp, bi, bw);
	return { bi, bw, tear, ms: job.ms };
}
/** A body's weights from its sex's field, its own skeleton worked out with them (r.K). @param {any} body @param {Rigged} r @param {any} F @returns {Generator<void, any>} */
function* weighSteps(body, r, F) {
	r.K ??= rigSkeleton(body);
	yield;
	const job = rigFieldStart(body, r.K, F), NV = body.pos.length / 4;
	for (let a = 0; a < NV; a += FEW) { rigFieldRange(job, a, Math.min(NV, a + FEW)); yield; }
	return yield* endSteps(job);
}
/**
 * The block of 8 cells from q0 (its lowest corner), kept in its group's pools: its bones (up to 8), each corner's share of
 * each, and the one bone all its full corners hold (pure, else -1). Its number, or -2 if none of it holds any of the body.
 * @param {any} G @param {number} q0
 */
function fieldBlock(G, q0) {
	const { nx, ny, n, ids, p } = G, sxy = nx * ny;
	if (G.nb === G.bPure.length) {
		const grow = (/** @type {any} */ a) => { const b = new a.constructor(a.length * 2); b.set(a); return b; };
		G.bPure = grow(G.bPure); G.bNu = grow(G.bNu); G.bU = grow(G.bU); G.bM = grow(G.bM);
	}
	const k = G.nb, uo = k * 8, mo = k * 64, U = G.bU, M = G.bM;
	let nu = 0, pure = -1, mixed = false, any = false;
	for (let c = 0; c < 8; c++) {
		const q = q0 + (c & 1) + ((c >> 1) & 1) * nx + (c >> 2) * sxy, m = n[q];
		if (!m) continue;
		any = true;
		if (m !== 1 || (pure >= 0 && ids[q * 4] !== pure)) mixed = true;
		pure = ids[q * 4];
		for (let e = q * 4; e < q * 4 + m; e++) {
			const b = ids[e];
			let u = 0;
			while (u < nu && U[uo + u] !== b) u++;
			if (u === nu) { if (nu === 8) continue; U[uo + nu++] = b; }
			M[mo + u * 8 + c] += p[e];
		}
	}
	if (!any) return -2;
	G.bPure[k] = mixed ? -1 : pure; G.bNu[k] = nu; G.nb++;
	return k;
}
const blockW = new Float64Array(8);
/**
 * Point j's weights (its slots at o) from group G's block round (fx, fy, fz) (in cells, inside the grid); false if none
 * of the block holds any of the body. @param {any} G @param {Uint8Array} bi @param {Uint8Array} bw
 */
function blockRead(G, /** @type {any} */ fx, /** @type {any} */ fy, /** @type {any} */ fz, /** @type {any} */ o, bi, bw) {
	const ix = fx | 0, iy = fy | 0, iz = fz | 0, q0 = (iz * G.ny + iy) * G.nx + ix;
	let k = G.blk[q0];
	if (k === -1) k = G.blk[q0] = fieldBlock(G, q0);
	if (k === -2) return false;
	const pure = G.bPure[k];
	if (pure >= 0) { bi[o] = pure; bi[o + 1] = bi[o + 2] = bi[o + 3] = 0; bw[o] = 255; bw[o + 1] = bw[o + 2] = bw[o + 3] = 0; return true; }
	const tx = fx - ix, ty = fy - iy, tz = fz - iz, ux = 1 - tx, uy = 1 - ty, uz = 1 - tz, M = G.bM, U = G.bU, nu = G.bNu[k], uo = k * 8, mo = k * 64;
	const c0 = ux * uy * uz, c1 = tx * uy * uz, c2 = ux * ty * uz, c3 = tx * ty * uz, c4 = ux * uy * tz, c5 = tx * uy * tz, c6 = ux * ty * tz, c7 = tx * ty * tz;
	if (nu <= 4) {
		// Four bones or fewer: each straight into its slot.
		let t = 0;
		const W = blockW;
		for (let u = 0; u < nu; u++) { const m = mo + u * 8; t += W[u] = c0 * M[m] + c1 * M[m + 1] + c2 * M[m + 2] + c3 * M[m + 3] + c4 * M[m + 4] + c5 * M[m + 5] + c6 * M[m + 6] + c7 * M[m + 7]; }
		if (!(t > 0)) return false;
		const k255 = 255 / t;
		let left = 255, big = 0;
		for (let u = 0; u < 4; u++) {
			if (u >= nu) { bi[o + u] = 0; bw[o + u] = 0; continue; }
			let q = (W[u] * k255 + 0.5) | 0;
			if (q > left) q = left;
			bi[o + u] = U[uo + u]; bw[o + u] = q; left -= q;
			if (W[u] > W[big]) big = u;
		}
		bw[o + big] += left;
		return true;
	}
	let b0 = -1, b1 = -1, b2 = -1, b3 = -1, w0 = 0, w1 = 0, w2 = 0, w3 = 0;
	for (let u = 0; u < nu; u++) {
		const m = mo + u * 8, w = c0 * M[m] + c1 * M[m + 1] + c2 * M[m + 2] + c3 * M[m + 3] + c4 * M[m + 4] + c5 * M[m + 5] + c6 * M[m + 6] + c7 * M[m + 7], b = U[uo + u];
		if (w <= w3) continue;
		if (w > w0) { b3 = b2; w3 = w2; b2 = b1; w2 = w1; b1 = b0; w1 = w0; b0 = b; w0 = w; }
		else if (w > w1) { b3 = b2; w3 = w2; b2 = b1; w2 = w1; b1 = b; w1 = w; }
		else if (w > w2) { b3 = b2; w3 = w2; b2 = b; w2 = w; }
		else { b3 = b; w3 = w; }
	}
	if (b0 < 0) return false;
	put(bi, bw, o, b0, b1, b2, b3, w0, w1, w2, w3);
	return true;
}
/** The group whose cells hold the most of the body at x (the slot floor's points: the muscles' round them), but those of not (floorNot). */
function fieldGroup(/** @type {any} */ F, /** @type {any} */ x0, /** @type {any} */ x1, /** @type {any} */ x2, not = 0) {
	let best = 1, bd = 0;
	for (let g = 1; g < F.groups.length; g++) {
		const G = F.groups[g];
		if (!G || (not >> g) & 1) continue;
		const fx = (x0 - G.lo[0]) / F.C, fy = (x1 - G.lo[1]) / F.C, fz = (x2 - G.lo[2]) / F.C;
		const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
		if (ix < 0 || iy < 0 || iz < 0 || ix >= G.nx - 1 || iy >= G.ny - 1 || iz >= G.nz - 1) continue;
		const tx = fx - ix, ty = fy - iy, tz = fz - iz;
		let d = 0;
		for (let c = 0; c < 8; c++) { const dx = c & 1, dy = (c >> 1) & 1, dz = c >> 2; d += (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz) * G.den[((iz + dz) * G.ny + iy + dy) * G.nx + ix + dx]; }
		if (d > bd) { bd = d; best = g; }
	}
	return best;
}
/**
 * Point j's weights from group G's cells within reach of (fx, fy, fz) (in cells: a 6×6×6 block, nearer cells weighing
 * more), for a point none of whose 8 corners holds any of the body; false if none of these does. @param {any} job
 */
function fieldPoint(job, /** @type {any} */ G, /** @type {any} */ fx, /** @type {any} */ fy, /** @type {any} */ fz, /** @type {any} */ j, /** @type {any} */ reach) {
	if (!G) return false;
	if (reach === 1) return blockRead(G, fx, fy, fz, j * 4, job.bi, job.bw);
	const acc = job.acc, tch = job.tch, bi = job.bi, bw = job.bw, nx = G.nx, ny = G.ny, nz = G.nz, n = G.n, ids = G.ids, p = G.p, o = j * 4;
	const ix = fx | 0, iy = fy | 0, iz = fz | 0;
	let nt = 0;
	{
		for (let kz = iz - reach + 1; kz <= iz + reach; kz++) for (let ky = iy - reach + 1; ky <= iy + reach; ky++) for (let kx = ix - reach + 1; kx <= ix + reach; kx++) {
			if (kx < 0 || ky < 0 || kz < 0 || kx >= nx || ky >= ny || kz >= nz) continue;
			const q = (kz * ny + ky) * nx + kx, m = n[q];
			if (!m) continue;
			const w = 1 / (1 + (kx - fx) ** 2 + (ky - fy) ** 2 + (kz - fz) ** 2) ** 2;
			for (let e = 0; e < m; e++) { const b = ids[q * 4 + e], v = (w * p[q * 4 + e]) / G.den[q]; if (!(v > 0) || nt >= tch.length) continue; if (acc[b] === 0) tch[nt++] = b; acc[b] += v; }
		}
		if (!nt) return false;
	}
	// The four largest, summing to 255 (as packInto), the touched bones cleared as they are read.
	let b0 = -1, b1 = -1, b2 = -1, b3 = -1, w0 = 0, w1 = 0, w2 = 0, w3 = 0;
	for (let k = 0; k < nt; k++) {
		const b = tch[k], w = acc[b];
		acc[b] = 0;
		if (w <= w3) continue;
		if (w > w0) { b3 = b2; w3 = w2; b2 = b1; w2 = w1; b1 = b0; w1 = w0; b0 = b; w0 = w; }
		else if (w > w1) { b3 = b2; w3 = w2; b2 = b1; w2 = w1; b1 = b; w1 = w; }
		else if (w > w2) { b3 = b2; w3 = w2; b2 = b; w2 = w; }
		else { b3 = b; w3 = w; }
	}
	put(bi, bw, o, b0, b1, b2, b3, w0, w1, w2, w3);
	return true;
}
/** Four bones and their weights (largest first, -1 for none) into a point's slots, summing to 255 (as packInto). */
function put(/** @type {any} */ bi, /** @type {any} */ bw, /** @type {any} */ o, /** @type {any} */ b0, /** @type {any} */ b1, /** @type {any} */ b2, /** @type {any} */ b3, /** @type {any} */ w0, /** @type {any} */ w1, /** @type {any} */ w2, /** @type {any} */ w3) {
	const k255 = 255 / (w0 + w1 + w2 + w3);
	let left = 255;
	const q0 = Math.min(left, Math.round(w0 * k255)); left -= q0;
	const q1 = b1 < 0 ? 0 : Math.min(left, Math.round(w1 * k255)); left -= q1;
	const q2 = b2 < 0 ? 0 : Math.min(left, Math.round(w2 * k255)); left -= q2;
	const q3 = b3 < 0 ? 0 : left; left -= q3;
	bi[o] = b0; bi[o + 1] = b1 < 0 ? 0 : b1; bi[o + 2] = b2 < 0 ? 0 : b2; bi[o + 3] = b3 < 0 ? 0 : b3;
	bw[o] = q0 + left; bw[o + 1] = q1; bw[o + 2] = q2; bw[o + 3] = q3;
}

// ── Poses ──
// Angles in degrees, the left side's; a pose's right side mirrors its left unless it has its own. Spine bones:
// { flex (forwards), side (to the left), turn (to the left) }. Arms: a wrist target (metres, in the rest pose's space,
// carried by the bone `on`), a pole (the way the elbow points), pron (the forearm turned palm-backwards from the rest
// pose's palm-forwards), hand { flex (to the palm), dev (to the thumb) }, shrug and prot (the clavicle up and forwards,
// over the share the arm's elevation gives). Legs: foot [sideways out, forwards] from where it stands (metres), turn
// (the foot turned out, degrees), heel (the heel lifted, degrees, the toes on the floor). drop: the pelvis lowered (metres), so
// a leg placed forwards, out or back still reaches the floor (every foot ON it, to the millimetre). turn: the whole body turned on the spot (degrees, to its left), every
// other figure in its own space.
// A pose moves the body alone, never the view.
/** @type {Record<string, any>} */
export const RIG_POSES = {
	stand: {},
	// The calm stances, as the lead of a drawn story stands.
	armsFolded: {
		drop: 0.002,
		spine: { lumbar: { flex: -2 }, chest: { flex: -2 }, head: { flex: 3 } },
		arm: { wrist: [-0.045, 1.112, 0.222], on: 'chest', pole: [0.6, -0.75, 0.1], pron: 80, hand: { flex: -20, dev: 0 }, shrug: 2, prot: 12, fist: 0.3 },
		armR: { wrist: [-0.05, 1.175, 0.278], on: 'chest', pole: [0.6, -0.75, 0.1], pron: 85, hand: { flex: 12, dev: 0 }, shrug: 2, prot: 14, fist: 0.25 },
		leg: { foot: [0.05, 0], turn: 10 },
	},
	// From behind, round to one side, looking back over that shoulder: the back shows, the head in profile, the neck never wrung.
	// Never the seat square to the view.
	lookBack: {
		drop: 0.004,
		turn: 140,
		spine: { lumbar: { turn: -2 }, thoracic: { turn: -8 }, chest: { turn: -10 }, neck: { turn: -25 }, head: { turn: -29, flex: 4 } },
		arm: { wrist: [0.305, 0.875, 0.01], on: 'chest', pole: [0.3, 0, -1], pron: 60, hand: { flex: 5, dev: 0 }, shrug: 1, prot: 2, fist: 0.6 },
		leg: { foot: [0.03, 0.05], turn: 8 }, legR: { foot: [0.03, -0.03], turn: 12 },
	},
	walk: {
		drop: 0.025,
		spine: { lumbar: { turn: 3 }, thoracic: { turn: 4, flex: 1 }, chest: { turn: 4 }, neck: { turn: -5 }, head: { turn: -6, flex: 4 } },
		arm: { wrist: [0.285, 0.885, -0.1], on: 'chest', pole: [0.25, 0, -1], pron: 65, hand: { flex: 5, dev: 0 }, shrug: 0, prot: -2, fist: 0.55 },
		armR: { wrist: [0.3, 0.905, 0.15], on: 'chest', pole: [0.3, 0, -1], pron: 65, hand: { flex: 8, dev: 0 }, shrug: 0, prot: 4, fist: 0.55 },
		leg: { foot: [-0.02, 0.24], turn: 3 }, legR: { foot: [-0.01, -0.2], turn: 8, heel: 22 },
	},
};
export const RIG_POSE_NAMES = Object.keys(RIG_POSES);
/** The poses the showcase strikes; and those its look at the whole body may stand in. */
const STANCES = ['walk', 'lookBack', 'armsFolded'], CLOSE = ['armsFolded', 'walk'];
/** Where the whole body in each pose is seen well from: round from its own front, to its left, and how far either side (degrees).
 * Seen from elsewhere an arm crosses the face, or a wide stance reads as sitting down. @type {Record<string, number[]>} */
const SEEN = { armsFolded: [0, 60], lookBack: [-128, 15], walk: [0, 100] };
/**
 * The poses the showcase may strike: any of them in which a muscle is seen as well as standing; where it goes over the whole body, only those its looks at the
 * whole body stand in (its close shots stand: its colours stay where they are known). @param {boolean} [whole] @returns {string[]}
 */
export const rigStrikes = (whole = false) => (whole ? CLOSE : STANCES);

// Joint limits, degrees (every pose here keeps within them).
export const RIG_LIMITS = {
	spine: 30, clavElev: 35, clavProt: 30, scapUp: 55, arm: 140, elbow: [0, 150], pron: [-20, 100], wristFlex: [-70, 80], wristDev: [-25, 25],
	thigh: 60, knee: [0, 140], ankle: 35, fingers: [0, 95], tips: [0, 115],
};

/** The spine bone's turn from its angles. */
const spineQ = (/** @type {any} */ a) => qMul(qMul(qAxis([1, 0, 0], a.flex || 0), qAxis([0, 0, -1], a.side || 0)), qAxis([0, 1, 0], a.turn || 0));

/**
 * The world transforms (each { q, t }: x → q x + t) from local turns (one quaternion a bone, about its pivot) and the
 * pelvis' offset. @param {any} K @param {number[][]} local @param {number[]} [root]
 */
export function rigWorld(K, local, root = [0, 0, 0]) {
	const W = new Array(RIG_N);
	for (let b = 0; b < RIG_N; b++) {
		const q = local[b], p = K.pivots[b], par = RIG_BONES[b][1];
		const lt = sub(p, qRot(q, p));
		if (par < 0) W[b] = { q, t: add(lt, root) };
		else { const P = W[par]; W[b] = { q: qMul(P.q, q), t: add(qRot(P.q, lt), P.t) }; }
	}
	return W;
}
const apply = (/** @type {any} */ T, /** @type {any} */ x) => add(qRot(T.q, x), T.t);

// The poses' targets are written for the man's skeleton; on another (the woman's) each is moved from his shoulder by
// her arm's length over his, and the legs' offsets by her leg's: so a hand lands where it would on her.
const SM = SKELETONS.m.joints, ARM_M = Math.hypot(...sub(SM.ELL, SM.GHL)) + Math.hypot(...sub(SM.WRL, SM.ELL)), LEG_M = Math.hypot(...sub(SM.KNL, SM.HIPL)) + Math.hypot(...sub(SM.ANL, SM.KNL));
/** @param {any} K @param {number[]} w */
const armTarget = (K, w) => add(K.J.GHL, scl(sub(w, SM.GHL), (K.lenArm + K.lenFore) / ARM_M));
/** @param {any} K */
const legScale = (K) => (K.lenThigh + K.lenShin) / LEG_M;

/** The arm's solve on the left side: the girdle's share, then the two bones to the wrist target, the elbow to the pole. */
function solveArm(/** @type {any} */ K, /** @type {any} */ local, /** @type {any} */ a, /** @type {any} */ W0, /** @type {any} */ root) {
	const on = W0[B[a.on || 'chest']], T = apply(on, armTarget(K, a.wrist)), chest = W0[B.chest];
	const pole = qRot(chest.q, nrm(a.pole));
	let up = 0;
	for (let it = 0; it < 3; it++) {
		// The girdle: the clavicle up a little and forwards as asked, the scapula turned up by a third of the elevation.
		const clavE = Math.min(15, up * 0.12) + (a.shrug || 0), clavP = (a.prot || 0);
		local[B.clavL] = qMul(qAxis([0, 0, 1], clavE), qAxis([0, -1, 0], clavP));
		local[B.scapL] = qMul(qAxis(K.sN, Math.min(RIG_LIMITS.scapUp, up / 3)), [0, 0, 0, 1]);
		local[B.armL] = [0, 0, 0, 1]; local[B.foreL] = [0, 0, 0, 1];
		const W = rigWorld(K, local, root), S = W[B.scapL], GH = apply(S, K.J.GHL);
		// The elbow's bend: the distance from the shoulder to the wrist the target asks, found along the hinge.
		const d = Math.min(K.lenArm + K.lenFore - 1e-4, Math.hypot(...sub(T, GH)));
		const EL = K.J.ELL, WR = K.J.WRL, GHr = K.J.GHL;
		let lo = 0, hi = RIG_LIMITS.elbow[1];
		for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2, e = add(EL, qRot(qAxis(scl(K.eAx, -1), m), sub(WR, EL))); if (Math.hypot(...sub(e, GHr)) > d) lo = m; else hi = m; }
		const flex = (lo + hi) / 2, hinge = qAxis(scl(K.eAx, -1), flex);
		local[B.foreL] = hinge;
		// The upper arm: the wrist (with the bend) onto the target, then turned round that line so the elbow is towards the pole.
		const E = add(EL, qRot(hinge, sub(WR, EL)));
		const u = qRot(S.q, sub(E, GHr)), v = sub(T, GH), R1 = qFromTo(u, v);
		const vn = nrm(v), f = nrm(sub(pole, scl(vn, dot(pole, vn)))), want = nrm(crs(vn, f));
		const ax = qRot(R1, qRot(S.q, K.eAx)), ap = nrm(sub(ax, scl(vn, dot(ax, vn))));
		const ang = Math.atan2(dot(crs(ap, want), vn), dot(ap, want));
		const Rw = qMul(qAxis(vn, (ang * 180) / Math.PI), R1);
		local[B.armL] = qMul(qMul(qInv(S.q), Rw), S.q);
		// The humerus' elevation from hanging down, for the girdle's next round.
		const dirW = qRot(qMul(S.q, local[B.armL]), K.uH), dn = qRot(chest.q, [0, -1, 0]);
		up = (Math.acos(Math.max(-1, Math.min(1, dot(dirW, dn)))) * 180) / Math.PI;
	}
	local[B.twistL] = qAxis(K.pAx, a.pron || 0);
	const h = a.hand || {};
	local[B.handL] = qMul(qAxis(K.pN, h.dev || 0), qAxis(scl(K.wAx, -1), h.flex || 0));
	// The fist (0 open as at rest, 1 closed): the fingers bent at the knuckles and again at the middle joints.
	const fi = Math.max(0, Math.min(1, a.fist || 0));
	local[B.fingersL] = qAxis(K.fist.ax, 90 * fi); local[B.tipsL] = qAxis(K.fist.ax, 110 * fi);
}
/** The leg's solve on the left side: the ankle to its place on the floor, the knee forwards, the foot flat. */
function solveLeg(/** @type {any} */ K, /** @type {any} */ local, /** @type {any} */ l, /** @type {any} */ W0) {
	const ls = legScale(K), pel = W0[0], HIP = apply(pel, K.J.HIPL);
	// The foot's own turn: turned out as asked, the heel lifted round the ball of the foot (the skeleton's ball, on the floor).
	const out = qAxis([0, 1, 0], l.turn || 0), tip = qAxis([1, 0, 0], l.heel || 0), toe = [0, -K.J.ANL[1], K.ball * ls];
	const T = add(add(K.J.ANL, [l.foot ? l.foot[0] * ls : 0, 0, l.foot ? l.foot[1] * ls : 0]), qRot(out, sub(toe, qRot(tip, toe))));
	const d = Math.min(K.lenThigh + K.lenShin - 1e-4, Math.hypot(...sub(T, HIP)));
	const KN = K.J.KNL, AN = K.J.ANL, HP = K.J.HIPL;
	let lo = 0, hi = RIG_LIMITS.knee[1];
	for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2, e = add(KN, qRot(qAxis(K.kAx, m), sub(AN, KN))); if (Math.hypot(...sub(e, HP)) > d) lo = m; else hi = m; }
	const hinge = qAxis(K.kAx, (lo + hi) / 2);
	const E = add(KN, qRot(hinge, sub(AN, KN)));
	const u = qRot(pel.q, sub(E, HP)), v = sub(T, HIP), R1 = qFromTo(u, v), vn = nrm(v);
	const pole = qRot(out, [0, 0, 1]), f = nrm(sub(pole, scl(vn, dot(pole, vn)))), want = nrm(crs(f, vn));
	const ax = qRot(R1, qRot(pel.q, K.kAx)), ap = nrm(sub(ax, scl(vn, dot(ax, vn))));
	const Rw = qMul(qAxis(vn, (Math.atan2(dot(crs(ap, want), vn), dot(ap, want)) * 180) / Math.PI), R1);
	local[B.thighL] = qMul(qMul(qInv(pel.q), Rw), pel.q);
	local[B.shinL] = hinge;
	// Flat on the floor (or on its toes), turned out as asked: the foot's world turn is that alone.
	const shinW = qMul(qMul(pel.q, local[B.thighL]), hinge);
	local[B.footL] = qMul(qInv(shinW), qMul(out, tip));
}

/**
 * A pose's local turns (28 quaternions) and the pelvis' offset. @param {any} K rigSkeleton(...) @param {string} name
 * sh: whose shading it has (its place among the poses after the first, −1 standing; from one to the next, how far);
 * turn: how far it turns the whole body on the spot (radians). @returns {{ local: number[][], root: number[], turn: number, name: string, sh: number[] }}
 */
export function rigPose(K, name) {
	const P = RIG_POSES[/** @type {keyof typeof RIG_POSES} */ (name)] || RIG_POSES.stand, local = RIG_BONES.map(() => [0, 0, 0, 1]);
	const root = [0, -(P.drop || 0) * legScale(K), 0];
	if (P.spine) for (const [k, a] of Object.entries(P.spine)) local[B[k]] = spineQ(a);
	if (P.pelvis) local[0] = spineQ(P.pelvis);
	// Each side's limbs on the left: the right side's problem mirrored (its spine's turns too), solved, mirrored back.
	const sides = [['L', P.arm, P.leg], ['R', P.armR || P.arm, P.legR || P.leg]];
	for (const [S, arm, leg] of sides) {
		const ml = S === 'R' ? local.map((q, i) => (i <= 5 ? qMir(q) : q)) : local.map((q) => q.slice());
		if (S === 'R') for (let i = 0; i < RIG_N; i++) if (mirrorBone(i) !== i) ml[i] = qMir(local[mirrorBone(i)]);
		const W0 = rigWorld(K, ml, root);
		if (arm) solveArm(K, ml, arm, W0, root);
		if (leg || P.drop) solveLeg(K, ml, leg || {}, W0);
		for (const i of [6, 7, 8, 9, 10, 11, 18, 19, 20, 24, 25]) local[S === 'R' ? mirrorBone(i) : i] = S === 'R' ? qMir(ml[i]) : ml[i];
	}
	// The whole body turned on the spot, round its own upright axis.
	if (P.turn) {
		const q = qAxis([0, 1, 0], P.turn), c = sub([K.mid[0], 0, K.mid[1]], [K.pivots[0][0], 0, K.pivots[0][2]]);
		local[0] = qMul(q, local[0]);
		for (const [i, v] of sub(c, qRot(q, c)).entries()) root[i] += v;
	}
	const at = P === RIG_POSES.stand ? -1 : RIG_POSE_NAMES.indexOf(name) - 1;
	return { local, root, turn: rigTurn(name), name: at < 0 ? 'stand' : name, sh: [at, at, 1] };
}
/** A pose (or anywhere between two) turned on by a radians on the spot, round the body's own upright axis. @param {any} K @param {any} p @param {number} a */
export function rigSpun(K, p, a) {
	const q = qAxis([0, 1, 0], (a * 180) / Math.PI), c = sub([K.mid[0], 0, K.mid[1]], [K.pivots[0][0], 0, K.pivots[0][2]]), r = add(qRot(q, p.root), sub(c, qRot(q, c)));
	return { ...p, local: p.local.map((/** @type {any} */ x, /** @type {number} */ i) => (i ? x : qMul(q, x))), root: r, turn: p.turn + a };
}
/** How far a pose turns the whole body on the spot (radians, to its left). @param {string} name */
export const rigTurn = (name) => ((RIG_POSES[/** @type {keyof typeof RIG_POSES} */ (name)]?.turn || 0) * Math.PI) / 180;
/** The index list for a pose: the tearing triangles (rigWeights' tear) collapsed to a point. @param {Uint32Array} idx @param {{ tear: Uint32Array }} wt */
export function rigTorn(idx, wt) { const out = idx.slice(); for (const k of wt.tear) out[k + 1] = out[k + 2] = out[k]; return out; }
/** Between two poses: each bone's turn eased along the shortest way, the offset straight. @param {number} t 0 … 1 */
export function rigBlend(/** @type {any} */ a, /** @type {any} */ b, t) {
	return { local: a.local.map((/** @type {any} */ q, /** @type {any} */ i) => qSlerp(q, b.local[i], t)), root: a.root.map((/** @type {any} */ v, /** @type {any} */ i) => v + (b.root[i] - v) * t), turn: a.turn + (b.turn - a.turn) * t, name: t >= 1 ? b.name : a.name, sh: [a.sh[a.sh[2] < 0.5 ? 0 : 1], b.sh[1], t] };
}
/** Each bone's dual quaternion (real part, then dual part: 8 floats a bone) for the shaders. @param {any[]} W */
export function rigDq(W, out = new Float32Array(RIG_N * 8)) {
	for (let b = 0; b < RIG_N; b++) {
		const { q, t } = W[b];
		const d = qMul([t[0], t[1], t[2], 0], q);
		out.set([q[0], q[1], q[2], q[3], d[0] * 0.5, d[1] * 0.5, d[2] * 0.5, d[3] * 0.5], b * 8);
	}
	return out;
}
/**
 * The body's points in a pose (as the shaders skin them: the bones' dual quaternions blended), metres, x y z a point; from
 * point from to point to alone, if given (a slice at a time).
 * @param {any} body @param {{ bi: Uint8Array, bw: Uint8Array }} wt @param {Float32Array} dq rigDq(...) @param {Float32Array} [out]
 * @param {number} [from] @param {number} [to]
 */
export function rigSkin(body, wt, dq, out = new Float32Array((body.pos.length / 4) * 3), from = 0, to = body.pos.length / 4) {
	const P = body.pos, bx = body.meta.box, { bi, bw } = wt;
	const sx = bx[3] / 32767, sy = bx[4] / 32767, sz = bx[5] / 32767;
	for (let j = from; j < to; j++) {
		let r0 = 0, r1 = 0, r2 = 0, r3 = 0, d0 = 0, d1 = 0, d2 = 0, d3 = 0, f0 = 0, f1 = 0, f2 = 0, f3 = 0;
		for (let e = 0; e < 4; e++) {
			const w = bw[j * 4 + e] / 255;
			if (!w) continue;
			const o = bi[j * 4 + e] * 8;
			let k = w;
			if (e === 0) { f0 = dq[o]; f1 = dq[o + 1]; f2 = dq[o + 2]; f3 = dq[o + 3]; }
			else if (f0 * dq[o] + f1 * dq[o + 1] + f2 * dq[o + 2] + f3 * dq[o + 3] < 0) k = -w;
			r0 += dq[o] * k; r1 += dq[o + 1] * k; r2 += dq[o + 2] * k; r3 += dq[o + 3] * k;
			d0 += dq[o + 4] * k; d1 += dq[o + 5] * k; d2 += dq[o + 6] * k; d3 += dq[o + 7] * k;
		}
		const l = Math.hypot(r0, r1, r2, r3) || 1;
		r0 /= l; r1 /= l; r2 /= l; r3 /= l; d0 /= l; d1 /= l; d2 /= l; d3 /= l;
		const x = bx[0] + P[j * 4] * sx, y = bx[1] + P[j * 4 + 1] * sy, z = bx[2] + P[j * 4 + 2] * sz;
		// The turn (v + 2 r × (r × v + w v)) and the move (2 (w d − d_w r + r × d)).
		const cx = r1 * z - r2 * y + r3 * x, cy = r2 * x - r0 * z + r3 * y, cz = r0 * y - r1 * x + r3 * z;
		out[j * 3] = x + 2 * (r1 * cz - r2 * cy) + 2 * (r3 * d0 - d3 * r0 + (r1 * d2 - r2 * d1));
		out[j * 3 + 1] = y + 2 * (r2 * cx - r0 * cz) + 2 * (r3 * d1 - d3 * r1 + (r2 * d0 - r0 * d2));
		out[j * 3 + 2] = z + 2 * (r0 * cy - r1 * cx) + 2 * (r3 * d2 - d3 * r2 + (r0 * d1 - r1 * d0));
	}
	return out;
}

// The shaders' part (body3d.js's posed() and posedN(), in every vertex stage that places the body): the bones' dual quaternions
// in a uniform block (two vec4 a bone; binding 0, as a program has it), each point's four bones and weights at locations 4 and
// 5, and the blend (signs matched to the first bone's, so no turn goes the long way round). posed() first, then posedN() for
// the same point's directions. Standing, every bone is at rest and both give back just what they were given.
export const POSE_GLSL = `
layout(std140) uniform Rig { vec4 uDq[${RIG_N * 2}]; vec4 uSh[3]; };
layout(location=4) in uvec4 aBi; layout(location=5) in vec4 aBw;
vec4 rigR, rigD;
vec3 posedN(vec3 v) { return v + 2.0 * cross(rigR.xyz, cross(rigR.xyz, v) + rigR.w * v); }
vec3 posed(vec3 p) {
	vec4 r0 = uDq[aBi.x * 2u];
	rigR = r0 * aBw.x; rigD = uDq[aBi.x * 2u + 1u] * aBw.x;
	vec4 q = uDq[aBi.y * 2u]; float k = dot(r0, q) < 0.0 ? -aBw.y : aBw.y; rigR += q * k; rigD += uDq[aBi.y * 2u + 1u] * k;
	q = uDq[aBi.z * 2u]; k = dot(r0, q) < 0.0 ? -aBw.z : aBw.z; rigR += q * k; rigD += uDq[aBi.z * 2u + 1u] * k;
	q = uDq[aBi.w * 2u]; k = dot(r0, q) < 0.0 ? -aBw.w : aBw.w; rigR += q * k; rigD += uDq[aBi.w * 2u + 1u] * k;
	float l = length(rigR); rigR /= l; rigD /= l;
	return posedN(p) + 2.0 * (rigR.w * rigD.xyz - rigD.w * rigR.xyz + cross(rigR.xyz, rigD.xyz));
}
`;

// A pose's own shading, in the ink look's vertex stage alone: how open a point at rest p is in it, from how open the file has it (ao),
// and how far it has come out of hiding (0 … 1: its muscle's edge then darkens no more there). What a lifted arm uncovers is let
// in further than the truth, as a drawing has it: else the fold of the armpit closes to black. dim: how much of what it hides darkens
// it (none on a hand or a foot: a fist before the belly stays white, or it reads as a knot). uSh: the grid's first node and one
// over its cell; its size and how many poses; the two poses and how far between them, and whether there is any.
export const SHADE_GLSL = `
uniform mediump sampler3D uShade;
float shadeAt(vec3 g, float i) { return i < 0.0 ? 0.0 : (textureLod(uShade, vec3(g.xy, clamp(g.z, 0.5, uSh[1].z - 0.5) + i * uSh[1].z) / vec3(uSh[1].xy, uSh[1].z * uSh[1].w), 0.0).r * 255.0 - 128.0) / ${(SHADE_STEP * SHADE_BYTE).toFixed(1)}; }
vec2 poseShade(vec3 p, float ao, float dim) {
	if (uSh[2].w < 0.5) return vec2(ao, 0.0);
	vec3 g = (p - uSh[0].xyz) * uSh[0].w + 0.5;
	float d = mix(shadeAt(g, uSh[2].x), shadeAt(g, uSh[2].y), uSh[2].z);
	return vec2(d > 0.0 ? max(ao, min(0.85, ao + 3.5 * d)) : max(0.0, ao + dim * d), smoothstep(0.03, 0.12, d));
}`;

// ── A view's poses ── one of these for each view of a body (posesOf): the pose asked for, the bones as they stand now, easing
// from one to the next, and the body as it stands. A body's weights are worked out once, whichever views show it, from its
// sex's field, a bit at a time between the page's own work, and only once a pose is wanted; it stands until they are in. A
// pose moves the body alone: wherever the body has been in one counts as the body (near, box), so nothing brings the view back.

/** How long the page's thread is kept at a time (ms), but for the step in hand. */
const BIT = 6;
/** Steps worked through a bit at a time, the page let in between. Left where they are, and nothing given, once told to stop.
 * @template T @param {Generator<void, T>} steps @param {() => boolean} [stop] @returns {Promise<T | undefined>} */
export async function bitByBit(steps, stop) {
	for (;;) {
		await new Promise((r) => setTimeout(r, 0));
		if (stop?.()) return undefined;
		const t = now();
		do { const r = steps.next(); if (r.done) return r.value; } while (now() - t < BIT);
	}
}
/** @type {Map<string, Promise<any>>} */
const loading = new Map();
/** A weight field (rigBake's bytes, gzipped), fetched and read once per address. @param {string} url @returns {Promise<any>} */
function loadField(url) {
	if (!loading.has(url)) loading.set(url, (async () => {
		const res = await fetch(url, { priority: 'low' });
		if (!res.ok) throw new Error('body3d: ' + res.status);
		return bitByBit(fieldSteps(await unzip(new Uint8Array(await res.arrayBuffer()))));
	})().catch((e) => { loading.delete(url); throw e; }));
	return /** @type {Promise<any>} */ (loading.get(url));
}
/** @typedef {{ K: any, wt: any, shade: ReturnType<typeof shadeOf>, floors: { from: number, stand: Uint32Array, posed: Uint32Array }[], idx: Uint32Array | null, job: Promise<boolean> | null, again: number }} Rigged */
/** @type {WeakMap<any, Rigged>} */
const RIGS = new WeakMap();
/** A body's weights once they are in, and its own skeleton with them. @param {any} b @returns {Rigged} */
function rigOf(b) {
	let r = RIGS.get(b);
	if (!r) RIGS.set(b, (r = { K: null, wt: null, shade: null, floors: [], idx: null, job: null, again: 0 }));
	return r;
}
/** A body's weights (rigOf(b).wt), worked out once. True once they are in; false if they cannot be had (tried again half a minute
 * on, or with the next pose picked). @param {any} b @param {string | undefined} url its sex's field @returns {Promise<boolean>} */
function weigh(b, url) {
	const r = rigOf(b);
	if (r.wt) return Promise.resolve(true);
	if (r.job) return r.job;
	if (performance.now() < r.again) return Promise.resolve(false);
	return (r.job = (async () => {
		const F = rigFieldOf(b.meta.sex) || (url ? await loadField(url) : null);
		if (!F) return false;
		const wt = await bitByBit(weighSteps(b, r, F));
		// The slot floor's own stretches of the index list, as they are and with what would tear drawn as nothing.
		r.floors = b.parts.filter((/** @type {any} */ p) => p.nt && ruleOf(p)[0] === 'fill').map((/** @type {any} */ p) => {
			const from = p.i0, n = p.nt * 3, stand = b.idx.subarray(from, from + n), posed = stand.slice();
			for (const k of wt.tear) if (k >= from && k < from + n) posed[k - from + 1] = posed[k - from + 2] = posed[k - from];
			return { from, stand, posed };
		});
		r.shade = F.shade || null; r.wt = wt;
		return true;
	})().catch(() => false).then((ok) => { r.job = null; if (!ok) r.again = performance.now() + 30000; return ok; }));
}
/** A body as it stands in pose p, for what reads its points (decode.js hitData: a ray, what the view keeps in the frame, the
 * showcase's places): those points, its parts' boxes round them, and nothing that would tear; the rest its own. Where the pose
 * turns the whole body, a copy of it turned back too (straight), which the showcase is planned on.
 * @param {any} b @param {any} p rigPose's @param {number} turn how far the pose turns the whole body @returns {Generator<void, any>} */
function* standSteps(b, p, turn) {
	const m = b.meta.box, r = rigOf(b), W = rigDq(rigWorld(r.K, p.local, p.root)), NV = b.pos.length / 4, Q = new Float32Array(NV * 3), step = Math.max(1, Math.ceil(NV / 3000));
	const T = turn ? new Float32Array(NV * 3) : null, c = Math.cos(turn), s = Math.sin(turn);
	for (let a = 0; a < NV; a += FEW) {
		const e = Math.min(NV, a + FEW);
		rigSkin(b, r.wt, W, Q, a, e);
		// Up and to the front from the body's middle, as hitData has them.
		for (let i = a * 3; i < e * 3; i += 3) {
			Q[i + 1] -= m[1]; Q[i + 2] -= m[2];
			if (T) { const x = Q[i] - m[0], z = Q[i + 2]; T[i] = m[0] + c * x - s * z; T[i + 1] = Q[i + 1]; T[i + 2] = s * x + c * z; }
		}
		yield;
	}
	/** @type {number[][][]} */ const boxes = [];
	/** @type {number[]} */ const S = [];
	for (const p of b.parts) {
		const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
		for (let j = p.v0 * 3, e = j + p.nv * 3; j < e; j += 3) for (let a = 0; a < 3; a++) { const x = Q[j + a]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
		boxes.push([lo, hi]);
		if (p.kind !== 5) for (let j = p.v0; j < p.v0 + p.nv; j += step) S.push(Q[j * 3], Q[j * 3 + 1], Q[j * 3 + 2]);
		yield;
	}
	r.idx ??= rigTorn(b.idx, r.wt);
	const x = Object.assign(Object.create(b), { idx: r.idx, boxes, hit: { P: Q, boxes, S: new Float32Array(S), K: hitData(b).K }, places: null, nogo: null, spots: null, turn, straight: null });
	if (T) x.straight = Object.assign(Object.create(x), { hit: { ...x.hit, P: T }, places: null, nogo: null });
	return x;
}
/** A point turned by t about the upright axis x = x0, z = 0 (to the body's left, as a pose turns it). @param {ArrayLike<number>} q @param {number} t @param {number} [x0] */
const spun = (q, t, x0 = 0) => { const c = Math.cos(t), s = Math.sin(t), x = q[0] - x0; return [x0 + c * x + s * q[2], q[1], c * q[2] - s * x]; };
/**
 * A view's poses. What it hands in: gl() its context, body() the body it shows (the light one), url(sex) that sex's field,
 * wanted whether poses will be asked for (the weights then worked out once the body is drawn, before the first), still no
 * motion wanted; plans(b) the steps that work out
 * where its muscles lie for the showcase (if it has one), stood() once the body's points in its pose are in, wake() when there is something to draw.
 * @param {{ gl: () => WebGL2RenderingContext | null, body: () => any, url: (sex: string) => string | undefined, wanted: boolean, still: boolean, plans?: (b: any, as: any) => Generator<void, void>, stood: () => void, wake: () => void }} view
 */
export function posesOf(view) {
	let name = 'stand', wanted = view.wanted;
	/** The body it was last posed for; those whose weights it waits for. @type {any} */ let who = null;
	/** @type {Set<any>} */ const owed = new Set();
	/** The pose as it stands (null: standing), where it set off from and where it goes; how far it has gone (0 … 1), over how many seconds. @type {any} */
	let now = null, from = /** @type {any} */ (null), to = /** @type {any} */ (null), gone = 1, over = 0.7;
	/** Whether the showcase says how far it has gone (lead), rather than the time it takes; whether what it is led into next sets off from the bones as they stand,
	 * into whatever pose it is (afresh). */
	let led = false, fresh = false;
	/** How far it has come as it is eased (0 … 1). */
	const eased = () => (gone >= 1 ? 1 : led ? gone : gone < 0.5 ? 4 * gone ** 3 : 1 - (-2 * gone + 2) ** 3 / 2);
	/** How far round the lamp that throws the body's shadow went with it as it was spun (spin), as it set off from there; and how much of that is left: all gone as
	 * the body stands. */
	let lamp = 0;
	const lampNow = () => lamp * (1 - eased());
	const rest = rigDq(RIG_BONES.map(() => ({ q: [0, 0, 0, 1], t: [0, 0, 0] })));
	/** What the shaders' block holds: the bones, then whose shading (uSh). */
	const blk = new Float32Array(RIG_N * 8 + 12), dq = blk.subarray(0, RIG_N * 8), sh = blk.subarray(RIG_N * 8);
	dq.set(rest);
	/** Each sex's shading on the GPU, and the one there now. @type {Map<any, WebGLTexture | null>} */ const shades = new Map();
	/** @type {any} */ let shaded = null;
	/** The bones' block on the GPU. @type {WebGLBuffer | null} */ let block = null;
	/** The body in its pose (standSteps), once its points are in; which of them were asked for last. @type {any} */ let stood = null;
	let asked = 0, got = 0, moves = 0;
	/** Its points in the poses made ready beforehand (ready), for the showcase to work its shots out from; whose they are. @type {Map<string, any>} */
	let kept = new Map();
	/** @type {any} */ let keptOf = null;
	let making = false;

	/** The bones as pose p has them (null: standing), from the next frame on. @param {any} p */
	function put(p) {
		now = p; moves++;
		if (p) rigDq(rigWorld(rigOf(who).K, p.local, p.root), dq); else dq.set(rest);
		tell();
	}
	/** The block as the bones and the shading stand now. */
	function tell() {
		if (now && shaded) { sh.set(now.sh, 8); sh[11] = 1; } else sh[11] = 0;
		const g = view.gl();
		if (g && block) { g.bindBuffer(g.UNIFORM_BUFFER, block); g.bufferSubData(g.UNIFORM_BUFFER, 0, blk); }
	}
	/** The shading of the body about to be drawn on its unit, made the first time (a body without any: none). @param {WebGL2RenderingContext} g @param {any} s shadeOf's, or null */
	function shadeWith(g, s) {
		if (shaded === s) return;
		shaded = s;
		if (s) {
			g.activeTexture(g.TEXTURE0 + SHADE_UNIT);
			const t = shades.get(s);
			if (t) g.bindTexture(g.TEXTURE_3D, t);
			else {
				const bytes = new Uint8Array(s.data.length), x = g.createTexture();
				for (let i = 0; i < bytes.length; i++) bytes[i] = 128 + SHADE_BYTE * s.data[i];
				shades.set(s, x); g.bindTexture(g.TEXTURE_3D, x); cube(g, s.n[0], s.n[1], s.n[2] * s.count, bytes);
			}
			g.activeTexture(g.TEXTURE0);
			sh.set([s.lo[0], s.lo[1], s.lo[2], 1 / s.cell, s.n[0], s.n[1], s.n[2], s.count]);
		}
		tell();
	}
	/** @param {WebGL2RenderingContext} g @param {number} w @param {number} h @param {number} d @param {Uint8Array} bytes */
	function cube(g, w, h, d, bytes) {
		g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
		g.texImage3D(g.TEXTURE_3D, 0, g.R8, w, h, d, 0, g.RED, g.UNSIGNED_BYTE, bytes);
		g.pixelStorei(g.UNPACK_ALIGNMENT, 4);
		for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_R, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_3D, k, v);
	}
	/** A body's weights, then (if it is the one shown) the pose asked for meanwhile. @param {any} b */
	function wait(b) {
		if (owed.has(b)) return;
		owed.add(b);
		weigh(b, view.url(b.meta.sex)).then((ok) => {
			owed.delete(b);
			if (!ok || name === 'stand') return;
			if (view.body() === b) go(0.7);
			view.wake();
		});
	}
	/** On into the pose asked for over s seconds (0, or with no motion wanted: at once). @param {number} s */
	function go(s) {
		const b = view.body();
		if (!b || (name === 'stand' && !now)) return;
		const r = rigOf(b);
		// (Only once its weights are in: until then it is drawn standing, its bones put back as for any new one.)
		if (!r.wt) { wait(b); return; }
		lamp = lampNow(); who = b; led = fresh = false;
		to = rigPose(r.K, name); from = now || rigPose(r.K, 'stand');
		if (s > 0 && !view.still) { gone = 0; over = s; now = from; } else { gone = 1; put(name === 'stand' ? null : to); }
		points(b);
	}
	/** @param {any} b @param {any} p @param {string} n */
	function* standing(b, p, n) {
		const x = yield* standSteps(b, p, rigTurn(n));
		if (view.plans) yield* view.plans(x.straight || x, x);
		return x;
	}
	/** The body's points in the pose it goes to, a bit at a time (at once where they were made ready), then told (view.stood). @param {any} b */
	async function points(b) {
		const mine = ++asked, n = name, p = to, had = n === 'stand' ? null : keptOf === b ? kept.get(n) : undefined;
		const x = had !== undefined ? had : await bitByBit(standing(b, p, n), () => mine !== asked);
		if (mine !== asked || view.body() !== b) return;
		got = mine;
		stood = x || null;
		view.stood();
	}
	return {
		/** Into a pose by its key in RIG_POSES (any other: standing) over s seconds. @param {string} n @param {number} s */
		to(n, s) {
			name = n in RIG_POSES ? n : 'stand'; wanted = true;
			const b = view.body();
			if (b) { rigOf(b).again = 0; go(s); }
		},
		/** The pose eased on by dt seconds: whether the bones moved. @param {number} dt */
		step(dt) {
			if (gone >= 1 || led) return false;
			gone = Math.min(1, gone + dt / over);
			put(gone < 1 ? rigBlend(from, to, eased()) : to.name === 'stand' ? null : to);
			return true;
		},
		/** Led into a pose: k of the way there (0 … 1) from the one it was in as this was first asked. @param {string} n @param {number} k */
		lead(n, k) {
			const b = view.body();
			if (!b) return;
			if (n !== name || fresh) {
				name = n; wanted = true;
				const r = rigOf(b);
				if (!r.wt) { if (n !== 'stand') wait(b); return; }
				lamp = lampNow(); who = b; led = true; fresh = false; gone = 0;
				to = rigPose(r.K, n); from = now || rigPose(r.K, 'stand');
				points(b);
			}
			if (!led || gone >= 1) return;
			gone = Math.min(1, k);
			put(gone < 1 ? rigBlend(from, to, gone) : to.name === 'stand' ? null : to);
		},
		/** What it is led into next sets off from the bones as they stand, though it be the pose it was already on its way into. */
		afresh() { fresh = led && gone < 1; },
		/** Turned on by a radians on the spot, at once, and the lamp with it: for a view that goes round as far in the same frame, so nothing is seen to move. @param {number} a */
		spin(a) { if (now && a) { lamp = (lampNow() + a) / (1 - eased() || 1); put(rigSpun(rigOf(who).K, now, a)); } },
		/** How far it stands turned on the spot now, from where it faces at rest (radians); and how far round the lamp is from its own place. */
		turn: () => (now ? now.turn : 0),
		lamp: lampNow,
		/** On its way into a pose, or out of one. */
		easing: () => gone < 1,
		/** The bones as they stand, as the shaders have them (rigDq). */
		bones: () => dq,
		/** Another number each time the bones have moved, for what is kept of how they lie. */
		moved: () => moves,
		/** Whether the body's points in these poses are in, for the showcase to work its shots out from; made ready, a bit at a time, if not. @param {string[]} names @returns {boolean} */
		ready(names) {
			const b = view.body();
			if (!b) return false;
			wanted = true;
			if (keptOf !== b) { keptOf = b; kept = new Map(); }
			const need = [...new Set(names)].filter((n) => n !== 'stand' && n in RIG_POSES && !kept.has(n)), r = rigOf(b), into = kept;
			if (!need.length) return true;
			if (!r.wt) wait(b);
			else if (!making) {
				making = true;
				// Those no longer wanted let go.
				for (const n of [...into.keys()]) if (!names.includes(n) && n !== name) into.delete(n);
				(async () => {
					for (const n of need) {
						const x = await bitByBit(standing(b, rigPose(r.K, n), n), () => kept !== into);
						if (kept !== into) return;
						into.set(n, x);
					}
				})().catch(() => {}).finally(() => { making = false; });
			}
			return false;
		},
		/** The body in a pose made ready (null: not yet). @param {string} n */
		had: (/** @type {string} */ n) => (keptOf === view.body() && kept.get(n)) || null,
		/** Standing in the pose asked for (or at rest), its points there in: what as() gives is the body as it is seen. */
		stands: () => gone >= 1 && got === asked,
		/** In a pose, or on its way into or out of one. */
		on: () => now !== null,
		/** The unit the poses' shading is on, for the shader that reads it. */
		shadeUnit: SHADE_UNIT,
		/** A context just made: the bones' block, and what a body without weights goes by (its first bone alone). @param {WebGL2RenderingContext} g */
		made(g) {
			block = g.createBuffer(); g.bindBuffer(g.UNIFORM_BUFFER, block); g.bufferData(g.UNIFORM_BUFFER, blk, g.DYNAMIC_DRAW); g.bindBufferBase(g.UNIFORM_BUFFER, 0, block);
			// (Something on the shading's unit from the start: a shader that may read it wants it there.)
			shades.clear(); shaded = null; sh[11] = 0;
			g.activeTexture(g.TEXTURE0 + SHADE_UNIT); g.bindTexture(g.TEXTURE_3D, g.createTexture()); cube(g, 1, 1, 1, new Uint8Array([128])); g.activeTexture(g.TEXTURE0);
			g.vertexAttribI4ui(4, 0, 0, 0, 0); g.vertexAttrib4f(5, 1, 0, 0, 0);
		},
		/** Before body b is drawn from its buffers s: its bones and weights on them once they are in, and the slot floor as the pose
		 * has it. A body newly shown stands until it has them, then goes into the pose the last one was in. @param {any} s @param {any} b */
		wear(s, b) {
			const g = view.gl();
			if (!g || !wanted) return;
			if (b === view.body() && b !== who) {
				who = b; kept = new Map(); keptOf = null; stood = null; gone = 1; got = ++asked;
				rigOf(b).again = 0; // (Weights that could not be had for it before are asked for at once: a body at rest draws nothing more to ask with.)
				if (now) put(null);
				if (rigOf(b).wt) go(0);
			}
			const r = rigOf(b);
			if (!r.wt) { wait(b); return; }
			shadeWith(g, r.shade);
			if (!s.rigged) {
				const ids = g.createBuffer(), ws = g.createBuffer();
				s.bufs.push(ids, ws);
				g.bindVertexArray(s.vao);
				g.bindBuffer(g.ARRAY_BUFFER, ids); g.bufferData(g.ARRAY_BUFFER, r.wt.bi, g.STATIC_DRAW); g.enableVertexAttribArray(4); g.vertexAttribIPointer(4, 4, g.UNSIGNED_BYTE, 0, 0);
				g.bindBuffer(g.ARRAY_BUFFER, ws); g.bufferData(g.ARRAY_BUFFER, r.wt.bw, g.STATIC_DRAW); g.enableVertexAttribArray(5); g.vertexAttribPointer(5, 4, g.UNSIGNED_BYTE, true, 0, 0);
				g.bindVertexArray(null);
				s.rigged = true; s.torn = false;
			}
			const torn = now !== null;
			if (s.torn === torn) return;
			s.torn = torn;
			g.bindVertexArray(s.vao);
			for (const f of r.floors) g.bufferSubData(g.ELEMENT_ARRAY_BUFFER, f.from * 4, torn ? f.posed : f.stand);
			g.bindVertexArray(null);
		},
		/** Whether the detailed body b can be drawn in the light one's place as it stands now: in a pose, once its own weights are in. @param {any} b */
		fits(b) {
			if (!wanted || rigOf(b).wt) return true;
			wait(b);
			return now === null;
		},
		/** The body as it stands in its pose, for what reads its points; itself while it stands (or until its points there are in). @param {any} b */
		as: (b) => (stood && Object.getPrototypeOf(stood) === b ? stood : b),
		/** The body standing (seen well from about the turn at rest), then as it stands in each of these poses that is ready, for the showcase's plan
		 * (edit.js Posed). @param {string[]} names @param {number} start @returns {{ n: string, b: any, turn: number, seen: number[] }[]} */
		bodies(names, start) {
			const b = view.body(), had = names.filter((n) => keptOf === b && kept.get(n));
			return [{ n: 'stand', b, turn: 0, seen: [start, Math.PI / 3] }, ...had.map((n) => ({ n, b: kept.get(n), turn: rigTurn(n), seen: SEEN[n].map((x) => x * D2R) }))];
		},
	};
}
