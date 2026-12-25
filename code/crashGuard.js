// crashGuard.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ The 3D body never crashes the app again and again ═══ A drawing that asks too much of an iPhone's graphics can take the whole
// page down, with no crash or memory log on the phone (body3d.js BODY_BYTES says how); the app then opens again, draws the same body again and
// crashes again. This ends that by itself, with nothing to switch:
//   • a page that draws a body, and can be seen, says so on the phone: what it draws (1 the light body, 2 the detailed one, from the moment
//     it goes to the phone's graphics) and when, said again every AGAIN ms; taken back as the page is hidden or left, or the body is put
//     away, let go or fails. Each tab its own say (a tab's name kept for its session), so a second tab never takes the first for crashed;
//   • a page that opens to find its own tab's say still there (the tab opened again on it), or any say not renewed for STALE ms, knows the
//     app crashed drawing that body. The detailed body: this visit draws the light body alone. The light body: this visit draws none (the
//     page's own picture). A second crash before the detailed body has lived through a page: none for REST, or till the drawing or the
//     phone's browser is another (a new release of the body, an update of the phone: either may be the cure), then it is tried again;
//   • a page that had the detailed body and ended as it should (hidden, left, put away) starts the count again.
// What it says is noted in the browser's console (kept.js). It is all kept on the phone, under names of its own (KEY and TAB): the app's
// own state about the phone, never the person's. No imports: this file is bundled with the drawing code itself, whose address is the drawing's name.

const KEY = 'paced.body3d.v1', TAB = 'paced.body3d.tab';
/** Left on the phone by an older version, read by nothing now: gone at the first look. */
const OLD = ['paced:3d-test', 'paced:3d-steps', 'paced:3d-last'];
/** How often a page that draws a body says so again, and how long a say may go unrenewed before another page takes it for a crash (ms). */
const AGAIN = 5000, STALE = 15000;
/** How long no body is drawn after a second crash (ms): then it is tried again. */
const REST = 3 * 24 * 3600 * 1000;
/** @typedef {'fine' | 'light' | 'none'} May */
/** @typedef {{ on: number, at: number }} Say  what a tab's page draws (1, 2) and when it last said so (ms) */
/** @typedef {{ code: string, died: number, since: number, tabs: Record<string, Say> }} Kept */
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const session = () => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { return null; } };
const hidden = () => typeof document !== 'undefined' && !!document.hidden;
/** The drawing and browser this page has (none till it first looks), and its tab's name. */
let code = '', me = '';
/** @type {{ may: May, said: string | null }} */
let page = { may: 'fine', said: null };
/** What each of the page's drawings has drawn since it last stopped (1, 2), by its canvas. @type {Map<object, number>} */
const now = new Map();
let heard = false;
/** @type {any} */ let timer = 0;

/** The phone's, for this drawing and browser (another's, or none, or unreadable: as new). @returns {Kept} */
function read() {
	/** @type {any} */ let k = null;
	try { k = JSON.parse(store()?.getItem(KEY) || 'null'); } catch { /* unreadable: as new */ }
	/** @type {Kept} */ const out = { code, died: 0, since: 0, tabs: {} };
	if (!k || typeof k !== 'object' || k.code !== code) return out;
	out.died = Math.min(9, Math.max(0, Math.floor(Number(k.died)) || 0));
	out.since = Number(k.since) || 0;
	if (k.tabs && typeof k.tabs === 'object') for (const [id, s] of Object.entries(k.tabs)) if (s && (s.on === 1 || s.on === 2) && Number.isFinite(s.at)) out.tabs[id] = { on: s.on, at: s.at };
	return out;
}
/** @param {Kept} k */
function write(k) { try { store()?.setItem(KEY, JSON.stringify(k)); } catch { /* full, or none to be had: no guard, as before there was one */ } }
/** This tab's name, for as long as its session lasts (a tab opened again after a crash keeps it). */
function tabOf() {
	const s = session();
	let id = '';
	try { id = s?.getItem(TAB) || ''; } catch { /* none to be had */ }
	if (!id) { id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); try { s?.setItem(TAB, id); } catch { /* this page alone */ } }
	return id;
}

/**
 * What this page may draw, worked out once a page, by the drawing's own name (body3d.js: its file's address, which, built with Vite,
 * changes with what is in it) and the phone's browser: 'fine' (the light body, then the detailed one as it is wanted), 'light' (the light body alone) or 'none' (no
 * body: the page's own picture); and what to say of it in the browser's console (null: nothing new). @param {string} drawing @returns {{ may: May, said: string | null }}
 */
export function guardFor(drawing) {
	if (code) return page;
	code = drawing + ' ' + (typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '');
	me = tabOf();
	const s = store();
	for (const k of OLD) { try { s?.removeItem(k); } catch { /* gone either way */ } }
	const k = read(), t = Date.now();
	let dead = 0;
	for (const [id, x] of Object.entries(k.tabs)) if (id === me || Math.abs(t - x.at) > STALE) { dead = Math.max(dead, x.on); delete k.tabs[id]; }
	if (dead) { k.died++; k.since = t; write(k); }
	page = k.died >= 2 && t - k.since < REST ? { may: 'none', said: dead ? 'The app crashed again while it drew the 3D body: it is left out on this phone for three days, or till the 3D body or the phone’s browser is updated, and the picture stands in.' : null }
		: dead === 1 ? { may: 'none', said: 'The app crashed while it drew the 3D body: this visit shows the picture instead.' }
		: dead === 2 ? { may: 'light', said: 'The app crashed while it drew the detailed 3D body: this visit draws the light body alone.' }
		: { may: 'fine', said: null };
	return page;
}

/** This page's say written again (what it draws now, and when), over what the phone holds; and said again every AGAIN ms while it draws.
 * @param {boolean} [lived] the detailed body lived through a stretch: the count starts again */
function put(lived = false) {
	if (!code) return;
	const k = read();
	let on = 0;
	for (const v of now.values()) if (v > on) on = v;
	if (on) k.tabs[me] = { on, at: Date.now() }; else delete k.tabs[me];
	if (lived) { k.died = 0; k.since = 0; }
	write(k);
	if (on && !timer && store() && typeof setInterval === 'function') timer = setInterval(() => put(), AGAIN);
	if (!on && timer) { clearInterval(timer); timer = 0; }
}
/** The page hidden or left: every drawing on it stopped (a phone may close a page put away, for its memory: no crash of ours). */
function hear() {
	if (heard || typeof document === 'undefined' || typeof addEventListener !== 'function') return;
	heard = true;
	const all = () => { for (const w of [...now.keys()]) stopped(w); };
	document.addEventListener('visibilitychange', () => { if (document.hidden) all(); });
	addEventListener('pagehide', all);
}

/**
 * Before the phone's graphics are given more of a body: `who` (a drawing's canvas) draws the light body (1), or has the detailed one with
 * them (2). Only ever raised, till it stops; never on a page that can't be seen. @param {object} who @param {1 | 2} stage
 */
export function drawing(who, stage) {
	if (!code || hidden() || (now.get(who) || 0) >= stage) return;
	now.set(who, stage);
	hear();
	put();
}

/**
 * A drawing that draws no more, for now (put away, let go, failed; or its page hidden or left): its say taken back. One that had the detailed
 * body and ended as it should (lived: it did not fail) starts the count again. @param {object} who @param {boolean} [lived]
 */
export function stopped(who, lived = true) {
	const was = now.get(who);
	if (!code || !was) return;
	now.delete(who);
	put(was === 2 && lived);
}

/** Nothing worked out yet: as on a page that has just opened (for testing). */
export function forgetGuard() { code = me = ''; page = { may: 'fine', said: null }; now.clear(); if (timer) clearInterval(timer); timer = 0; }
