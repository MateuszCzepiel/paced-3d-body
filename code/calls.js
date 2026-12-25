// calls.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ Call-outs beside the 3D body ═══ what the page says of a muscle, on a small tag beside the body with a line to it, while the body
// stands whole and its edit isn't playing. The engine says where
// each muscle is, frame by frame (body3d.js setCalls); this says where each tag goes; BodyCalls.svelte draws them. Pure, so it can be
// checked with no browser.
// A tag holds still. Its line goes to one fixed point of its muscle, chosen as it comes up. They are laid only while the body
// stands still (placeCalls); while it moves none comes and none shifts, and each line's end goes with its own point of the body; once that has turned
// away the line goes, and the tag a little later (keepCalls), unless the body stops first with its muscle still to be seen: then it stays up just
// where it is and only its line is drawn again. It needs room only where it lies itself, so in a window taller than it is wide, where the
// hands reach too far out for one beside them, the tags stand by the shoulders and the legs.

/** A tag's height, the gap between two, how far it stays from the page's edge, how far down it its line comes in, how long that line's level
 * end is, and the most of them on a side (px). */
export const CALL_H = 70, CALL_GAP = 8, CALL_EDGE = 12, CALL_PORT = 35, CALL_LEAD = 8, CALLS_A_SIDE = 3;
/** How far past the body's middle a tag's point may be for it to come on that side, and for it to stay there (px). */
const MIDDLE = [18, 34];
/** How much of a muscle must show for a tag to come (of the most any view shows of it); how far its point must face the eye for it to stay (1
 * straight at it), standing still and while it moves; how long that may be gone before the line goes (ms: an arm going by takes none away), and before the
 * tag does. */
const SEEN = 0.25, STAYS = [0.2, 0.06], LOST = 110, HANGS = 900;
/** How far a tag's ring keeps from another's, and its line from another's ring (px): to come, and to stay. */
const APART = [15, 10], PAST = [9, 6.5];
/** How far a tag keeps from the body (px): to come, to stay, and while it moves. How much further up or down its point may go than it was when
 * the tag came (px). How finely the free places down a side are looked for (px). */
const CLEAR = [12, 1, 0], GONE = 60, FINELY = 6;

/**
 * @typedef {{ x: number, y: number, out: number, f?: number }} Spot a point in the thick of one side of a muscle on the canvas (px), how much of
 *   it is seen (0 none … 1 the most any view shows of it), and which point of it that is (its number)
 * @typedef {{ on: boolean, w: number, h: number, left: number, right: number, at: Record<string, Spot[]>, moving?: boolean, still?: boolean, now?: number, of?: number, where?: (key: string, i: number, f: number) => Spot | null, over?: (x: number, y: number) => boolean, free?: (side: number, y0: number, y1: number) => number }} CallState
 *   moving: the body is on the move, or has only just stopped (still), `at` left empty; now: the frame's clock (ms); of: which body, in which pose; where: a point of side i of a
 *   muscle as it is now, out how far it faces the eye (none: something is in front of it); left, right: the body's own edges on the canvas
 *   (px); over: whether the body is at a place on it; free: how far in from a side of the page the body starts between two heights (px)
 * @typedef {{ side: -1 | 1, y: number, x: number, ay: number, far: number, i: number, f: number, lost?: number, bare?: boolean }} Placed the side it is on and its
 *   tag's top, the place its line goes to, how far up or down that was from the line's end when the tag came, which point of which side of
 *   its muscle that is, since when it hasn't been seen (ms, 0: it is), and whether its line has gone for that
 * @typedef {{ key: string, old: boolean, x: number, ay: number, y: number, far: number, i: number, f: number }} On one on a side, being placed
 */

/** How wide a tag is: by the page alone. @param {{ w: number }} s */
export const callWide = (s) => Math.min(124, Math.max(72, Math.round(s.w * 0.225)));
/** A side's tags' edge nearest the body (px across), and where a line turns level on its way into one. @param {{ w: number }} s @param {number} side */
export const callEnd = (s, side) => (side < 0 ? CALL_EDGE + callWide(s) : s.w - CALL_EDGE - callWide(s));
/** @param {{ w: number }} s @param {number} side */
export const callElbow = (s, side) => callEnd(s, side) - side * CALL_LEAD;

/** Whether a tag at that height is clear of the body, by so much. @param {CallState} s @param {number} side @param {number} y @param {number} by */
const clearOf = (s, side, y, by) => (s.free ? s.free(side, y, y + CALL_H) : side < 0 ? s.left : s.w - s.right) >= CALL_EDGE + callWide(s) + by;
/** Where the point of a tag that is up is now (null: nowhere). @param {CallState} s @param {string} key @param {Placed} c */
const pointOf = (s, key, c) => (s.where ? s.where(key, c.i, c.f) : s.at[key]?.[c.i]) || null;

/** Every order of n things (3 at the most). @param {number} n @returns {number[][]} */
const orders = (n) => (n < 2 ? [[0].slice(0, n)] : n === 2 ? [[0, 1], [1, 0]] : [[0, 1, 2], [1, 0, 2], [0, 2, 1], [1, 2, 0], [2, 0, 1], [2, 1, 0]]);
/** Every way to share n things, in order, between places that hold so many each. @param {number} n @param {number[]} hold @returns {number[][]} */
const shares = (n, hold) => (!hold.length ? (n ? [] : [[]]) : Array.from({ length: Math.min(n, hold[0]) + 1 }, (_, i) => i).flatMap((i) => shares(n - i, hold.slice(1)).map((rest) => [i, ...rest])));
/** How far (x, y) is from the line from (ax, ay) to (bx, by). */
const fromLine = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ ax, /** @type {number} */ ay, /** @type {number} */ bx, /** @type {number} */ by) => {
	const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

/**
 * While the body moves: the tags that are up, each just where it is, its line's end gone with its own point of the body. One whose point has turned
 * away or been covered for more than a moment, or gone well past the body's middle or off the page, loses its line (bare), and a little later goes
 * itself; one whose own place the body has come over goes at once. None comes, none shifts and no line comes back until the body stands still.
 * @param {CallState} s @param {Record<string, Placed>} was @returns {Record<string, Placed>}
 */
export function keepCalls(s, was) {
	/** @type {Record<string, Placed>} */ const out = {};
	if (!s.on) return out;
	const mid = (s.left + s.right) / 2, now = s.now || 0;
	for (const [key, c] of Object.entries(was)) {
		if (!clearOf(s, c.side, c.y, CLEAR[2])) continue;
		const p = pointOf(s, key, c), seen = !!p && p.out > STAYS[1] && p.x >= 0 && p.x <= s.w && p.y >= 0 && p.y <= s.h && (p.x - mid) * c.side >= -MIDDLE[1];
		const lost = seen && !c.bare ? 0 : c.lost || now;
		// (One still up as the body stops is left for placeCalls to say.)
		if (!lost || s.still || now - lost < HANGS) out[key] = { ...c, ...(p && { x: p.x, ay: p.y }), lost, bare: c.bare || (!!lost && now - lost >= LOST) };
	}
	return out;
}

/**
 * While the body stands still, where each tag goes: the ones that matter most first (the order of `keys`), each on the side its muscle is seen
 * on, the fuller side last (or shared between the two however the most of them find room), never two over each other, never over the body or off the page, no line over another's ring or across another's
 * line. One already up keeps its point while that is seen on its side, and its very place while that does (above), also with another point once its
 * own has gone; a new one only takes room left over, and needs a little more of it than one that is up.
 * @param {CallState} s @param {string[]} keys @param {Record<string, Placed>} [was] where they are @returns {Record<string, Placed>}
 */
export function placeCalls(s, keys, was = {}) {
	/** @type {Record<string, Placed>} */ const out = {};
	if (!s.on) return out;
	const mid = (s.left + s.right) / 2, pad = Math.round(s.h * 0.07), low = s.h - pad - CALL_H, step = CALL_H + CALL_GAP, end = { '-1': callElbow(s, -1), 1: callElbow(s, 1) };
	/** The stretches down a side that are free, as a tag's top from and to: clear of the body and of the tags that stay.
	 * @param {-1 | 1} side @param {On[]} stay @returns {number[][]} */
	const free = (side, stay) => {
		const at = [low, ...stay.flatMap((c) => [c.y - step, c.y + step])]; for (let y = pad; y < low; y += FINELY) at.push(y);
		/** @type {number[][]} */ const all = []; let on = false;
		for (const y of at.filter((y) => y >= pad && y <= low).sort((a, b) => a - b)) {
			const yes = stay.every((c) => Math.abs(c.y - y) >= step) && clearOf(s, side, y, CLEAR[0]);
			if (yes && on) all[all.length - 1][1] = y; else if (yes) all.push([y, y]);
			on = yes;
		}
		return all;
	};
	/** The best places for a side's tags that don't stay, between those that do: each with its line coming in a little over its muscle's height,
	 * pushed down clear of the one over it, then back up off the bottom, in the order and the stretches that draw the shortest lines (so none
	 * crosses another). None if they don't fit. @param {-1 | 1} side @param {On[]} on @param {On[]} stay @returns {On[] | null} */
	const lay = (side, on, stay) => {
		const open = free(side, stay), hold = open.map(([a, b]) => Math.floor((b - a) / step) + 1);
		/** @type {number[] | null} */ let best = null; let least = Infinity;
		for (const share of shares(on.length, hold)) for (const order of orders(on.length)) {
			/** @type {number[]} */ const ys = []; let cost = 0;
			share.forEach((n, g) => {
				const at = ys.length; let [y, z] = open[g];
				for (const i of order.slice(at, at + n)) { y = Math.max(y, Math.round(on[i].ay - CALL_H * 0.6)); ys.push(y); y += step; }
				for (let i = ys.length - 1; i >= at; i--, z -= step) ys[i] = Math.min(ys[i], z);
			});
			order.forEach((i, j) => { cost += Math.hypot(on[i].x - end[side], on[i].ay - ys[j] - CALL_PORT); });
			if (cost < least) { least = cost; best = on.map((_, i) => ys[order.indexOf(i)]); }
		}
		return best && on.map((c, i) => { const y = /** @type {number[]} */ (best)[i]; return { ...c, y, far: Math.abs(y + CALL_PORT - c.ay) }; });
	};
	/** Whether two keep clear of each other. @param {On} a @param {number} ea where its line turns level @param {On} b @param {number} eb */
	const apart = (a, ea, b, eb) => {
		const i = a.old && b.old ? 1 : 0, ya = a.y + CALL_PORT, yb = b.y + CALL_PORT;
		if (Math.hypot(a.x - b.x, a.ay - b.ay) < APART[i] || fromLine(b.x, b.ay, a.x, a.ay, ea, ya) < PAST[i] || fromLine(a.x, a.ay, b.x, b.ay, eb, yb) < PAST[i]) return false;
		const turn = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ qx, /** @type {number} */ qy, /** @type {number} */ x, /** @type {number} */ y) => (qx - px) * (y - py) - (qy - py) * (x - px) > 0;
		return turn(a.x, a.ay, ea, ya, b.x, b.ay) === turn(a.x, a.ay, ea, ya, eb, yb) || turn(b.x, b.ay, eb, yb, a.x, a.ay) === turn(b.x, b.ay, eb, yb, ea, ya);
	};
	/** A point of a muscle's on the canvas, and which it is. @typedef {{ x: number, y: number, i: number, f: number }} At */
	const seen = keys.flatMap((key) => {
		const old = was[key], p = old && pointOf(s, key, old), holds = !!p && p.out > STAYS[0] && p.y > 0 && p.y < s.h && (p.x - mid) * old.side >= -MIDDLE[1];
		/** @type {At[]} */ const at = (s.at[key] || []).flatMap((q, i) => (q.out > SEEN && q.y > 0 && q.y < s.h ? [{ x: q.x, y: q.y, i, f: q.f ?? 0 }] : []));
		// 0 stays on its own point, 1 its point has gone, 2 new, 3 its own point no good where it is, so another. near: where one with another point is up already.
		/** @type {At | null} */ const own = p && holds ? { x: p.x, y: p.y, i: old.i, f: old.f } : null;
		return [...(own ? [{ key, old, l: own, r: own, rank: 0, near: old }] : []), ...(at.length ? [{ key, old: undefined, l: at.reduce((a, q) => (q.x < a.x ? q : a)), r: at.reduce((a, q) => (q.x > a.x ? q : a)), rank: own ? 3 : old ? 1 : 2, near: old }] : [])];
	}).sort((a, b) => a.rank - b.rank);
	/** A side's tags: those that stay just where they are, and the rest. @typedef {{ '-1': { stay: On[], loose: On[] }, 1: { stay: On[], loose: On[] } }} Up */
	/** @type {Up} */ let up = { '-1': { stay: [], loose: [] }, 1: { stay: [], loose: [] } };
	const all = (/** @type {-1 | 1} */ side) => [...up[side].stay, ...up[side].loose];
	/** All of them laid, the new ones in `first` tried on the side it says first; how many of them found room (what matters more counting a little
	 * more), then how short their lines are. @param {Record<string, -1 | 1>} first */
	const way = (first) => {
		up = { '-1': { stay: [], loose: [] }, 1: { stay: [], loose: [] } };
		for (const { key, old, l, r, near } of seen) {
			// (One that could not stay on its own point, tried again as a new one.)
			if ([...all(-1), ...all(1)].some((c) => c.key === key)) continue;
			const nl = all(-1).length, nr = all(1).length, past = MIDDLE[old ? 1 : 0], can = { '-1': nl < CALLS_A_SIDE && l.x <= mid + past, 1: nr < CALLS_A_SIDE && r.x >= mid - past };
			/** @type {(-1 | 1)[]} */ const sides = old ? [old.side] : near ? (near.side < 0 ? [-1, 1] : [1, -1]) : first[key] ? (first[key] < 0 ? [-1, 1] : [1, -1]) : (nl !== nr ? nl < nr : mid - l.x >= r.x - mid) ? [-1, 1] : [1, -1];
			sides.some((side) => {
				if (!can[side]) return false;
				const p = side < 0 ? l : r, { stay, loose } = up[side], others = all(side < 0 ? 1 : -1), c = { key, old: false, x: p.x, ay: p.y, y: 0, far: 0, i: p.i, f: p.f };
				const still = near && near.side === side && near.y >= 0 && near.y + CALL_H <= s.h && clearOf(s, side, near.y, CLEAR[1]) && Math.abs(near.y + CALL_PORT - p.y) <= near.far + GONE && stay.every((d) => Math.abs(d.y - near.y) >= step);
				// Just where it is, if that still does; else in the best place there is for it.
				return [...(still ? [{ stay: [...stay, { ...c, old: !!old, y: near.y, far: near.far }], loose }] : []), { stay, loose: [...loose, c] }].some((put) => {
					const laid = lay(side, put.loose, put.stay), now = laid && [...put.stay, ...laid];
					if (!now || !now.every((a, i) => now.every((b, j) => j <= i || apart(a, end[side], b, end[side])) && others.every((b) => apart(a, end[side], b, end[side < 0 ? 1 : -1])))) return false;
					up[side] = { stay: put.stay, loose: laid };
					return true;
				});
			});
		}
		const on = /** @type {const} */ ([-1, 1]).flatMap((side) => all(side).map((c) => ({ c, side })));
		return on.reduce((n, { c, side }) => n + 1 + (keys.length - keys.indexOf(c.key)) / 100 - Math.hypot(c.x - end[side], c.ay - c.y - CALL_PORT) / 1e6, 0);
	};
	// As they come; and if one found no room, every other way to share those that could stand on either side.
	let most = way({}), best = up;
	const free2 = seen.filter((x) => !x.near && x.l.x <= mid + MIDDLE[0] && x.r.x >= mid - MIDDLE[0]).slice(0, 5);
	if (all(-1).length + all(1).length < Math.min(2 * CALLS_A_SIDE, new Set(seen.map((x) => x.key)).size)) for (let m = 0; m < 1 << free2.length; m++) {
		const n = way(Object.fromEntries(free2.map((x, i) => [x.key, (m >> i) & 1 ? 1 : -1])));
		if (n > most) { most = n; best = up; }
	}
	up = best;
	for (const side of /** @type {const} */ ([-1, 1])) for (const { key, x, ay, y, far, i, f } of all(side)) out[key] = { side, x, ay, y, far, i, f, lost: 0 };
	return out;
}

/** A tag's line: from the muscle out to where it turns level, then into the tag's side. @param {CallState} s @param {Placed} c */
export const callLine = (s, c) => `M${c.x.toFixed(1)} ${c.ay.toFixed(1)}L${callElbow(s, c.side)} ${c.y + CALL_PORT}L${callEnd(s, c.side)} ${c.y + CALL_PORT}`;
/** A tag's outline, in two halves: from where its line comes in, over the tag and under it, to the middle of its far side.
 * @param {CallState} s @param {Placed} c @returns {string[]} */
export function callFrame(s, c) {
	const i = callEnd(s, c.side) + c.side * 0.5, o = (c.side < 0 ? CALL_EDGE : s.w - CALL_EDGE) - c.side * 0.5, p = c.y + CALL_PORT, R = 10;
	const half = (/** @type {number} */ e, /** @type {number} */ d, /** @type {number} */ turn) => `M${i} ${p}V${e + d * R}A${R} ${R} 0 0 ${turn} ${i + c.side * R} ${e}H${o - c.side * R}A${R} ${R} 0 0 ${turn} ${o} ${e + d * R}V${p}`;
	return [half(c.y + 0.5, 1, c.side < 0 ? 0 : 1), half(c.y + CALL_H - 0.5, -1, c.side < 0 ? 1 : 0)];
}

// ── In the edit ── In two or three of its shots the body stands to the left and one muscle's tag, larger, at the right. Its place is the page's
// alone (bigAt), so the edit's plan (edit.js) can keep the body clear of it.
/** The large tag's size, and how far down it its line comes in (px). */
export const BIG_W = 132, BIG_H = 104, BIG_PORT = 32;
/** Where the large tag stands on a canvas so wide and tall: its corner (px). @param {number} w @param {number} h */
export const bigAt = (w, h) => ({ x: w - CALL_EDGE - BIG_W, y: Math.round(h / 2 - BIG_H * 0.66) });
/** The large tag's line, from its muscle to where it turns level and into the tag; and its outline, in two halves from there as a small one's.
 * @param {{ x: number, y: number, left: number, top: number }} t @returns {string[]} */
export function bigLines(t) {
	const i = t.left - 0.5, o = t.left + BIG_W - 0.5, p = t.top + BIG_PORT, R = 12;
	const half = (/** @type {number} */ e, /** @type {number} */ d, /** @type {number} */ turn) => `M${i} ${p}V${e + d * R}A${R} ${R} 0 0 ${turn} ${i + R} ${e}H${o - R}A${R} ${R} 0 0 ${turn} ${o} ${e + d * R}V${p}`;
	return [`M${t.x.toFixed(1)} ${t.y.toFixed(1)}L${i - 14} ${p}L${i} ${p}`, half(t.top + 0.5, 1, 1), half(t.top + BIG_H - 0.5, -1, 0)];
}

/** How far along a tag's line the body goes, from its ring on the muscle (0) to where the line turns level (1): as far as the dark one under it
 * runs, in one piece, so that it shows on the body's own white paper and not on the page. @param {CallState} s @param {Placed} c */
export function overBody(s, c) {
	const dx = callElbow(s, c.side) - c.x, dy = c.y + CALL_PORT - c.ay, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
	if (!s.over) return 1;
	for (let i = n; i > 0; i--) if (s.over(c.x + (dx * i) / n, c.ay + (dy * i) / n)) return i / n;
	return 0;
}
