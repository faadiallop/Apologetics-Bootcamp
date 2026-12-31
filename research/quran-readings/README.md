# Differences between the Qur'an's readings

A research database of where the readings differ, graded by how badly each difference damages Muslim teaching. It judges Islam's claims by Islam's own standards. Phase 1 covers four readers in eight transmissions; surah 3 is the only surah graded so far. Read [NOTES.md](NOTES.md) before relying on any of it.

| Grade | Meaning |
| --- | --- |
| A | Both readings cannot be true, or a teaching fails, even after the strongest Muslim defence |
| B | A defence exists but is strained |
| C | The meaning differs, but the defence holds |
| D | No effect on meaning or on any teaching |

## Files

- `data/graded.csv`: every graded difference, sorted by grade, with each reading, the teachings, every test, the Muslim answer quoted and cited, and the reason.
- `data/readings.db`: the same in SQLite, plus every place in the Qur'an where the eight transmissions differ.
- `data/ungraded.csv`: word and spelling differences outside surah 3, not yet checked or graded.
- `data/companions.csv`: readings of Muhammad's companions outside the ten, as the sources report them for surah 3.
- `compare.py` finds the differences, `build.py` makes the files, `teachings.json` holds the eight teachings with their Muslim sources, `grades/` holds the gradings, and `GRADING.md` says how to grade another surah.

## Searching

```sql
-- by grade
SELECT sura, verse, word, title, reason FROM graded WHERE grade = 'B';
-- by teaching (1 to 8; see the teaching table)
SELECT DISTINCT g.sura, g.verse, g.grade, g.title FROM graded g
JOIN entry_teaching t ON t.entry_id = g.entry_id WHERE t.teaching_id = 7;
-- by test (skeleton, context, one_speech, speaker, opposites, god, escape_hatch, chain, hearer)
SELECT DISTINCT g.sura, g.verse, g.grade, t.note FROM graded g
JOIN entry_test t ON t.entry_id = g.entry_id WHERE t.test = 'chain' AND t.hit = 1;
```

For the skeleton test, a hit means the bare undotted letters differ.

## Rebuilding

```sh
python3 -m unittest test_compare   # fetches the sources on first run
python3 build.py
```

The texts come from [quran-data-kfgqpc](https://github.com/thetruetruth/quran-data-kfgqpc) (the King Fahd Complex transmissions) and the classical works from [OpenITI](https://github.com/OpenITI). Both are fetched at build time. The text repo states no licence, so only the words that differ are kept here.
