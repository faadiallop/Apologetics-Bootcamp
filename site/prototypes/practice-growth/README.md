# Practice page: room to grow (mock-ups)

Mock-ups of the "Choose a group to practice" page holding many more groups and topics, in the site's own styles with sample groups and topics (eleven groups, up to eighteen topics). `index.html` shows each version in a phone frame and a 1280-pixel desktop frame; `mock.html#before|a|b|c` is one version on its own.

- `before`: today's page. On a desktop the plain `.group` rule, which the stylesheet sets after the desktop row rules, turns each row into a centred column.
- `a`: the reworked list (one list with dividers, a find box from eight groups, Start practice always in reach); on a phone each group opens its own page.
- `b`: the same, with a sheet over the list on a phone.
- `c`: the same, the group opening in the list with a floating Start bar on a phone.

Rebuild `mock.html` with `node build.mjs ../../../public/index.html` run in `src/`.
