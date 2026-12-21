# Practice page: room to grow (mock-ups)

Mock-ups of the "Choose a group to practice" page holding many more groups and topics, in the site's own styles with sample groups and topics (eleven groups, up to eighteen topics). `index.html` shows each version in a phone frame and a 1280-pixel desktop frame; `mock.html#before|a|b|c` is one version on its own.

- `before`: today's page. On a desktop the plain `.group` rule, which the stylesheet sets after the desktop row rules, turns each row into a centred column.
- `a`: the rows fixed; on a desktop the pane stays in view beside a long list, its topics scrolling inside it.
- `b`: as A on a desktop; on a phone each group opens a page of its own, with Start practice held at the foot.
- `c`: a Find a group box, and topics as chips.

Rebuild `mock.html` with `node build.mjs ../../../public/index.html` run in `src/`.
