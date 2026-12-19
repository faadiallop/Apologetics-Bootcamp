# Practice mode: three home-screen prototypes

Three competing versions of the home screen for practice mode (Mason, design step), kept for the blueprint's `Pick:` line. Each is a static page in the site's own styles with fixture data: starting only shows what would start, and the server side (counting sittings, the caps, the coach) is not built here.

- `a.html`: a practice card above the training list.
- `b.html`: a Train or Practice switch at the top of home.
- `c.html`: practice inside each group, the topic on a page of its own.
- `b2.html`: version B as picked, with its four changes and the practice conversation screens (`?screen=first|home|live|timeout|coaching`, `&tab=`, `&left=`, `&turns=`).
- `index.html`: B as picked, screen by screen, then the first three.

Rebuild from `src/` with `node src/build.mjs ../../public/index.html` run in `src/` (it writes `out/`); `node src/smoke.cjs` renders each and starts a sitting.
