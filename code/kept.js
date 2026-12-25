// kept.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ The 3D body, kept ═══ Making a drawing takes a moment: its code comes in, the body is unpacked, the phone's graphics are set
// up and its programs are made. Yet little but the muscles to light differs from one page to the next, and the body itself never
// does. So one drawing is made and kept for as long as the app is open, in memory alone: a page that shows a body puts its canvas
// in its own place, tells it which muscles to light, and it is drawn before the page is seen (body3d.js take); as the page goes it
// is put away (rest), nothing of that page's left in it.
// And it is made ahead of the first page that wants it (warmBody): the code and the body's file
// fetched and unpacked off the page's own thread, then the drawing itself, once nothing is moving that it would hold up
// (`calm`; a file that is not on the phone yet waits for that too).
// This file takes nothing in but as it is wanted, so a page may hold it for nothing.

/** @typedef {ReturnType<typeof import('./body3d.js').createBody3D>} View */
/** A drawing, its canvas, the bodies' addresses, and what it was made to: the room round the body, and whether it strikes poses.
 * @typedef {{ canvas: HTMLCanvasElement, view: View, assets: Record<string, string | undefined>, room: number | undefined, poses: boolean }} Body */

/** The one kept, while no page has it. @type {Body | null} */
let idle = null;
/** How many pages have one, or are making one. */
let out = 0;
/** @type {Promise<{ createBody3D: typeof import('./body3d.js').createBody3D, loadBody: typeof import('./body3d.js').loadBody, assets: Record<string, string | undefined> }> | null} */
let code = null;
/** The body's component (Body3D.svelte, or a page's own round it), once its code has come in. @type {any} */
let part = null;

/** Whether this browser can draw one at all. */
export const bodyCan = () => typeof WebGL2RenderingContext === 'function' && typeof DecompressionStream === 'function';

/** The body's component for a page about to show it: there at once when its code is in already (its import() would come a moment after the
 * page is drawn without it). Told as it comes in. @param {any} [component] */
export const bodyPart = (component) => (component ? (part = component) : part);

/** The drawing code and the bodies' addresses, fetched once; and, where the app crashed as it last drew the body here, that said in
 * the browser's console (body3d.js bodyGuard). */
export function bodyCode() {
	return (code ||= Promise.all([import('./body3d.js'), import('./assets.js')])
		.then(([m, a]) => {
			const said = m.bodyGuard?.().said;
			if (said) console.warn('3D body: ' + said);
			return { createBody3D: m.createBody3D, loadBody: m.loadBody, assets: a.BODY3D_ASSETS };
		}, (e) => { code = null; throw e; }));
}

/** A page about to make its own: none is made ahead meanwhile. */
export const bodyOut = () => { out++; };

/** The one kept, for a page that shows a body made to the same: its to keep until putBody or dropBody. Null: none, and the page makes its own
 * (bodyOut). @param {{ room: number | undefined, poses: boolean }} as @returns {Body | null} */
export function takeBody(as) {
	const b = idle;
	if (!b || b.room !== as.room || b.poses !== as.poses) return null;
	idle = null;
	// Its graphics taken from it meanwhile (a phone short of memory): no use to anybody.
	if (!b.view.well) { b.view.destroy(); return null; }
	out++;
	return b;
}
/** A page done with its own: kept for the next (one is enough), all that was the page's forgotten. @param {Body} b */
export function putBody(b) {
	out--;
	if (idle || !b.view.well) b.view.destroy();
	else { b.view.rest(); idle = b; poseAhead(b); }
	b.canvas.remove();
}
/** The poses a body's edit strikes, made ready a bit at a time while it waits for a page (body3d.js edit.poses; its weights come first), so
 * that the page that shows it next has only its first pass to work out and plays its edit as the body is there.
 * Asked again until they are in, while no page has it. @param {Body} b */
function poseAhead(b) {
	if (!b.poses) return;
	let n = 0;
	const ask = () => { if (idle === b && b.view.well && b.view.edit?.poses?.() === false && ++n < 40) setTimeout(ask, 250); };
	ask();
}
/** One that failed, or a page that never came to have one. @param {Body | null} b */
export function dropBody(b) {
	out--;
	b?.view.destroy();
	b?.canvas.remove();
}

/** Whether a file is on the phone already, so having it costs no line. @param {string} url */
const near = (url) => fetch(url, { cache: 'only-if-cached', mode: 'same-origin' }).then((r) => { r.body?.cancel().catch(() => {}); return r.ok; }, () => false);

/** @type {Promise<void> | null} */ let ahead = null;
/**
 * The drawing made ahead of any page that shows it, once: fetched and unpacked, then made and drawn out of sight (its programs and the body
 * with the phone's graphics by then), and put away. `calm`: when nothing is moving that this would hold up. Where the body's file is not on the
 * phone yet it waits for that before fetching it, so nothing of the opening shares the line with it. Never rejects; done when it is there,
 * or a page has made its own, or it can't be.
 * @param {'m' | 'f'} sex @param {{ room?: number, poses: boolean, calm?: () => Promise<unknown> }} as @returns {Promise<void>}
 */
export function warmBody(sex, { room, poses, calm }) {
	if (!bodyCan() || idle) return Promise.resolve();
	return (ahead ||= (async () => {
		const { createBody3D, loadBody, assets } = await bodyCode(), url = assets[sex];
		if (!url) return;
		const here = await near(url);
		if (!here) await calm?.();
		await loadBody(url);
		if (here) await calm?.();
		if (idle || out > 0) return;
		const canvas = document.createElement('canvas');
		await /** @type {Promise<void>} */ (new Promise((done) => {
			/** @type {Body | null} */ let b = null;
			const over = () => { if (b && idle === b) { idle = null; b.view.destroy(); } done(); };
			const view = createBody3D(canvas, { sex, assets, room, poses, interactive: false, onError: over, onReady: () => { if (b && idle === b) { b.view.rest(); poseAhead(b); } done(); } });
			b = { canvas, view, assets, room, poses };
			// A page that comes for it before it has been drawn has it as it is (take tells it who to tell).
			idle = b;
			// Never drawn (the app put away meanwhile): left as it is, to be drawn when it is wanted.
			setTimeout(done, 8000);
		}));
	})().catch(() => { /* no signal: the page that wants it asks again */ }).finally(() => { ahead = null; }));
}

/** Nothing kept: as it was before any page asked for one (for testing). */
export function forgetBody() {
	idle?.view.destroy();
	idle = null; ahead = null; out = 0; part = null;
}
