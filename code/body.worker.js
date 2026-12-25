// body.worker.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ The 3D muscle body's files, unpacked off the page's thread ═══
//
// body3d.js sends a body file's bytes here as they came and gets its arrays back (handed over, not copied); decode.js does
// the work. Nothing leaves the page: no network, no storage; it hears only from the page that made it.

import { unzip, decodeBody, heldBy } from './decode.js';

self.onmessage = async (/** @type {MessageEvent<{ id: number, buf: ArrayBuffer, light: boolean }>} */ e) => {
	const { id, buf, light } = e.data;
	try {
		const body = decodeBody(await unzip(new Uint8Array(buf)), light);
		/** @type {any} */ (self).postMessage({ id, body }, heldBy(body));
	} catch (err) {
		self.postMessage({ id, error: String((err && /** @type {any} */ (err).message) || err) });
	}
};
