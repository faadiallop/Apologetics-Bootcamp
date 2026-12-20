# Practice mode: three home-screen prototypes

Three competing versions of the home screen for practice mode (Mason, design step), kept for the blueprint's `Pick:` line. Each is a static page in the site's own styles with fixture data: starting only shows what would start, and the server side (counting sittings, the caps, the coach) is not built here.

- `a.html`: a practice card above the training list.
- `b.html`: a Train or Practice switch at the top of home.
- `c.html`: practice inside each group, the topic on a page of its own.
- `b2.html`: version B as picked, with its four changes and the practice conversation screens (`?screen=first|home|live|timeout|coaching`, `&tab=`, `&left=`, `&turns=`).
- `d.html` (two doors on home) and `e.html` (a bottom bar): the second round, built on `b2.js` with `d-extra.js` and `e-extra.js`.
- `index.html`: the second round, D first, then E, B and the conversation screens.

Rebuild from `src/` with `node src/build.mjs ../../public/index.html` run in `src/` (it writes `out/`); `node src/smoke.cjs` renders each and starts a sitting.

## Desktop (1024 pixels and wider)

`desk.html` holds three versions of the desktop home and the screens they share (`?v=rail|tabs|both`, `&screen=first|home|group|live|timeout|coaching`, `&tab=`, `&left=`, `&sel=`):

- `rail` (A): a side menu with Training and Practice; the groups beside the chosen one.
- `tabs` (B): tabs at the top; the phone's single column, a little wider.
- `both` (C): training and practice side by side, with no switch.

Rebuild with `node build-desk.mjs` run in `src/` (it reads `../e.html`, `desk.css`, `shared.js` and `desk.js`); `node src/smoke-desk.cjs desk.html` (with jsdom installed) clicks through each version.
