// body3d.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ The 3D muscle body ═══
//
// A man's or a woman's muscles drawn as a manga ink drawing: a pale, paper-white body in flat tones (white where the
// light falls, a light grey middle, black core shadows, each band's edge soft), bold black ink round its outline and
// round each muscle where it stands over another, thicker on the shadow side and thinner in the light. Or the body as a
// light clay sculpture (the 'porcelain' tone). Or as lines only, on the page's dark ground: each muscle's fibres, every
// border between muscles and the outline of the body. Raw WebGL2, no libraries; its files are unpacked in a worker
// (decode.js, body.worker.js).
//
// Ink ('sculpt' in graphite, the default): two passes into a frame with four samples a pixel, resolved onto the canvas.
// First every part's hull in black ink: the part itself set a little behind where it is and spread on the screen by
// the line's width along its outward normal, so it shows only past the part's own outline (round the body, and round a
// muscle where it stands over another), a width in pixels at every zoom. Then the body over it in its tones. Its light
// stays where it is, up to the left of the eye, as the body turns under it, so the same view always looks the same; the
// shadow side closes into solid black, its strokes crossed. It stands on a stage: a round
// pool of light on the floor with its own black shadow across it, both flat and sharp-edged as the rest is drawn.
// Porcelain: one pass into the same frame. The light is worked out in linear light: a warm key from the upper front, a weak cool fill, a rim from
// behind and a fainter one from the other side, and a soft sky; wrapped, so no edge of a shadow is harsh; the grooves
// between muscles in shadow (the asset's baked occlusion, or its openness until it has one). Graphite has hardly any
// highlight; porcelain a satin one on each belly's crown, drawn out across the fibres. Then a filmic curve and sRGB. The
// fibre lines are kept apart on screen at every size, as the Fibres style keeps them, and each is its own: a little off
// its place, waving, thicker or thinner, broken into strands up close.
// Lines ('fibres', 'rings', 'outline'): two passes, the body into an offscreen frame at twice the canvas' pixels (its
// lines and glow, plus each pixel's part and depth), then that frame to the canvas, drawing an edge wherever the part
// changes or the depth jumps. Lines thin out a level at a time where they would crowd (and finer ones come in as the
// view grows), so nothing shimmers at any size; they are brightest where the light falls and at the rim, and dimmer
// further back.
//
// It draws only when something moves: a turn, a zoom, a fill changing, and the slow things that move by themselves (the
// turn, the light in a lit muscle), each only as often as it can be seen to; its shadow only as its pose changes. Those go on for half a
// minute after the last touch, or the showcase's end, then come to rest: left alone it draws nothing at all. It stops off
// screen and in a hidden tab, and under reduced motion nothing moves by itself. At most two of the canvas' pixels a CSS
// pixel, fewer where frames come slowly; a lost context is made again. The detailed body is drawn only near to, and of
// any body only the parts in the frame.
// It turns all the way round its upright axis (under a mouse or in the full viewer it tilts a little too: 35° in the panel, 75° in the
// full viewer); it zooms by bringing the camera nearer (the lens narrowed only once it can come no nearer), toward the fingers or the
// cursor, up to eight times, and more fibres come in as it grows. Zoomed in, it still turns round its own middle, at one steady pace, the
// camera always as far from the body itself, so the same place is always the same view (orbit.js); the body goes with the finger, and
// every gesture eases in and carries on a little once let go.
// In the panel one finger turns it while the page still scrolls, two pinch it; once zoomed in, one finger moves it round and
// up and down. A double tap eases back to the start. A detailed body, if there is one, is fetched once the body
// is shown large (zoomed into, in a large viewer, or as the showcase comes close), and drawn in the light one's place there.
//
// createBody3D(canvas, { sex, fills, colours, patterns, style, tone, colour, ground, interactive: 'panel' | 'full' | false,
//                        autoTurn, view, adaptive, room, assets: { m, f, 'm-hi', 'f-hi', 'm-seen', 'f-seen' }, onOpen, onReady, onError, onEditEnd,
//                        poses })
//   → { setFills, setColours, setPatterns, setSex, setStyle, setTone, setColour, setInteractive, setOnOpen, turnTo, zoomBy, reset,
//       resize, pick, pointAt, view, locate, edit: { start, stop, active, ready }, setOnEditEnd, pose, near, destroy }
// room: the frame's height over the body's at rest (1.06). The showcase's camera is edit.js's, and
// needs no canvas.
// fills: key → 0 … 1 (how lit); colours: key → a CSS colour of its own (lit fully unless a fill says otherwise);
// patterns: key → 'hatch' | 'cross', the glow drawn in stripes (for a recovering muscle, say); the ink look draws none.
// poses: the showcase strikes poses on its way (edit.ready, then edit.start), so each point's bones ('m-rig', 'f-rig' in assets) come in with the body, not with the first.

import { hitData, castRay, unpackSteps, unzip, BODY3D_KEYS } from './decode.js';
import { T2, distAt, lensAt, trackSteps, viewAt, moveBy, holdAt, spotAt, nearestTo, reachAt, awayAt, asideFrom } from './orbit.js';
import { EDIT_WORKED, editFit, turnOfView, projectWith, spotsIn, editPlaces, editNogo, editTake, editTakeSteps, editOn, editIn, editStill, editLight, editMost, editOut, smoother } from './edit.js';
import { seenOf, seenDraws, runsOf, fewer, within } from './seen.js';
import { guardFor, drawing, stopped } from './crashGuard.js';
import { INK_LEFT_OUT, INK_ODD, INK_PUSH } from './inkParts.js';
import { POSE_GLSL, SHADE_GLSL, posesOf, rigStrikes, rigTurn, bitByBit } from './rig.js'; // Pose: the skeleton and the poses, all in there; each hook here says "Pose:".
export { decodeBody, BODY3D_KEYS } from './decode.js';
/** What this page may draw of the body (crashGuard.js: after a crash as it drew it, the light body alone, or none), and what to say of it
 * in the console (kept.js says it). This file's own address is the drawing's name: built with Vite, it changes with what is in it. */
export const bodyGuard = () => guardFor(import.meta.url);
/**
 * The most a frame's calls of the programs with flat values (every look's body: the ink look's cel, its cores; the others' own), all of them
 * together, may ask of the phone's graphics, in bytes (seen.js within). WebGL takes a triangle's flat value from its last corner and Metal
 * from its first, so on an iPhone each such call has its indices copied anew first, into a buffer as long as the list from its start to the
 * call's end. A paint holds one drawing (a change drawn at once is painted with the next frame, which draws nothing more), and a cross-fade's has two shots: the first takes half at most, the second what is left. Some hundreds of such calls a
 * frame can ask for up to 1.5 GB that way, which crashes the page on an iPhone; about 0.19 GB has not, and this is half that. (The outlines',
 * the shadow's and the stage's programs have no flat values, so nothing of theirs is copied; the shadow is the light body's own besides.)
 */
export const BODY_BYTES = 96 * 1024 * 1024;

/** The styles: sculpt, the body itself in one of the tones below (the default), or lines alone: fibres, rings or outline. */
export const BODY3D_STYLES = ['sculpt', 'fibres', 'rings', 'outline'];
/** The tones: graphite, the manga ink drawing (the default), or porcelain, a light clay sculpture. */
export const BODY3D_TONES = ['graphite', 'porcelain'];
const VIEWS = { front: 0, left: Math.PI / 2, back: Math.PI, right: -Math.PI / 2 };

// ── A body's file: fetched once per address and shared by every body on the page, after everything else the page wants;
// unpacked in a worker of its own (a phone takes a few tenths of a second over one, and the page is never held by it), or
// here a step at a time where there can be none ──
/** @type {Map<string, Promise<any>>} */
const loaded = new Map();
/** A detailed body's table of what shows from where (seen.js), fetched once per URL; null where it cannot be had.
 * @param {string | undefined} url @returns {Promise<Uint8Array | null>} */
function loadSeen(url) {
	if (!url) return Promise.resolve(null);
	if (!loaded.has(url)) loaded.set(url, fetch(url, { priority: 'low' }).then(async (r) => (r.ok ? unzip(new Uint8Array(await r.arrayBuffer())) : Promise.reject(new Error('body3d: ' + r.status)))).catch(() => { loaded.delete(url); return null; }));
	return /** @type {Promise<Uint8Array | null>} */ (loaded.get(url));
}
/** A body file, fetched and unpacked once per URL. light: the light body, whose surface is also what a finger finds
 * (decode.js hitData). @param {string} url @param {boolean} [light] @returns {Promise<any>} */
export function loadBody(url, light = true) {
	if (!loaded.has(url)) loaded.set(url, fetchBody(url, light).catch((e) => { loaded.delete(url); throw e; }));
	return /** @type {Promise<any>} */ (loaded.get(url));
}
/** @param {string} url @param {boolean} light */
async function fetchBody(url, light) {
	const res = await fetch(url, { priority: 'low' });
	if (!res.ok) throw new Error('body3d: ' + res.status);
	const buf = await res.arrayBuffer(), w = unpacker();
	if (!w) return unpackHere(buf, light);
	return new Promise((ok, no) => {
		const id = ++asked;
		waiting.set(id, { ok, no, here: () => unpackHere(buf, light) });
		// Not heard from in all this time: unpacked here instead.
		setTimeout(() => { if (waiting.has(id)) noWorker(); }, 15000);
		w.postMessage({ id, buf, light });
	});
}
/** The worker, while there is one; whether there can be none; what it has been asked and not yet answered; and the timer
 * that lets it go once it has nothing to do. @type {Worker | null} */
let worker = null;
let never = false, asked = 0;
/** @type {ReturnType<typeof setTimeout> | undefined} */ let doneT;
/** @type {Map<number, { ok: (b: any) => void, no: (e: any) => void, here: () => Promise<any> }>} */ const waiting = new Map();
/** It would not start, or never answered: whatever waits for it is unpacked here, and so is everything after. */
function noWorker() {
	never = true;
	worker?.terminate(); worker = null;
	const all = [...waiting.values()];
	waiting.clear();
	for (const j of all) j.here().then(j.ok, j.no);
}
function unpacker() {
	clearTimeout(doneT);
	if (worker || never || typeof Worker !== 'function') return worker;
	try {
		worker = new Worker(new URL('./body.worker.js', import.meta.url), { type: 'module' });
		worker.onmessage = (e) => {
			const { id, body, error } = e.data, j = waiting.get(id);
			waiting.delete(id);
			if (body) j?.ok(body); else j?.no(new Error('body3d: ' + error));
			clearTimeout(doneT);
			if (!waiting.size) doneT = setTimeout(() => { worker?.terminate(); worker = null; }, 10000);
		};
		worker.onerror = noWorker;
	} catch { never = true; worker = null; }
	return worker;
}
/** Unpacked on this thread, a step a task, so a finger is never kept waiting long. @param {ArrayBuffer} buf @param {boolean} light */
async function unpackHere(buf, light) {
	const steps = unpackSteps(await unzip(new Uint8Array(buf)), light);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
		await new Promise((f) => setTimeout(f));
	}
}

// ── Shaders ──
// Pose: posed() and posedN() (rig.js), where a pose moves a point of the body and then a direction on it, in every vertex stage
// that places the body: the geometry's (and so the ink look's), the hulls' and the light's map of depths.
const POSE = POSE_GLSL;
const GEOM_VS = `#version 300 es
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec2 aFib; layout(location=3) in vec4 aExt;
uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uBoxC, uBoxH, uPivot, uRed; uniform sampler2D uParts; uniform float uFill[18], uPat[18]; uniform vec3 uCol[18];
out vec3 vN, vW, vM, vG; out float vS, vT, vTen, vOpen, vAO; flat out float vLit, vPat; flat out vec3 vCol; flat out int vPart, vKind, vMat;
vec3 oct(vec2 e) { vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * sign(n.xy); return normalize(n); }
${POSE}
void main() {
	// vM: the point at rest, so the strokes keep to the body as it moves.
	vec3 p0 = uBoxC + aPos.xyz * uBoxH, p = posed(p0);
	vM = p0; vW = uRot * (p - uPivot); vN = uRot * posedN(oct(aNrm.xy)); vG = uRot * posedN(aExt.xyz);
	vS = aPos.w * 0.5 + 0.5; vT = aFib.x / 256.0; vTen = aNrm.z; vOpen = aNrm.w; vAO = aExt.w;
	vPart = int(aFib.y + 0.5);
	vec4 d = texelFetch(uParts, ivec2(vPart, 0), 0);
	int key = int(d.r * 255.0 + 0.5) - 1;
	vLit = key >= 0 ? uFill[key] : 0.0; vKind = int(d.g * 255.0 + 0.5); vMat = int(d.a * 255.0 + 0.5);
	vCol = key >= 0 ? uCol[key] : uRed; vPat = key >= 0 ? uPat[key] : 0.0;
	gl_Position = uVP * vec4(vW, 1.0);
}`;
// What both the line styles and the sculpt draw lines with.
const LINES = `
// Coverage of lines at whole values of x (g = units per pixel, w = width in pixels), box-filtered.
float cov(float x, float g, float w) { return clamp(0.5 * w + 0.5 - abs(fract(x + 0.5) - 0.5) / max(g, 1e-6), 0.0, 1.0); }
// Lines that keep their spacing on screen: a level's lines are every 2^L-th; where they would come closer than the gap
// the in-between ones fade out, and as the view grows finer ones fade in.
float lines(float u, float g, float w, float gap, out float lane) {
	float L0 = log2(max(g * gap, 1e-6)), L = clamp(L0, -2.0, 5.0), Lf = floor(L), f = L - Lf, a = exp2(Lf);
	lane = floor(u / (a * 2.0) + 0.5);
	// Where even every 32nd line would crowd (a tendon's end), the lines fade away rather than smudge.
	return mix(cov(u / a, g / a, w), cov(u / (a * 2.0), g / (a * 2.0), w), f) * (1.0 - smoothstep(5.0, 6.0, L0));
}
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// Smooth value noise, 0 … 1.
float vnoise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash(i.x + i.y * 57.0), b = hash(i.x + 1.0 + i.y * 57.0), c = hash(i.x + (i.y + 1.0) * 57.0), d = hash(i.x + 1.0 + (i.y + 1.0) * 57.0);
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// The hatch: stripes a quarter of their 5 CSS px spacing wide, at 45° on the screen.
float stripes(float u) { float p = 5.0 * uCss, d = abs(fract(u / p + 0.5) - 0.5) * p; return clamp(0.125 * p + 0.5 - d, 0.0, 1.0); }
`;
const GEOM_FS = `#version 300 es
precision highp float;
in vec3 vN, vW, vM, vG; in float vS, vT, vTen, vOpen, vAO; flat in float vLit, vPat; flat in vec3 vCol; flat in int vPart, vKind;
uniform int uStyle; uniform vec3 uCam, uKeyL, uRimL; uniform float uTime, uMotion, uPx, uGap, uRing, uCss; uniform vec2 uHead;
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oId;
${LINES}
void main() {
	vec3 n = normalize(vN), v = normalize(uCam - vW);
	if (!gl_FrontFacing) n = -n;
	float facing = max(dot(n, v), 0.0);
	// Derivatives first, in uniform flow.
	vec2 dT = vec2(dFdx(vT), dFdy(vT)), dY = vec2(dFdx(vM.y), dFdy(vM.y));
	float gT = length(dT), gY = length(dY) * uRing;
	int k = vKind;
	float lit = vLit;
	float bright = k == 0 ? 0.52 : k == 1 ? 0.36 : k == 2 ? 0.28 : k == 4 ? 0.3 : 0.0;
	// Each muscle a rounded mass: its lines brightest mid-belly, fading towards its borders (open: 0 at a border).
	float mass = k <= 1 ? 0.4 + 0.6 * smoothstep(0.0, 0.85, vOpen) : 1.0;
	// Lit as a surface is: brightest where the key light falls, catching the rim light at the edge, dimmer further back.
	float key = max((dot(n, uKeyL) + 0.3) / 1.3, 0.0);
	float rim = pow(1.0 - facing, 3.0) * (0.35 + 0.65 * max(dot(n, uRimL), 0.0));
	float back = 1.0 - 0.5 * smoothstep(-0.05, 0.35, -vW.z);
	float light = (0.14 + 0.86 * key + 1.1 * rim) * back;
	float form = light * smoothstep(0.0, 0.2, facing) * mass;
	float w = (1.0 + 0.45 * lit) * uPx, gap = uGap * uPx * (1.0 + 0.9 * vTen);
	float lane = 0.0, c = 0.0;
	if (uStyle == 0 && k <= 2) c = lines(vT, gT, w, gap, lane);
	else if (uStyle == 1 && k <= 4 && k != 3) { c = lines(vM.y * uRing, gY, w, gap * (k == 4 ? 1.6 : 1.0), lane); lane += float(vPart) * 7.0; }
	if (k <= 2) c *= 1.0 - 0.55 * vTen;
	vec3 white = vec3(0.93, 0.94, 0.96);
	vec3 col = mix(white * bright, vCol * 1.15, lit) * c * form;
	// A worked muscle glows from within – brightest where it faces you and mid-belly – and light travels along its fibres. A
	// muscle given a pattern (a recovering one, say) has its glow in stripes instead.
	if (lit > 0.0) {
		float glow = (0.045 + 0.15 * facing * facing) * (0.55 + 0.45 * key) * (0.45 + 0.55 * vOpen) * back;
		float pat = mod(vPat, 4.0);
		if (pat > 0.5) {
			vec2 q = gl_FragCoord.xy * 0.70711;
			float h = stripes(q.x + q.y);
			if (pat > 1.5) h = max(h, stripes(q.x - q.y));
			glow = 0.3 * h * smoothstep(0.0, 0.25, facing);
		}
		col += vCol * lit * glow;
		float h = hash(lane + float(vPart) * 3.1);
		float x = fract(vS - uTime * (0.16 + 0.1 * h) + h * 7.0);
		col += vCol * uMotion * lit * c * step(0.45, h) * step(vPat, 3.5) * 1.6 * exp(-pow((x - 0.5) / 0.045, 2.0));
	}
	oCol = vec4(col, 1.0);
	int id = vPart + 1;
	// Edge strength per kind, lit as the lines are; the head's outline fades away towards the crown.
	float edge = k == 0 ? 1.0 : k == 1 ? 0.72 : k == 2 ? 0.6 : k == 4 ? 0.55 : k == 3 ? 0.85 * (1.0 - smoothstep(uHead.x, uHead.y, vM.y)) : 0.0;
	oId = vec4(float(id >> 8) / 255.0, float(id & 255) / 255.0, lit, edge * clamp(0.3 + 0.7 * key + rim, 0.0, 1.0) * back);
}`;
// The studio's light on a surface, in linear light: n the normal, v toward the eye, alb its colour, al its roughness
// (squared), wrapK how far the key's light wraps round, ao how much sky reaches it, sheen how much the highlight is drawn
// out across the fibres (t along them, g across), dim how much of the key's highlight it keeps, spec how much of every
// highlight (a matte skin little).
const STUDIO = `
const float PI = 3.14159265, KEY = 3.7;
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
// Drawn out across the fibres (at: along them, ab: across), as on a silky, finely grooved surface.
float ggxAniso(float th, float bh, float nh, float at, float ab) { float a2 = at * ab; vec3 d = vec3(ab * th, at * bh, a2 * nh); float q = a2 / max(dot(d, d), 1e-7); return a2 * q * q / PI; }
float vis(float nv, float nl, float a) { return 0.5 / max(mix(2.0 * nl * nv, nl + nv, a), 1e-4); }
float fresnel(float f0, float x) { float m = 1.0 - x, m2 = m * m; return f0 + (1.0 - f0) * m2 * m2 * m; }
// Wrapped: the light reaches a little past the side it falls on, so the shadow's edge is soft.
float wrapped(float nl, float w) { return max(nl + w, 0.0) / ((1.0 + w) * (1.0 + w)); }
// How much of the bright edge a point may take (1 everywhere unless the shader says less).
float gEdge = 1.0;
vec3 studio(vec3 n, vec3 v, vec3 alb, float al, float wrapK, float ao, float sheen, vec3 t, vec3 g, float dim, float spec) {
	float nv = max(dot(n, v), 1e-3);
	vec3 col = vec3(0.0);
	// A light body needs less of the light round it than a dark one, or its shadows fill in and its forms go flat.
	float fillK = mix(0.15, 0.2, uTone), rimK = mix(8.0, 2.2, uTone), kickK = mix(1.3, 0.9, uTone), skyK = mix(0.6, 0.55, uTone);
	// Key: from the upper front, a little to one side (cool on graphite, warm on porcelain); with the satin highlight.
	{
		vec3 h = normalize(uKeyL + v);
		float nl = dot(n, uKeyL), cl = max(nl, 0.0), nh = max(dot(n, h), 0.0), F = fresnel(0.035, max(dot(v, h), 0.0));
		float d = sheen > 0.0 ? mix(ggx(nh, al), ggxAniso(dot(t, h), dot(g, h), nh, al * 0.6, min(al * 2.2, 1.0)), sheen) : ggx(nh, al);
		col += mix(vec3(0.93, 0.96, 1.0), vec3(1.0, 0.96, 0.9), uTone) * KEY * (alb * wrapped(nl, wrapK) * mix(1.0, ao, 0.5 + 0.35 * uTone) + d * vis(nv, cl, al) * F * cl * mix(1.0, ao, 0.7) * dim * spec);
	}
	// Fill: cool, weak, from the other side.
	col += vec3(0.75, 0.84, 1.0) * fillK * alb * wrapped(dot(n, uFillL), 0.5) * ao;
	// Rim: strong, from behind, so the outline stands off the black; and a fainter kick from the other side.
	{
		vec3 h = normalize(uRimL + v);
		float nl = dot(n, uRimL), cl = max(nl, 0.0), nh = max(dot(n, h), 0.0), F = fresnel(0.035, max(dot(v, h), 0.0)), ar = max(al, 0.2);
		col += mix(vec3(0.8, 0.9, 1.0), vec3(0.92, 0.96, 1.0), uTone) * rimK * (alb * mix(cl * cl * 1.6, wrapped(nl, 0.12), uTone) + ggx(nh, ar) * vis(nv, cl, ar) * F * cl * spec * mix(dim, 1.0, uTone)) * gEdge * mix(1.0, ao, 0.6);
	}
	col += vec3(0.85, 0.9, 1.0) * kickK * alb * wrapped(dot(n, uKickL), 0.08) * gEdge * mix(1.0, ao, 0.6);
	// Sky: soft, brighter from above; and its sheen, a pale band along the top of every form.
	vec3 r = reflect(-v, n);
	col += alb * ao * skyK * mix(vec3(0.022, 0.023, 0.026), vec3(0.1, 0.104, 0.115), 0.5 + 0.5 * n.y);
	col += fresnel(0.035, nv) * ao * (0.025 + 0.3 * smoothstep(0.0, 0.9, r.y)) * (1.0 - 0.6 * al) * spec * gEdge;
	// Graphite's rim: the silhouette edged in a soft silver, strongest on the side the rim light comes from; matte, so
	// it lies on the edge alone, never on the faces.
	float e = 1.0 - nv, e2 = e * e, e4 = e2 * e2;
	col += vec3(0.72, 0.8, 0.92) * (1.0 - uTone) * 0.42 * e4 * e4 * gEdge * (0.35 + 0.65 * max(dot(n, uRimL), 0.0)) * mix(1.0, ao, 0.5);
	return col;
}
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
// Out: the filmic curve, sRGB, and a little noise so the long dark gradients never band.
vec4 finish(vec3 col) { return vec4(srgb(aces(col * uExpo)) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 1.0); }
`;
// The sculpt: the body as a light clay sculpture under studio light (the porcelain tone), its bellies carrying their fibre
// lines. What it says of graphite is never drawn: that tone is the ink drawing, further down.
const SCULPT_FS = `#version 300 es
precision highp float;
in vec3 vN, vW, vM, vG; in float vS, vT, vTen, vOpen, vAO; flat in float vLit, vPat; flat in vec3 vCol; flat in int vPart, vKind, vMat;
uniform vec3 uCam, uKeyL, uFillL, uRimL, uKickL; uniform float uTime, uMotion, uPx, uGap, uLineW, uCss, uHasAO, uExpo, uTone, uWhole, uClose; uniform vec2 uHead;
out vec4 oCol;
${LINES}
${STUDIO}
// One level of the fibre lines: one every a lanes, each line its own (by where it lies, so a line two levels share is the
// same line in both): a little off its place, waving along the fibre (s), thicker or thinner, broken into strands that
// come and go, brighter or fainter; all of it more so up close (nr: 0 seen whole, 1 up close), so near to they read as
// living fibres, never as corduroy. Coverage box-filtered over g lanes a pixel, w pixels wide; d, the signed distance to
// it in its own spacing, for the relief.
float level(float u, float a, float g, float w, float s, float pid, float nr, out float d) {
	float x = u / a, n = floor(x + 0.5), ul = n * a;
	float h1 = hash(ul * 7.31 + pid * 1.7), h2 = hash(ul * 3.17 + pid * 0.9 + 11.0), h3 = hash(ul * 1.93 - pid * 2.3 + 5.0);
	float h4 = hash(ul * 5.71 + pid * 0.37 + 3.0);
	float pos = n + (0.34 + 0.18 * nr) * (h1 - 0.5) + (0.3 + 0.25 * nr) * (1.0 - 0.45 * uWhole * (1.0 - uTone)) * (vnoise(vec2(s * 9.0 + h2 * 17.0, ul * 0.37 + pid)) - 0.5);
	d = x - pos;
	float c = clamp(0.5 * w * mix(0.65 + 0.7 * h2, 0.4 + 1.2 * h2 * h2, nr) + 0.5 - abs(d) * a / max(g, 1e-6), 0.0, 1.0);
	float strand = smoothstep(0.22, 0.72, vnoise(vec2(s * 14.0 + h3 * 40.0, ul * 0.53 + pid * 0.3)));
	return c * mix(1.0, 0.08 + 0.92 * strand, mix(0.4, 1.0, nr)) * mix(0.4 + 0.6 * h4, 0.12 + 0.88 * h4 * h4, nr);
}
void main() {
	vec3 n = normalize(vN), v = normalize(uCam - vW);
	if (!gl_FrontFacing) n = -n;
	// The fibres lie as living ones do: the whole field wanders a little across, slowly enough that neighbours move
	// together and never cross; each line then goes its own way a little (level()). Where the asset's lanes lie far
	// apart (under one every 10 mm) it wanders less, so the lines follow the lanes and not the wander.
	float pid = float(vPart);
	float perM = length(vec2(dFdx(vT), dFdy(vT))) / max(length(fwidth(vW)) * 0.7071, 1e-9);
	float u = vT + 0.6 * min(1.0, perM * 0.01) * (vnoise(vec2(vS * 6.0 + pid * 3.7, vT * 0.3)) - 0.5);
	// Derivatives first, in uniform flow; and how tightly the surface curves (a narrow tendon's tight round).
	float gT = length(vec2(dFdx(u), dFdy(u))), tw = fwidth(vTen), bareT = step(fwidth(vT), 1e-6);
	vec3 dnx = dFdx(n), dny = dFdy(n);
	float bend = dot(dnx, dnx) + dot(dny, dny), curv = length(fwidth(n)) / max(length(fwidth(vW)), 1e-6);
	int k = vKind;
	float lit = vLit;
	// Its material: a muscle's belly graphite; its tendon pale and smooth, where the asset's tendon weight passes a half,
	// with an edge about a pixel wide (a tendon's edge, never a smudge), and the whole of a tendon part and the breastbone;
	// the head, hands and feet a matte graphite skin.
	float musc = k <= 1 ? 1.0 : 0.0, e = 0.7 * tw + 0.012;
	float sinew = k == 2 || vMat == 2 ? 1.0 : musc * smoothstep(0.5 - e, 0.5 + e, vTen);
	float belly = musc * (1.0 - sinew);
	// The fibre lines: kept apart on screen at every size as the Fibres style keeps them (a level's lines every 2^L-th
	// lane; where they would come closer than the gap the in-between ones fade out, and finer ones fade in as the view
	// grows), each line its own.
	float gap = uGap * (1.0 + 0.6 * vTen), w = uLineW * (1.0 + 0.25 * lit) * (1.0 - 0.3 * sinew) * (1.0 - 0.15 * uWhole * (1.0 - uTone)) * mix(0.75, 1.0, uTone);
	float L0 = log2(max(gT * gap, 1e-6)), near = uClose;
	// Seen whole (a phone's panel: uWhole), graphite's lines stand further apart, so the forms read first and the lines
	// second; they close up again as the view comes in.
	float far = uWhole * (1.0 - uTone), Ls = L0 + 0.75 * far;
	float Lc = clamp(Ls, -5.0, 5.0), Lf = floor(Lc), fl = Lc - Lf, a = exp2(Lf), d1 = 0.0, d2 = 0.0;
	// None where the asset gives no lanes (the wander alone would draw blobs there).
	float cl = mix(level(u, a, gT, w, vS, pid, near, d1), level(u, a * 2.0, gT, w, vS, pid, near, d2), fl) * (1.0 - smoothstep(5.0, 6.0, Ls)) * (1.0 - bareT);
	float lane = floor(u / (a * 2.0) + 0.5);
	// Quieter up close. In graphite the light makes them brightest where it
	// falls and dims them in shadow (never to nothing); in porcelain they are strongest in the mid-tones, fading on the
	// bright crowns and into deep shadow.
	float nk = dot(n, uKeyL), P = uTone;
	cl *= (1.0 - 0.55 * near) * mix(1.0, mix(0.3, 1.0, smoothstep(-0.2, 0.25, nk) * (1.0 - 0.6 * smoothstep(0.5, 0.95, nk))), P);
	// Seen whole, fainter, and fainter still where the light leaves, so the shadow side reads as one dark form.
	cl *= mix(1.0, 0.7 * mix(0.3, 1.0, smoothstep(-0.15, 0.45, nk)), far);
	// A belly's lines; in graphite a tendon's are the same lines, very faint and finer, along it.
	// In graphite only a worked muscle has lines; the rest is one smooth, dark form.
	float c = cl * belly * mix(lit, 1.0, P), ct = 0.0;
	// Their relief: each line a soft ridge, so the light rakes across the fibres; gentle, and gentler up close.
	float slope = mix(sin(6.2831853 * d1), sin(6.2831853 * d2), fl) * (1.0 - smoothstep(4.0, 5.5, L0)) * (1.0 - 0.7 * near) * (1.0 - bareT);
	vec3 g = vG - n * dot(vG, n);
	float gl = length(g);
	g = gl > 1e-3 ? g / gl : vec3(0.0);
	vec3 nb = normalize(n + 0.08 * belly * mix(lit, 1.0, P) * smoothstep(0.2, 0.6, gl) * slope * g);
	vec3 t = cross(g, nb);
	// Occlusion: the asset's, else the borders' (openness 0 at a border); the borders sink in either way, so every groove
	// between muscles reads.
	// (In graphite a tendon's own borders never sink: the small parts melt into the form.)
	float border = musc + (P > 0.5 && (k == 2 || vMat == 2) ? 1.0 : 0.0) > 0.0 ? smoothstep(0.0, 0.8, vOpen) : 1.0;
	float ao = uHasAO > 0.5 ? vAO * mix(0.5, 1.0, border) : mix(mix(0.3, 0.26, P), 1.0, border);
	// Colour. Graphite: a dark charcoal, its fibre lines silver-white and lit; a worked muscle its colour deepened (a rich,
	// deep red, never salmon or peach), its lines a lighter red-white; its tendons a light mid-grey, shaded as the bellies
	// are, their own lines very faint. Where the asset gives a belly no fibre lanes it is the mean of a lined one, never a
	// hole. Porcelain: a light clay, its lines fine and a little darker; a worked muscle a rich, deep red; its tendons
	// brighter and glossier than the bellies.
	vec3 kc = pow(vCol, vec3(2.2)), kd = kc * kc / max(max(kc.r, max(kc.g, kc.b)), 1e-3), kr = mix(kc, kd, 0.5);
	vec3 gAlb = mix(mix(vec3(0.013, 0.014, 0.017), vec3(0.4, 0.41, 0.44), c), mix(kr * 0.1, mix(kr, vec3(1.0), 0.1) * 0.38, c), lit);
	vec3 pAlb = mix(vec3(0.235, 0.226, 0.212), mix(kc, kd, 0.6) * 0.6, lit) * (1.0 - 0.45 * c);
	vec3 alb = mix(gAlb, pAlb, P) * belly + mix(vec3(0.013, 0.014, 0.017), vec3(0.7, 0.69, 0.66), P) * sinew;
	float rough = mix(0.6, mix(0.52, 0.24, sinew), P), sheen = belly * 0.5 * P * smoothstep(0.2, 0.6, gl);
	// Graphite is matte, dark clay with silver threads: hardly any highlight, tendons too. In porcelain a belly's highlight
	// sits on its crown alone (open: 0 at its border, 1 mid-belly), and a tendon is glossier.
	float spec = mix(0.22, mix(1.0, mix(0.15 + 0.85 * smoothstep(0.3, 0.9, vOpen), 1.4, sinew), musc), P);
	// A tendon part (a strip: the linea alba, a retinaculum, the iliotibial tract) less glossy than a muscle's own tendon,
	// and any tendon less so where it is narrow and tightly round, so none reads as a white pipe.
	if (k == 2) { rough = mix(0.6, 0.44, P); spec = mix(0.22, 0.55, P); }
	float tight = smoothstep(40.0, 150.0, curv) * sinew;
	rough = mix(rough, 0.5, tight); spec *= 1.0 - 0.6 * tight;
	// Skin: matte; in graphite the body's own tone, in porcelain a step darker so it recedes, the head darker still.
	if (vMat == 1) { alb = mix(vec3(0.013, 0.014, 0.017), vec3(k == 3 ? 0.1 : 0.13), P); rough = mix(0.6, 0.85, P); spec = mix(0.22, 0.2, P); }
	// The floor of a gap between muscles: dark, so the gap reads as depth.
	if (vMat == 4) { alb = mix(vec3(0.008, 0.0085, 0.0105), vec3(0.06), P); rough = 0.85; spec = mix(0.02, 0.1, P); }
	// Fine bends of the surface roughen the highlight a touch, so it never sparkles.
	float al = rough * rough;
	al = sqrt(al * al + min(0.35 * bend, 0.12));
	// Graphite's bright edge: on a muscle's open belly (the outline of a limb), the head, hands and feet; not on a tendon
	// strip or a part's border, where it would draw a thin line between parts.
	gEdge = mix(max(belly * smoothstep(0.3, 0.75, vOpen), vMat == 1 ? smoothstep(0.15, 0.5, vOpen) : 0.0), 1.0, P);
	vec3 col = studio(nb, v, alb, al, mix(0.06, 0.22, P) + 0.3 * lit * belly, ao, sheen, t, g, 1.0 - mix(0.9, 0.45, P) * lit * belly, spec);
	// A worked muscle glows from within: brightest where it faces you and mid-belly. A muscle given a pattern (a
	// recovering one, say) has its glow in stripes instead; light travels along a lit one's fibres.
	if (lit > 0.0) {
		float nv = max(dot(nb, v), 0.0);
		float glow = (0.035 + 0.16 * nv * nv) * (0.45 + 0.55 * vOpen);
		float pat = mod(vPat, 4.0);
		if (pat > 0.5) {
			vec2 q = gl_FragCoord.xy * 0.70711;
			float s = stripes(q.x + q.y);
			if (pat > 1.5) s = max(s, stripes(q.x - q.y));
			glow = 0.22 * s * smoothstep(0.0, 0.25, nv);
		}
		col += mix(kr, kc, P) * lit * belly * glow * mix(0.4, 0.25, P);
		float hh = hash(lane + float(vPart) * 3.1);
		float x = fract(vS - uTime * (0.09 + 0.05 * hh) + hh * 7.0);
		col += mix(kr, kc, P) * uMotion * lit * c * step(0.45, hh) * step(vPat, 3.5) * 1.2 * exp(-pow((x - 0.5) / 0.045, 2.0));
	}
	oCol = finish(col);
}`;
// Laid over the body in the sculpt (a woman's breast): the matte skin, faded in over the first centimetre it stands off
// the chest, so it grows out of the chest rather than sitting on it; a worked chest shows on it faintly.
const SHELL_FS = `#version 300 es
precision highp float;
in vec3 vN, vW, vM, vG; in float vS, vT, vTen, vOpen, vAO; flat in float vLit, vPat; flat in vec3 vCol; flat in int vPart, vKind;
uniform vec3 uCam, uKeyL, uFillL, uRimL, uKickL; uniform float uExpo, uHasAO, uTone;
out vec4 oCol;
${STUDIO}
void main() {
	vec3 n = normalize(vN), v = normalize(uCam - vW);
	if (!gl_FrontFacing) n = -n;
	// Graphite: the dark, matte charcoal of the body round it (a step over a belly's ground, for the light its lines
	// add), shaded as a belly is, so it reads as a form and never as a pale cup; no lines. A worked chest (its key) tints
	// it with a worked muscle's colour and glow at 0.4, so a lit chest and the breast on it read as one form.
	vec3 kc = pow(vCol, vec3(2.2)), kd = kc * kc / max(max(kc.r, max(kc.g, kc.b)), 1e-3), kr = mix(kc, kd, 0.5);
	float lit = 0.4 * vLit, nv = max(dot(n, v), 0.0);
	vec3 alb = mix(mix(vec3(0.036, 0.037, 0.04), vec3(0.26, 0.25, 0.235), uTone), mix(kr * 0.13, mix(kc, kd, 0.6) * 0.6, uTone), lit);
	vec3 col = studio(n, v, alb, mix(0.85, 0.3, uTone), mix(0.22, 0.3, uTone), uHasAO > 0.5 ? mix(1.0, vAO, mix(1.0, 0.6, uTone)) : 1.0, 0.0, vec3(0.0), vec3(0.0), 1.0, mix(0.06, 0.45, uTone));
	col += mix(kr, kc, uTone) * lit * (0.035 + 0.16 * nv * nv) * mix(0.3, 0.25, uTone);
	// Faded in from 2.4 mm to 11 mm off the body's nearest point (never sharper than the body's mesh is fine).
	oCol = vec4(finish(col).rgb, smoothstep(0.08, 0.36, vOpen));
}`;
// The ink look's hull: each point set uBack behind where it is (away from the eye), then moved on the screen along its
// outward normal by the line's width in pixels: about uInkW, thicker where the surface turns from the light, thinner
// where it falls on it, and drawn only where the surface turns away from the eye, so it never covers the part itself:
// it shows past the part's own outline only, and a line thins away where an outline ends. Round a narrow muscle, a tendon,
// a hand or a foot no more than a share of its own width there (inkFlags): at the size a page shows the body, the full line
// round each tendon of a shin would run into the next, and the lower leg would be mostly line.
const HULL_VS = `#version 300 es
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec2 aFib;
uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uBoxC, uBoxH, uPivot, uCam, uKeyL; uniform vec2 uView; uniform float uInkW, uInkS, uBack, uPush; uniform int uPushed, uSoft; uniform sampler2D uFlags;
out float vF;
vec3 oct(vec2 e) { vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * sign(n.xy); return normalize(n); }
const float SLIM = 0.45;
${POSE}
void main() {
	vec3 p = posed(uBoxC + aPos.xyz * uBoxH);
	vec3 w = uRot * (p - uPivot), n = uRot * posedN(oct(aNrm.xy)), v = normalize(uCam - w);
	vF = dot(n, v);
	int part = int(aFib.y + 0.5);
	vec3 b = w - v * (uBack + (part == uPushed || part == uSoft ? uPush : 0.0));
	vec4 c = uVP * vec4(b, 1.0), c2 = uVP * vec4(b + n * 0.01, 1.0);
	vec2 d = (c2.xy / c2.w - c.xy / c.w) * uView;
	float len = length(d), side = length(n - v * dot(n, v));
	float lit = smoothstep(-0.35, 0.75, dot(n, uKeyL));
	vec2 flg = texelFetch(uFlags, ivec2(part, 0), 0).rg;
	bool tip = (int(flg.r * 255.0 + 0.5) & 112) != 0;
	float broad = tip ? 0.6 : flg.g * mix(1.0, 0.3, smoothstep(0.4, 0.6, aNrm.z)), slim = 1.0 - smoothstep(0.6, 0.95, broad), ink = uInkW * mix(uInkS, 0.5, lit);
	// (len: twice the pixels 1 cm along the normal takes here; broad: 1 for 14 mm to its middle.)
	ink = mix(ink, min(ink, max(0.5 * uInkW, SLIM * broad * 0.7 * len / max(side, 0.3))), slim);
	float px = ink * smoothstep(0.12, 0.55, side);
	if (len > 1e-6) c.xy += d / len * px * 2.0 / uView * c.w;
	gl_Position = part == uSoft ? vec4(0.0, 0.0, 2.0, 1.0) : c;
}`;
const HULL_FS = `#version 300 es
precision highp float;
in float vF;
uniform float uFade;
out vec4 oCol;
void main() { if (vF > 0.0) discard; oCol = vec4(vec3(0.045, 0.042, 0.04) * uFade, uFade); }`;
// The ink look's body: paper white, in three flat tones (paper 241 237 233, the
// middle 150 147 144, the core shadow near black 14 13 13), from the key light with the body's own occlusion taken off
// it (the grooves between muscles sunk in, as the sculpt has them); over them black ink, every line a width in pixels
// at every zoom: hatching along each muscle's fibres where the light leaves it, crossed in the darkest of it; fine,
// broken striations along the fibres in the light; the floors of the gaps between muscles solid black; and a line round
// each muscle along its border. A worked muscle's middle tone and strokes are its red, light travelling slowly along
// its strokes (still with reduced motion), all of it flaring as the showcase lands on it.
const CEL_FS = `#version 300 es
precision highp float;
in vec3 vN, vW, vM, vG; in float vS, vT, vTen, vOpen, vAO; flat in float vLit, vPat; flat in vec3 vCol; flat in int vPart, vKind, vMat;
flat in float vFl, vBroad; in float vFree, vShut; uniform vec3 uCam, uKeyL; uniform float uHasAO, uInkW, uTime, uMotion, uFade; uniform vec4 uCel, uInk, uDet, uEndA[4], uEndW[4], uEndC[4], uToeX[2], uToeZ[2]; uniform vec3 uBand; uniform int uFloor[8], uSoft;
flat in int vFlag;
out vec4 oCol;
float hash1(float x) { return fract(sin(x * 12.9898 + 78.233) * 43758.5453); }
float vn1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash1(i), hash1(i + 1.0), f); }
// One set of hatching strokes, every a along a coordinate (u, changing gu a pixel) from off. Each stroke is its own: it
// starts at its own depth of shadow (some where the shadow begins, the rest deeper in, so the light side has few), is a
// little bolder or finer, swells to its width (up to wmax pixels as the shadow deepens) and tapers to nothing where it
// starts.
float spread = 0.3;
float strokes(float u, float a, float off, float gu, float dk, float wmax, float pid, float sw) {
	float k = floor((u - off) / a + 0.5), at = k * a + off, h = hash1(at * 256.0 + pid * 7.31);
	float t0 = spread * h, d = clamp((dk - t0) / (1.0 - t0), 0.0, 1.0);
	float hw = 0.5 * wmax * mix(d, sqrt(d), sw) * (0.75 + 0.5 * fract(h * 13.7)), px = abs(u - at) / gu;
	return clamp(min(hw + 0.5 - px, 2.0 * hw), 0.0, 1.0);
}
// A striation: a fine line along the fibres, broken along the muscle into strokes of their own lengths, each tapering at
// its ends; about four lines in five are drawn.
float stria(float u, float a, float off, float gu, float s, float wpx, float pid) {
	float k = floor((u - off) / a + 0.5), at = k * a + off, h = hash1(at * 256.0 + pid * 7.31 + 3.1);
	float hw = 0.5 * wpx * smoothstep(0.3, 0.5, vn1(s * 9.0 + h * 41.0)) * step(0.2, h), px = abs(u - at) / gu;
	return clamp(min(hw + 0.5 - px, 2.0 * hw), 0.0, 1.0);
}
void main() {
	vec3 n = normalize(vN), v = normalize(uCam - vW);
	if (!gl_FrontFacing) n = -n;
	bool floorPart = vMat == 4;
	for (int i = 0; i < 8; i++) floorPart = floorPart || vPart == uFloor[i];
	floorPart = floorPart || (vFlag & 8) != 0;
	// The soft part (the pad over the groin): no line round it, and its strokes along level cuts through it (its true
	// form's cross-contours), so it reads as part of the body, never as a bubble on it.
	bool soft = vPart == uSoft;
	// The muscles, and the tendons and ligaments drawn as tendons (fewer strokes, no striations).
	float musc = vKind <= 2 && vMat == 0 && !floorPart ? 1.0 : 0.0, tendon = max(smoothstep(0.4, 0.6, vTen), vKind == 2 || soft || (vFlag & 1) != 0 ? 1.0 : 0.0);
	// How broad it is just here, and how far it counts as narrow (inkFlags).
	float broad = vBroad * mix(1.0, 0.3, smoothstep(0.4, 0.6, vTen)), slim = musc * (1.0 - smoothstep(0.6, 0.95, broad));
	float border = musc > 0.5 ? smoothstep(0.0, mix(0.8, clamp(broad, 0.25, 0.8), slim), vOpen) : 1.0;
	float ao = uHasAO > 0.5 ? vAO * mix(0.5 + 0.5 * vFree, 1.0, border) : mix(0.3, 1.0, border);
	float nk = dot(n, uKeyL);
	// The grooves' occlusion takes the light down to the middle tone readily, to the core where it is deep.
	float L0 = uCel.x * nk + uCel.y * dot(n, v), L = L0 - uCel.z * (1.0 - ao), Lc = L0 - uBand.z * (1.0 - ao);
	// A hand or a foot (inkEnds): drawn as the rest of the body is. Its strokes follow the fingers (round the foot,
	// from the heel to the toes); those of the forearm (the shin) come on over the wrist (the ankle), each tapering out at its own length,
	// so there is no cuff where the muscles stop; and each finger turns into shadow at its edges, so it stands by itself.
	int end = ((vFlag >> 4) & 7) - 1;
	vec4 eA = end >= 0 ? uEndA[end] : vec4(0.0), eW = end >= 0 ? uEndW[end] : vec4(0.0), eC = end >= 0 ? uEndC[end] : vec4(0.0);
	float along = dot(vM, eA.xyz) - eA.w, root = end >= 0 ? 1.0 - smoothstep(0.0, eW.w, along) : 0.0, edge = 1.0 - max(dot(n, v), 0.0);
	// (A hand's close into black at the wrist on the side of the body turned from the light, where its arm is black; in the
	// light a little paper shows between them, as it does between the arm's tendons.)
	if (eC.w < 0.5) root *= mix(0.88, 1.0, 2.0 * eC.w);
	if (end >= 0) L -= 0.35 * edge * edge;
	float fw = fwidth(L) * 0.75 + 1e-4, fc = fwidth(Lc) * 0.75 + 1e-4;
	// The middle tone starts uDet.x deeper than the strokes: between them the strokes alone make the tone, so its edge is
	// drawn, never a smooth blob.
	float hi = smoothstep(uBand.x - uDet.x - fw, uBand.x - uDet.x + fw, L), mid = smoothstep(uBand.y - fc, uBand.y + fc, Lc);
	float wk = vLit, flr = clamp(vFl, 0.0, 1.0);
	vec3 kc = vCol, kd = kc * kc;
	// The paper washed with a muscle's colour only where the page gives it one of its own (to be read at a glance): a
	// worked one's stays white, its middle tone, its strokes and its edge in red.
	vec3 paper = mix(vec3(0.945, 0.929, 0.914), kc, 0.55 * sqrt(wk) * step(3.5, vPat)), grey = mix(vec3(0.588, 0.576, 0.565), mix(kd, kc, max(0.5 + 0.5 * flr, step(3.5, vPat))), wk), core = vec3(0.055, 0.051, 0.051);
	vec3 ink = vec3(0.045, 0.042, 0.04), red = mix(ink, mix(kd * 0.62, kc, flr), wk);
	vec3 col = floorPart ? core : mix(core, mix(grey, paper, hi), mid);
	float uy = vM.y * 250.0, gY = length(vec2(dFdx(uy), dFdy(uy))), gT0 = length(vec2(dFdx(vT), dFdy(vT)));
	float ue = dot(vM - eC.xyz, eW.xyz) * 250.0;
	if (eC.w > 0.5) ue = atan(vM.y - eC.y, ue / 250.0) * 10.0;
	float gE = length(vec2(dFdx(ue), dFdy(ue)));
	bool cuts = soft || (vFlag & 4) != 0;
	float u = end >= 0 ? ue : cuts ? uy : vT, gT = end >= 0 ? gE : cuts ? gY : gT0, s = end >= 0 ? along * 5.0 : vS, gS = length(vec2(dFdx(s), dFdy(s))), pid = float(vPart);
	if ((musc > 0.5 || end >= 0) && gT > 1e-7 && vFlag < 128) {
		float top = uBand.x + 0.04, dk = clamp((top - L) / (top - uBand.y), 0.0, 1.0) * (1.0 - 0.6 * tendon);
		// (On a hand or a foot never closed into black but where they come on from the muscles, so every finger still shows on
		// its dark side; and each as long as it likes.)
		// They are fewer and bolder there.
		float sp = uInk.x;
		if (end >= 0) { dk = max(min(dk, 0.62), root); spread = 0.8; sp *= 1.8; }
		float Lh = log2(gT * sp), Lf = floor(Lh), fl = Lh - Lf, a = exp2(Lf), wmax = uInk.y * sp;
		// Hatching along the fibres: the lanes taken 2^n at a time, uInk.x pixels apart, the in-between strokes thinning
		// away as they close up, so they never shimmer. A tendon has fewer.
		float hat = max(strokes(u, 2.0 * a, 0.0, gT, dk, wmax, pid, uInk.w), strokes(u, 2.0 * a, a, gT, dk, wmax * (1.0 - fl), pid, uInk.w));
		// Crossed, across the fibres, in the darkest of it (never on a hand or a foot, whose fingers show on its dark side).
		if (end < 0 && gS > 1e-7) {
			float Ls = log2(gS * sp * 1.2), Lsf = floor(Ls), fs = Ls - Lsf, b = exp2(Lsf), dx = clamp((dk - uDet.y) / (1.0 - uDet.y), 0.0, 1.0);
			hat = max(hat, max(strokes(s, 2.0 * b, 0.0, gS, dx, wmax * 0.7, pid + 0.5, uInk.w), strokes(s, 2.0 * b, b, gS, dx, wmax * 0.7 * (1.0 - fs), pid + 0.5, uInk.w)));
		}
		// A worked muscle's strokes: light travelling slowly along each, from its own place.
		float ph = hash1(floor(u / (2.0 * a) + 0.5) * 2.0 * a * 256.0 + pid * 3.3), x = fract(s * 1.3 + ph - uTime * uMotion * 0.1);
		float glow = wk * max(pow(max(0.0, 1.0 - abs(x - 0.5) * 2.0), 8.0), 0.85 * flr);
		col = mix(col, mix(red, mix(kc, vec3(1.0, 0.92, 0.88), 0.3), glow), hat);
		// Striations along the fibres in the light (between the strokes' lanes, every other one fading as they close up),
		// fainter and finer where it falls fullest (bolder toward the shadow, so they model the form, never stripe it); on the
		// flat of a big muscle too.
		float on = uDet.z * smoothstep(top - 0.06, top + 0.04, L) * (1.0 - 0.5 * smoothstep(top + 0.25, top + 0.6, L)) * (1.0 - tendon);
		float u2 = u + 0.37, sw0 = uDet.w * mix(1.0, 0.35, smoothstep(top, top + 0.5, L));
		float st = max(stria(u2, 4.0 * a, 0.0, gT, s, sw0, pid), stria(u2, 4.0 * a, 2.0 * a, gT, s, sw0 * (1.0 - fl), pid));
		col = mix(col, red, st * on);
	}
	// Ink round each muscle: along its border (openness 0 there), half the line on each side of it, bold where the
	// surface turns from the light and fine where it falls on it; none on the head, hands and feet, the sheets or floors.
	float fo = fwidth(vOpen), lit = smoothstep(-0.35, 0.75, nk);
	float hw = 0.5 * uInkW * mix(uInk.z, 0.6, lit) * ((vFlag & 2) != 0 ? 0.35 : 1.0), dpx = vOpen / max(fo, 1e-6);
	hw = mix(hw, min(hw, max(0.175 * uInkW, 0.22 * broad / max(fo, 1e-6))), slim);
	float line = musc * uCel.w * (1.0 - smoothstep(hw - 0.5, hw + 0.5, dpx)) * step(1e-6, fo) * (soft ? 0.0 : 1.0);
	// A foot's toes: the four gaps between them, each from the foot's front edge back over the toe, tapering out.
	if (end >= 2) {
		float tx = dot(vM - eC.xyz, eW.xyz), tz = sign(eW.x) * dot(vM - eC.xyz, vec3(-eW.z, 0.0, eW.x));
		vec4 tn = smoothstep(uToeZ[end - 2] - vec4(1.0, 0.85, 0.72, 0.6) * eW.w, uToeZ[end - 2] - 0.2 * eW.w, vec4(tz));
		vec4 tl = clamp(min(0.6 * uInkW * tn + 0.5 - abs(tx - uToeX[end - 2]) / max(fwidth(tx), 1e-6), 1.2 * uInkW * tn), 0.0, 1.0);
		line = max(line, max(max(tl.x, tl.y), max(tl.z, tl.w)));
	}
	oCol = vec4(mix(mix(col, ink, line), core, smoothstep(0.3, 0.6, vShut)) * uFade, uFade);
}`;
// The tones' weights (the key light, the light toward the eye, the occlusion, the ink round each muscle), where the
// bands meet (paper over the middle, the middle over the core), the occlusion's weight toward the core, the hatching (its
// strokes' spacing in CSS pixels, the boldest stroke's share of it), the lines' weight on the shadow side (round each
// muscle, round the body) as a multiple of the line's width, and how soon a stroke swells (0 evenly, 1 soon).
const CEL = [0.85, 0.15, 1.2, 1, 0.12, -0.4, 1, 4.5, 0.6, 2.8, 3, 0.3];
// The drawn detail: how much deeper than the strokes the middle tone starts, how deep the shadow before the strokes are
// crossed, the striations' strength, and their width in CSS pixels (toward the shadow; a third of it in the fullest light).
const DET = [0.1, 0.5, 1, 0.9];
// The ink look's light, as the eye has it (x right, y up, z toward the viewer): from higher and more to the side than the
// sculpt's key, so every form has its shadow side. It stays there as the body turns under it.
const INK_KEY = [-0.62, 0.68, 0.3].map((x, _, a) => x / Math.hypot(...a));
// The broad sheets the ink look leaves out (inkParts.js INK_LEFT_OUT: the muscles under them read instead), and the body's index ranges
// less them: [first index, count], kept per body.
/** @param {any} body @returns {number[][]} */
function inkDraws(body) {
	if (body.inkDraws) return body.inkDraws;
	const out = [];
	let at = 0;
	for (const p of [...body.parts].sort((x, y) => x.i0 - y.i0)) {
		if (p.i0 >= body.mainEnd || !INK_LEFT_OUT.test(p.name)) continue;
		if (p.i0 > at) out.push([at, p.i0 - at]);
		at = Math.max(at, p.i0 + p.nt * 3);
	}
	if (body.mainEnd > at) out.push([at, body.mainEnd - at]);
	return (body.inkDraws = out);
}
// The floors of the gaps between muscles that the asset files as muscle ("Neck floor", "Arm floor" …): drawn black as
// the other floors are, never as a pale patch; their parts' indices (up to 8, the rest −1), kept per body.
/** @param {any} body @returns {Int32Array} */
function inkFloors(body) {
	if (body.inkFloors) return body.inkFloors;
	const out = new Int32Array(8).fill(-1);
	let n = 0;
	body.parts.forEach((/** @type {any} */ p, /** @type {number} */ i) => { if (n < 8 && p.mat !== 4 && / floor$/.test(p.name)) out[n++] = i; });
	return (body.inkFloors = out);
}
// A kept frame laid over the canvas at uK of its strength (the showcase's cross-fades with reduced motion).
const TEX_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform float uK;
out vec4 oCol;
void main() { oCol = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0) * uK; }`;
// Two parts the ink look draws its own way (inkParts.js INK_ODD). The neck's floor bulges over the muscles at the nape (drawn as it is, a
// pale pill or a black dot): set INK_PUSH back from the eye, so the muscles under it show and it shows only where
// nothing lies close behind it. The pad over the groin (drawn, a grey bubble on the muscles round it): set back
// too, and soft (no line round it, few strokes). Their indices, or −1.
/** @param {any} body @returns {number[]} */
function inkOdd(body) {
	if (body.inkOdd) return body.inkOdd;
	return (body.inkOdd = INK_ODD.map((n) => body.parts.findIndex((/** @type {any} */ p) => p.name === n)));
}
// The ink look's vertex stage: the geometry's, with the two parts set back, and each point's part's ink flags.
const INK_VS = GEOM_VS.replace('uniform mat4 uVP;', 'uniform vec3 uCam; uniform int uPushed; uniform mediump int uSoft; uniform float uPush, uFlare; uniform int uFlareK; uniform sampler2D uFlags; flat out int vFlag; flat out float vBroad; flat out float vFl; uniform mat4 uVP;')
	.replace('\tgl_Position = uVP * vec4(vW, 1.0);', '\tvFl = key >= 0 && key == uFlareK ? uFlare : 0.0;\n\tvec2 flg = texelFetch(uFlags, ivec2(vPart, 0), 0).rg; vFlag = int(flg.r * 255.0 + 0.5); vBroad = flg.g;\n\t// Pose: what it opens and hides there (never for a bone or a floor: they show in the gaps alone).\n\tvFree = 0.0; if ((vFlag & 9) == 0) { vec2 sh = poseShade(p0, vAO, (vFlag & 112) != 0 ? 0.0 : 0.6); vAO = sh.x; vFree = sh.y; }\n\tgl_Position = uVP * vec4(vPart == uPushed || vPart == uSoft ? vW - normalize(uCam - vW) * uPush : vW, 1.0);')
	// (The seat's under and inner side, toward the front: between the legs it would hang there in its colour. Black, as any gap is.)
	.replace('\tgl_Position = ', '\tvShut = key == ' + BODY3D_KEYS.indexOf('glutes') + ' ? smoothstep(-0.5, -0.2, oct(aNrm.xy).z) * (1.0 - smoothstep(0.06, 0.09, abs(p0.x - uBoxC.x))) : 0.0;\n\tgl_Position = ')
	.replace('void main() {', SHADE_GLSL + '\nout float vFree, vShut;\nvoid main() {');
// The hands and the feet, in this order.
const INK_ENDS = [['Hand', 'l'], ['Hand', 'r'], ['Foot', 'l'], ['Foot', 'r']], FOREARMS = BODY3D_KEYS.indexOf('forearms');
/**
 * How each of a body's hands and feet is drawn (A, W and C, four numbers for each of INK_ENDS): A, the way it lies from
 * where it meets the arm or the leg (a hand along its fingers, a foot down), and how far along that it begins; W, the way
 * its strokes are laid side by side (across it; a hand's leaning a little, so those on its sides follow it too), and how
 * far over it the muscles' strokes come (metres); C, its middle, a foot's just over its sole, and 1 for a foot, whose
 * strokes are laid round it; a hand's is how far it lies on the side turned from the light, half of 0 … 1, set as it is
 * drawn. Kept per body. @param {any} body
 */
function inkEnds(body) {
	if (body.inkEnds) return body.inkEnds;
	const A = new Float32Array(16), W = new Float32Array(16), M = new Float32Array(16), X = new Float32Array(8), Z = new Float32Array(8), P = hitData(body).P, b = body.meta.box, sc = b[4] / 0.855;
	INK_ENDS.forEach(([name, side], i) => {
		const p = body.parts.find((/** @type {any} */ x) => x.name === name && x.side === side);
		if (!p || p.nv < 8) return;
		const m = [0, 0, 0], C = [0, 0, 0, 0, 0, 0], hand = name === 'Hand', out = side === 'l' ? 1 : -1;
		for (let j = p.v0; j < p.v0 + p.nv; j++) for (let a = 0; a < 3; a++) m[a] += P[j * 3 + a] / p.nv;
		for (let j = p.v0; j < p.v0 + p.nv; j++) {
			const x = P[j * 3] - m[0], y = hand ? P[j * 3 + 1] - m[1] : 0, z = P[j * 3 + 2] - m[2];
			C[0] += x * x; C[1] += x * y; C[2] += x * z; C[3] += y * y; C[4] += y * z; C[5] += z * z;
		}
		/** The longest way it lies, less what lies along q. @param {number[]} e @param {number[]} q */
		const longest = (e, q) => {
			for (let k = 0; k < 40; k++) {
				const v = [C[0] * e[0] + C[1] * e[1] + C[2] * e[2], C[1] * e[0] + C[3] * e[1] + C[4] * e[2], C[2] * e[0] + C[4] * e[1] + C[5] * e[2]], d = v[0] * q[0] + v[1] * q[1] + v[2] * q[2];
				e = unit([v[0] - d * q[0], v[1] - d * q[1], v[2] - d * q[2]]);
			}
			return e;
		};
		// Along it, across it (outward), and out of its flat (forward, of a hand; up, of a foot).
		let l = hand ? longest([0, -1, 0], [0, 0, 0]) : longest([0, 0, 1], [0, 0, 0]), w = hand ? longest([out, 0, 0.3], l) : [l[2], 0, -l[0]], n = hand ? [l[1] * w[2] - l[2] * w[1], l[2] * w[0] - l[0] * w[2], l[0] * w[1] - l[1] * w[0]] : [0, 1, 0];
		if (hand && l[1] > 0) l = l.map((x) => -x);
		if (w[0] * out < 0) w = w.map((x) => -x);
		if (hand && n[2] < 0) n = n.map((x) => -x);
		const a = hand ? l : [0, -1, 0], lean = hand ? 0.45 : 0;
		let from = Infinity, sole = Infinity;
		/** @param {number} j */
		const at = (j) => P[j * 3] * a[0] + (P[j * 3 + 1] + b[1]) * a[1] + (P[j * 3 + 2] + b[2]) * a[2];
		for (let j = p.v0; j < p.v0 + p.nv; j++) { from = Math.min(from, at(j)); sole = Math.min(sole, P[j * 3 + 1]); }
		// A hand starts inside the forearm: its strokes begin where the arm's muscles end (most of them past it: a tendon or two
		// may reach on to the fingers).
		if (hand) {
			const ends = [];
			for (const q of body.parts) {
				if (q.key !== FOREARMS || q.side !== side || q.kind > 2 || q.mat) continue;
				let e = -Infinity;
				for (let j = q.v0; j < q.v0 + q.nv; j++) e = Math.max(e, at(j));
				if (e > from) ends.push(e);
			}
			if (ends.length) from = ends.sort((x, y) => x - y)[ends.length >> 2];
		}
		M.set([m[0], (hand ? m[1] : sole + 0.01 * sc) + b[1], m[2] + b[2], hand ? 0 : 1], i * 4);
		A.set([...a, from], i * 4); W.set([...unit([w[0] + lean * n[0], w[1] + lean * n[1], w[2] + lean * n[2]]), (hand ? 0.075 : 0.05) * sc], i * 4);
		// A foot's toes: where the four gaps between them lie across it (from the big toe out), and its front edge at each.
		if (!hand) {
			const s = Math.sign(w[0]), /** @type {number[]} */ f = [], /** @type {number[]} */ g = [];
			for (let j = p.v0; j < p.v0 + p.nv; j++) { const x = P[j * 3] - m[0], z = P[j * 3 + 2] - m[2]; f.push(x * w[0] + z * w[2]); g.push(s * (z * w[0] - x * w[2])); }
			const tip = Math.max(...g), fore = f.filter((_, j) => g[j] > tip - 0.06 * sc), lo = Math.min(...fore), hi = Math.max(...fore);
			[0.34, 0.53, 0.7, 0.85].forEach((k, n) => {
				const x = lo + (hi - lo) * k;
				X[(i - 2) * 4 + n] = x; Z[(i - 2) * 4 + n] = Math.max(tip - 0.08 * sc, ...g.filter((_, j) => Math.abs(f[j] - x) < 0.008 * sc));
			});
		}
	});
	return (body.inkEnds = { A, W, C: M, X, Z });
}
// Each part's ink flags: 1, not muscle fibre (a bone, a band of fascia, the navel: no striations, few strokes); 2, a
// part of a muscle whose seams do not show on a body (the trapezius' three, the biceps' two heads): a fine line between
// them; 4, a part whose lanes the asset leaves out: its strokes along level cuts through it, as the soft part's; 8, a
// deep part that shows only in a gap (the pelvic floor at the top of the cleft of the seat, the shoulder blade between the
// muscles on it): drawn black, as a floor; 16 times which hand or foot it is (INK_ENDS, from 1); and 128, no strokes at all
// (the band down the middle of the belly: level cuts read as a zip). And how broad it is (of a byte; 1 from 14 mm to its middle up):
// the ink round a narrow one (a forearm's, a shin's) and a tendon's takes no more than its share of it, and its middle is lit
// as a broad one's is, so a wrist or an ankle on the page is not all lines, black beside a white hand or foot.
const INK_NOT_FIBRE = /^(Clavicle|Scapula|Humerus|Ulna|Radius|Hip bone|Femur|Patella|Tibia|Fibula|Spine|Olecranon cap|Patellar retinaculum|Iliotibial tract|Umbilicus)$/;
const INK_FLOOR_TOO = /^(Iliococcygeus muscle|Scapula)$/, INK_PLAIN = /^Linea alba$/;
const INK_SEAM = /^((Descending|Transverse|Ascending) part of trapezius muscle|(Long|Short) head of biceps brachii)$/;
/** @param {any} body @returns {Uint8Array} */
function inkFlags(body) {
	if (body.inkFlags) return body.inkFlags;
	const out = new Uint8Array(body.parts.length * 4), f = body.fib, n = body.nrm, at = new Uint32Array(128);
	body.parts.forEach((/** @type {any} */ p, /** @type {number} */ i) => {
		let lo = Infinity, hi = -Infinity, b = 127;
		at.fill(0);
		for (let j = p.v0; j < p.v0 + p.nv; j++) { lo = Math.min(lo, f[j * 2]); hi = Math.max(hi, f[j * 2]); at[Math.max(0, n[j * 4 + 3])]++; }
		// (How open its most open twentieth is.)
		for (let k = 0; b > 0 && (k += at[b]) < 0.05 * p.nv; b--);
		out[i * 4 + 1] = 2 * b;
		out[i * 4] = (INK_NOT_FIBRE.test(p.name) ? 1 : 0) | (INK_SEAM.test(p.name) ? 2 : 0) | (hi - lo < 1 ? 4 : 0) | (INK_FLOOR_TOO.test(p.name) ? 8 : 0) | (INK_PLAIN.test(p.name) ? 128 : 0) | (16 * (INK_ENDS.findIndex(([n, s]) => n === p.name && s === p.side) + 1));
	});
	return (body.inkFlags = out);
}
// A faint rim for a contour (a never-coloured shape over the muscles, drawn without hiding them), in the line styles.
const RIM_FS = `#version 300 es
precision highp float;
in vec3 vN, vW, vM; in float vS, vT, vTen; flat in float vLit; flat in int vPart, vKind;
uniform vec3 uCam; uniform float uPx;
layout(location=0) out vec4 oCol;
void main() {
	float f = abs(dot(normalize(vN), normalize(uCam - vW)));
	// About two pixels wide wherever the surface turns edge-on, at any zoom; never wider than the band it has at full size.
	float px = f / max(fwidth(f), 1e-5) / uPx;
	oCol = vec4(vec3(0.5) * smoothstep(0.35, 0.05, f) * (1.0 - smoothstep(1.0, 2.5, px)), 0.0);
}`;
// The floor under the body: a square round its middle, on the plane its soles stand on.
const FLOOR_VS = `#version 300 es
uniform mat4 uVP; uniform mat3 uRot; uniform vec3 uPivot, uFloor; uniform float uR;
out vec2 vQ;
void main() {
	vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
	vQ = uFloor.xz + q * uR;
	gl_Position = uVP * vec4(uRot * (vec3(vQ.x, uFloor.y, vQ.y) - uPivot), 1.0);
}`;
// A soft pool of light on it, so the figure stands somewhere; each foot's soft shadow in the pool where it stands.
const FLOOR_FS = `#version 300 es
precision highp float;
in vec2 vQ; uniform vec3 uFloor; uniform float uR, uGlow; uniform vec4 uFeet[2];
out vec4 oCol;
void main() {
	vec2 d0 = vQ - uFloor.xz;
	float r = length(d0) / uR, a = uGlow * exp(-r * r * 6.0) * (1.0 - smoothstep(0.7, 1.0, r));
	for (int i = 0; i < 2; i++) {
		vec2 d = (vQ - uFeet[i].xy) / max(uFeet[i].zw * 1.25, vec2(0.01));
		a *= 1.0 - 0.75 * exp(-max(dot(d, d) - 1.0, 0.0) * 1.6) * step(0.001, uFeet[i].z);
	}
	vec3 c = vec3(0.6, 0.61, 0.64) * a;
	oCol = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * step(0.002, a), a);
}`;
// The ink body's stage (without one the body seems to float on the page): a round pool of light on the floor, sharp at its edge, a weaker
// light round it that thins away (STAGE: half the square both are drawn on, metres), and the body's own shadow in them, from a lamp above it:
// SUN is how far it falls for each metre a point is up (to the body's left, and behind it). All of it lies in the body's own room, so it stays
// where it is as the view goes round. The shadow is kept as it is seen from straight above (CAST: half the square it is kept for, metres; CAST_PX: the whole of it in
// texels), and drawn anew only as the pose changes. On a card of one flat colour (`ground`) that weaker light is left out and the pool is one
// tone: nothing there shades into anything (the page behind the card may have a gradient of its own).
const STAGE = 2.4, SUN = [0.28, -0.22], CAST = 1.2, CAST_PX = 512;
const CAST_VS = `#version 300 es
layout(location=0) in vec4 aPos;
uniform vec3 uBoxC, uBoxH, uFloor; uniform vec2 uSun;
${POSE}
void main() {
	vec3 p = posed(uBoxC + aPos.xyz * uBoxH);
	gl_Position = vec4((p.xz + uSun * max(p.y - uFloor.y, 0.0) - uFloor.xz) / ${CAST}, 0.0, 1.0);
}`;
const CAST_FS = `#version 300 es
precision mediump float;
out vec4 oCol;
void main() { oCol = vec4(1.0); }`;
const STAGE_FS = `#version 300 es
precision highp float;
in vec2 vQ; uniform vec3 uFloor; uniform float uSee, uFlat; uniform sampler2D uCast;
out vec4 oCol;
void main() {
	vec2 d = vQ - uFloor.xz, at = d / ${2 * CAST} + 0.5, ax = dFdx(at), ay = dFdy(at);
	float r = length(d), e = max(fwidth(r), 0.002), pool = 1.0 - smoothstep(0.64 - e, 0.64 + e, r), all = 0.26 * pool + 0.12 * exp(-r * r / 1.44), dark = 0.0;
	// Over the stretch of floor the pixel covers (long and thin, seen from so low), and over no less than a texel or so: a clean edge at every zoom.
	for (int i = 0; i < 8; i++) {
		float a = float(i) * 2.39996;
		vec2 q = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 8.0);
		dark += textureLod(uCast, at + (ax * q.x + ay * q.y) * 0.7 + q * ${1.2 / CAST_PX}, 0.0).r / 8.0;
	}
	dark = max(abs(at.x - 0.5), abs(at.y - 0.5)) > 0.49 ? 0.0 : smoothstep(0.3, 0.7, dark);
	// The light where no shadow is; the shadow black, as far as there is light for it to be one in.
	float lit = mix(all, 0.36 * pool, uFlat) * (1.0 - dark) * uSee, k = 0.9 * dark * min(1.0, all * 4.2) * uSee;
	oCol = vec4(vec3(0.82, 0.88, 0.92) * lit + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * step(0.004, lit), lit + k * (1.0 - lit));
}`;
const QUAD_VS = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }`;
const COMP_FS = `#version 300 es
precision highp float;
uniform sampler2D uCol, uId, uParts; uniform highp sampler2D uDepth;
uniform int uSS; uniform vec3 uRed, uGround; uniform vec3 uKey[18]; uniform vec2 uNF; uniform float uFold, uBorder;
out vec4 o;
int idOf(vec4 v) { return int(v.r * 255.0 + 0.5) * 256 + int(v.g * 255.0 + 0.5); }
float zOf(ivec2 p) { float d = texelFetch(uDepth, p, 0).r * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - d * (uNF.y - uNF.x)); }
void main() {
	ivec2 base = ivec2(gl_FragCoord.xy) * uSS;
	ivec2 lim = textureSize(uId, 0) - 1;
	vec4 acc = vec4(0.0);
	ivec2 D[4] = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
	vec2 R[8] = vec2[8](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0), vec2(0.7071, 0.7071), vec2(-0.7071, 0.7071), vec2(0.7071, -0.7071), vec2(-0.7071, -0.7071));
	for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
		if (i >= uSS || j >= uSS) continue;
		ivec2 p = base + ivec2(i, j);
		vec4 c = texelFetch(uCol, p, 0), iv = texelFetch(uId, p, 0);
		int id = idOf(iv);
		if (id != 0) {
			float z = zOf(p), e = 0.0;
			for (int k = 0; k < 4; k++) {
				ivec2 q = clamp(p + D[k], ivec2(0), lim);
				int iq = idOf(texelFetch(uId, q, 0));
				if (iq == 0) e = max(e, 1.0);
				else {
					float zq = zOf(q);
					if (iq != id) { if (z <= zq) e = max(e, 0.95); }
					else if (zq - z > uFold * z) {
						// The same part folding behind itself: a jump in depth that its own slope does not explain.
						float zr = zOf(clamp(p - D[k], ivec2(0), lim));
						if (zq + zr - 2.0 * z > uFold * z) e = max(e, 0.62);
					}
				}
			}
			// A thin dark gap either side of every border, as between the plates of an anatomy chart: each muscle's lines and
			// glow stop just short of it, so the border stands clear.
			float gap = 0.0;
			for (int k = 0; k < 8; k++) {
				ivec2 r1 = ivec2(round(R[k] * uBorder)), r2 = ivec2(round(R[k] * uBorder * 0.5));
				if (idOf(texelFetch(uId, clamp(p + r1, ivec2(0), lim), 0)) != id) gap = max(gap, 0.75);
				if (idOf(texelFetch(uId, clamp(p + r2, ivec2(0), lim), 0)) != id) gap = 1.0;
			}
			c.rgb *= 1.0 - 0.88 * gap;
			e *= iv.a;
			int key = int(texelFetch(uParts, ivec2(id - 1, 0), 0).r * 255.0 + 0.5) - 1;
			vec3 ec = mix(vec3(0.95), (key >= 0 ? uKey[key] : uRed) * 1.2, iv.b);
			c.rgb = max(c.rgb, ec * e);
		}
		acc += vec4(c.rgb + uGround * c.a, c.a);
	}
	o = acc / float(uSS * uSS);
}`;

/** The programs, by name: the vertex stage and the fragment stage of each. @type {Record<string, string[]>} */
const PROGS = {
	hull: [HULL_VS, HULL_FS], cel: [INK_VS, CEL_FS], cast: [CAST_VS, CAST_FS], stage: [FLOOR_VS, STAGE_FS], tex: [QUAD_VS, TEX_FS],
	sculpt: [GEOM_VS, SCULPT_FS], shell: [GEOM_VS, SHELL_FS], floor: [FLOOR_VS, FLOOR_FS],
	geom: [GEOM_VS, GEOM_FS], rim: [GEOM_VS, RIM_FS], comp: [QUAD_VS, COMP_FS],
};
/** Two stages and their program, set off compiling and linking: nothing is asked back here, so nothing is waited for (the
 * compiler works beside the page). @param {WebGL2RenderingContext} gl @param {string[]} src the vertex stage, the fragment stage */
function setOff(gl, src) {
	const p = /** @type {WebGLProgram} */ (gl.createProgram());
	const stages = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, i) => {
		const s = /** @type {WebGLShader} */ (gl.createShader(type));
		gl.shaderSource(s, src[i]); gl.compileShader(s); gl.attachShader(p, s);
		return s;
	});
	gl.linkProgram(p);
	return { p, stages, u: /** @type {Record<string, WebGLUniformLocation|null> | null} */ (null) };
}
/** A program ready to draw with, its uniforms found: waited for if it is not linked yet; an error if it would not build.
 * @param {WebGL2RenderingContext} gl @param {ReturnType<typeof setOff>} x @returns {{ p: WebGLProgram, u: Record<string, WebGLUniformLocation|null> }} */
function finished(gl, x) {
	if (!x.u) {
		if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) throw new Error('body3d program: ' + (x.stages.map((s) => gl.getShaderInfoLog(s)).join(' ').trim() || gl.getProgramInfoLog(x.p)));
		/** @type {Record<string, WebGLUniformLocation|null>} */ const u = {};
		const n = gl.getProgramParameter(x.p, gl.ACTIVE_UNIFORMS);
		for (let i = 0; i < n; i++) { const a = /** @type {WebGLActiveInfo} */ (gl.getActiveUniform(x.p, i)); u[a.name.replace('[0]', '')] = gl.getUniformLocation(x.p, a.name); }
		for (const s of x.stages) gl.deleteShader(s);
		x.u = u;
	}
	return /** @type {any} */ (x);
}
/** '#F26B5E' or 'rgb(242, 107, 94)' → [r, g, b] 0..1. @param {string} c @param {number[]} fb */
function rgb(c, fb) {
	const s = String(c || '').trim(), h = /^#?([0-9a-f]{6})$/i.exec(s), r = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
	if (h) { const n = parseInt(h[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
	if (r) return [+r[1] / 255, +r[2] / 255, +r[3] / 255];
	return fb;
}
/** A direction, made unit length. @param {number[]} v */
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// The studio's lights, as seen from the camera (x right, y up, z toward the viewer): they stay where they are as the body
// turns under them.
const LIGHTS = { key: unit([-0.64, 0.6, 0.48]), fill: unit([0.8, -0.1, 0.55]), rim: unit([0.62, 0.36, -0.7]), kick: unit([-0.78, 0.12, -0.62]) };

/** 'panel' (on a page: one finger turns it sideways and the page still scrolls), 'full' (a viewer of its own: one finger
 * turns it every way), or '' (still). @param {unknown} v */
const modeOf = (v) => (v === 'full' ? 'full' : v === false || v === 'none' || v === '' ? '' : 'panel');
// MAG: as far as fingers or the wheel zoom in (the view that many times nearer); REST: below this the body is at its
// resting size (the panel lets the page scroll again, and the whole body comes back to the middle).
const MAG = 8, REST = 1.08;
// EASE: how soon the view has caught up with a finger, FADE: how soon what is let go of has slowed (s: each time, to a third or so); FAST: as
// fast as it may be let go of, SLOW: as slow as it goes before it stops (CSS pixels a second); HELD: how far back a finger's speed is taken from (ms).
const EASE = 0.04, FADE = 0.3, FAST = 2600, SLOW = 6, HELD = 100;
/** How many of the canvas' pixels a CSS pixel is drawn with: two at the most, then fewer, a rung at a time, where frames
 * come slower than LATE (s, on average) while it moves. SLICE: how much of a body goes onto the GPU in one frame (bytes).
 * AMBIENT: how long the slow things go on after the last touch (s). FINE: how large the body is when the detailed one
 * is drawn (CSS pixels a metre of it; at fewer the two look the same). FIRST: how long a first frame waits for its programs rather than holding the
 * page (ms). GONE: how long a lost context is waited for (ms). LEAST: how soon after one frame there may be another (ms): on a screen
 * quicker than there is any need for, every other of its frames, so it goes 60 times a second on one of 120, as evenly and at half the
 * work. Never two of every three: a screen of 90 shows them all. */
const LADDER = [2, 1.5, 1.25], LATE = 0.02, SLICE = 1500000, AMBIENT = 30, FINE = 430, FIRST = 4000, GONE = 8000, LEAST = 9.5;
/** m × v for a 3 × 3 matrix given column by column, and its transpose × v (the turn undone). @param {number[]} m @param {number[]} v */
const mul = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
/** @param {number[]} m @param {number[]} v */
const mulT = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
/** @param {number} x @param {number} a @param {number} b */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * The parts of a body the ink look draws, each with the ball it lies in (its middle in metres from the pivot's axis and
 * the body's middle, and how far it reaches, its outline too), in the order they lie in its triangles; group: which of the
 * stretches between the sheets left out it lies in. Kept per body.
 * @param {any} body @param {any} [posed] the light body as it stands in a pose, if it is in one @returns {{ i0: number, n: number, x: number, y: number, z: number, r: number, group: number }[]}
 */
function inkParts(body, posed = null) {
	// (In a pose: by where that has each part, which the light body says for the detailed one too, part for part.)
	const of = posed && Object.hasOwn(posed, 'boxes') && posed.boxes.length === body.parts.length ? posed : body, kept = inkOf.get(of) || new Map(), was = kept.get(body);
	if (was) return was;
	inkOf.set(of, kept);
	const b0 = body.meta.box[0], out = [];
	let group = 0;
	for (const p of [...body.parts].sort((a, b) => a.i0 - b.i0)) {
		if (!p.nt || p.i0 >= body.mainEnd) continue;
		if (INK_LEFT_OUT.test(p.name)) { group++; continue; }
		const [lo, hi] = of.boxes[p.i];
		out.push({ i0: p.i0, n: p.nt * 3, x: (lo[0] + hi[0]) / 2 - b0, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.01, group });
	}
	kept.set(body, out);
	return out;
}
/** @type {WeakMap<any, Map<any, any[]>>} */
const inkOf = new WeakMap();

/**
 * @typedef {{ sex?: string, fills?: Record<string, number>, colours?: Record<string, string>, patterns?: Record<string, string>,
 *   style?: string, tone?: string, colour?: string, ground?: string,
 *   autoTurn?: boolean, interactive?: boolean | 'panel' | 'full', view?: string | number, adaptive?: boolean,
 *   room?: number, assets: Record<string, string | undefined>, onOpen?: () => void, onPick?: (key: string) => void, onCalls?: (s: import('./calls.js').CallState) => void,
 *   callAt?: (x: number, y: number) => string, onTag?: (t: import('./edit.js').Tag & { w: number, h: number } | null) => void, onReady?: () => void, onError?: (e: unknown) => void,
 *   onEditEnd?: (reason: string) => void, poses?: boolean }} Body3DOptions
 */

/**
 * Draw a body on a canvas. `assets` holds a URL per sex ('m', 'f') and, if there is one, a detailed body per sex
 * ('m-hi', 'f-hi'), fetched only once the body is shown large or the showcase comes close, and drawn in the light one's
 * place there. `onReady`: the body has been drawn (so what stood in for it can go). `adaptive` (on
 * unless false): draw at fewer pixels if frames come too slowly.
 * @param {HTMLCanvasElement} canvas
 * @param {Body3DOptions} opts
 */
export function createBody3D(canvas, opts) {
	const o = { sex: 'm', style: 'sculpt', tone: 'graphite', colour: '#F26B5E', ground: '#000000', autoTurn: true, ...opts };
	let mode = modeOf(o.interactive ?? true);
	const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	/** @type {WebGL2RenderingContext|null} */ let gl = null;
	/** @type {any} */ let body = null;
	/** The detailed body, once it is in; whether a frame draws it; whose it is, asked for. @type {any} */ let fine = null;
	let near2 = false, fineFor = '';
	/** @type {any} */ let res = null;
	/** owed: the body just come in is to be drawn for the first time, on screen or not yet (then onReady). away: put away, on no page (rest). */
	let dead = false, lost = false, away = false, onScreen = true, owed = false, raf = 0, last = 0, lastDraw = 0, dirty = false, time = 0;
	// One drawing a paint, so a paint asks no more of the phone's graphics than a frame may (BODY_BYTES). Drawn at once since the last frame
	// (atOnce): painted with that frame, which draws nothing more. The paint on its way holds a drawing (inPaint): a change is drawn by the
	// next frame, and a new size is sized and drawn there (resized), the canvas left as it is till then.
	let atOnce = false, inPaint = false, resized = false;
	const fill = new Float32Array(18), fillTo = new Float32Array(18), keyCol = new Float32Array(54), keyRaw = new Float32Array(54), keyPat = new Float32Array(18);
	let W = 1, H = 1, SS = 1, IW = 1, IH = 1, CSS = 1, rung = 0;
	/** When the body was last touched, shown or left by the showcase; and how far the slow things are going since (1 as
	 * ever, easing to 0 half a minute later). */
	let stirred = performance.now(), calm = 1;
	const stir = () => { stirred = performance.now(); };
	/** Until when a frame waits for its programs (render). */
	let lateBy = stirred + FIRST;
	/** A finger, not a mouse: a phone or a tablet. */
	const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
	const sculpt = () => !BODY3D_STYLES.includes(o.style) || o.style === 'sculpt';

	// A muscle's fill (how lit, 0 … 1); one given a colour of its own and no fill is lit fully.
	function setFillTargets() {
		BODY3D_KEYS.forEach((k, i) => {
			const x = Number(o.fills?.[k]);
			fillTo[i] = Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : o.colours?.[k] ? 1 : 0;
		});
	}
	// Each muscle's colour (its own, else the one colour): as given for the sculpt, which lights it, and lifted for the
	// line styles, so a dark one still shows as lines on the dark ground; and its pattern (0 none, 1 a hatch, 2 a cross-hatch), + 4 for one with a colour of its own: a state shown calmly, with no
	// light running along it (and so no frames drawn for it).
	function setKeyLooks() {
		const base = rgb(o.colour, [0.949, 0.42, 0.369]);
		BODY3D_KEYS.forEach((k, i) => {
			const c = o.colours?.[k] ? rgb(o.colours[k], base) : base, m = Math.max(...c);
			const up = m > 0 && m < 0.82 ? 0.82 / m : 1;
			keyCol.set(c.map((x) => Math.min(1, x * up)), i * 3); keyRaw.set(c, i * 3);
			const p = o.patterns?.[k];
			keyPat[i] = (p === 'cross' ? 2 : p === 'hatch' ? 1 : 0) + (o.colours?.[k] ? 4 : 0);
		});
	}
	// Lit and coloured as told from its first frame; what it is told after
	// that is eased in, but where it has not been drawn yet (its body still on its way, or just come in).
	setFillTargets(); setKeyLooks(); fill.set(fillTo);
	/** Not drawn yet: its body on its way, or in and not drawn. */
	const undrawn = () => !body || owed;

	// ── The view ── The body turns about its own upright axis, as on a turntable; zoomed in, the camera keeps as far from the body itself
	// all the way round and up and down, and never goes anywhere by itself, so the same place is always the same view (orbit.js works it
	// out). One finger moves the place, by as much wherever it is
	// put down; two hold what is under them. A gesture moves where the view is going (there); the view eases after it (here). ──
	const start = typeof o.view === 'number' ? (o.view * Math.PI) / 180 : VIEWS[/** @type {keyof typeof VIEWS} */ (o.view || 'front')] ?? 0;
	/** @typedef {{ yaw: number, pitch: number, mag: number, py: number, ox: number, px: number, pz: number, wide: number }} View */
	/** @typedef {import('./orbit.js').Spot} Spot */
	/** What a view has beside its place: its tilt, its zoom (a logarithm), the point it goes round, its frame's own tilt, how much wider it is seen through (a
	 * logarithm); k: how much of that is left, going to `to`.
	 * Where it looks is so far aside (x), up (y) and toward the camera (z) of the place's, as the camera has those (metres): it goes round with the camera, so the body
	 * never slides off sideways under the finger that turns it.
	 * @typedef {{ pitch: number, ln: number, x: number, y: number, z: number, roll: number, wide: number, k: number, to: number }} Odd */
	/** The view as it is drawn: its turn and tilt (radians), its zoom, the point it goes round (py: its height from the body's middle; px, pz: how far
	 * it is off the body's upright axis, across and front to back), how far it stands off that sideways (all in metres), and how many times nearer it is, through a
	 * lens so much wider, than a zoom by hand has it (the showcase's: 1). @type {View} */
	const cam = { yaw: start, pitch: 0, mag: 1, py: 0, ox: 0, px: 0, pz: 0, wide: 1 };
	/** The place it is seen from by hand, and the one it is going to. @type {Spot} */
	const here = { a: start, h: 0, m: 1, t: 0, x: 0, b: start };
	/** @type {Spot} */ const there = { ...here };
	/** What a view taken over from the showcase has beside the place nearest to it: given up as the person moves the body on, never by itself,
	 * so the view stays just where it is under a finger and nothing jumps. @type {Odd | null} */
	let odd = null;
	/** How fast what was let go of carries on (CSS pixels a second, across and down). */
	let vx = 0, vy = 0, idleAt = 0;
	/** A glide to a place, and to what was beside it; by: the body it set off by (orbit.js Track), e: how far it has come.
	 * @type {null | { from: Spot, to: Spot, was: Odd | null, odd: Odd | null, t: number, d: number, e: number, by: import('./orbit.js').Track | null }} */
	let tween = null;
	/** The frame's own tilt about its middle (radians): the showcase's, and what is left of it. */
	let roll = 0;
	/** The room round the whole body at rest: the view's height over the body's, a little over it unless the page wants more
	 * (a section that fades out at its top and bottom keeps the head and feet clear of the fade). */
	const room = Number(o.room) > 1 ? Number(o.room) : 1.06;
	/** The distance at which the whole body fits the widest lens, with its room. */
	const fit = () => editFit(body.meta.box, room, W / H);
	/** The camera's distance from what it goes round as it stands, and how many times the lens is narrowed there. */
	const dist = () => distAt(fit(), cam.mag) / cam.wide;
	const lens = () => lensAt(fit(), cam.mag) / cam.wide;
	const zoomed = () => there.m > REST;
	/** Whether the zoom is the person's own (two fingers, a wheel), not one the showcase was left at. */
	let mine = false;
	/** Whether the body takes the page's own swipes and wheel: zoomed in at all by hand; left so by the showcase, past every whole-body shot (one
	 * tapped or taken over in one leaves the page its scroll). */
	const holds = () => there.m > (mine ? REST : 1.4);
	const tiltMax = () => ((mode === 'full' ? 75 : 35) * Math.PI) / 180;
	/** The frame on the page, for what a finger's pixels come to. */
	const onPage = () => ({ F: fit(), w: Math.max(1, cssW), h: Math.max(1, cssH) });
	/**
	 * Where the body's points (metres, x from its axis' side as the asset has it, y and z from its middle; 3 a point) fall
	 * seen from c: −1 … 1 across the canvas (up positive) and their depth from the camera, for each in turn.
	 * @param {View} c @param {ArrayLike<number>} S @param {(x: number, y: number, z: number) => boolean | void} fn
	 */
	function project(c, S, fn) { projectWith(body.meta.box, W / H, room, c, S, fn, roll); }
	/** A point of the canvas (−1 … 1) as it lies in the frame untilted, across in the height's units. @param {number} nx @param {number} ny */
	function unroll(nx, ny) {
		const X = nx * (W / H), rc = Math.cos(roll), rs = Math.sin(roll);
		return [rc * X + rs * ny, rc * ny - rs * X];
	}
	/** How far out a body is each way (orbit.js Track), worked out once and kept with it: all that is left of it now, or for ms at the most (null: not there yet).
	 * @param {any} b @param {number} [ms] @returns {import('./orbit.js').Track | null} */
	function wayFor(b, ms = Infinity) {
		if (!Object.hasOwn(b, 'way')) { b.way = null; b.waySteps = trackSteps(hitData(b).P, b.meta.box); }
		if (b.way) return b.way;
		const t = performance.now();
		for (;;) {
			const r = b.waySteps.next();
			if (r.done) { b.waySteps = null; return (b.way = r.value); }
			if (performance.now() - t > ms) return null;
		}
	}
	/** The one the camera goes by: the body's as it stands (Pose: in the one it is in); on a glide, eased into from the one it set off by. */
	function track() {
		const T = wayFor(rig.as(body)), A = tween?.by;
		if (!T || !A || A === T || A.n !== T.n) return T;
		const c = T.c.slice(), k = /** @type {NonNullable<typeof tween>} */ (tween).e;
		for (let i = 0; i < c.length; i++) c[i] = A.c[i] + (c[i] - A.c[i]) * k;
		return { ...T, c };
	}
	/** That, where it is wanted: at rest it is not. */
	const trackIf = () => (here.m > 1 || there.m > 1 ? track() : null);
	/** The view from a place, with what is beside it (into c); told back: its frame's own tilt. @param {import('./orbit.js').Track | null} T @param {Spot} s @param {Odd | null} b @param {View} c */
	function viewFor(T, s, b, c) {
		viewAt(T, s, c); c.wide = 1;
		if (!b) return 0;
		const k = b.k, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
		c.pitch += k * b.pitch; c.mag *= Math.exp(k * b.ln); c.px += k * (b.x * cy + b.z * sy); c.py += k * b.y; c.pz += k * (b.z * cy - b.x * sy); c.wide = Math.exp(k * b.wide);
		return k * b.roll;
	}
	/** The view worked out from the place it is seen from, with what is left beside it. */
	function see() { roll = viewFor(trackIf(), here, odd, cam); }
	/** What is left beside its place given up, as the body is moved on by so many CSS pixels. @param {number} px */
	const give = (px) => { if (odd) { odd.to *= Math.exp(-px / 110); if (odd.to < 2e-3) odd.to = 0; } };
	/** Between two views' own besides (none: nothing beside its place). @param {Odd | null} a @param {Odd | null} b @param {number} e @returns {Odd | null} */
	function mixOdd(a, b, e) {
		if (!a && !b) return null;
		const of = (/** @type {'pitch' | 'ln' | 'x' | 'y' | 'z' | 'roll' | 'wide'} */ n) => (a ? a[n] * a.k * (1 - e) : 0) + (b ? b[n] * b.k * e : 0);
		return { pitch: of('pitch'), ln: of('ln'), x: of('x'), y: of('y'), z: of('z'), roll: of('roll'), wide: of('wide'), k: 1, to: 1 };
	}
	/** What is beside its place now, for a glide or the showcase to keep. */
	const beside = () => mixOdd(null, odd, 1);
	/** Whatever moves it by itself stopped, just where it is. */
	function freeze() {
		const by = tween?.by;
		tween = null; vx = vy = 0; Object.assign(there, here);
		if (odd) odd.to = odd.k;
		if (by && here.m > 1 && by !== track()) settle();
	}
	/** The view taken over just where the showcase has it, so a touch never makes it jump. */
	function takeOver() { tween = null; vx = vy = 0; mine = false; settle(); }
	/** The view kept just where it is drawn, whatever it goes by from now on: the place round the body nearest to it, and what it has beside that. */
	function settle() {
		const v = { ...cam }, r = roll, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw);
		odd = null;
		Object.assign(here, nearestTo(v.mag > 1 ? track() : null, v, fit(), MAG));
		if (here.m < REST) { here.x = here.h = 0; here.m = 1; }
		Object.assign(there, here);
		see();
		const dx = v.px - cam.px, dz = v.pz - cam.pz;
		odd = { pitch: v.pitch - cam.pitch, ln: Math.log(v.mag / cam.mag), x: v.ox + dx * cy - dz * sy, y: v.py - cam.py, z: dx * sy + dz * cy, roll: r, wide: Math.log(v.wide / cam.wide), k: 1, to: 1 };
		see();
	}
	/** What lies under (nx, ny) (−1 … 1 across the canvas, up positive): the point (in the body's space, as hitData's) and
	 * its part; or null. @param {number} nx @param {number} ny */
	function under(nx, ny) {
		if (!body) return null;
		const R = turnOfView(cam), T = T2 / lens(), o0 = mulT(R, [cam.ox, 0, dist()]), u = unroll(nx, ny);
		// Pose: under a finger is the body as it stands in it.
		return castRay(rig.as(body), [o0[0] + body.meta.box[0] + cam.px, o0[1] + cam.py, o0[2] + cam.pz], mulT(R, [u[0] * T, u[1] * T, -1]));
	}
	/** What two fingers, a wheel or a mouse's own pan hold at (nx, ny): the body's point there (metres from its axis and middle), or where nothing is, the
	 * one there on the upright plane the camera goes round; and how far off that the place they go to has it (half heights: what is beside the place, or what
	 * the way round the body would not give), k of what is beside it then left.
	 * @param {number} nx @param {number} ny @returns {{ q: number[], x: number, y: number, k: number }} */
	function grab(nx, ny) {
		const h = under(nx, ny), b0 = body.meta.box[0];
		let q = h ? [h.at[0] - b0, h.at[1], h.at[2]] : null;
		if (!q) { const t = (fit() * T2) / cam.mag, u = unroll(nx, ny), p = mulT(turnOfView(cam), [cam.ox + u[0] * t, u[1] * t, 0]); q = [p[0] + cam.px, p[1] + cam.py, p[2] + cam.pz]; }
		const s = spotAt(trackIf(), there, q, fit());
		return { q, x: s[0] - nx * (W / H), y: s[1] - ny, k: odd ? odd.to : 0 };
	}
	/** Zoomed to m with what is held gone to (nx, ny), the body not turned; where the middle of the frame is at the body's side already, two fingers going
	 * on across (dx, CSS pixels) turn it on. @param {ReturnType<typeof grab>} g @param {number} m @param {number} nx @param {number} ny @param {number} dx */
	function hold(g, m, nx, ny, dx) {
		const F = fit(), k = g.k > 0 ? (odd ? odd.to / g.k : 0) : 1, X = nx * (W / H), x = X + g.x * k, y = ny + g.y * k;
		there.m = clamp(m, 1, MAG);
		const T = trackIf();
		holdAt(T, there, g.q, x, y, F); asideFrom(here, there.b);
		let s = spotAt(T, there, g.q, F);
		const more = ((x - s[0]) * cssH) / 2;
		if (there.m > 1 && Math.abs(more) > 0.5 && more * dx > 0) { moveBy(T, there, Math.sign(dx) * Math.min(Math.abs(dx), Math.abs(more)), 0, onPage()); s = spotAt(T, there, g.q, F); }
		g.x = s[0] - X; g.y = s[1] - ny; g.k = odd ? odd.to : 0;
		wantDetail();
	}
	/** The body moved on by a finger's dx and dy (CSS pixels): round, and what its way down does (along: moves it along; tilts: tilts it).
	 * @param {number} dx @param {number} dy @param {{ along: boolean, tilts: boolean }} how */
	function go(dx, dy, how) {
		if (how.tilts) there.t = clamp(there.t + (dy * Math.PI * 1.6) / Math.max(240, cssW), -tiltMax(), tiltMax());
		moveBy(trackIf(), there, dx, how.along ? dy : 0, onPage());
		give(Math.abs(dx) + (how.along || how.tilts ? Math.abs(dy) : 0));
	}
	/** Glide to a place (over dur seconds), and to what was kept beside it, if anything was.
	 * @param {Partial<Spot>} to @param {number} [dur] @param {Odd | null} [keep] */
	function glide(to, dur = 0.6, keep = null) {
		const end = { ...there, ...to };
		if (end.m <= 1) end.x = 0;
		// The short way round; what is aside at one end only, taken from there all the way.
		end.a += Math.round((here.a - end.a) / (2 * Math.PI)) * 2 * Math.PI;
		const from = { ...here, b: here.x ? here.b : end.b };
		end.b = end.x ? end.b + Math.round((from.b - end.b) / (2 * Math.PI)) * 2 * Math.PI : from.b;
		const by = body ? trackIf() : null, k = body && end.m > 1 ? reachAt(by || track(), end.m) : 0;
		end.h = clamp(end.h, -k, k); end.t = clamp(end.t, -tiltMax(), tiltMax());
		vx = vy = 0; stir(); Object.assign(there, end);
		if (reduced) { tween = null; Object.assign(here, end); odd = keep; if (body) see(); setTouch(); redraw(); return; }
		tween = { from, to: end, was: beside(), odd: keep, t: 0, d: dur, e: 0, by }; idleAt = performance.now() + 4000; kick();
	}
	const home = () => { glide({ a: start, x: 0, h: 0, m: 1, t: 0 }); if (!edit) poseTo('stand', 0.6); };

	// ── The showcase ('edit') ── (edit.js editTake). It comes in from the view as it stands and never ends by
	// itself: one pass after another, each worked out ahead, a bit at a time, from just where the last one is going, by a seed of its own, so no
	// two are alike. Calm and quick by turns: calm, slow on each worked muscle and quick between them; quick, short shots cut to on the beat. Every
	// frame the display has drawn, up to some 60 a second (LEAST). Nothing but the body is ever in the frame: no lines across it, no flash, no
	// shake, never bars and never a fade. A touch or a zoom takes the view over just where it stands (the light easing back over most of a second).
	// With reduced motion: a still of each of its shots, each the next by a cross-fade. ──
	/** @type {null | { t0: number, at: number, n: number, pass: number, saved: { to: Spot, keep: Odd | null }, take: import('./edit.js').Take, next: { take: import('./edit.js').Take | null, size: string } | null, on: number, xf: null | { from: any, t: number, t0: number, kept: any[] | null }, shown: any, fine: boolean, fineOn: number, whole: boolean, seen: number, paused: number, strike: boolean, tag: import('./edit.js').Tag | null, size: string }} */
	let edit = null;
	/** The body's strength in the frame: whole (the showcase never fades it). */
	const fade = 1;
	/** Where a frame is drawn: the canvas (null), or the frame a cross-fade keeps. @type {WebGLFramebuffer | null} */ let drawTo = null;
	/** The muscle whose red flares, and how much. */
	const fx = { flareK: -1, flare: 0 };
	/** The showcase's light in the body's space (null: the light as at rest), and how much of it there is: coming in with
	 * the showcase, easing back once it ends (from lk0, lkT seconds ago). @type {number[] | null} */
	let editL = null;
	let editLk = 0, lk0 = 0, lkT = 0;
	/** What the showcase's camera gives, frame by frame. */
	const OUT = editOut();
	/** The pose the body stands in, by its key in rig.js ('stand': as the asset has it): only ever one a shot of the showcase has struck, kept where a
	 * finger takes it over in one (what the finger holds must not move) until the view goes home or the showcase comes again. */
	let pose = 'stand';
	/** How many showcases have begun (each goes another way round, in other poses); whether they strike any: where poses are to be had, with motion. */
	let takes = 0;
	const strikes = () => !!o.poses && !reduced;
	/** This drawing's own luck, so that no two showings are alike: the seed of the k-th showcase's first pass, and of each of its passes after that. */
	const luck = Math.floor(Math.random() * 1e6);
	/** @param {number} k */
	const startOf = (k) => (luck + 104729 * k) % 1000003;
	/** @param {number} n the showcase's first seed @param {number} pass */
	const seedOf = (n, pass) => (n + 7919 * pass) % 1000003;
	// Pose: what moves the body into one (rig.js). Told back: the body's points in its pose in; the weights in, so there is something to draw.
	// Found beforehand for each pose: the way round the body as it stands there, and where its worked muscles are.
	const rig = posesOf({ gl: () => gl, body: () => body, url: (s) => o.assets?.[s + '-rig'], wanted: !!o.poses && !reduced, still: reduced, plans: function* (b, as) { as.way = yield* trackSteps(hitData(as).P, as.meta.box); editNogo(b); for (let k = 0; k < fillTo.length; k++) if (fillTo[k] >= EDIT_WORKED) { yield; editPlaces(b, [k]); } }, stood: () => {
		if (dead || !body) return;
		// (Close up by hand: from now on round the body as it stands there, the view itself not moved by it.)
		if (!edit && !tween && here.m > 1) { settle(); if (pinch) { const c = ndc(pinch.mx, pinch.my); pinch.g = grab(c[0], c[1]); } }
		redraw();
	}, wake: () => redraw() });
	/** Pose: the body alone sets off into one, over s seconds (0: at once). @param {string} n @param {number} s */
	function poseTo(n, s) { if (n !== pose) { pose = n; rig.to(n, s); redraw(); } }
	/** What a pass is worked out from: the first in from a view (and the pose it is in, and the light that is on it: none, its own); each after it on from the pass
	 * before. @param {any} from @param {import('./edit.js').Take | null} prev @param {boolean} whole @param {number} n its seed @param {boolean} on @returns {Parameters<typeof editTake>} */
	const takeOf = (from, prev, whole, n, on) => [rig.bodies(on ? rigStrikes(whole) : [], start), { fills: fillTo, pats: keyPat, w: Math.max(1, cssW), h: Math.max(1, cssH), room, start, calls: callKeys, whole, still: reduced }, n, from, prev];
	/** Where one begun now would come in from, and go back to if it is stopped: in from the view as it stands; back to where the view is going (a glide's end, if one
	 * is under way). @param {{ to: Spot, keep: Odd | null }} [saved] */
	function ends(saved) {
		const back = saved || { to: { ...(tween ? tween.to : there) }, keep: tween ? tween.odd : beside() };
		return { back, from: { ...cam, roll, pose, turn: rig.turn(), L: editLk > 0 ? lightNow().slice() : null } };
	}
	/** The next showcase's first pass, worked out ahead a bit at a time, so that its start holds nothing up: all it is worked out from, and it, once it is there.
	 * @type {{ of: string, take: import('./edit.js').Take | null } | null} */
	let ahead = null;
	/** @param {any} from @param {boolean} whole @param {number} n */
	const aheadOf = (from, whole, n) => JSON.stringify([body.meta.sex, cssW, cssH, [...fillTo], [...keyPat], callKeys, n, whole, strikes(), from], (_, v) => (typeof v === 'number' ? Math.round(v * 1e5) : v));
	/** Whether the next one is there; worked out if not. @param {boolean} whole */
	function plan(whole) {
		const { from } = ends(), n = startOf(takes), of = aheadOf(from, whole, n);
		if (ahead?.of !== of) {
			const mine = ahead = { of, take: /** @type {import('./edit.js').Take | null} */ (null) };
			bitByBit(editTakeSteps(...takeOf(from, null, whole, n, strikes())), () => ahead !== mine || dead).then((t) => { mine.take = t || null; }, () => { if (ahead === mine) ahead = null; });
		}
		return !!ahead.take;
	}
	/** The pass after the one on now, worked out ahead a bit at a time from where that one ends, so that going on into it holds nothing up. @param {NonNullable<typeof edit>} e */
	function onward(e) {
		const mine = e.next = { take: /** @type {import('./edit.js').Take | null} */ (null), size: `${cssW}x${cssH}` };
		bitByBit(editTakeSteps(...takeOf(null, e.take, e.whole, seedOf(e.n, e.pass + 1), e.strike)), () => edit !== e || e.next !== mine || dead).then((t) => { mine.take = t || null; }, () => {});
	}
	/** Whether any shot of a pass comes close enough for the detailed body. @param {import('./edit.js').Take} take */
	const closeIn = (take) => take.shots.some((s) => sizeAt(editMost(s)) >= FINE);
	/** The view a shot gives, into the camera. @param {any} v */
	function setView(v) { cam.yaw = v.yaw; cam.pitch = v.pitch; cam.mag = v.mag; cam.py = v.py; cam.ox = v.ox; cam.px = v.px; cam.pz = v.pz; cam.wide = v.wide; }
	/** The page told of the tag a shot stands beside, as it comes and as it goes. @param {import('./edit.js').Tag | null} t */
	function tellTag(t) {
		const e = /** @type {NonNullable<typeof edit>} */ (edit);
		if (e.tag === t) return;
		e.tag = t; o.onTag?.(t && { ...t, w: cssW, h: cssH });
	}
	/** How long before its swing is over a shot's tag comes, and how long before its end that goes (s). */
	const TAG = [0.15, 0.3];
	/** The showcase at a moment, its clock the page's, so a slow frame never slows it: whether there is a new frame to draw. @param {number} now */
	function editStep(now) {
		const e = /** @type {NonNullable<typeof edit>} */ (edit);
		// Held by a finger on it (since e.paused): the frame kept as it is until the finger moves it or lifts, or the page
		// takes it for a scroll (then on from where it waited).
		if (e.paused) return false;
		// A page held up (a body unpacked, say) never skips it on: its clock waits too.
		if (e.seen && now - e.seen > 100) e.t0 += now - e.seen - 17;
		e.seen = now;
		let t = Math.max(0, now - e.t0) / 1000 + e.at;
		// Never over: on into the next pass, from just where this one is going (worked out ahead; there and then only where that is not in yet).
		for (let i = 0; t >= e.take.len && i < 4; i++) {
			const was = e.take, next = e.next?.take;
			try { e.take = next || editTake(...takeOf(null, was, e.whole, seedOf(e.n, e.pass + 1), e.strike)); } catch { stopEdit('stop'); return true; }
			e.size = next && e.next ? e.next.size : `${cssW}x${cssH}`;
			e.pass++; t -= was.len; e.at = t; e.t0 = now; e.on = e.fineOn = -1;
			onward(e);
			if (closeIn(e.take)) wantDetail(true);
		}
		const i = editOn(e.take, t), s = e.take.shots[i], p = e.take.shots[i - 1] || e.take.from, ts = t - s.t0, cut = i !== e.on;
		e.on = i;
		// Its tag, while it holds (never one made for a canvas of another size).
		tellTag(s.tag && ts >= (reduced ? 0 : s.swing - TAG[0]) && ts < s.len - TAG[1] && e.size === `${cssW}x${cssH}` ? s.tag : null);
		if (reduced) {
			// A still of each shot, each the next by a cross-fade (the first from the view as it stood).
			if (cut) {
				const from = e.shown || { v: { ...cam }, roll, L: null };
				editStill(s, fit(), OUT);
				setView(OUT.v); roll = OUT.roll; editL = s.lk ? editLight(s, p, s.tm, 1, INK_KEY) : null; editLk = editL ? 1 : 0;
				e.shown = { v: { ...cam }, roll, L: editL };
				e.xf = { from, t: 0, t0: now, kept: null };
				return true;
			}
			if (!e.xf) return false;
			e.xf.t = Math.min(1, (now - e.xf.t0) / 600);
			if (e.xf.t >= 1) e.xf = null;
			return true;
		}
		editIn(s, p, ts, fit(), OUT);
		setView(OUT.v); roll = OUT.roll;
		fx.flareK = OUT.fx.flareK; fx.flare = OUT.fx.flare;
		editL = editLight(s, p, ts, OUT.w, INK_KEY); editLk = OUT.lk;
		// Pose: so far into the shot's own as its swing has come, so the camera and the body go together.
		pose = s.pose; rig.lead(s.pose, OUT.w);
		// The detailed body for a shot that comes close, if it is in: changed in the quick of its swing, where nothing can be seen of it, never while it holds.
		const u = s.swing > 0 ? ts / s.swing : 1;
		if (e.fineOn !== i && u >= 0.4) {
			const close = sizeAt(editMost(s)) >= FINE, has = close && fineIn();
			if (has || !close || u > 0.75) { e.fineOn = i; e.fine = has; }
		}
		return true;
	}
	/** @param {{ at?: number, focus?: boolean, whole?: boolean, take?: number }} [opts] @param {{ to: Spot, keep: Odd | null }} [saved] */
	function startEdit(opts = {}, saved) {
		if (!body || !gl || edit || dead) return false;
		const { back, from } = ends(saved);
		tween = null; vx = vy = 0;
		const n = opts.take ?? startOf(takes++), whole = !!opts.whole, strike = strikes(), take = (ahead?.of === aheadOf(from, whole, n) && ahead.take) || editTake(...takeOf(from, null, whole, n, strike));
		ahead = null;
		const e = edit = { t0: performance.now(), at: opts.focus ? 0 : Math.max(0, Number(opts.at) || 0), n, pass: 0, saved: back, take, next: null, on: -1, xf: null, shown: null, fine: near2, fineOn: -1, whole, seen: 0, paused: 0, strike, tag: null, size: `${cssW}x${cssH}` };
		rig.afresh();
		odd = null; editL = null; editLk = 0;
		// The detailed body asked for now if any shot comes close; the shots swung to once it is in are drawn with it.
		if (closeIn(take)) wantDetail(true);
		onward(e);
		kick();
		return true;
	}
	/** The other body come in while the showcase plays (a sex switched), or other muscles worked: a first pass made afresh on
	 * them, in from the view as it stands, so every shot keeps to its rules there too; stopped, it still goes back to where
	 * it was. */
	function replan() {
		const e = /** @type {NonNullable<typeof edit>} */ (edit);
		tellTag(null); edit = null;
		startEdit({ focus: true, whole: e.whole, take: seedOf(e.n, e.pass + 1) }, e.saved);
	}
	/** The showcase ended: the view just where it is (a finger carries on from here); then, unless a finger took it over,
	 * back to where it was. @param {string} reason @param {boolean} [back] */
	function stopEdit(reason, back = true) {
		if (!edit) return;
		const { saved, take, on } = edit, own = mine;
		tellTag(null);
		edit = null; lk0 = editLk; lkT = 0; stir();
		if (reduced) { editLk = 0; editL = null; }
		// Pose: what was on its way goes on by itself, into the nearer of the two; how far that turns the body is done at once, the view going round as far
		// with it, so nothing under a finger is seen to turn.
		if (rig.easing()) {
			const from = take.shots[on - 1] || take.from;
			if (on >= 0 && OUT.w < 0.5) pose = from.pose;
			const a = rigTurn(pose) - rig.turn(), c = Math.cos(a), s = Math.sin(a), x = cam.px, z = cam.pz;
			rig.spin(a); cam.yaw += a; cam.px = c * x + s * z; cam.pz = c * z - s * x;
			rig.to(pose, 0.45);
		}
		takeOver();
		if (back) {
			mine = own;
			glide(saved.to, 1.1, saved.keep);
			// Pose: standing again, unless a finger has it.
			poseTo('stand', 0.6);
		}
		if (!dead) redraw();
		o.onEditEnd?.(reason);
	}
	/** The light and the flare handed back once the showcase has ended: the light over most of
	 * a second, setting off and arriving gently, so it never swings. @param {number} dt */
	function stepLooks(dt) {
		if (edit) return;
		const q = reduced ? 1 : 1 - Math.exp(-dt / 0.08);
		if (editLk > 0) { lkT += dt; editLk = reduced || lkT >= 0.9 ? 0 : lk0 * (1 - smoother(lkT / 0.9)); if (editLk <= 0) { editLk = 0; editL = null; } }
		fx.flare -= fx.flare * q;
		if (fx.flare < 4e-3) fx.flare = 0;
	}
	const looksMoving = () => !edit && (editLk > 0 || fx.flare > 0);
	/** The key light, as the eye has it: the look's own, which never moves, so the same view of the body is always lit the same; in
	 * the showcase each shot's own (edit.js editLight), eased in from it and back to it. */
	function lightNow() {
		const L = INK_KEY, E = editL;
		if (!E || editLk <= 0) return L;
		return editLk >= 1 ? E : unit([L[0] + (E[0] - L[0]) * editLk, L[1] + (E[1] - L[1]) * editLk, L[2] + (E[2] - L[2]) * editLk]);
	}
	/** The stretches of a body's triangles this frame draws: for the outlines, and for the body itself. */
	let LINE = runsOf(16), OWN = runsOf(16);
	const FRAME = new Float64Array(16), EYE = [0, 0, 0];
	/** What of a body to draw (into LINE and OWN): all that the ink look draws of it; of the detailed body with its table, only what this frame
	 * can show (seen.js); of any other, the parts that reach into the frame.
	 * @param {any} b @param {number[]} R the turn @param {number} D the camera's distance @param {number[]} piv what it turns about */
	function inFrame(b, R, D, piv) {
		const T = b.seen;
		if (!T) { partsIn(b, R, D); OWN.starts.set(LINE.starts.subarray(0, LINE.n)); OWN.counts.set(LINE.counts.subarray(0, LINE.n)); OWN.cut.set(LINE.cut.subarray(0, LINE.n)); OWN.n = LINE.n; return; }
		if (LINE.counts.length < T.n) { LINE = runsOf(T.n); OWN = runsOf(T.n); }
		const ty = T2 / lens(), tx = (ty * W) / H, rc = Math.cos(roll), rs = Math.sin(roll);
		// The frame's edges, right, left, up and down, with its tilt: which way lies out of it there, and how far along that it is.
		for (let q = 0; q < 4; q++) {
			const s = q & 1 ? -1 : 1, across = q < 2, a = s * (across ? rc : rs), c = s * (across ? -rs : rc), t = across ? tx : ty, k = Math.sqrt(1 + t * t);
			let e = -(a * cam.ox + D * t) / k;
			for (let i = 0; i < 3; i++) { const x = (a * R[i * 3] + c * R[i * 3 + 1] + t * R[i * 3 + 2]) / k; FRAME[q * 4 + i] = x; e -= x * piv[i]; }
			FRAME[q * 4 + 3] = e;
		}
		for (let i = 0; i < 3; i++) EYE[i] = piv[i] + R[i * 3] * cam.ox + R[i * 3 + 2] * D;
		// (A line reaches past its part's own edge: some three and a half CSS pixels allowed for it.)
		seenDraws(T, rig.bones(), FRAME, EYE, 0.004 + (7 * CSS * D * ty) / H, !rig.easing(), LINE, OWN);
	}
	/** A body without its table (the light body, always; the detailed one till its table is in, or where it can't be had): all that the ink look draws of it while it
	 * is seen whole; close up only the parts that reach into the frame, a short gap between two drawn through rather than begun again after
	 * (never over a sheet left out). Into LINE. @param {any} b @param {number[]} R the turn @param {number} D the camera's distance */
	function partsIn(b, R, D) {
		// Pose: in one, its parts as they lie there; on its way into it, all of them.
		const posed = rig.on() ? (rig.stands() ? rig.as(body) : null) : body, P = cam.mag < 1.3 || !posed ? null : inkParts(b, posed);
		if (P && LINE.counts.length < P.length) { LINE = runsOf(P.length); OWN = runsOf(P.length); }
		const r = LINE;
		r.n = 0;
		if (!P) { for (const [o0, n0] of inkDraws(b)) { r.cut[r.n] = 1; r.starts[r.n] = o0 * 4; r.counts[r.n++] = n0; } return; }
		const ty = T2 / lens(), tx = (ty * W) / H, kx = Math.sqrt(1 + tx * tx), ky = Math.sqrt(1 + ty * ty), rc = Math.cos(roll), rs = Math.sin(roll);
		let group = -1, end = 0;
		for (const p of P) {
			const x = p.x - cam.px, y = p.y - cam.py, z = p.z - cam.pz, vx = R[0] * x + R[3] * y + R[6] * z - cam.ox, vy = R[1] * x + R[4] * y + R[7] * z, d = D - (R[2] * x + R[5] * y + R[8] * z);
			if (Math.abs(rc * vx - rs * vy) - d * tx > p.r * kx || Math.abs(rs * vx + rc * vy) - d * ty > p.r * ky) continue;
			if (p.group === group && p.i0 - end < 6000) r.counts[r.n - 1] = p.i0 + p.n - r.starts[r.n - 1] / 4;
			else { r.cut[r.n] = p.group === group ? 0 : 1; r.starts[r.n] = p.i0 * 4; r.counts[r.n++] = p.n; group = p.group; }
			end = p.i0 + p.n;
		}
	}
	/** The most calls a frame's stretches take (seen.js fewer). */
	const CALLS = 64;
	/** What this frame's calls of the programs with flat values have asked of the phone's graphics so far (bytes), and the most the shot being
	 * drawn may have asked by its end: BODY_BYTES a frame for all of them together (a cross-fade's first shot half of it). */
	let flatAsked = 0, flatUpTo = BODY_BYTES;
	/** A call of a program with flat values, counted (BODY_BYTES). @param {WebGL2RenderingContext} g @param {number} count @param {number} at bytes */
	function flatCall(g, count, at) { flatAsked += at + 4 * count; g.drawElements(g.TRIANGLES, count, g.UNSIGNED_INT, at); }
	/** Those stretches drawn, a call each, CALLS at most. For the body's own program (flat values: `after`, what its calls after these will ask,
	 * bytes) no more asked than the frame has left (seen.js within). Never all in one call (WEBGL_multi_draw): a phone that has it still draws
	 * them a call each, so on an iPhone up to 1.5 GB is asked for at once. @param {import('./seen.js').Runs} r @param {number} [after] */
	function drawRuns(r, after) {
		const g = /** @type {WebGL2RenderingContext} */ (gl), flat = after !== undefined;
		if (flat) within(r, flatUpTo - flatAsked - after);
		fewer(r, CALLS);
		for (let i = 0; i < r.n; i++) if (flat) flatCall(g, r.counts[i], r.starts[i]); else g.drawElements(g.TRIANGLES, r.counts[i], g.UNSIGNED_INT, r.starts[i]);
	}
	/** A frame: in a cross-fade (two still shots) each shot drawn once into a frame of its own (its view, its frame's tilt
	 * and its light), the two then laid over each other at the fade's strength. */
	function render() {
		dirty = true;
		if (!gl || !res || !body || lost || away || gl.isContextLost()) return false;
		markIt();
		flatAsked = 0; flatUpTo = BODY_BYTES;
		// The look's programs first (set off as it was made, or as the look changed): until they are, the next frame asks
		// again, rather than this one waiting. After FIRST ms it waits.
		try { if (!needed().map(made).every(Boolean) && performance.now() < lateBy) return false; } catch (e) { fail(e); return false; }
		dirty = false;
		// A phone that refuses any of it (a program, a frame) has the page's fallback, never an empty box or a broken page.
		try {
		const x = edit?.xf;
		if (x && x.t < 1 && gl && res && res.ms && sculpt()) {
			const g = gl, kept = xfTargets();
			// Drawn again only when their frames are new (the canvas' size) or the body or its look has changed (redraw()).
			if (x.kept !== kept) {
				const keep = { ...cam }, r0 = roll, L0 = editL, k0 = editLk;
				Object.assign(cam, x.from.v); roll = x.from.roll; editL = x.from.L; editLk = x.from.L ? 1 : 0; drawTo = kept[0]; flatUpTo = BODY_BYTES / 2; draw();
				Object.assign(cam, keep); roll = r0; editL = L0; editLk = k0; drawTo = kept[1]; flatUpTo = BODY_BYTES; draw();
				drawTo = null; x.kept = kept;
			}
			g.bindFramebuffer(g.FRAMEBUFFER, null); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
			composite(res.xfTex[0], 1 - x.t); composite(res.xfTex[1], x.t);
		} else { drawTo = null; draw(); }
		} catch (e) { fail(e); return false; }
		if (canvas.style.visibility) canvas.style.visibility = '';
		// The body just come in, drawn for the first time.
		if (owed) { owed = false; o.onReady?.(); }
		return true;
	}
	/** The two frames a cross-fade keeps (the shot it leaves, the one it comes to), the canvas' size. */
	function xfTargets() {
		const g = /** @type {WebGL2RenderingContext} */ (gl);
		if (!res.xf || res.xfAt !== W + 'x' + H) {
			for (const f of res.xf || []) g.deleteFramebuffer(f);
			for (const t of res.xfTex || []) g.deleteTexture(t);
			res.xf = []; res.xfTex = [];
			for (let i = 0; i < 2; i++) {
				const t = g.createTexture(), f = g.createFramebuffer();
				g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, W, H, 0, g.RGBA, g.UNSIGNED_BYTE, null); near(g);
				g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
				res.xfTex.push(t); res.xf.push(f);
			}
			g.bindFramebuffer(g.FRAMEBUFFER, null); res.xfAt = W + 'x' + H;
		}
		return res.xf;
	}
	/** A kept frame over the canvas at k of its strength (premultiplied: a cross-fade's two add to one). @param {WebGLTexture} tex @param {number} k */
	function composite(tex, k) {
		const g = /** @type {WebGL2RenderingContext} */ (gl);
		g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, W, H); g.disable(g.DEPTH_TEST);
		const pr = prog('tex');
		g.useProgram(pr.p); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex);
		g.uniform1i(pr.u.uTex, 0); g.uniform1f(pr.u.uK, k);
		g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.drawArrays(g.TRIANGLES, 0, 3); g.disable(g.BLEND);
	}
	// ── GL resources: the programs, compiled beside the page (the look's own from the start, while the body is still on its
	// way; any other when first drawn with), the frames per size and look, each body's buffers; all again after a lost
	// context ──
	/** The programs a frame of the look draws with. */
	const needed = () => (!sculpt() ? ['geom', 'rim', 'comp'] : o.tone === 'porcelain' ? ['sculpt', 'shell', 'floor'] : ['stage', 'cast', 'hull', 'cel']);
	/** A program, set off if it has not been. @param {string} n */
	const ask = (n) => res.progs[n] || (res.progs[n] = setOff(/** @type {WebGL2RenderingContext} */ (gl), PROGS[n]));
	/** A program to draw with. @param {string} n */
	const prog = (n) => finished(/** @type {WebGL2RenderingContext} */ (gl), ask(n));
	/** Whether a program is made, so drawing with it waits for nothing (taken as so where nothing can say). @param {string} n */
	const made = (n) => { const x = ask(n); return !!x.u || !res.par || !!gl?.getProgramParameter(x.p, res.par.COMPLETION_STATUS_KHR); };
	/** The guard's mark (crashGuard.js) before the phone's graphics are given more: the detailed body's once they have it, else the light one's. */
	const markIt = () => drawing(canvas, fine && res?.gpu.has(fine) ? 2 : 1);
	function build() {
		markIt();
		gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
		if (!gl) throw new Error('body3d: no WebGL2');
		const g = gl;
		res = {
			progs: {}, par: g.getExtension('KHR_parallel_shader_compile'), gpu: new Map(), xf: null, xfTex: null, xfAt: '',
			fbo: null, col: null, id: null, dep: null, ms: null, msCol: null, msDep: null, at: '',
			samples: Math.max(0, Math.min(4, g.getParameter(g.MAX_SAMPLES) || 0)),
		};
		rig.made(g); // Pose: the bones' own block.
		anew();
		size();
	}
	/** The look's programs set off (a look just chosen, a context just made): the next frame waits for them a while. With reduced motion the one its
	 * edit's cross-fades draw with too, beside them (never waited for by a frame; the edit waits for it to start: edit.ready). */
	function anew() { if (res) { needed().forEach(ask); if (reduced) ask('tex'); lateBy = performance.now() + FIRST; } }
	/** A body's own buffers on the GPU, made once, and what of its arrays is still to go into them (todo, a slice at a time:
	 * fillIn). @param {any} b */
	function bring(b) {
		const kept = res.gpu.get(b);
		if (kept) return kept;
		const g = /** @type {WebGL2RenderingContext} */ (gl);
		/** @type {{ vao: any, bufs: any[], parts: any, flags: any, todo: { to: number, x: any, data: any, at: number }[] }} */
		const s = { vao: g.createVertexArray(), bufs: [], parts: null, flags: null, todo: [] };
		g.bindVertexArray(s.vao);
		/** @param {number} to @param {any} data */
		const buf = (to, data) => {
			const x = g.createBuffer();
			s.bufs.push(x); g.bindBuffer(to, x); g.bufferData(to, data.byteLength, g.STATIC_DRAW);
			for (let at = 0; at < data.byteLength; at += SLICE) s.todo.push({ to, x, data, at });
		};
		/** @param {number} loc @param {any} data @param {number} n @param {number} type @param {boolean} norm */
		const attr = (loc, data, n, type, norm) => { buf(g.ARRAY_BUFFER, data); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, n, type, norm, 0, 0); };
		attr(0, b.pos, 4, g.SHORT, true); attr(1, b.nrm, 4, g.BYTE, true); attr(2, b.fib, 2, g.UNSIGNED_SHORT, false); attr(3, b.ext, 4, g.BYTE, true);
		buf(g.ELEMENT_ARRAY_BUFFER, b.idx);
		g.bindVertexArray(null);
		const pd = new Uint8Array(b.parts.length * 4);
		// A contour (a breast) takes the chest's key: in the sculpt a worked chest glows through it. Nothing else reads it.
		const chest = BODY3D_KEYS.indexOf('chest');
		b.parts.forEach((/** @type {any} */ p, /** @type {number} */ i) => { pd[i * 4] = (p.kind === 5 ? chest : p.key) + 1; pd[i * 4 + 1] = p.kind; pd[i * 4 + 2] = p.side === 'l' ? 1 : p.side === 'r' ? 2 : 0; pd[i * 4 + 3] = p.mat; });
		/** @param {Uint8Array} data A texel a part. */
		const row = (data) => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, b.parts.length, 1, 0, g.RGBA, g.UNSIGNED_BYTE, data); near(g); return t; };
		s.parts = row(pd); s.flags = row(inkFlags(b));
		res.gpu.set(b, s);
		return s;
	}
	/** What is left of a body's arrays onto the GPU: all of it, or one slice (so a frame never waits for the detailed one).
	 * Whether all of it is there. @param {any} s @param {boolean} all */
	function fillIn(s, all) {
		if (!s.todo.length) return true;
		const g = /** @type {WebGL2RenderingContext} */ (gl);
		g.bindVertexArray(s.vao);
		do {
			const { to, x, data, at } = /** @type {any} */ (s.todo.shift());
			g.bindBuffer(to, x); g.bufferSubData(to, at, new Uint8Array(data.buffer, data.byteOffset + at, Math.min(SLICE, data.byteLength - at)));
		} while (all && s.todo.length);
		g.bindVertexArray(null);
		return !s.todo.length;
	}
	/** The buffers of bodies no longer shown let go of (the other sex's). */
	function letGoOld() {
		const g = /** @type {WebGL2RenderingContext} */ (gl);
		for (const [b, s] of res.gpu) if (b !== body && b !== fine) {
			for (const x of s.bufs) g.deleteBuffer(x);
			g.deleteVertexArray(s.vao); g.deleteTexture(s.parts); g.deleteTexture(s.flags);
			res.gpu.delete(b);
		}
	}
	/** Whether the detailed body is in and all of it on the GPU. */
	const fineIn = () => { const s = fine && res?.gpu.get(fine); return !!s && !s.todo.length; };
	/** How large the body is seen at a zoom: the CSS pixels a metre of it takes. @param {number} m */
	const sizeAt = (m) => ((H / CSS) * SS * m) / (2 * fit() * T2);
	/** The body a frame draws: the detailed one once the body is large enough to show it (FINE), with a little to spare either
	 * way so a view at that edge never flickers between the two; in the showcase as each shot has it (editStep), so it only
	 * changes in the quick of a swing. The view itself, and what a finger finds, always go by the light one. */
	function drawnBody() {
		near2 = fineIn() && rig.fits(fine) /* Pose: its own weights in. */ && (edit ? edit.fine : sizeAt(cam.mag) >= (near2 ? 0.9 : 1) * FINE);
		return near2 ? fine : body;
	}
	/** Nearest filtering, clamped. @param {WebGL2RenderingContext} g */
	function near(g) { for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); }

	// The canvas' pixels. Sculpt: two a CSS pixel at the most (LADDER), four samples each. Lines: three quarters of that,
	// the frame behind at twice it, so every edge is smoothed 2 × 2.
	/** The canvas' size on the page (CSS pixels). */ let cssW = 0, cssH = 0;
	/** The frames it draws into let go (their size, or the look, another; or put away). */
	function letFrames() {
		if (!gl || !res) return;
		for (const t of [res.col, res.id, res.dep, ...(res.xfTex || [])]) if (t) gl.deleteTexture(t);
		for (const b of [res.msCol, res.msDep]) if (b) gl.deleteRenderbuffer(b);
		for (const f of [res.fbo, res.ms, ...(res.xf || [])]) if (f) gl.deleteFramebuffer(f);
		res.col = res.id = res.dep = res.msCol = res.msDep = res.fbo = res.ms = res.xf = res.xfTex = null; res.at = res.xfAt = '';
	}
	function size() {
		const r = canvas.getBoundingClientRect(), dev = window.devicePixelRatio || 1, sc = sculpt();
		// Put out of sight (its page under another): as it was, so it is there at once on the way back.
		if (cssW && !(r.width && r.height)) return;
		cssW = r.width; cssH = r.height;
		const dpr = Math.max(1, Math.min(dev, (sc ? 1 : 0.75) * LADDER[rung]));
		W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr));
		SS = sc ? 1 : 2; IW = W * SS; IH = H * SS; CSS = dpr * SS;
		if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
		if (!gl || !res) return;
		const g = gl, want = (sc ? 's' : 'l') + IW + 'x' + IH;
		if (res.at === want) return;
		// Only the frames the look needs: the other look's are let go.
		letFrames();
		res.at = want;
		if (sc) {
			res.ms = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, res.ms);
			res.msCol = g.createRenderbuffer(); g.bindRenderbuffer(g.RENDERBUFFER, res.msCol);
			g.renderbufferStorageMultisample(g.RENDERBUFFER, res.samples, g.RGBA8, W, H);
			g.framebufferRenderbuffer(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.RENDERBUFFER, res.msCol);
			res.msDep = g.createRenderbuffer(); g.bindRenderbuffer(g.RENDERBUFFER, res.msDep);
			g.renderbufferStorageMultisample(g.RENDERBUFFER, res.samples, g.DEPTH_COMPONENT24, W, H);
			g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, res.msDep);
		} else {
			res.fbo = g.createFramebuffer(); res.col = g.createTexture(); res.id = g.createTexture(); res.dep = g.createTexture();
			g.bindTexture(g.TEXTURE_2D, res.col); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, IW, IH, 0, g.RGBA, g.UNSIGNED_BYTE, null); near(g);
			g.bindTexture(g.TEXTURE_2D, res.id); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, IW, IH, 0, g.RGBA, g.UNSIGNED_BYTE, null); near(g);
			g.bindTexture(g.TEXTURE_2D, res.dep); g.texImage2D(g.TEXTURE_2D, 0, g.DEPTH_COMPONENT24, IW, IH, 0, g.DEPTH_COMPONENT, g.UNSIGNED_INT, null); near(g);
			g.bindFramebuffer(g.FRAMEBUFFER, res.fbo);
			g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, res.col, 0);
			g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT1, g.TEXTURE_2D, res.id, 0);
			g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, res.dep, 0);
		}
		g.bindFramebuffer(g.FRAMEBUFFER, null);
	}

	/** Whether a card of one flat colour is behind it, not the page's dark ground (worked out again only when `ground` is another). */
	const onCard = () => { if (groundWas !== o.ground) { groundWas = o.ground; carded = Math.max(...rgb(o.ground, [0, 0, 0])) > 0.15; } return carded; };
	let groundWas = '', carded = false;
	/** The body's shadow on its stage, seen from straight above (CAST): drawn anew only where the pose, or the body, is another than it was drawn for. */
	function castNow() {
		const g = /** @type {WebGL2RenderingContext} */ (gl), box = body.meta.box, at = body.meta.sex + rig.moved();
		let c = res.cast;
		if (!c) {
			c = res.cast = { tex: g.createTexture(), fbo: g.createFramebuffer(), at: '' };
			g.bindTexture(g.TEXTURE_2D, c.tex); g.texStorage2D(g.TEXTURE_2D, 1, g.R8, CAST_PX, CAST_PX); near(g);
			g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
			g.bindFramebuffer(g.FRAMEBUFFER, c.fbo); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, c.tex, 0);
		}
		if (c.at === at) return c.tex;
		c.at = at;
		// (The light body's, whichever is drawn: from here the two are the same.)
		const s = bring(body), p = prog('cast'), u = p.u;
		fillIn(s, true); rig.wear(s, body);
		g.bindFramebuffer(g.FRAMEBUFFER, c.fbo); g.viewport(0, 0, CAST_PX, CAST_PX); g.clearBufferfv(g.COLOR, 0, [0, 0, 0, 0]); g.disable(g.DEPTH_TEST);
		g.useProgram(p.p);
		g.uniform3f(u.uBoxC, box[0], box[1], box[2]); g.uniform3f(u.uBoxH, box[3], box[4], box[5]); g.uniform3f(u.uFloor, box[0], box[1] - box[4], box[2]);
		const a = rig.lamp(), ca = Math.cos(a), sa = Math.sin(a); g.uniform2f(u.uSun, ca * SUN[0] + sa * SUN[1], ca * SUN[1] - sa * SUN[0]);
		g.bindVertexArray(s.vao);
		for (const [o0, n0] of inkDraws(body)) g.drawElements(g.TRIANGLES, n0, g.UNSIGNED_INT, o0 * 4);
		g.bindVertexArray(null); g.enable(g.DEPTH_TEST);
		return c.tex;
	}

	// ── A frame ──
	function draw() {
		if (!gl || !res || !body || lost || gl.isContextLost()) return;
		// The body it draws (b, in its own box) and the light one the view goes by (box).
		const g = gl, box = body.meta.box, b = drawnBody(), bb = b.meta.box, s = bring(b), sc = sculpt() && !!res.ms;
		fillIn(s, true);
		rig.wear(s, b); // Pose: its weights, and what would tear left out.
		// Camera: outside the body, nearer the pivot as the view zooms in (DMIN at the nearest, the lens narrowed past
		// that). The body lies within about 2 m of the pivot however it is turned, and never within about 0.6 m of the
		// camera, so its near and far planes never cut it.
		const aspect = W / H, R = turnOfView(cam), D = dist(), C = [cam.ox, 0, D], piv = [box[0] + cam.px, box[1] + cam.py, box[2] + cam.pz];
		const nearZ = Math.max(0.05, D - 2.2), farZ = D + 2.2, f = lens() / T2;
		Object.assign(drawn, cam); drawn.roll = roll;
		// The frame tilted about its middle by roll.
		const rc = Math.cos(roll), rs = Math.sin(roll);
		const P = [(f * rc) / aspect, f * rs, 0, 0, (-f * rs) / aspect, f * rc, 0, 0, 0, 0, (farZ + nearZ) / (nearZ - farZ), -1, 0, 0, (2 * farZ * nearZ) / (nearZ - farZ), 0];
		for (let r = 0; r < 4; r++) P[12 + r] -= P[r] * C[0] + P[4 + r] * C[1] + P[8 + r] * C[2];
		const red = rgb(o.colour, [0.949, 0.42, 0.369]);
		/** @param {any} pr */
		const common = (pr) => {
			const u = pr.u;
			g.useProgram(pr.p);
			g.uniformMatrix4fv(u.uVP, false, P); g.uniformMatrix3fv(u.uRot, false, R);
			g.uniform3f(u.uBoxC, bb[0], bb[1], bb[2]); g.uniform3f(u.uBoxH, bb[3], bb[4], bb[5]); g.uniform3f(u.uPivot, piv[0], piv[1], piv[2]);
			g.uniform1fv(u.uFill, fill); g.uniform3f(u.uCam, C[0], C[1], C[2]); g.uniform3f(u.uRed, red[0], red[1], red[2]);
			g.uniform3fv(u.uCol, sc ? keyRaw : keyCol); g.uniform1fv(u.uPat, keyPat);
			g.uniform3fv(u.uKeyL, LIGHTS.key); g.uniform3fv(u.uFillL, LIGHTS.fill); g.uniform3fv(u.uRimL, LIGHTS.rim); g.uniform3fv(u.uKickL, LIGHTS.kick);
			// Porcelain's light body takes less exposure than graphite's dark one.
			const pale = o.tone === 'porcelain';
			g.uniform1f(u.uTone, pale ? 1 : 0); g.uniform1f(u.uExpo, pale ? 0.9 : 1.25);
			g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, s.parts); g.uniform1i(u.uParts, 0);
		};
		g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL); g.depthMask(true); g.disable(g.BLEND); g.disable(g.CULL_FACE);
		if (sc) {
			// Sculpt: the body into the multisampled frame, its contours over it, then resolved onto the canvas. Ink (graphite):
			// its stage (from above the floor only), then the hulls in black, then the body in its tones over them; nothing else (no contour, no breast).
			const ink = o.tone !== 'porcelain', sole = box[1] - box[4], up = cam.py + mulT(R, C)[1] + box[4];
			const cast = ink && up > 0.05 ? castNow() : null;
			if (cast && b !== body) rig.wear(s, b);
			g.bindFramebuffer(g.FRAMEBUFFER, res.ms);
			g.viewport(0, 0, W, H);
			g.clearBufferfv(g.COLOR, 0, [0, 0, 0, 0]); g.clearBufferfi(g.DEPTH_STENCIL, 0, 1, 0);
			if (cast) {
				const p = prog('stage'), u = p.u;
				g.useProgram(p.p);
				g.uniformMatrix4fv(u.uVP, false, P); g.uniformMatrix3fv(u.uRot, false, R); g.uniform3f(u.uPivot, piv[0], piv[1], piv[2]);
				g.uniform3f(u.uFloor, box[0], sole, box[2]); g.uniform1f(u.uR, STAGE); g.uniform1f(u.uSee, Math.min(1, (up - 0.05) / 0.2)); g.uniform1f(u.uFlat, onCard() ? 1 : 0);
				g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, cast); g.uniform1i(u.uCast, 1); g.activeTexture(g.TEXTURE0);
				g.disable(g.DEPTH_TEST); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); g.enable(g.DEPTH_TEST);
			}
			if (ink) {
				// The line about 1.1 CSS pixels wide (never under 1.25 of the canvas' own), the hull 5 mm behind the part, so
				// none shows where two parts lie close. The broad sheets left out (inkDraws()).
				const kl = lightNow(), odd = inkOdd(b);
				inFrame(b, R, D, piv);
				const hp = prog('hull'), cp = prog('cel');
				common(hp); const hu = hp.u;
				g.uniform2f(hu.uView, W, H); g.uniform1f(hu.uInkW, Math.max(1.25, 1.1 * CSS)); g.uniform1f(hu.uBack, 0.005); g.uniform1f(hu.uInkS, CEL[10]);
				g.uniform3fv(hu.uKeyL, kl); g.uniform1f(hu.uFade, fade);
				g.uniform1i(hu.uPushed, odd[0]); g.uniform1i(hu.uSoft, odd[1]); g.uniform1f(hu.uPush, INK_PUSH);
				g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, s.flags); g.uniform1i(hu.uFlags, 1); g.activeTexture(g.TEXTURE0);
				g.bindVertexArray(s.vao);
				// The outline is black, and nothing pale is ever drawn round the body: a pale edge reads as a white outline.
				drawRuns(LINE);
				common(cp); const cu = cp.u;
				g.uniform1f(cu.uHasAO, b.hasAO ? 1 : 0); g.uniform3fv(cu.uKeyL, kl); g.uniform1f(cu.uInkW, Math.max(1.25, 1.1 * CSS));
				g.uniform4f(cu.uCel, CEL[0], CEL[1], CEL[2], CEL[3]); g.uniform3f(cu.uBand, CEL[4], CEL[5], CEL[6]);
				g.uniform4f(cu.uInk, CEL[7] * CSS, CEL[8], CEL[9], CEL[11]); g.uniform4f(cu.uDet, DET[0], DET[1], DET[2], Math.max(1, DET[3] * CSS));
				g.uniform1f(cu.uTime, time); g.uniform1f(cu.uMotion, reduced ? 0 : 1); g.uniform1f(cu.uFade, fade); g.uniform1iv(cu.uFloor, inkFloors(b));
				g.uniform1i(cu.uFlareK, fx.flareK); g.uniform1f(cu.uFlare, fx.flare);
				g.uniform1i(cu.uPushed, odd[0]); g.uniform1i(cu.uSoft, odd[1]); g.uniform1f(cu.uPush, INK_PUSH);
				const en = inkEnds(body);
				for (let q = 0; q < 8; q += 4) {
					// How far each hand lies on the side turned from the light, as the body is turned now.
					const C = en.C, x = R[0] * C[q] + R[3] * C[q + 1] + R[6] * C[q + 2], z = R[2] * C[q] + R[5] * C[q + 1] + R[8] * C[q + 2];
					const t = Math.min(1, Math.max(0, ((x * kl[0] + z * kl[2]) / (Math.hypot(x, z) * Math.hypot(kl[0], kl[2]) || 1) + 0.45) / 0.7));
					C[q + 3] = 0.499 * (1 - t * t * (3 - 2 * t));
				}
				g.uniform4fv(cu.uEndA, en.A); g.uniform4fv(cu.uEndW, en.W); g.uniform4fv(cu.uEndC, en.C); g.uniform4fv(cu.uToeX, en.X); g.uniform4fv(cu.uToeZ, en.Z);
				g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, s.flags); g.uniform1i(cu.uFlags, 1);
				g.uniform1i(cu.uShade, rig.shadeUnit) /* Pose: its shading. */; g.activeTexture(g.TEXTURE0);
				drawRuns(OWN, b.cores ? (b.cores[0] + b.cores[1]) * 4 : 0);
				// The cores (decode.js) at the very back: black through a hole that a pose opens right through the body, and
				// nowhere else, as anything else drawn lies before them.
				if (b.cores) { g.depthRange(1, 1); flatCall(g, b.cores[1], b.cores[0] * 4); g.depthRange(0, 1); }
				g.bindVertexArray(null);
			}
			// Porcelain: the floor's pool of light first (from above it only), the body over it.
			else if (body.feet.length && up > 0.02) {
				const fp = prog('floor'), fu = fp.u, ft = [...body.feet.flat(), 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 8);
				g.useProgram(fp.p);
				g.uniformMatrix4fv(fu.uVP, false, P); g.uniformMatrix3fv(fu.uRot, false, R); g.uniform3f(fu.uPivot, piv[0], piv[1], piv[2]);
				g.uniform3f(fu.uFloor, box[0], sole, box[2]); g.uniform1f(fu.uR, 0.55); g.uniform1f(fu.uGlow, o.tone === 'porcelain' ? 0.11 : 0.035);
				g.uniform4fv(fu.uFeet, ft);
				g.disable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
				g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
				g.disable(g.BLEND); g.enable(g.DEPTH_TEST);
			}
			if (!ink) {
				const pr = prog('sculpt'), u = pr.u;
				common(pr);
				// Lines about 2.2 CSS pixels apart at the least (never under 4 of the canvas' own), half a CSS pixel wide
				// (never under 1).
				g.uniform1f(u.uGap, Math.max(4, 2.2 * CSS)); g.uniform1f(u.uLineW, Math.max(1, 0.5 * CSS)); g.uniform1f(u.uPx, 1); g.uniform1f(u.uCss, CSS);
				// How whole the body is seen: 1 while it stands about as tall as a phone's panel (420 CSS pixels or less), none
				// from about twice that (zoomed in, or a large viewer). And how near: none up to about twice a panel, fully
				// from about five times (the lines then quieter and less regular, the fibres' own texture).
				const tallPx = (H / CSS) * (box[4] / (fit() * T2)) * cam.mag;
				const whole = clamp((tallPx - 420) / 440, 0, 1), near = clamp((tallPx - 800) / 1200, 0, 1);
				g.uniform1f(u.uWhole, 1 - whole * whole * (3 - 2 * whole)); g.uniform1f(u.uClose, near * near * (3 - 2 * near));
				g.uniform1f(u.uTime, time); g.uniform1f(u.uMotion, reduced ? 0 : 1); g.uniform1f(u.uHasAO, b.hasAO ? 1 : 0);
				g.uniform2f(u.uHead, b.headY[0] + 0.05, b.headY[1] - 0.01);
				g.bindVertexArray(s.vao);
				flatCall(g, b.mainEnd, 0);
				if (b.partEnd < b.idx.length) {
					const sh = prog('shell');
					common(sh); g.uniform1f(sh.u.uHasAO, b.hasAO ? 1 : 0);
					g.enable(g.BLEND); g.blendFuncSeparate(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA, g.ONE, g.ONE_MINUS_SRC_ALPHA);
					flatCall(g, b.idx.length - b.partEnd, b.partEnd * 4);
					g.disable(g.BLEND);
				}
				g.bindVertexArray(null);
			}
			g.bindFramebuffer(g.READ_FRAMEBUFFER, res.ms); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, drawTo);
			g.blitFramebuffer(0, 0, W, H, 0, 0, W, H, g.COLOR_BUFFER_BIT, g.NEAREST);
			// The samples are not needed again: a tiled GPU need not write them out.
			g.invalidateFramebuffer(g.READ_FRAMEBUFFER, [g.COLOR_ATTACHMENT0, g.DEPTH_ATTACHMENT]);
			g.bindFramebuffer(g.FRAMEBUFFER, null);
			return;
		}
		if (!res.fbo) return;
		g.bindFramebuffer(g.FRAMEBUFFER, res.fbo);
		g.viewport(0, 0, IW, IH);
		g.drawBuffers([g.COLOR_ATTACHMENT0, g.COLOR_ATTACHMENT1]);
		g.clearBufferfv(g.COLOR, 0, [0, 0, 0, 0]); g.clearBufferfv(g.COLOR, 1, [0, 0, 0, 0]); g.clearBufferfi(g.DEPTH_STENCIL, 0, 1, 0);
		const st = Math.max(0, ['fibres', 'rings', 'outline'].indexOf(o.style));
		const pr = prog('geom'), u = pr.u;
		common(pr);
		g.uniform1i(u.uStyle, st);
		g.uniform1f(u.uTime, time); g.uniform1f(u.uMotion, reduced ? 0 : 1); g.uniform1f(u.uPx, SS); g.uniform1f(u.uCss, CSS);
		g.uniform1f(u.uGap, 4.2); g.uniform1f(u.uRing, 1 / 0.009); g.uniform2f(u.uHead, b.headY[0] + 0.05, b.headY[1] - 0.01);
		g.bindVertexArray(s.vao);
		flatCall(g, b.mainEnd, 0);
		if (b.partEnd < b.idx.length) {
			const rp = prog('rim');
			common(rp); g.uniform1f(rp.u.uPx, SS);
			// Combined by the brighter, never added: overlapping faint rims (both sides of a breast seen from the side) stay
			// their own faint grey, and a rim over a line leaves the line as it is.
			g.drawBuffers([g.COLOR_ATTACHMENT0, g.NONE]); g.depthMask(false); g.enable(g.BLEND); g.blendEquation(g.MAX); g.blendFunc(g.ONE, g.ONE);
			flatCall(g, b.idx.length - b.partEnd, b.partEnd * 4);
			g.blendEquation(g.FUNC_ADD); g.disable(g.BLEND); g.depthMask(true);
		}
		g.bindVertexArray(null);
		// To the canvas: the lines, the edges, the ground under the body; clear (the page shows) round it.
		g.bindFramebuffer(g.FRAMEBUFFER, null);
		g.viewport(0, 0, W, H); g.disable(g.DEPTH_TEST);
		const qp = prog('comp'), cu = qp.u, gr = rgb(o.ground, [0, 0, 0]);
		g.useProgram(qp.p);
		[[res.col, cu.uCol], [res.id, cu.uId], [res.dep, cu.uDepth], [s.parts, cu.uParts]].forEach(([tx, loc], i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, tx); g.uniform1i(loc, i); });
		g.uniform1i(cu.uSS, SS); g.uniform3f(cu.uRed, red[0], red[1], red[2]); g.uniform3f(cu.uGround, gr[0], gr[1], gr[2]); g.uniform3fv(cu.uKey, keyCol);
		g.uniform2f(cu.uNF, nearZ, farZ); g.uniform1f(cu.uFold, 0.0025);
		// The gap either side of a border: about a CSS pixel.
		g.uniform1f(cu.uBorder, SS === 2 ? 4 : 2);
		g.drawArrays(g.TRIANGLES, 0, 3);
	}

	// ── Motion ──
	const lit = () => fillTo.some((x, i) => x > 0 && keyPat[i] < 4);
	// (Never with something said beside it: what points at it must not slide about by itself.)
	const turning = () => !!o.autoTurn && mode === 'panel' && !reduced && there.m < REST && !callKeys.length;
	/** The view let go and still moving: easing after where it is going (until a tenth of a pixel from it); carrying on; all but zoomed out, the whole body
	 * coming back to the middle. */
	const easing = () => Math.abs(there.a - here.a) + Math.abs(there.t - here.t) + Math.abs(there.m / here.m - 1) + 8 * (Math.abs(there.x - here.x) + Math.abs(there.h - here.h)) > 2e-4 || (!!odd && Math.abs(odd.to - odd.k) > 1e-3);
	const settling = () => vx !== 0 || vy !== 0 || (there.m > 1 && there.m < REST) || easing();
	/** What the last frame was drawn from: a frame is drawn for the view only once it has moved. */
	const drawn = { yaw: NaN, pitch: 0, mag: 0, py: 0, ox: 0, px: 0, pz: 0, wide: 1, roll: 0 };
	const viewMoved = () => cam.yaw !== drawn.yaw || cam.pitch !== drawn.pitch || cam.mag !== drawn.mag || cam.py !== drawn.py || cam.ox !== drawn.ox || cam.px !== drawn.px || cam.pz !== drawn.pz || cam.wide !== drawn.wide || roll !== drawn.roll;
	/** Something to draw at the display's rate: a change, the showcase, a finger on it, what it let go of, a fill on its way,
	 * the detailed body going onto the GPU. */
	const moving = () => dirty || callsDue || rig.easing() /* Pose: on its way. */ || pts.size > 0 || (!!edit && !edit.paused) || looksMoving() || !!tween || settling() || viewMoved() || fill.some((x, i) => Math.abs(x - fillTo[i]) > 1e-3) || (!!fine && !fineIn());
	/** The slow things that move by themselves (the turn, the light in a lit muscle), while they may:
	 * AMBIENT seconds from the last touch, and easing to a stop after. */
	const ambient = () => !edit && !reduced && (calm > 0 || performance.now() - stirred < AMBIENT * 1000) && (turning() || lit());
	/** How far apart their frames are (ms): no closer than the eye can tell. */
	const beat = () => (turning() ? 31 : cam.mag < 1.6 ? 66 : 40);
	/** What the last frame was: 1 drawn, 2 nothing drawn, 0 one the next did not follow at once; the frames drawn since the
	 * last count and what each took (s); the display's own pace (the shortest gap after a frame with nothing drawn); and the
	 * timer asleep between two frames of the slow things. */
	let ran = 0, slowN = 0, slowT = 0, pace = 1;
	/** How long frames took as it last went a rung down (s; 0: that is settled), and whether that was seen to be no use. */
	let rungAt = 0, rungOff = false;
	/** @type {ReturnType<typeof setTimeout> | 0} */ let nap = 0;
	/** @type {string[]} */ let callKeys = [];
	// ── Call-outs ── where the muscles the page says something of are, told once as the body comes to rest and with each frame that moves
	// it after, while it stands whole: not in the showcase, on a glide, with two fingers down, or close up (setCalls; calls.js
	// places them). On the move only the points that are pointed at already are told (where): nothing new is looked for until it stands still.
	/** How near the body lies in each small square of the frame (CELL CSS pixels) and which muscle it is there: what stands in
	 * front of a muscle hides it. */
	let nearIn = new Float32Array(0), keyIn = new Int8Array(0);
	/** How far in from the canvas' left and from its right the body starts, down it in the same steps (CSS pixels). */
	let inL = new Float32Array(0), inR = new Float32Array(0);
	const CELL = 6;
	/** The body they are found on (null: to be found anew), the one before that, and how many there have been. @type {any} */ let callBody = null;
	/** @type {any} */ let callLast = null;
	let callOf = 0;
	let callsOn = false;
	/** What the last frame was seen from, when that last changed (ms), and whether they have been told since that they stand still; whether that is
	 * still to come (the loop goes on until then). @type {number[] | null} */ let callView = null;
	let callMoved = -Infinity, callsLaid = false, callsDue = false;
	/** When they were last told to go (ms), and for how long they are told on after that: as long as they take to fade, so that each line's end stays on the body
	 * as it comes nearer. */
	let callsOff = -Infinity;
	const GOES = 200;
	/** What the view as it stands shows of the body (mapCalls; null: it has moved since), and the muscles found in it so far.
	 * @type {ReturnType<typeof mapCalls> | null} */ let callMap = null;
	/** @type {Record<string, import('./calls.js').Spot[]>} */ let callAt = {};
	/** How long the body stands still before they are laid, and before they are looked for, so that they are found by then (ms); for how long at
	 * the most in one frame (ms: finding them all at once would hold one up). */
	const STILL = 220, LOOK = 50, A_FRAME = 4;
	/** @param {number} now the frame's clock (ms) */
	function tellCalls(now) {
		// (None before the body itself has been drawn: a phone's first opening may wait for its programs.)
		if (!o.onCalls || !body || owed) return;
		// Pose: the body as it stands in it; none while it is on its way into one (they come back on the muscles where it has them).
		const on = callKeys.length > 0 && !edit && !tween && !pinch && there.m < 1.6 && rig.stands(), posed = rig.as(body);
		const view = [cam.yaw, cam.pitch, cam.mag, cam.py, cam.ox, cam.px, cam.pz, cam.wide, roll];
		if (callView && view.some((x, i) => Math.abs(x - /** @type {number[]} */ (callView)[i]) > 1e-5)) { callMoved = now; callsLaid = false; callMap = null; }
		callView = view; callsDue = false;
		if (!on) {
			callsLaid = false; callMap = null;
			if (callsOn) { callsOn = false; callsOff = now; }
			if (now - callsOff < GOES) o.onCalls({ on, w: cssW, h: cssH, now, ...mapCalls(posed).s, at: {} });
			return;
		}
		if (callBody !== posed) {
			if (callLast !== posed) { callOf++; callLast = posed; }
			callBody = posed; callsLaid = false; callMap = null;
		}
		if (callsLaid) return;
		callsDue = true;
		const rests = now - callMoved, still = rests >= STILL;
		if (callsOn || rests >= LOOK) { if (!callMap) { callMap = mapCalls(posed); callAt = {}; } }
		if (!callMap) return;
		const s = { on, w: cssW, h: cssH, now, of: callOf, ...callMap.s };
		if (rests >= LOOK) { const t = performance.now(); for (const key of callKeys) if (!callAt[key]) { callAt[key] = callMap.find(key); if (performance.now() - t > A_FRAME) break; } }
		if (still && callKeys.every((key) => callAt[key])) { callsOn = callsLaid = true; callsDue = false; o.onCalls({ ...s, at: callAt }); }
		else if (callsOn) o.onCalls({ ...s, at: {}, moving: true, still: rests > 0 });
	}
	/** What the view as it stands shows of the body: s, what the page is told of it (calls.js CallState); find, where each side of a muscle is
	 * best pointed at. @param {any} posed the body as it stands */
	function mapCalls(posed) {
		const cols = Math.ceil(cssW / CELL) + 1, rows = Math.ceil(cssH / CELL) + 1, { S, K } = hitData(posed);
		if (nearIn.length !== cols * rows) { nearIn = new Float32Array(cols * rows); keyIn = new Int8Array(cols * rows); }
		if (inL.length !== rows) { inL = new Float32Array(rows); inR = new Float32Array(rows); }
		nearIn.fill(Infinity); inL.fill(cssW); inR.fill(cssW);
		/** @param {number} x @param {number} y */ const cell = (x, y) => (Math.abs(x) > 1 || Math.abs(y) > 1 ? -1 : Math.floor(((1 - y) / 2) * (cssH / CELL)) * cols + Math.floor(((x + 1) / 2) * (cssW / CELL)));
		let l = 1, r = -1, j = 0;
		project(cam, S, (x, y, d) => {
			const i = cell(x, y), k = K[j++];
			if (i < 0) return;
			const q = Math.floor(i / cols), px = ((x + 1) / 2) * cssW;
			l = Math.min(l, x); r = Math.max(r, x);
			if (d < nearIn[i]) { nearIn[i] = d; keyIn[i] = k; }
			if (px < inL[q]) inL[q] = px;
			if (cssW - px < inR[q]) inR[q] = cssW - px;
		});
		// (A cell of the body's inside with no point of the light body in it: its neighbours say.)
		const over = (/** @type {number} */ x, /** @type {number} */ y) => {
			const a = Math.floor(x / CELL), b = Math.floor(y / CELL), has = (/** @type {number} */ c, /** @type {number} */ r) => c >= 0 && r >= 0 && c < cols && nearIn[r * cols + c] < Infinity;
			return has(a, b) || +has(a - 1, b) + +has(a + 1, b) + +has(a, b - 1) + +has(a, b + 1) > 2;
		};
		const free = (/** @type {number} */ side, /** @type {number} */ y0, /** @type {number} */ y1) => {
			const from = side < 0 ? inL : inR; let least = cssW;
			for (let q = Math.max(0, Math.floor(y0 / CELL)), z = Math.min(rows - 1, Math.floor(y1 / CELL)); q <= z; q++) least = Math.min(least, from[q]);
			return least;
		};
		const V = turnOfView(cam), dx = V[2], dy = V[5], dz = V[8], hx = cssW / 2, hy = cssH / 2, wide = 2 * (9 * cam.mag) ** 2, tight = 2 * (5 * cam.mag) ** 2;
		// How deep a surface that faces the eye by so much goes across one small square, d away (metres): what stands no further in front of a
		// point than that may be its own.
		const K1 = (CELL * 2 * T2) / (lens() * cssH), slope = (/** @type {number} */ face, /** @type {number} */ d) => Math.sqrt(1 / Math.max(0.02, face * face) - 1) * K1 * d;
		// One point of a muscle (the middle of a facet) as it is now: where, and how far it faces the eye; none of it where something stands
		// in front.
		const where = (/** @type {string} */ key, /** @type {number} */ i, /** @type {number} */ f) => {
			const ck = BODY3D_KEYS.indexOf(key), x = ck < 0 ? null : spotsIn(posed, ck)[i], j = f * 3;
			if (!x || !(j < x.C.length)) return null;
			const n = Math.hypot(x.N[j], x.N[j + 1], x.N[j + 2]) || 1, out = (x.N[j] * dx + x.N[j + 1] * dy + x.N[j + 2] * dz) / n;
			/** @type {import('./calls.js').Spot} */ const p = { x: -9, y: -9, out: 0, f };
			project(cam, x.C.subarray(j, j + 3), (a, b, d) => {
				const g = cell(a, b);
				p.x = ((a + 1) / 2) * cssW; p.y = ((1 - b) / 2) * cssH;
				if (g >= 0 && out > 0 && nearIn[g] > d - (keyIn[g] === ck ? 0.07 : 0.02) - slope(out, d)) p.out = out;
			});
			return p;
		};
		// Each side of a muscle: what is seen of it (its facets turned to the eye with no other muscle in front of
		// them), how much that is of the most there ever is to see, and the point in the thick of it: from its middle, a few
		// steps to where the most of it lies close by (the middle of a bent muscle can lie on the one beside it), then the facet there that
		// faces the eye best, clear of the muscles beside it and its own surface where a tap would find it (the thin edge of the lats lies over
		// the lower back between two of its points).
		/** @type {number[]} */ const vis = [];
		/** How many of the nine small squares round a place are a muscle's own. @param {number} x @param {number} y @param {number} ck */
		const round = (x, y, ck) => { let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const g = cell(x + (a * CELL) / hx, y + (b * CELL) / hy); if (g >= 0 && keyIn[g] === ck && nearIn[g] < Infinity) n++; } return n; };
		/** @param {string} key @returns {import('./calls.js').Spot[]} */
		const find = (key) => spotsIn(posed, BODY3D_KEYS.indexOf(key)).map(({ C, N, most }) => {
			const ck = BODY3D_KEYS.indexOf(key);
			let i = 0, sx = 0, sy = 0, sw = 0, area = 0;
			vis.length = 0;
			project(cam, C, (x, y, d) => {
				const f = N[i] * dx + N[i + 1] * dy + N[i + 2] * dz, len = Math.hypot(N[i], N[i + 1], N[i + 2]);
				i += 3;
				if (f <= 0) return;
				const g = cell(x, y);
				if (g < 0 || nearIn[g] < d - (keyIn[g] === ck ? 0.07 + slope(f / (len || 1), d) : 0.004)) return;
				const w = (f * f) / (len || 1);
				sx += x * w; sy += y * w; sw += w; area += f; vis.push(x, y, w, i / 3 - 1, f / (len || 1));
			});
			if (!sw) return { x: -9, y: -9, out: 0 };
			let mx = sx / sw, my = sy / sw;
			for (let t = 0; t < 8; t++) {
				let ax = 0, ay = 0, aw = 0;
				for (let j = 0; j < vis.length; j += 5) {
					const g = vis[j + 2] * Math.exp(-(((vis[j] - mx) * hx) ** 2 + ((vis[j + 1] - my) * hy) ** 2) / (t < 4 ? wide : tight));
					ax += vis[j] * g; ay += vis[j + 1] * g; aw += g;
				}
				if (aw < 1e-12) break;
				mx = ax / aw; my = ay / aw;
			}
			/** @type {number[][]} */ const near = [];
			for (let j = 0; j < vis.length; j += 5) near.push([Math.hypot((vis[j] - mx) * hx, (vis[j + 1] - my) * hy) + 22 * (1 - vis[j + 4]) + (vis[j + 4] < 0.35 ? 40 : 0) + 4 * (9 - round(vis[j], vis[j + 1], ck)), j]);
			near.sort((a, b) => a[0] - b[0]);
			const at = area < 0.2 * most ? near[0] : near.slice(0, 5).find(([, j]) => under(vis[j], vis[j + 1])?.part.key === ck);
			if (!at) return { x: -9, y: -9, out: 0 };
			const x = vis[at[1]], y = vis[at[1] + 1];
			// (Of a sliver, less than a ring's own width of it, next to nothing is seen.)
			return { x: ((x + 1) / 2) * cssW, y: ((1 - y) / 2) * cssH, out: (area / most) * Math.min(1, round(x, y, ck) / 4), f: vis[at[1] + 3] };
		});
		return { s: { left: ((l + 1) / 2) * cssW, right: ((r + 1) / 2) * cssW, over, free, where }, find };
	}
	function frame(/** @type {number} */ now) {
		raf = 0;
		// Drawn at once since the last frame: painted with this one, which so draws nothing more.
		const drawn = atOnce; atOnce = false;
		if (dead || lost || away || document.hidden || (!onScreen && !owed)) { if (drawn) painting(); return; }
		// Too soon after the last one: the screen's next (LEAST).
		if (last && now - last < LEAST) { kick(); return; }
		// The first frame after the loop has rested steps one display frame: a fling let go as it starts moves at once.
		const gap = last ? (now - last) / 1000 : 1 / 60, dt = Math.min(0.05, gap);
		last = now;
		// A new size told as a paint held a drawing: sized here, where this frame draws (sizing clears the canvas).
		if (resized && !drawn && sizedAfresh()) dirty = true;
		// Frames that come too slowly while it moves: drawn at fewer pixels, a rung at a time (LADDER). Not where the display
		// itself goes no faster (a phone saving power).
		if (ran === 2) pace = Math.min(pace, dt);
		else if (ran === 1 && o.adaptive !== false) {
			slowN++; slowT += dt;
			if (slowN >= 40) {
				const took = slowT / slowN;
				// (Where the last rung down made next to nothing of it, the pixels are not what holds it up: the display itself goes no faster, a phone saving power
				// say, or there is more of the body to draw than it can in the time. All of them again then, and left so.)
				if (rungAt && took > 0.9 * rungAt) { rung = Math.max(0, rung - 1); rungAt = 0; rungOff = true; size(); dirty = true; }
				else if (!rungOff && rung < LADDER.length - 1 && took > Math.max(LATE, pace < 1 ? 1.3 * pace : 0)) { rungAt = took; rung++; size(); dirty = true; }
				else rungAt = 0;
				slowN = slowT = 0;
			}
		}
		// The showcase has the camera somewhere else with every frame there is.
		const fresh = edit ? editStep(now) : false;
		// The slow things' clock: as ever through the showcase and for AMBIENT seconds after the last touch, then slowing to a stop.
		if (edit) stirred = now;
		calm = clamp(calm + (now - stirred < AMBIENT * 1000 ? gap : -gap / 2), 0, 1);
		time += Math.min(0.4, gap) * calm;
		if (edit) {
			// The showcase has set the view itself (editStep).
		} else if (tween) {
			tween.t = Math.min(1, tween.t + dt / tween.d);
			const e = tween.t < 0.5 ? 4 * tween.t ** 3 : 1 - (-2 * tween.t + 2) ** 3 / 2, a = tween.from, b = tween.to;
			here.a = a.a + (b.a - a.a) * e; here.x = a.x + (b.x - a.x) * e; here.b = a.b + (b.b - a.b) * e; here.h = a.h + (b.h - a.h) * e; here.t = a.t + (b.t - a.t) * e;
			// Zoom in proportion (no lurch at either end).
			here.m = a.m * Math.pow(b.m / a.m, e);
			odd = mixOdd(tween.was, tween.odd, e); tween.e = e;
			if (tween.t >= 1) { odd = tween.odd; tween = null; Object.assign(here, there); }
			see();
		} else {
			if (!pts.size) {
				// Let go: it carries on a little, slowing evenly, from just when the finger last moved it, so a frame
				// that comes with the lift still has the last move in it and letting go never speeds it up.
				const span = Math.min(0.05, Math.max(0, (now - carried) / 1000));
				carried = now;
				if (vx || vy) {
					const k = Math.exp(-span / FADE), on = FADE * (1 - k);
					go(vx * on, vy * on, how);
					vx *= k; vy *= k;
					if (Math.hypot(vx, vy) < SLOW) vx = vy = 0;
				}
				// All but zoomed back out: the whole body, in the middle again.
				if (there.m > 1 && there.m < REST) { there.x = there.h = 0; there.m = 1; }
				// The slow turn by itself moves the view with where it is going, so nothing eases after it between two of its frames.
				if (turning() && calm > 0 && now > idleAt && !vx) { const a = 0.22 * calm * dt; there.a += a; here.a += a; there.t *= Math.exp(-dt * 1.5); if (Math.abs(there.t) < 1e-4) there.t = 0; }
			}
			// The view eases after where it is going: smooth, never a jump.
			const k = 1 - Math.exp(-dt / EASE);
			here.a += (there.a - here.a) * k; here.x += (there.x - here.x) * k; here.h += (there.h - here.h) * k; here.t += (there.t - here.t) * k;
			here.m *= Math.pow(there.m / here.m, k);
			if (odd) { odd.k += (odd.to - odd.k) * k; if (!odd.to && odd.k < 2e-3) odd = null; }
			if (!easing()) Object.assign(here, there);
			see();
		}
		const busy = edit ? fresh : looksMoving() || !!tween || viewMoved() || fill.some((x, i) => Math.abs(x - fillTo[i]) > 1e-3);
		if (rig.step(dt)) dirty = true; // Pose: eased on.
		stepLooks(dt);
		setTouch();
		for (let i = 0; i < 18; i++) fill[i] += (fillTo[i] - fill[i]) * Math.min(1, dt * 5);
		// The detailed body onto the GPU, a slice a frame; drawn from, where the view is near enough, once it is all there.
		if (fine && !fineIn() && fillIn(bring(fine), false)) dirty = true;
		// The slow things alone: drawn only when their next frame is due (beat); and a change asked for while this frame was on
		// its way (redraw()).
		const drew = !drawn && (busy || dirty || (ambient() && now - lastDraw >= beat() - 6)) && render();
		if (drew || drawn) lastDraw = now;
		tellCalls(now);
		ran = 0;
		// On at once while something moves (or a new size waits); between two frames of the slow things alone, asleep; else at rest, nothing at all.
		if (moving() || resized) { ran = drew ? 1 : 2; kick(); } else if (ambient()) doze(lastDraw + beat() - 6 - now); else last = 0;
		if ((drew || drawn) && !raf) painting();
	}
	function kick() {
		if (nap) { clearTimeout(nap); nap = 0; }
		if (!raf && !dead && !lost && !away && (onScreen || owed) && !document.hidden && body) raf = requestAnimationFrame(frame);
	}
	/** The next frame asked for only in ms. @param {number} ms */
	function doze(ms) {
		if (ms < 8) kick();
		else { if (nap) clearTimeout(nap); nap = setTimeout(() => { nap = 0; kick(); }, ms); }
	}
	/** The paint on its way holds a drawing, till a task after it: a task comes after a paint, never in one. */
	function painting() { if (inPaint) return; inPaint = true; setTimeout(() => { inPaint = false; }); }
	/** The canvas sized afresh: whether its size changed (and so it was cleared). */
	function sizedAfresh() {
		const w = W, h = H;
		resized = false; size();
		if (!body || (w === W && h === H)) return false;
		if (edit?.xf) edit.xf.kept = null;
		callBody = null;
		return true;
	}
	// A change to show: drawn at once, or by the frame already on its way (which draws it whatever else moves); by the next frame where
	// the paint on its way holds a drawing already.
	function redraw() {
		if (!body) return;
		if (edit?.xf) edit.xf.kept = null;
		if (raf || inPaint) { dirty = true; kick(); }
		else { if (render()) atOnce = true; kick(); }
	}

	// ── By hand. 'panel': one finger turns it sideways (the page keeps vertical swipes), two pinch to zoom toward the
	// fingers and move it, a tap opens it (onOpen). Once zoomed in, the page no longer takes the finger: one finger moves
	// it round and up and down, the body going with the finger, and a double tap goes back to the whole body from the front
	// (the page scrolls again). 'full': one finger turns it every way, two pinch to zoom and move it. A mouse turns it every
	// way in both, and moves it with the right button or Shift held; the wheel zooms toward the cursor in 'full' (in 'panel'
	// only as a pinch on a trackpad, or once zoomed in, so the page still scrolls at rest). Where a finger lands never matters,
	// and nothing under it is ever held on to but by two. A finger whose lift never came (the page took it, the app was put
	// away) is let go of when the next first finger comes, so one finger never pinches against it. ──
	/** @type {Map<number, { x: number, y: number, t: number }>} */ const pts = new Map();
	/** The first finger down: where, when, how far it has gone since, and whether it stopped the body carrying on. @type {null | { x: number, y: number, t: number, moved: number, stops: boolean }} */ let press = null;
	/** Two fingers (or a mouse's own pan, always as far apart): how far apart, the point between them (CSS pixels), and what they hold there.
	 * @type {null | { d: number, mx: number, my: number, g: ReturnType<typeof grab>, on: number }} */ let pinch = null;
	/** What the wheel zooms in on: what is under the cursor, while the cursor stays there. @type {null | { x: number, y: number, t: number, g: ReturnType<typeof grab> }} */ let wheelOn = null;
	/** Where one finger has been over its last HELD ms, and what its way down does: what it lets go of carries on so.
	 * @type {{ x: number, y: number, t: number }[]} */ let trail = [];
	let how = { along: false, tilts: false };
	/** A finger on the showcase that has not yet taken it over: how far it has gone across and up and down (CSS pixels). @type {null | { x: number, y: number }} */
	let claim = null;
	/** Two fingers have been down in this gesture: none of it goes to the page, even once one is lifted. */
	let pinched = false;
	/** When two fingers last became one (the events' clock, ms). */
	let soloAt = -1e9;
	/** Whether the gesture is the body's, not the page's: it began with the page's own swipes off, or has taken the showcase
	 * over. One that began as the page's is never kept from scrolling. */
	let ours = false;
	/** The end of a glide a finger came down on: where it goes after all if the page takes that finger. @type {{ to: Spot, keep: Odd | null } | null} */
	let glideTo = null;
	/** When what a finger moved was last taken into the view (the page's clock, ms): what a let-go carries on from there. */
	let carried = 0;
	let lastTap = { t: -1e9, x: 0, y: 0 };
	/** @type {ReturnType<typeof setTimeout> | 0} */ let openTimer = 0;
	/** @param {MouseEvent} e */
	const at = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp }; };
	/** −1 … 1 across the canvas, up positive. @param {number} x @param {number} y */
	const ndc = (x, y) => { const r = canvas.getBoundingClientRect(); return [(x / Math.max(1, r.width)) * 2 - 1, 1 - (y / Math.max(1, r.height)) * 2]; };
	const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
	const busyNow = () => { stir(); idleAt = stirred + 4000; kick(); };
	let touchNow = '';
	/** How near the screen's edge a phone takes a finger for its own swipe back (CSS pixels). */
	const EDGE = 32;
	/** Close up every finger on the body is the body's: one put down at the screen's edge (the window is as wide as the page) is kept from the
	 * phone's swipe back, which would take it away. Listened for only then: at rest no swipe of the page's waits for it. @param {TouchEvent} e */
	const edge = (e) => { const x = e.changedTouches[0]?.clientX ?? EDGE; if (e.cancelable && holds() && !edit && (x < EDGE || x > innerWidth - EDGE)) e.preventDefault(); };
	// The page keeps vertical swipes over the panel only while it is at its resting size; a still figure leaves every
	// touch to the page.
	function setTouch() {
		const t = mode === 'full' || (mode === 'panel' && holds() && !edit) ? 'none' : mode ? 'pan-y' : 'auto';
		if (t === touchNow) return;
		touchNow = t; canvas.style.touchAction = t;
		if (t === 'none') canvas.addEventListener('touchstart', edge, { passive: false }); else canvas.removeEventListener('touchstart', edge);
	}
	/** Every finger let go of (put away mid-gesture, or lifts that never came). */
	function letGo() { pts.clear(); press = pinch = null; claim = null; pinched = false; glideTo = null; trail = []; }
	/** The showcase handed to the fingers just where it is, so they carry on from that view. */
	function takeEdit() { claim = null; if (edit) stopEdit('touch', false); }
	// Every finger put down or lifted starts the gesture afresh from where the fingers are, so nothing jumps.
	/** @param {PointerEvent} e */
	const down = (e) => {
		if (!mode || !body) return;
		// The first finger of a gesture (the primary pointer): any still held here lost its lift, so it is let go of first.
		if (e.isPrimary && pts.size) letGo();
		if (pts.size >= 2) return;
		const p = at(e);
		pts.set(e.pointerId, p);
		try { canvas.setPointerCapture?.(e.pointerId); } catch { /* a pointer already gone */ }
		// On the showcase it waits just where it is: a mouse or a second finger takes it over at once, one finger once it
		// moves the body (move) or lifts (up).
		if (edit) {
			if (e.pointerType === 'mouse' || pts.size > 1) takeEdit();
			// (From the moment last drawn: a page held up as the finger came down never moves it on.)
			else { if (!edit.paused) edit.paused = Math.min(performance.now(), (edit.seen || edit.t0) + 17); claim = { x: 0, y: 0 }; }
		}
		if (pts.size === 1) { ours = touchNow === 'none'; glideTo = tween ? { to: tween.to, keep: tween.odd } : null; } else glideTo = null;
		// (Nor is a tap just before it to open anything now, under a finger that moves the body.)
		const stops = !edit && Math.hypot(vx, vy) > 90;
		clearTimeout(openTimer); openTimer = 0;
		if (!edit) freeze();
		trail = [p];
		if (pts.size === 1) {
			press = { x: p.x, y: p.y, t: p.t, moved: 0, stops };
			const c = ndc(p.x, p.y);
			pinch = !edit && e.pointerType === 'mouse' && (e.button === 2 || e.shiftKey) ? { d: 1, mx: p.x, my: p.y, g: grab(c[0], c[1]), on: p.x } : null;
		} else { press = null; const n = two(), c = ndc(n.mx, n.my); pinch = { ...n, g: grab(c[0], c[1]), on: n.mx }; pinched = true; }
		busyNow();
	};
	/** @param {PointerEvent} e */
	const move = (e) => {
		const q = pts.get(e.pointerId);
		if (!q) return;
		// A mouse or a pen moving with nothing pressed: its lift was lost (let go outside the window).
		if (e.pointerType !== 'touch' && e.buttons === 0) { up(e); return; }
		const p = at(e), dx = p.x - q.x, dy = p.y - q.y;
		pts.set(e.pointerId, p);
		if (press) press.moved += Math.abs(dx) + Math.abs(dy);
		if (edit) {
			// Held on the showcase: the finger takes it over once it clearly moves the body across (one going up or down, however
			// fast, is the page's, which then scrolls, and the showcase plays on); in the full viewer, a long way either way.
			claim ??= { x: 0, y: 0 };
			claim.x += Math.abs(dx); claim.y += Math.abs(dy);
			if (!((claim.x >= 8 && claim.x >= claim.y) || (mode === 'full' && claim.x + claim.y >= 24))) return;
			takeEdit(); ours = true; trail = [q];
		}
		if (pinch) {
			// Zoomed by as much as they have spread, what they hold going with the point between them.
			const n = pts.size > 1 ? two() : { d: 1, mx: p.x, my: p.y }, c = ndc(n.mx, n.my);
			// (Their moves come one after the other, so as they spread the point between them goes to and fro: only what it goes on across counts.)
			const play = Math.abs(n.d - pinch.d) / 2 + 0.5, on = clamp(pinch.on, n.mx - play, n.mx + play);
			give(Math.abs(dx) + Math.abs(dy));
			if (Math.abs(n.d - pinch.d) > 0.01) mine = true;
			hold(pinch.g, (there.m * n.d) / Math.max(1, pinch.d), c[0], c[1], on - pinch.on);
			pinch = { ...n, g: pinch.g, on };
		} else if (pts.size === 1) {
			// One finger: round, and zoomed in up and down along it (left at not much more than the whole body by the showcase, up and down is the page's).
			const all = mode === 'full' || e.pointerType === 'mouse', close = there.m > 1;
			how = { along: close && (all || pinched || holds()), tilts: !close && all };
			go(dx, dy, how);
			trail.push(p);
			while (trail.length > 2 && p.t - trail[1].t >= HELD) trail.shift();
			carried = performance.now();
		}
		setTouch(); busyNow();
	};
	/** @param {PointerEvent} e */
	const up = (e) => {
		if (!pts.has(e.pointerId)) return;
		pts.delete(e.pointerId);
		const p = at(e);
		if (edit) {
			// Lifted from the showcase without moving it: a tap, which ends it just where it is. One the page took for a scroll,
			// or that went missing, lets it play on from where it waited.
			if (e.type === 'pointerup') takeEdit();
			else if (!pts.size) {
				if (edit.paused) { edit.t0 += performance.now() - edit.paused; edit.paused = edit.seen = 0; }
				letGo(); kick();
				return;
			}
		}
		const quick = e.type === 'pointerup' && !!press && !pts.size && press.moved < 8 && p.t - press.t < 350;
		// The page took the finger that came down on a glide, or it was only a tap (a third one, as a double tap takes it home): it glides on to
		// where it was going; a double tap takes it home from there too.
		if ((e.type === 'pointercancel' || quick) && !pts.size && glideTo && !edit) {
			const g = glideTo, out = quick && second(p);
			letGo();
			if (quick) lastTap = { t: out ? -1e9 : p.t, x: p.x, y: p.y };
			if (out) home(); else glide(g.to, 0.6, g.keep);
			setTouch(); return;
		}
		if (quick && press?.stops) lastTap = { t: p.t, x: p.x, y: p.y };
		else if (quick) tapped(p);
		const one = !pinch;
		press = pinch = null;
		if (!pts.size) {
			// The last finger lifted: it carries on as fast as it went over its last tenth of a second (so one held still first carries on with
			// less, then with nothing). Two fingers that left a moment apart: the last one's leftover move was never a turn.
			while (trail.length && p.t - trail[0].t > HELD) trail.shift();
			if (one && e.type === 'pointerup' && trail.length > 1 && !(pinched && p.t - soloAt < 150)) {
				const a = trail[0], z = trail[trail.length - 1], s = 1000 / Math.max(16, p.t - a.t);
				vx = (z.x - a.x) * s; vy = how.along || how.tilts ? (z.y - a.y) * s : 0;
				const v = Math.hypot(vx, vy), k = v < 40 ? 0 : Math.min(1, FAST / v);
				vx *= k; vy *= k;
			}
			claim = null; pinched = false; trail = [];
		} else {
			// One finger left of two: it goes on from where it is, with nothing carried over.
			const [[id, q]] = [...pts], left1 = { ...q, t: p.t };
			vx = vy = 0; soloAt = p.t; pts.set(id, left1); trail = [left1];
		}
		setTouch(); busyNow();
	};
	/** The muscle a finger at (x, y) on the canvas (CSS pixels) means: the one whose call-out it is on, the one under it, or the
	 * nearest within a fingertip of it (a forearm at rest is narrower than a finger). '' none. @param {number} x @param {number} y */
	function meant(x, y) {
		const said = o.callAt?.(x, y);
		if (said) return said;
		for (const r of [0, 7, 14]) for (let i = 0; i < (r ? 8 : 1); i++) {
			const c = ndc(x + r * Math.cos((i * Math.PI) / 4), y + r * Math.sin((i * Math.PI) / 4)), h = under(c[0], c[1]);
			if (h && h.part.key >= 0) return BODY3D_KEYS[h.part.key];
		}
		return '';
	}
	/** Whether a tap is the second of two. @param {{ x: number, y: number, t: number }} p */
	const second = (p) => p.t - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 40;
	/** @param {{ x: number, y: number, t: number }} p */
	function tapped(p) {
		if (second(p)) { lastTap.t = -1e9; clearTimeout(openTimer); openTimer = 0; home(); return; }
		lastTap = { t: p.t, x: p.x, y: p.y };
		// A muscle told of (onPick), else the viewer opened (onOpen).
		const key = mode === 'panel' && o.onPick ? meant(p.x, p.y) : '';
		const act = key ? () => o.onPick?.(key) : mode === 'panel' && o.onOpen ? () => o.onOpen?.() : null;
		if (act) {
			// At rest a tap does it at once; zoomed in, only once it is clear the tap is not the first of two.
			if (!zoomed()) { lastTap.t = -1e9; acted = true; act(); }
			else { clearTimeout(openTimer); openTimer = setTimeout(() => { openTimer = 0; if (!dead) act(); }, 330); }
		}
	}
	/** @param {WheelEvent} e */
	const wheel = (e) => {
		// The page's own scroll at rest and through the showcase. A pinch on a trackpad (ctrl), any wheel once zoomed in by
		// hand, or any in the full viewer, is the body's: it takes the showcase over just where it is.
		if (!mode || !body || !(mode === 'full' || e.ctrlKey || e.metaKey || (holds() && !edit))) return;
		e.preventDefault();
		if (edit) takeEdit();
		if (tween || vx || vy) freeze();
		const p = at(e), c = ndc(p.x, p.y), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
		// What is under the cursor stays under it.
		if (!wheelOn || e.timeStamp - wheelOn.t > 300 || Math.hypot(p.x - wheelOn.x, p.y - wheelOn.y) > 4) wheelOn = { x: p.x, y: p.y, t: 0, g: grab(c[0], c[1]) };
		wheelOn.t = e.timeStamp; mine = true;
		give(Math.abs(e.deltaY * unit) / 2);
		hold(wheelOn.g, there.m * Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0015)), c[0], c[1], 0);
		setTouch(); busyNow();
	};
	// Two fingers on a page, any gesture once it has pinched, or any once zoomed in by hand: the gesture is the figure's,
	// not the page's, so the page never scrolls away under a finger moving the body.
	/** @param {TouchEvent} e */
	const touchMove = (e) => { if (mode && e.cancelable && (e.touches.length > 1 || pinched || (ours && holds() && !edit))) e.preventDefault(); };
	/** @param {MouseEvent} e */
	const menu = (e) => { if (mode) e.preventDefault(); };
	// A tap that opened something at once: the click the phone sends after it would land on what is there now.
	let acted = false;
	const tapStart = () => { acted = false; };
	/** @param {TouchEvent} e */
	const tapEnd = (e) => { if (acted && e.cancelable) e.preventDefault(); acted = false; };
	canvas.addEventListener('touchstart', tapStart, { passive: true }); canvas.addEventListener('touchend', tapEnd, { passive: false });
	setTouch();
	canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
	canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
	canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('touchmove', touchMove, { passive: false });
	canvas.addEventListener('contextmenu', menu);

	// ── Off screen, hidden, lost ──
	const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => {
		const was = onScreen;
		onScreen = es[es.length - 1].isIntersecting;
		if (onScreen && !was) stir();
		last = 0; kick();
	}) : null;
	io?.observe(canvas);
	const vis = () => {
		if (document.hidden) {
			if (edit) stopEdit('hidden');
			// Put away mid-gesture, its fingers' lifts may never come.
			letGo();
		} else stir();
		last = 0; kick();
	};
	document.addEventListener('visibilitychange', vis);
	// Another size (or another display's pixels): drawn at once, as the canvas was cleared. Where a frame is on its way, or the paint on its
	// way holds a drawing already, sized and drawn by the next frame, the canvas left as it is till then (its drawing scaled).
	const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
		if (raf || inPaint || atOnce) { resized = true; kick(); }
		else if (sizedAfresh()) { render(); kick(); if (!raf) painting(); }
	}) : null;
	ro?.observe(canvas);
	/** Nothing more drawn here, and the page told why (it shows its own figure instead). @param {unknown} e */
	function fail(e) { stopped(canvas, false); lost = true; if (raf) cancelAnimationFrame(raf); raf = 0; if (!dead) o.onError?.(e); }
	/** @type {ReturnType<typeof setTimeout> | 0} */ let lostT = 0;
	/** The context taken away (a phone short of memory, a page long in the background): made again when it is given back;
	 * not given back within GONE ms of being looked at, the page is told. */
	const waitBack = () => { lostT = setTimeout(() => { if (dead || !lost) return; if (document.hidden) waitBack(); else fail(new Error('body3d: the context was lost')); }, GONE); };
	/** @param {Event} e */
	const lose = (e) => { e.preventDefault(); canvas.style.visibility = 'hidden'; lost = true; if (raf) cancelAnimationFrame(raf); raf = 0; clearTimeout(lostT); waitBack(); };
	const restore = () => {
		clearTimeout(lostT);
		if (dead) return;
		lost = false;
		try { build(); if (fine) bring(fine); redraw(); } catch (e) { fail(e); }
	};
	canvas.addEventListener('webglcontextlost', lose); canvas.addEventListener('webglcontextrestored', restore);

	// ── Load: the light body first; the detailed one once it is wanted, drawn in its place near to ──
	/** @param {any} b */
	function show(b) {
		body = b; fine = null; near2 = false; owed = true; stir();
		if (!lost) { fillIn(bring(b), true); letGoOld(); }
		if (edit) replan(); else see();
		redraw();
		// The way round it worked out in spare moments, so the first two fingers on it never wait for that.
		const early = () => { if (!dead && body === b && !wayFor(b, 4)) setTimeout(early, 24); };
		setTimeout(early, 400);
	}
	/** @param {string} sex */
	function load(sex) {
		const url = o.assets?.[sex];
		if (!url) { o.onError?.(new Error('body3d: no body for ' + sex)); return; }
		fineFor = ''; detailAgain = seenAgain = 0;
		loadBody(url).then((b) => {
			if (dead || o.sex !== sex) return;
			idleAt = performance.now() + 1500;
			show(b);
			wantDetail();
		}).catch((e) => { if (!dead) fail(e); });
	}
	/** When the detailed body, once it could not be had, is asked for again; and its table (the page's clock, ms). */
	let detailAgain = 0, seenAgain = 0;
	/** The detailed body, once it is wanted: the body nearly large enough for it, or the showcase coming close (force). Not
	 * where the person asks pages to save data; asked for again some time after it could not be had. @param {boolean} [force] */
	function wantDetail(force = false) {
		// After a crash as it drew it, not this visit (crashGuard.js).
		if (bodyGuard().may !== 'fine') return;
		const sex = o.sex, url = o.assets?.[sex + '-hi'];
		if (fine && !fine.seen) seenFor(fine, fineFor);
		if (!body || fine || !url || fineFor === sex || performance.now() < detailAgain || (!force && sizeAt(there.m) < 0.75 * FINE)) return;
		if (/** @type {any} */ (navigator).connection?.saveData) return;
		fineFor = sex;
		loadBody(url, false).then((b) => {
			if (dead || o.sex !== sex) return;
			fine = b;
			drawing(canvas, 2);
			if (!lost) bring(b);
			kick();
			seenFor(b, sex);
		}).catch(() => { if (fineFor === sex) fineFor = ''; detailAgain = performance.now() + 30000; });
	}
	/** The detailed body's table of what shows from where (seen.js), asked for once the body is in and never waited for:
	 * till it is in, and wherever it can't be had, the body is drawn as the light one is. Asked for again some time after it could not
	 * be had; never where it was made for another body. @param {any} b @param {string} sex */
	function seenFor(b, sex) {
		const url = o.assets?.[sex + '-seen'];
		if (b.seen || !url || performance.now() < seenAgain) return;
		seenAgain = Infinity;
		loadSeen(url).then((t) => {
			if (t && !b.seen) b.seen = seenOf(t, b.patches);
			seenAgain = b.seen || t ? Infinity : performance.now() + 30000;
		});
	}
	// ── Kept from page to page ── (kept.js): one drawing for as long as the app is open, so a page that shows
	// a body has it there as it opens, instead of one made afresh and thrown away each time.
	/** Put away, as the page that had it goes: the showcase and every gesture ended, all that was that page's forgotten (its muscles, its
	 * colours, whom it told), the body standing again as it opens and seen from there. The body and its programs stay with the phone's
	 * graphics; a frame's own memory goes back. */
	function putAway() {
		if (dead || away) return;
		for (const k of ['fills', 'colours', 'patterns', 'onOpen', 'onPick', 'onCalls', 'callAt', 'onTag', 'onReady', 'onError', 'onEditEnd']) delete (/** @type {any} */ (o)[k]);
		away = true; stopped(canvas);
		if (edit) stopEdit('stop', false);
		if (raf) cancelAnimationFrame(raf);
		clearTimeout(nap); clearTimeout(openTimer); raf = nap = openTimer = 0; atOnce = false;
		letGo(); wheelOn = null; ours = acted = mine = false; lastTap.t = soloAt = -1e9;
		tween = odd = null; vx = vy = roll = 0;
		Object.assign(cam, { yaw: start, pitch: 0, mag: 1, py: 0, ox: 0, px: 0, pz: 0, wide: 1 }); Object.assign(here, { a: start, h: 0, m: 1, t: 0, x: 0, b: start }); Object.assign(there, here);
		editL = null; editLk = lk0 = lkT = fx.flare = 0;
		pose = 'stand'; rig.to('stand', 0); // Pose: standing, at once.
		callKeys = []; callBody = callLast = callView = callMap = null; callsOn = callsLaid = callsDue = false; callMoved = callsOff = -Infinity;
		setFillTargets(); setKeyLooks(); fill.set(fillTo);
		// The light in a lit muscle where a new one has it, and every pixel drawn again (a page that was slow is not the next one).
		time = 0;
		rung = slowN = slowT = ran = rungAt = 0; pace = 1; rungOff = false;
		if (gl && !lost && !gl.isContextLost()) letFrames();
		cssW = cssH = 0; canvas.width = canvas.height = 1;
		// All it has asked of the phone's graphics sent to them now, so they do it while nothing waits: a canvas on no page is never shown, so
		// nothing else sends it, and a body made ahead (kept.js) would have its first frame's drawing (its programs' first use, half a second on a
		// computer) still waiting there until the page that took it resized it, the page held up all that while.
		if (gl && !lost && !gl.isContextLost()) gl.flush();
	}
	/** Out again, its canvas already in its place on the page: told what a new one would have been made with, its muscles lit and coloured
	 * as they are from the first frame, which is drawn before this returns (and onReady with it); where the drawing has to wait for something
	 * (the other sex's body, a program), as soon as that is in. @param {Partial<Body3DOptions>} p */
	function takeOut(p) {
		if (dead) return;
		const was = o.sex;
		Object.assign(o, p); away = false;
		mode = modeOf(o.interactive ?? true); setTouch();
		setFillTargets(); setKeyLooks(); fill.set(fillTo);
		onScreen = true; calm = 1; last = ran = slowN = slowT = 0; stir(); idleAt = stirred + 1500;
		// (Told afresh whether it is on screen: what it last said was of another place.)
		io?.unobserve(canvas); io?.observe(canvas);
		anew(); size();
		if (o.sex !== was) { body = null; load(/** @type {string} */ (o.sex)); return; }
		owed = true;
		wantDetail();
		if (render()) atOnce = true;
		kick();
	}
	// The canvas and its programs first: they are made while the body is on its way.
	// After a crash as it drew the body, a second time: none drawn on this phone, the page's own picture (crashGuard.js).
	try { if (bodyGuard().may === 'none') throw new Error('body3d: not drawn on this phone, as the app crashed drawing it'); build(); load(o.sex); } catch (e) { setTimeout(() => fail(e)); }

	return {
		/** @param {Record<string, number>} f */
		setFills(f) { const was = fillTo.slice(); o.fills = f; setFillTargets(); if (reduced || undrawn()) fill.set(fillTo); if (edit && fillTo.some((x, i) => Math.abs(x - was[i]) > 1e-3)) replan(); redraw(); },
		/** A colour of its own for any muscle (key → CSS colour: '#28664D', 'rgb(…)'); the rest keep the one colour. @param {Record<string, string> | undefined} c */
		setColours(c) { const was = fillTo.slice(); o.colours = c; setKeyLooks(); setFillTargets(); if (reduced || undrawn()) fill.set(fillTo); if (edit && fillTo.some((x, i) => Math.abs(x - was[i]) > 1e-3)) replan(); redraw(); },
		/** A pattern over a muscle's glow, say to mark one that is still recovering (key → 'hatch' | 'cross'). @param {Record<string, string> | undefined} p */
		setPatterns(p) { o.patterns = p; setKeyLooks(); redraw(); },
		/** @param {string} s */
		setSex(s) { if (s !== o.sex) { o.sex = s; load(s); } },
		/** 'sculpt' (the default), 'fibres', 'rings' or 'outline'. @param {string} s */
		setStyle(s) { o.style = s; anew(); size(); redraw(); },
		/** The sculpt's tone: 'graphite' or 'porcelain'. @param {string} t */
		setTone(t) { o.tone = t; anew(); redraw(); },
		/** @param {string} c */
		setColour(c) { o.colour = c; setKeyLooks(); redraw(); },
		/** 'panel', 'full', or false (still). @param {boolean | 'panel' | 'full'} v */
		setInteractive(v) { mode = modeOf(v); setTouch(); if (!mode) letGo(); size(); wantDetail(); redraw(); },
		/** What a tap does in 'panel'. @param {(() => void) | undefined} fn */
		setOnOpen(fn) { o.onOpen = fn; },
		/** What a tap on a muscle does in 'panel': its key told, in place of onOpen. @param {((key: string) => void) | undefined} fn */
		setOnPick(fn) { o.onPick = fn; },
		/** The muscles the page says something of beside the body (their keys, the most important first), who is told where they
		 * are with each frame drawn while the body stands whole (calls.js CallState; once with on: false as it
		 * stops), whose label a tap at (x, y) on the canvas is on, and who is told as a shot of the showcase stands beside one of their tags (which, and where
		 * on the canvas), and as it goes (null). @param {string[]} keys
		 * @param {((s: import('./calls.js').CallState) => void) | undefined} fn @param {((x: number, y: number) => string) | undefined} [hit]
		 * @param {Body3DOptions['onTag']} [tag] */
		setCalls(keys, fn, hit, tag) { callKeys = keys.filter((k) => BODY3D_KEYS.includes(k)); callBody = null; callsLaid = false; o.onCalls = fn; o.callAt = hit; o.onTag = tag; redraw(); },
		/** Turn to 'front' | 'back' | 'left' | 'right', or an angle in degrees, level. @param {string|number} v */
		turnTo(v) { if (edit) stopEdit('stop'); glide({ a: typeof v === 'number' ? (v * Math.PI) / 180 : VIEWS[/** @type {keyof typeof VIEWS} */ (v)] ?? 0, x: 0, t: 0 }); },
		/** Zoom in (k > 1) or out on the middle of the view. @param {number} k */
		zoomBy(k) { if (edit) stopEdit('stop'); mine = true; glide({ m: clamp(there.m * k, 1, MAG) }); wantDetail(); },
		/** Back to the whole body from the front. */
		reset() { if (edit) stopEdit('stop'); home(); },
		resize() { size(); redraw(); },
		/** Whether anything is being drawn or is about to be (a figure left alone comes to rest: see the top). */
		get awake() { return !!raf || !!nap; },
		/** Whether the person has it close up. */
		get near() { return !edit && zoomed(); },
		/** Where the view stands: its turn and tilt (degrees), zoom, the point it goes round (metres, in the body's space
		 * from its middle), its offset sideways (metres), the page's touch action; and of the body, the share of its points
		 * in the frame and their nearest and farthest from the camera, with the near and far planes; how far the camera keeps from the
		 * body itself close up (metres), and the place it is seen from by hand (orbit.js). */
		view() {
			let seen = 0, n = 0, z0 = Infinity, z1 = -Infinity;
			if (body) project(cam, hitData(rig.as(body)).S, (x, y, z) => { n++; /* Pose: as it stands in it. */ if (Math.abs(x) <= 1 && Math.abs(y) <= 1) seen++; z0 = Math.min(z0, z); z1 = Math.max(z1, z); });
			const D = body ? dist() : 0;
			return { yaw: (cam.yaw * 180) / Math.PI, pitch: (cam.pitch * 180) / Math.PI, zoom: cam.mag, at: [body ? body.meta.box[0] + cam.px : 0, cam.py, cam.pz], ox: cam.ox, touch: touchNow, seen: n ? seen / n : 0, depth: [z0, z1], planes: [Math.max(0.05, D - 2.2), D + 2.2], dist: D, lens: body ? lens() : 1, wide: cam.wide, roll: (roll * 180) / Math.PI, away: body ? awayAt(fit(), cam.mag) : 0, place: { ...here } };
		},
		/** Where a point of the body (metres, in its space as view() gives it) is on the canvas, in CSS pixels from its top
		 * left. @param {number[]} q */
		locate(q) {
			if (!body) return null;
			const r = canvas.getBoundingClientRect(); let out = null;
			project(cam, q, (x, y) => { out = { x: ((x + 1) / 2) * r.width, y: ((1 - y) / 2) * r.height }; });
			return out;
		},
		/** The point of the body under a point of the canvas (CSS pixels from its top left), in metres in the body's space as
		 * view() gives points; or null. @param {number} x @param {number} y */
		pointAt(x, y) { const c = ndc(x, y), h = under(c[0], c[1]); return h ? h.at : null; },
		/** The muscle under a point (CSS pixels from the canvas' top left), or null. @param {number} x @param {number} y */
		pick(x, y) {
			const c = ndc(x, y), h = under(c[0], c[1]);
			return h && h.part.key >= 0 ? BODY3D_KEYS[h.part.key] : null;
		},
		/** The showcase (edit.js): close on the worked muscles (the most worked first), calm and quick by turns, swinging from one to the next or cut
		 * to it, in from the view as it stands, and never over by itself: pass after pass, each another. start(opts): focus (true: from its start);
		 * whole (true: close over the whole body, as it is coloured, whatever is worked); at (seconds in to begin from, unless focus); take (its seed,
		 * the same every time). False if it cannot start (no body yet, or already on). The page hidden ends it; a touch, a pinch or a zoom
		 * ends it, the view kept just where it is and moved on from there by the same touch (in the panel a plain wheel
		 * scrolls the page past it); stop() ends it, the view going back to where it was. onEditEnd(reason) says why: 'stop', 'touch', 'hidden' or 'destroy'. */
		edit: {
			/** @param {{ focus?: boolean, whole?: boolean, at?: number, take?: number }} [opts] */
			start(opts) { return startEdit(opts); },
			stop() { stopEdit('stop'); },
			get active() { return !!edit; },
			/** Whether its next start is ready: the poses it strikes (with reduced motion, the program its cross-fades draw with), then its first pass; made ready, a bit at a time, if not. Started before they
			 * are, it has the body standing, and its first pass is worked out there and then. @param {{ whole?: boolean }} [opts] */
			ready(opts) { return !!body && !dead && (!strikes() || rig.ready(rigStrikes(!!opts?.whole))) && (!reduced || !res || made('tex')) && (!!edit || plan(!!opts?.whole)); },
			/** Whether the poses it strikes are in (its weights first); made ready, a bit at a time, if not: what ready() waits for before its first pass, made
			 * ahead while no page has it. @param {{ whole?: boolean }} [opts] */
			poses(opts) { return !!body && !dead && (!strikes() || rig.ready(rigStrikes(!!opts?.whole))); },
		},
		/** What the showcase's end does. @param {((reason: string) => void) | undefined} fn */
		setOnEditEnd(fn) { o.onEditEnd = fn; },
		/** The pose the body stands in, by its key in rig.js ('stand': as the asset has it). */
		get pose() { return pose; },
		/** Put away, the page that had it gone, and out again on another, its canvas in its place there (kept.js). Whether it is fit to be: not let
		 * go, and its graphics not taken from it. */
		rest: putAway, take: takeOut,
		get well() { return !dead && !lost && !!gl && !gl.isContextLost(); },
		destroy() {
			dead = true; stopped(canvas); if (edit) stopEdit('destroy'); if (raf) cancelAnimationFrame(raf); raf = 0; clearTimeout(nap); clearTimeout(lostT); clearTimeout(openTimer);
			io?.disconnect(); ro?.disconnect(); document.removeEventListener('visibilitychange', vis);
			canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
			canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); canvas.removeEventListener('lostpointercapture', up);
			canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('touchmove', touchMove);
			canvas.removeEventListener('touchstart', edge); canvas.removeEventListener('touchstart', tapStart); canvas.removeEventListener('touchend', tapEnd);
			canvas.removeEventListener('contextmenu', menu);
			canvas.removeEventListener('webglcontextlost', lose); canvas.removeEventListener('webglcontextrestored', restore);
			gl?.getExtension('WEBGL_lose_context')?.loseContext(); gl = null;
		},
	};
}
