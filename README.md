# Paced's 3D body

The two 3D muscle bodies drawn in [Paced](https://www.ridepaced.com), a man's and a woman's, and the code that draws them on a web page.

The bodies are adapted from [Z-Anatomy](https://www.z-anatomy.com/), which asks anyone who adapts its model to share the result, and the code that draws it, in turn. Only this part of Paced is shared: the rest of the app works without the bodies, and is not open source.

## What is here

| Where | What | Licence |
| --- | --- | --- |
| `bodies/` | The two bodies | [CC BY-SA 4.0](LICENSE-BODIES.txt) |
| `code/` | The code that draws them | [GPL-3.0](LICENSE-CODE.txt), version 3 only |

[CREDITS.md](CREDITS.md) says whose work this builds on. [CHANGES.md](CHANGES.md) says what we changed. GPL-3.0 is one of the licences Creative Commons [counts as compatible](https://creativecommons.org/compatible-licenses/) with CC BY-SA 4.0.

Our changes to the bodies, and the code apart from what [CREDITS.md](CREDITS.md) names: © 2026 Paced. Both come without any warranty.

## The bodies

Each has four files:

| File | What it holds |
| --- | --- |
| `male.bin` | The body in the detail a page first shows |
| `male-hi.bin` | The same body in fine detail, for close-ups |
| `male.rig` | How the bones move it into its poses, and the shading of each pose |
| `male-hi.seen` | Which patches of the detailed body show from where, so a close-up needn't draw all of it |

The woman's are the same four, named `female`. The scripts that make these files are not part of this project, so if you change a body, a bone or a pose, its `.rig` and `.seen` files no longer fit it.

## Drawing one

`body3d.js` needs no other library, only a browser with WebGL 2 and `DecompressionStream`. Put the page beside the `code` and `bodies` folders and open it through a web server (one on your own computer will do): browsers don't load code like this from a file opened straight from disk.

```html
<canvas id="body" style="width: 100%; height: 400px"></canvas>
<script type="module">
  import { createBody3D } from './code/body3d.js';

  createBody3D(document.getElementById('body'), {
    sex: 'f',
    fills: { chest: 1, triceps: 0.6 },
    assets: {
      m: 'bodies/male.bin', 'm-hi': 'bodies/male-hi.bin', 'm-rig': 'bodies/male.rig', 'm-seen': 'bodies/male-hi.seen',
      f: 'bodies/female.bin', 'f-hi': 'bodies/female-hi.bin', 'f-rig': 'bodies/female.rig', 'f-seen': 'bodies/female-hi.seen',
    },
  });
</script>
```

`fills` says how much each muscle is lit, from 0 to 1. The muscles are `neck`, `chest`, `frontDelts`, `sideDelts`, `rearDelts`, `upperBack`, `lats`, `lowerBack`, `biceps`, `triceps`, `forearms`, `abs`, `glutes`, `quads`, `hamstrings`, `adductors`, `calves` and `shins`.

`Body3D.svelte` and `BodyCalls.svelte` put the body and its labels on a page made with Svelte 5. They and `assets.js` are built with Vite.

## How it differs from the app's own copy

The code is the app's own, apart from its comments, where its files lie, and three calls into other parts of the app. One of those is left out here and the other two are replaced by what a browser has built in, so everything works on its own.

This is a copy of what the app uses, so changes from others are not taken in here.
