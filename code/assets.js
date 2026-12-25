// assets.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// The packed bodies, as the URLs Vite gives them: a light one per sex for the page, fetched
// when a figure is first drawn, and a detailed one ('-hi') fetched only once a figure is zoomed into or shown full. A
// body whose file is not there yet has no URL: Body3D draws its fallback for a sex without one.
const files = /** @type {Record<string, string>} */ (
	/** @type {unknown} */ (import.meta.glob('../bodies/*.{bin,rig,seen}', { query: '?url', import: 'default', eager: true }))
);

// Each sex's weight field ('-rig', rig.js rigBake's, gzipped): which bones move each point in the poses, fetched once the body
// is drawn where its edit strikes poses.
/** @type {Record<string, string | undefined>} */
export const BODY3D_ASSETS = {
	m: files['../bodies/male.bin'],
	f: files['../bodies/female.bin'],
	'm-hi': files['../bodies/male-hi.bin'],
	'f-hi': files['../bodies/female-hi.bin'],
	'm-rig': files['../bodies/male.rig'],
	'f-rig': files['../bodies/female.rig'],
	// Which of the detailed body shows from where (seen.js; gzipped), fetched with it.
	'm-seen': files['../bodies/male-hi.seen'],
	'f-seen': files['../bodies/female-hi.seen'],
};
