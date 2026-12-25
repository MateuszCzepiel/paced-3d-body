<!--
	BodyCalls.svelte, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
	Copyright (C) 2026 Paced (https://www.ridepaced.com)
	SPDX-License-Identifier: GPL-3.0-only

	This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
	version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
	ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
	more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.
-->
<script>
	// ═══ Call-outs beside the 3D body, drawn ═══ (calls.js says where each goes). A small tag: a muscle's name, its figure,
	// a row of marks of how much of how much, and a word under it, on a thin line that runs from a small ring on the muscle into the tag's
	// side and on round it. They come as the body comes to rest and stay where they came up as it turns, each
	// line's end on its own point of the body, the line fading out where that turns
	// away: at the next rest it is drawn in afresh to what can be seen
	// of the muscle, the tag itself staying up. One that belongs elsewhere now fades out first and is drawn in there after. All go the moment the edit starts or the view goes in close. Drawn by hand, so a turning body never redraws the page. Everything here is said again in the page's own lists, or in the picture's own sentence (Body3D), so it is not read out;
	// a tap on a tag is the body's tap (Body3D asks `hit`), so a swipe that starts on one still turns the body or scrolls the page.
	// In the edit, two or three of its shots stand the body to the left, and that muscle's tag alone is drawn in at the right of it, larger
	// (`tell`). Its point of the body stays where it is on the page meanwhile (edit.js), so nothing of it moves until it fades out.
	import { onDestroy, tick } from 'svelte';
	import { placeCalls, keepCalls, callWide, callElbow, callLine, callFrame, callEnd, overBody, bigLines, CALL_H, CALL_EDGE, CALL_PORT, BIG_W, BIG_H, BIG_PORT } from './calls.js';

	/** What is said, the most important first. value: its figure, what it is of after it ("38%", "8 hard sets"), or a word; n, of: how much
	 * of how much, drawn as a row of marks (of 100: ten of them; else one each); tight: the note's shorter words, where the tag is narrow;
	 * colour: its figure's, marks' and ring's, where it means something (any CSS colour); paper: the tag white, its words and marks in
	 * black ink, its ring and dots white.
	 * @type {{ key: string, name: string, value: string, n?: number, of?: number, note?: string, tight?: string, colour?: string, paper?: boolean }[]} */
	export let calls = [];

	/** @type {HTMLDivElement | undefined} */ let root;
	/** @typedef {import('./calls.js').Placed} Placed */
	/** @typedef {import('./calls.js').CallState} CallState */
	/** @type {Record<string, Placed>} */ let was = {};
	/** Those that wait for what was there to fade first; until when each is fading (the frames' clock, ms); the lines doing so, on the points they were
	 * on; how far along each line the body goes. @type {Record<string, ReturnType<typeof setTimeout> | 0>} */ const due = {};
	/** @type {Record<string, number>} */ const until = {};
	/** @type {Record<string, Placed>} */ const going = {};
	/** @type {Record<string, number>} */ const under = {};
	let room = 0, span = 0, of = 0;
	/** How long one takes to fade out (ms: the styles below). */ const OUT = 180;
	/** @type {CallState | null} */ let last = null;
	onDestroy(() => { for (const t of Object.values(due)) if (t) clearTimeout(t); clearTimeout(gone); });

	/** The edit's tag: what it says and where it stands; whether it is up; when it has faded. @type {null | { c: (typeof calls)[number], x: number, y: number, left: number, top: number }} */ let big = null;
	let bigOn = false, gone = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined);
	/** A shot of the edit stands beside a muscle's tag, or no longer does. @param {{ key: string, x: number, y: number, left: number, top: number } | null} t */
	export async function tell(t) {
		clearTimeout(gone);
		const c = t && calls.find((x) => x.key === t.key);
		if (!t || !c) { bigOn = false; gone = setTimeout(() => (big = null), OUT + 20); return; }
		big = { c, x: t.x, y: t.y, left: t.left, top: t.top }; bigOn = false;
		await tick();
		void root?.offsetWidth;
		if (big) bigOn = true;
	}

	/** A muscle's tag and its line. @param {string} key */
	const pair = (key) => ({ tag: /** @type {HTMLElement | null} */ (root?.querySelector(`.bc-l[data-k="${key}"]`) || null), line: /** @type {SVGGElement | null} */ (root?.querySelector(`g[data-k="${key}"]`) || null) });
	/** Its line from its point as that is now. @param {SVGGElement} line @param {string} key @param {CallState} s @param {Placed} c @param {boolean} fresh */
	function draw(line, key, s, c, fresh) {
		// (On the move its dark end slides along it, a few px a frame at the most: an arm going by under it never makes it leap.)
		const x = callElbow(s, c.side), y = c.y + CALL_PORT, to = overBody(s, c), most = 3 / Math.max(1, Math.hypot(x - c.x, y - c.ay));
		const u = (under[key] = fresh || !s.moving ? to : under[key] + Math.max(-most, Math.min(most, (to - under[key]) * 0.3)));
		line.querySelector('.bc-line')?.setAttribute('d', callLine(s, c));
		// The dark line under it only as far as the body goes: on the page's own ground it would be a bar of its own.
		line.querySelector('path.bc-under')?.setAttribute('d', u ? `M${c.x.toFixed(1)} ${c.ay.toFixed(1)}L${(c.x + (x - c.x) * u).toFixed(1)} ${(c.ay + (y - c.ay) * u).toFixed(1)}` : '');
		for (const dot of line.querySelectorAll('.bc-at')) { dot.setAttribute('cx', c.x.toFixed(1)); dot.setAttribute('cy', c.ay.toFixed(1)); }
	}
	/** One drawn in where it goes; of one that is up already, its line. @param {string} key */
	function bring(key) {
		const { tag, line } = pair(key), c = was[key], s = last;
		due[key] = 0;
		if (!tag || !line || !c || !s) return;
		tag.dataset.side = c.side < 0 ? 'l' : 'r';
		tag.style.transform = `translate3d(${c.side < 0 ? CALL_EDGE : s.w - CALL_EDGE - room}px, ${c.y}px, 0)`;
		const round = callFrame(s, c), port = line.querySelector('.bc-port');
		line.querySelectorAll('.bc-f').forEach((p, i) => p.setAttribute('d', round[i]));
		port?.setAttribute('cx', String(callEnd(s, c.side))); port?.setAttribute('cy', String(c.y + CALL_PORT));
		delete going[key];
		draw(line, key, s, c, true);
		void tag.offsetWidth;
		tag.classList.add('on'); line.classList.add('on');
	}

	/** Where the engine says each muscle is: told as the body comes to rest, and with each frame that moves it. @param {CallState} s */
	export function place(s) {
		if (!root) return;
		const wide = callWide(s), now = s.now || 0, again = s.w !== span;
		// Another body, or another pose: a point on the one before is none on it.
		if (s.on && (s.of || 0) !== of) { of = s.of || 0; was = {}; }
		const before = was;
		last = s; span = s.w; was = s.moving ? keepCalls(s, was) : placeCalls(s, calls.map((c) => c.key), was);
		if (s.on && wide !== room) { room = wide; root.style.setProperty('--bc-w', `${wide}px`); root.classList.toggle('tight', wide < 120); }
		for (const { key } of calls) {
			const { tag, line } = pair(key);
			if (!tag || !line) continue;
			const z = before[key], up = tag.classList.contains('on'), lined = line.classList.contains('on');
			// None comes while the body moves: one that was still to is laid afresh once it stands.
			if (s.moving && was[key] && !up) delete was[key];
			const c = was[key], stays = !!c && !!z && up && !again && z.side === c.side && z.y === c.y, same = stays && z.i === c.i && z.f === c.f;
			if (due[key]) { clearTimeout(due[key]); due[key] = 0; }
			// Gone, or somewhere else, it fades out where it is; its line alone where only that has gone, or goes to another point now.
			if (up && !stays) tag.classList.remove('on');
			if (lined && (!same || c.bare)) { line.classList.remove('on'); if (z) going[key] = z; else delete going[key]; }
			if ((up && !stays) || (lined && (!same || c.bare))) until[key] = now + OUT;
			const fades = (until[key] || 0) - now;
			if (s.moving) { if (c && !line.classList.contains('on')) { c.bare = true; c.lost ||= now; } else if (c) draw(line, key, s, c, false); }
			// Then it is drawn in afresh where it goes now. (Also one whose row was made anew meanwhile, as the page's list changed.)
			else if (c && same && lined) draw(line, key, s, c, false);
			else if (c) { if (fades > 0) due[key] = setTimeout(() => bring(key), fades + 10); else bring(key); }
			// On its way out: its line's end stays on its point until it is gone.
			const g = fades > 0 ? going[key] : null, p = g && s.where?.(key, g.i, g.f);
			if (g && p) draw(line, key, s, { ...g, x: p.x, ay: p.y }, false);
		}
	}
	/** The muscle whose tag is at (x, y) on the canvas (px), '' none. @param {number} x @param {number} y */
	export function hit(x, y) {
		// (The edit's own too, until it has faded: the tap that ends the edit is the one on it.)
		if (big && x >= big.left && x <= big.left + BIG_W && y >= big.top && y <= big.top + BIG_H) return big.c.key;
		for (const { key } of calls) {
			const c = was[key];
			if (c && y >= c.y - 4 && y <= c.y + CALL_H + 4 && (c.side < 0 ? x <= CALL_EDGE + room : x >= span - CALL_EDGE - room)) return key;
		}
		return '';
	}
	/** About how wide a figure and what it is of are (em of the figure's own size), each letter of that so wide. @param {string[] | RegExpExecArray} v @param {number} each */
	const ems = (v, each) => [...v[1]].reduce((a, x) => a + (/\d/.test(x) ? 0.65 : 0.32), 0.2) + v[3].length * each;
	/** A figure and what it is of, or the one word it is. @param {string} v */
	const parts = (v) => /^([\d.,½]+)(\s*)(.+)$/.exec(v) || ['', v, '', ''];
</script>

<div class="bc" bind:this={root} aria-hidden="true">
	<svg>
		{#each calls as c (c.key)}<g data-k={c.key} style:--c={c.colour || null}><path class="bc-under" pathLength="1" /><path class="bc-line" pathLength="1" /><path class="bc-f" pathLength="1" /><path class="bc-f" pathLength="1" /><circle class="bc-at bc-under" r="5.5" /><circle class="bc-at bc-ring" r="5.5" /><circle class="bc-at bc-dot" r="2" /><circle class="bc-port" r="2.25" /></g>{/each}
	</svg>
	{#each calls as c (c.key)}
		{@const v = parts(c.value)}
		<div class="bc-l" class:bc-paper={!!c.paper} data-k={c.key} style:--c={c.colour || null}>
			{@render says(c, v)}
		</div>
	{/each}
	{#if big}
		{@const d = bigLines(big)}
		<svg><g class="bc-far" class:on={bigOn} style:--c={big.c.colour || null}><path class="bc-under" pathLength="1" d={d[0]} /><path class="bc-line" pathLength="1" d={d[0]} /><path class="bc-f" pathLength="1" d={d[1]} /><path class="bc-f" pathLength="1" d={d[2]} /><circle class="bc-at bc-under" r="6.5" cx={big.x} cy={big.y} /><circle class="bc-at bc-ring" r="6.5" cx={big.x} cy={big.y} /><circle class="bc-at bc-dot" r="2.5" cx={big.x} cy={big.y} /><circle class="bc-port" r="2.5" cx={big.left} cy={big.top + BIG_PORT} /></g></svg>
		<div class="bc-l bc-big" class:on={bigOn} class:bc-paper={!!big.c.paper} style:--c={big.c.colour || null} style="left:{big.left}px;top:{big.top}px;width:{BIG_W}px;height:{BIG_H}px">{@render says(big.c, parts(big.c.value))}</div>
	{/if}
</div>

{#snippet says(/** @type {(typeof calls)[number]} */ c, /** @type {string[] | RegExpExecArray} */ v)}
	<i>{c.name}</i><b class:bc-word={!v[0]} class:bc-long={!!v[3]} style:--em={v[3] ? ems(v, 0.3) : null} style:--eb={v[3] ? ems(v, 0.24) : null}>{v[1]}{v[2]}{#if v[3]}<u>{v[3]}</u>{/if}</b>{#if c.of}<span class="bc-m" style="--n:{c.of === 100 ? 10 : Math.ceil(c.of)};--f:{Math.max(0, Math.min(1, (c.n || 0) / c.of))}"><s></s></span>{/if}{#if c.note}<em><span class="bc-n">{c.note}</span>{#if c.tight}<span class="bc-t">{c.tight}</span>{/if}</em>{/if}
{/snippet}

<style>
	.bc { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
	svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	/* The line grows from the muscle out to its tag, goes on round it both ways, and the tag comes in inside it. Going, all of it fades where it
	   is (OUT above), and only then is the line nothing again. */
	g { opacity: 0; transition: opacity 0.18s linear; }
	g:global(.on) { opacity: 1; transition: none; }
	path { fill: none; stroke: color-mix(in srgb, var(--text, #fff) 42%, transparent); stroke-width: 1; stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 0s linear 0.18s; }
	circle { opacity: 0; transition: opacity 0s linear 0.18s; }
	/* Dark under the light ring and line, so both show on the body's own white paper too. */
	.bc-under { fill: none; stroke: rgba(10, 12, 14, 0.62); stroke-width: 3; }
	.bc-ring { fill: none; stroke: var(--c, var(--text, #fff)); stroke-width: 1.25; }
	.bc-dot, .bc-port { fill: var(--c, var(--text, #fff)); }
	g:global(.on) path { stroke-dashoffset: 0; transition: stroke-dashoffset 0.45s cubic-bezier(0.22, 0.8, 0.3, 1); }
	g:global(.on) .bc-f { transition: stroke-dashoffset 0.4s cubic-bezier(0.3, 0.6, 0.3, 1) 0.3s; }
	g:global(.on) circle { opacity: 1; transition: opacity 0.16s linear; }
	g:global(.on) .bc-port { transition: opacity 0.16s linear 0.28s; }
	.bc-l { position: absolute; left: 0; top: 0; box-sizing: border-box; display: flex; flex-direction: column; justify-content: center; width: var(--bc-w, 100px); height: 70px; padding: 0 8px; border-radius: 10px; background: var(--ov-card-bg, rgba(255, 255, 255, 0.08)); opacity: 0; transition: opacity 0.18s linear; }
	.bc-l:global(.on) { opacity: 1; transition: opacity 0.35s ease 0.34s; }
	.bc-l i, .bc-l b, .bc-l em { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-style: normal; }
	.bc-l i { font-size: 11.5px; font-weight: 700; line-height: 13px; letter-spacing: -0.1px; color: var(--text, #fff); }
	.bc-l b { font-family: var(--font-display, inherit); font-size: 19px; font-weight: 800; line-height: 21px; letter-spacing: -0.5px; color: var(--c, var(--text, #fff)); font-variant-numeric: tabular-nums; }
	.bc-l b.bc-word { font-size: 15px; letter-spacing: -0.2px; }
	/* (No larger than lets all it says in: "12.5 hard sets" in a narrow tag.) */
	.bc-l:not(.bc-big) .bc-long { font-size: min(19px, calc((var(--bc-w, 100px) - 16px) / var(--em))); }
	.bc-l:not(.bc-big) .bc-long u { font-size: 0.58em; }
	.bc-l u { margin-left: 1px; font-size: 11px; font-weight: 700; letter-spacing: -0.1px; text-decoration: none; }
	.bc-l em { font-size: 10.5px; font-weight: 600; line-height: 12px; color: var(--on-ground-lesser, #DADADA); }
	/* How much of how much: a mark for each, filled from the left as the tag comes in. */
	.bc-m { display: block; height: 4px; margin: 3px 0 4px; background: color-mix(in srgb, var(--text, #fff) 16%, transparent); --bc-p: calc((100% + 2px) / var(--n)); -webkit-mask-image: repeating-linear-gradient(90deg, #000 0 calc(var(--bc-p) - 2px), transparent calc(var(--bc-p) - 2px) var(--bc-p)); mask-image: repeating-linear-gradient(90deg, #000 0 calc(var(--bc-p) - 2px), transparent calc(var(--bc-p) - 2px) var(--bc-p)); }
	.bc-m s { display: block; height: 100%; background: var(--c, var(--rc-red, #F26B5E)); transform: scaleX(0); transform-origin: 0 50%; transition: transform 0s linear 0.18s; }
	.bc-l:global(.on) .bc-m s { transform: scaleX(var(--f)); transition: transform 0.6s cubic-bezier(0.22, 0.8, 0.3, 1) 0.5s; }
	/* On white paper, its words and marks in black ink: hard black and white, as the body is drawn. */
	.bc-l.bc-paper { background: #FFFFFF; box-shadow: inset 0 0 0 1.5px #000000; }
	.bc-l.bc-paper i, .bc-l.bc-paper b, .bc-l.bc-paper em { color: #000000; }
	.bc-l.bc-paper .bc-m { background: rgb(0 0 0 / 0.14); }
	.bc-l.bc-paper .bc-m s { background: #000000; }
	.bc-t { display: none; }
	.bc:global(.tight) .bc-l:not(.bc-big) .bc-t { display: inline; }
	.bc:global(.tight) .bc-l:not(.bc-big) .bc-n:not(:only-child) { display: none; }
	/* The edit's own, larger, its line in the page's own white: it is seen over a muscle of its colour. */
	.bc-far .bc-line, .bc-far .bc-f { stroke: color-mix(in srgb, var(--text, #fff) 82%, transparent); stroke-width: 1.25; }
	.bc-far .bc-f { stroke: color-mix(in srgb, var(--text, #fff) 42%, transparent); }
	.bc-big { padding: 0 12px; border-radius: 12px; }
	.bc-big i { font-size: 13px; line-height: 16px; }
	.bc-big b { font-size: 28px; line-height: 30px; letter-spacing: -0.8px; }
	.bc-big .bc-long { font-size: min(28px, calc(108px / var(--eb))); }
	.bc-big b.bc-word { font-size: 20px; letter-spacing: -0.4px; }
	.bc-big u { margin-left: -1px; font-size: 0.464em; }
	.bc-big .bc-m { margin: 4px 0; }
	/* (On two lines where it needs them.) */
	.bc-big em { font-size: 12px; line-height: 14px; white-space: normal; }
	@media (prefers-reduced-motion: reduce) {
		g, path, circle, .bc-l, .bc-l:global(.on), .bc-m s, g:global(.on) circle, g:global(.on) path, g:global(.on) .bc-f, g:global(.on) .bc-port, .bc-l:global(.on) .bc-m s { transition: none; }
	}
</style>
