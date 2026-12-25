<!--
	Body3D.svelte, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
	Copyright (C) 2026 Paced (https://www.ridepaced.com)
	SPDX-License-Identifier: GPL-3.0-only

	This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
	version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
	ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
	more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.
-->
<script>
	// ═══ The 3D muscle body ═══ A man's or a woman's muscles as a manga ink drawing (body3d.js draws it): a
	// paper-white body in flat tones, bold black ink round its outline and round each muscle, hatching along the fibres and
	// cross-hatching in the shadows, the worked muscles in red ink with light travelling slowly along their strokes. One
	// finger turns it; two pinch it (up to eight times, finer strokes coming in as it grows). Once it is zoomed in, one finger
	// takes the camera over the body, sideways round it and up and down along it, always as far from it, so the same place is
	// always the same view (orbit.js); a double tap eases it back to the whole body. With `autoplay`, the edit plays by itself, as a racing game's camera
	// does while its player is away. Once the body is drawn and on screen it goes in on the worked muscles (the most
	// worked first) and never stops by itself (edit.js): calm runs of long, slow shots close up, and quick runs cut hard
	// from one muscle to the next, a look at the whole body between, what is said of a few of them on a tag beside the body, each
	// stretch worked out afresh so that it never plays the same twice; under reduced motion, still shots with cross-fades.
	// A finger on the body holds it just where it is, and moving the body, a second finger or a lift ends it there, the body
	// moving on from that view (a finger the page takes for a scroll lets it play on); a mouse, or a wheel that zooms the
	// body, ends it at once. It starts again, easing out of just where the view is, once the body has been left alone a
	// while (longer where the person has it close up); off screen or with the page hidden it waits.
	// One drawing is kept for as long as the app is open (kept.js): a figure takes it as it is put on the page and is
	// drawn with it, nothing faded in; as the page goes it is put away for the
	// next. Where there is none (nothing made it ahead, or another figure has it), the drawing code and the body's files
	// (assets.js) come in as the figure comes near the screen (within NEAR), and
	// one is made at the next animation frame once the code is in. Until that is drawn the fallback stands in the same room, and the one fades into
	// the other; one that is in at once never shows the other first.
	// With `strike`, its edit stands it in a few calm poses on its way (rig.js), and in the edit alone.
	// Where the browser cannot draw it (no WebGL2, or no DecompressionStream to unpack the bodies), where there is no body
	// for its sex, or if anything fails on the way, the fallback stays.
	import { onMount } from 'svelte';
	import BodyCalls from './BodyCalls.svelte';
	import { bodyCan, bodyCode, bodyOut, takeBody, putBody, dropBody } from './kept.js';

	/** Whose body: 'f' a woman's, else a man's. @type {'m' | 'f'} */
	export let sex = 'm';
	/** How much each muscle worked, 0–1, by muscle key (those of NAME, below): a muscle not in it, or at 0, isn't lit. @type {Record<string, number>} */
	export let fills = {};
	/**
	 * A colour of its own for any muscle, by its key: any CSS colour, var() and color-mix() too. A muscle given one
	 * is lit fully unless `fills` says otherwise.
	 * @type {Record<string, string>}
	 */
	export let colours = {};
	/** The figure's spoken sentence, if not "Muscle figure with chest and triceps worked". @type {string | undefined} */
	export let label = undefined;
	/** Its height in CSS pixels; its width is its parent's. */
	export let height = 380;
	/** How it is drawn: '' (the ink drawing, the default), or lines alone on the page's dark ground: 'fibres', 'rings' or 'outline'. @type {string} */
	export let style = '';
	/** The ink drawing's tone: '' (the manga ink, the default: the engine's 'graphite') or 'porcelain' (a light clay sculpture). @type {string} */
	export let tone = '';
	/**
	 * 'panel' or true (on a page): one finger turns it while the page still scrolls, two pinch it, a tap calls onOpen;
	 * 'full' (a viewer of its own): one finger turns and tilts it, two pinch and move it; false: still.
	 * @type {'panel' | 'full' | boolean}
	 */
	export let interactive = false;
	/** What a tap on the figure does in 'panel' (open the full viewer). @type {(() => void) | undefined} */
	export let onOpen = undefined;
	/** What a tap on a muscle does in 'panel', its key given (in place of onOpen). @type {((key: string) => void) | undefined} */
	export let onPick = undefined;
	/**
	 * What is said beside the body, the most important first: a muscle's name, its figure, how much of how much (n of `of`) and a word
	 * under it, on a small tag with a line to the muscle. Drawn while the body stands whole, where there is room beside it; and through
	 * the edit one at a time, large, beside a shot of its own muscle (BodyCalls).
	 * @type {{ key: string, name: string, value: string, n?: number, of?: number, note?: string, tight?: string, colour?: string }[]}
	 */
	export let calls = [];
	/** How long the body stands before the edit first plays, in ms (0: as soon as it is drawn). */
	export let first = 0;
	/**
	 * The edit plays by itself, and plays on. It opens on the muscles worked once the body is drawn
	 * and on screen, from just where the view is, and a finger moving the body (or a wheel zooming it) ends it just where it is. Left alone `idle` ms after a touch
	 * (`rest` ms where it was left close up), it starts again. Never off screen, with the page hidden, or with the fallback.
	 */
	export let autoplay = false;
	/** How long the body is left alone after a touch before the edit starts again, in ms. */
	export let idle = 8000;
	/** How long it is left alone after a touch that leaves it close up before the edit starts again, in ms. */
	export let rest = 20000;
	/** The edit goes over the whole body, a muscle at a time, whatever is worked (where what it shows is the whole of it). */
	export let whole = false;
	/** The room round the whole body at rest: the view's height over the body's (the engine's own, a little over 1, if not given). @type {number | undefined} */
	export let room = undefined;
	/** Drawn instead where the figure cannot be. @type {import('svelte').Snippet | undefined} */
	export let fallback = undefined;
	/** Its edit strikes poses on its way. Without it what poses need never comes in. */
	export let strike = false;

	// The muscles, by key, as the figure's sentence names them.
	/** @type {Record<string, string>} */
	const NAME = {
		neck: 'neck', chest: 'chest', frontDelts: 'front delts', sideDelts: 'side delts', rearDelts: 'rear delts', upperBack: 'upper back',
		lats: 'lats', lowerBack: 'lower back', biceps: 'biceps', triceps: 'triceps', forearms: 'forearms', abs: 'abs', glutes: 'glutes',
		quads: 'quads', hamstrings: 'hamstrings', adductors: 'adductors', calves: 'calves', shins: 'shins',
	};

	/** @type {HTMLCanvasElement | undefined} */ let canvas;
	/** @type {HTMLDivElement | undefined} */ let box;
	/** Where the canvas goes: it is the drawing's own, and comes and goes with it. @type {HTMLDivElement | undefined} */ let slot;
	/** @type {import('./kept.js').View | null} */ let view = null;
	/** The drawing this figure has, with what it was made to (kept.js). @type {import('./kept.js').Body | null} */ let body = null;
	/** Whether it has one, or is making one (kept.js counts them). */ let mine = false;
	/** @type {Record<string, string | undefined> | null} */ let assets = null;
	/** Told back (bind:failed): the figure cannot be drawn here, the fallback is. */
	export let failed = false;
	// The body is in and drawn.
	let ready = false;

	// ── Bringing it in ── how far off the screen it is begun (CSS pixels); how long it may take before the fallback shows
	// first, and the fade between the two (ms; the styles' own). HOLD: how long
	// one made here is kept out of sight at most, waiting for its edit to start (veiled).
	const NEAR = 400, SOON = 350, FADE = 240, NEVER = 10000, HOLD = 2600;
	let near = false, asked = false, gone = false;
	/** The fallback showing: in SOON, unless the body is in by then; let go once the body has faded in over it. */ let flat = false;
	/** @type {ReturnType<typeof setTimeout> | undefined} */ let flatT;
	/** @type {ReturnType<typeof setTimeout> | undefined} */ let capT;
	/** @type {(() => void) | undefined} */ let unwait;
	$: if (near && !asked) bring();
	/** The drawing code and the body, then the drawing itself at the next animation frame. */
	function bring() {
		asked = true;
		// One made ahead since this figure was put on the page: that one.
		take();
		if (mine) return;
		mine = true; bodyOut();
		// One that never comes (a connection that hangs): the fallback for good, never an empty room. Not counted while the app
		// is put away.
		const cap = () => { capT = setTimeout(() => { if (gone || ready || failed) return; if (document.hidden) cap(); else fail(); }, NEVER); };
		cap();
		bodyCode()
			.then(({ createBody3D, loadBody, assets: BODY3D_ASSETS }) => {
				if (gone || failed) return;
				const url = BODY3D_ASSETS[who];
				if (!url) return fail();
				// The body on its way meanwhile (one that will not come is asked for again as the drawing is made, which says so).
				loadBody(url).catch(() => {});
				const next = requestAnimationFrame(() => {
					if (gone || failed || !slot) return;
					try {
					const c = slot.appendChild(document.createElement('canvas')), v = createBody3D(c, { ...told(), sex: who, assets: BODY3D_ASSETS, ...made });
					// It failed while it was being made (it says so at once where it cannot draw): let it go.
					if (failed || gone) { v.destroy(); c.remove(); }
					else {
						assets = BODY3D_ASSETS;
						body = { canvas: c, view: v, assets: BODY3D_ASSETS, ...made };
						canvas = c;
						view = v;
					}
					} catch { fail(); }
				});
				unwait = () => cancelAnimationFrame(next);
			})
			.catch(() => { if (!gone) fail(); });
	}
	/** What a drawing is made to, for good: the room round the body, and whether it strikes poses. */
	const made = { room, poses: strike };
	/** What it is told of this figure, made here or kept: its muscles, its look, and whom to tell. */
	function told() {
		const at = /** @type {HTMLElement} */ (slot || box);
		return {
			sex: who, fills, colours: painted(colours, at), style, tone, colour: getComputedStyle(at).getPropertyValue('--rc-red').trim() || '#F26B5E', interactive, onOpen, ground: groundOf(at), onError: fail,
			onReady: () => {
				const fresh = !ready;
				ready = true;
				// One made here, on a page whose edit plays at once: out of sight, its fallback standing in, until its edit starts, so that it is first
				// seen in its edit; never for longer than HOLD.
				if (fresh && !taken && hushed()) { veiled = true; clearTimeout(holdT); holdT = setTimeout(unveil, HOLD); }
				else if (!veiled) unveil();
				later(first);
				view?.edit.ready({ whole });
			},
			// Moved by hand: again once the body has been left alone a while. Stopped for being off screen, or ended with the page
			// hidden: again once it is back (the observer, shown). (It never ends by itself.)
			onEditEnd: (/** @type {string} */ why) => {
				if (why === 'touch') later(alone());
			},
		};
	}
	/** The one kept, if there is one: in its place and drawn before the page is, so the figure is there as the page opens. */
	function take() {
		const b = slot ? takeBody(made) : null;
		if (!b || !slot) return;
		mine = near = asked = taken = true;
		body = b; canvas = b.canvas;
		slot.classList.add('now');
		slot.appendChild(b.canvas);
		assets = b.assets;
		view = b.view;
		b.view.take(told());
	}

	// ── The edit by itself ── in on the muscles worked (or, with `whole`, over the whole body), for as long as the body is
	// on screen and nobody touches it.
	/** On screen (taken as so where nothing can say). */ let seen = true;
	/** The fingers (or the mouse) down on the body: while any is, the edit waits. @type {Set<number>} */ const down = new Set();
	/** @type {ReturnType<typeof setTimeout> | undefined} */ let wait;
	/** The edit, if it may play now: asked for, the body drawn and on screen, the page shown, no finger on it. */
	function play() {
		clearTimeout(wait);
		wait = undefined;
		const v = view;
		if (!autoplay || !v || !ready || !seen || down.size || document.hidden || v.edit.active) { waits = 0; return; }
		// The poses it strikes not in yet: in a moment, or without them.
		if (strike && !v.edit.ready({ whole }) && waits++ < 48) { wait = setTimeout(play, 50); return; }
		waits = 0;
		if (v.edit.start(whole ? { whole } : { focus: true })) played = true;
		if (veiled) unveil();
	}
	/** How often it has waited for its poses (every 50 ms, 2.4 s at the most). */ let waits = 0;
	/** It has played its edit on this page; it was taken from kept.js (there as the page opens); one made here is drawn but kept out of sight
	 * until its edit starts (veiled, HOLD at the most). */
	let played = false, taken = false, veiled = false;
	/** @type {ReturnType<typeof setTimeout> | undefined} */ let holdT;
	/** No tags beside it while it stands, on a page whose edit plays as soon as it is drawn, before that edit has played:
	 * their place is the edit's. */
	const hushed = () => autoplay && !first && !played;
	/** In sight: the fallback, if it came, fading out under it. */
	function unveil() {
		clearTimeout(holdT);
		veiled = false;
		clearTimeout(flatT);
		if (flat) flatT = setTimeout(() => { flat = false; }, FADE + 60);
	}
	/** The edit in ms, unless the body is touched before then. @param {number} ms */
	function later(ms) {
		clearTimeout(wait);
		wait = autoplay ? setTimeout(play, ms) : undefined;
	}
	/** How long the body is left alone after a touch: longer while the person has it close up. */
	const alone = () => (view?.near ? Math.max(idle, rest) : idle);
	/** A finger or the mouse down on the body: the edit waits (the engine ends one that is playing). @param {PointerEvent} e */
	function held(e) {
		// The first finger of a gesture: any still counted here lost its lift (a scroll the page took, the app put away), so
		// it no longer holds the edit back.
		if (e.isPrimary) down.clear();
		down.add(e.pointerId);
		clearTimeout(wait);
		wait = undefined;
	}
	/** One let go: the edit again once the body has been left alone a while. @param {PointerEvent} e */
	function freed(e) {
		if (down.delete(e.pointerId) && !down.size) later(alone());
	}
	/** A wheel on the body: as a touch let go at once. */
	function wheeled() {
		if (!down.size) later(alone());
	}

	/** The fallback from now on: the drawing let go. */
	function fail() {
		if (mine) { mine = false; dropBody(body); }
		body = null; canvas = undefined;
		view = null;
		failed = true;
		ready = veiled = false;
		clearTimeout(flatT);
		clearTimeout(holdT);
		clearTimeout(capT);
		clearTimeout(wait);
		wait = undefined;
	}

	/** The colour behind the figure: the first ancestor with a background of its own. @param {Element | null} el */
	function groundOf(el) {
		for (; el; el = el.parentElement) {
			const c = getComputedStyle(el).backgroundColor, parts = c.slice(c.indexOf('(') + 1, -1).split(',');
			if (c && c !== 'transparent' && !(parts.length === 4 && parseFloat(parts[3]) === 0)) return c;
		}
		return '#0B0B0D';
	}

	/** The colours last painted, so the same ones are not worked out twice. @type {{ of: any, as: Record<string, string> } | null} */ let was = null;
	/** @param {Record<string, string>} cs @param {HTMLElement} el */
	const painted = (cs, el) => (was?.of === cs ? was : (was = { of: cs, as: paint(cs, el) })).as;
	/** @type {CanvasRenderingContext2D | null} */ let ink = null;
	/** Each colour as this page paints it (its custom properties, color-mix()), as 'rgb(r, g, b)'. @param {Record<string, string>} cs @param {HTMLElement} el */
	function paint(cs, el) {
		/** @type {Record<string, string>} */ const out = {};
		if (!cs) return out;
		ink ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const probe = document.createElement('span');
		// (Never eased from one colour to the next: a page's own rule (one for reduced motion, say) may give it a transition, and each colour
		// read would then be the one before it, every muscle coming out in the first one.)
		probe.style.setProperty('transition', 'none', 'important');
		el.appendChild(probe);
		for (const [k, c] of Object.entries(cs)) {
			if (!c || !ink) continue;
			probe.style.color = '';
			probe.style.color = c;
			ink.clearRect(0, 0, 1, 1);
			ink.fillStyle = '#000';
			ink.fillStyle = getComputedStyle(probe).color;
			ink.fillRect(0, 0, 1, 1);
			const [r, g, b] = ink.getImageData(0, 0, 1, 1).data;
			out[k] = `rgb(${r}, ${g}, ${b})`;
		}
		probe.remove();
		return out;
	}

	onMount(() => {
		if (!bodyCan()) {
			failed = true;
			return;
		}
		// This one can: a page still holding what it was told of one before it that could not is put right.
		failed = false;
		take();
		flatT = setTimeout(() => { if (!ready || veiled) flat = true; }, SOON);
		// Begun as it comes near the screen (at once where nothing can say).
		const by = typeof IntersectionObserver === 'function' && box && !near
			? new IntersectionObserver((es) => {
				if (near || !es.some((e) => e.isIntersecting)) return;
				near = true;
				by?.disconnect();
			}, { rootMargin: `${NEAR}px 0px` })
			: null;
		if (by && box) by.observe(box);
		else near = true;
		// What the edit by itself listens to: the body on screen or not (it stops off screen and plays once back); a finger or
		// the mouse on the body, and let go anywhere (the pointer may leave the body before it is lifted); a wheel on it; the
		// page shown again (the engine ends an edit when the page is hidden).
		const io = typeof IntersectionObserver === 'function' && box
			? new IntersectionObserver(([e]) => {
				seen = !!e?.isIntersecting;
				if (!seen) {
					clearTimeout(wait);
					wait = undefined;
					if (view?.edit.active) view.edit.stop();
				} else if (!wait) later(first);
			}, { threshold: 0.35 })
			: null;
		if (box) io?.observe(box);
		const shown = () => {
			// Put away with a finger on it: its lift may never come.
			if (document.hidden) { down.clear(); clearTimeout(wait); wait = undefined; }
			if (!document.hidden && seen && !wait) later(first || Math.min(600, idle));
		};
		box?.addEventListener('pointerdown', held, { passive: true });
		box?.addEventListener('wheel', wheeled, { passive: true });
		// A lift that was lost: its capture gone, or the mouse moving over it with nothing pressed.
		const unpressed = (/** @type {PointerEvent} */ e) => { if (e.pointerType !== 'touch' && !e.buttons) freed(e); };
		box?.addEventListener('lostpointercapture', freed);
		box?.addEventListener('pointermove', unpressed, { passive: true });
		window.addEventListener('pointerup', freed);
		window.addEventListener('pointercancel', freed);
		document.addEventListener('visibilitychange', shown);
		return () => {
			gone = true;
			unwait?.();
			clearTimeout(capT);
			clearTimeout(flatT);
			clearTimeout(holdT);
			clearTimeout(wait);
			wait = undefined;
			by?.disconnect();
			io?.disconnect();
			box?.removeEventListener('pointerdown', held);
			box?.removeEventListener('wheel', wheeled);
			box?.removeEventListener('lostpointercapture', freed);
			box?.removeEventListener('pointermove', unpressed);
			window.removeEventListener('pointerup', freed);
			window.removeEventListener('pointercancel', freed);
			document.removeEventListener('visibilitychange', shown);
			// Kept for the next page that shows a body.
			if (mine) { mine = false; if (body) putBody(body); else dropBody(null); }
			body = null;
			view = null;
		};
	});

	/** @type {'m' | 'f'} */ let who = 'm';
	$: who = sex === 'f' ? 'f' : 'm';
	$: if (view) view.setFills(fills);
	$: if (view && box) view.setColours(painted(colours, box));
	$: if (view) view.setStyle(style);
	$: if (view) view.setTone(tone);
	$: if (view) view.setInteractive(interactive);
	$: if (view) view.setOnOpen(onOpen);
	$: if (view) view.setOnPick(onPick);
	/** @type {BodyCalls | undefined} */ let said3d;
	$: if (view) view.setCalls(calls.map((c) => c.key), (s) => { if (!hushed()) said3d?.place(s); }, (x, y) => said3d?.hit(x, y) || '', (t) => said3d?.tell(t));
	$: if (view) {
		if (assets?.[who]) view.setSex(who);
		else fail();
	}
	// Not to play by itself any longer: one playing stops.
	$: if (view && !autoplay && view.edit.active) view.edit.stop();
	// The page keeps vertical swipes over a panel at rest (the drawing takes them over once it is zoomed in); a full
	// viewer keeps every touch to itself; a still figure leaves them all to the page.
	$: mode = interactive === 'full' ? 'full' : interactive ? 'panel' : '';
	$: touch = mode === 'full' ? 'none' : mode ? 'pan-y' : null;

	/** "chest, front delts and triceps" @param {string[]} xs */
	const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]);
	$: worked = Object.entries(fills || {})
		.filter(([k, v]) => NAME[k] && Number(v) > 0)
		.sort((a, b) => Number(b[1]) - Number(a[1]))
		.map(([k]) => NAME[k]);
	// (What its tags say too, where the page gives no sentence of its own: there they are the only place that says it.)
	$: said = label || [worked.length ? `Muscle figure with ${list(worked)} worked` : 'Muscle figure with no muscles worked', ...calls.map((c) => [c.name, c.value, c.note].filter(Boolean).join(', '))].join('. ');
	// A picture to a screen reader (ARIA lets a canvas be one).
	$: if (canvas) { canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', said); }
</script>

<!-- The figure's sentence is the drawing's own (its canvas), the fallback only its picture until then. -->
<div
	class="b3d"
	bind:this={box}
	style:height="{height}px"
	style:touch-action={touch}
	data-sex={who}
	data-lit={Object.keys(fills || {}).length}
	data-style={style || null}
	data-interactive={mode || null}
>
	{#if failed || flat}
		<div class="b3d-flat" class:out={ready && !veiled}>{@render fallback?.()}</div>
	{/if}
	{#if !failed}
		<div class="b3d-c" class:in={ready && !veiled} bind:this={slot}></div>
		{#if calls.length}<BodyCalls bind:this={said3d} {calls} />{/if}
	{/if}
</div>

<style>
	/* (A finger held on it never starts the phone's own selecting of text, which would take it away.) */
	.b3d {
		position: relative;
		width: 100%;
		min-width: 0;
		-webkit-user-select: none;
		user-select: none;
		-webkit-touch-callout: none;
	}
	.b3d-flat {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		transition: opacity 240ms ease;
	}
	.b3d-flat.out { opacity: 0; }
	.b3d-c {
		position: relative;
		width: 100%;
		height: 100%;
		opacity: 0;
		transition: opacity 240ms ease;
	}
	.b3d-c.in { opacity: 1; }
	/* The kept drawing: there as the page opens, never faded in. */
	.b3d-c:global(.now) { opacity: 1; transition: none; }
	.b3d-c :global(canvas) {
		display: block;
		width: 100%;
		height: 100%;
	}
	@media (prefers-reduced-motion: reduce) {
		.b3d-flat, .b3d-c { transition: none; }
	}
</style>
