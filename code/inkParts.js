// inkParts.js, part of paced-3d-body: the code that draws Paced's 3D muscle bodies.
// Copyright (C) 2026 Paced (https://www.ridepaced.com)
// SPDX-License-Identifier: GPL-3.0-only
//
// This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License,
// version 3, as published by the Free Software Foundation. It is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence for
// more details: LICENSE-CODE.txt, or https://www.gnu.org/licenses/gpl-3.0.html.

// ═══ The parts the ink look draws its own way ═══
//
// In one place, as two things are made by them: the ink look itself (body3d.js) and the table of what of the detailed body shows from
// where (seen.js; a script that is not part of this project makes it), which keeps their key. Change one here and that table has to be made again:
// a table made before is never used, and the detailed body is then drawn whole (the same picture, more work).

/** The broad sheets the ink look leaves out: the muscles under them read instead (drawn, one reads as a patch on the lower back or a
 *  sock round the ankle). */
export const INK_LEFT_OUT = /^(Thoracolumbar fascia|Ankle tendon sheath|Wrist tendon sheath)$/;
/** The two it sets back from the eye, by INK_PUSH: the neck's floor (it bulges over the muscles at the nape), then the pad over the groin. */
export const INK_ODD = ['Neck floor', 'Pubic region'];
/** How far back (metres). */
export const INK_PUSH = 0.03;
