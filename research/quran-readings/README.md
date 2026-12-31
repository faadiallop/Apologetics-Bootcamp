# Differences between the Qur'an's readings

A research database of where the ten readings differ, graded by how badly each difference damages Muslim teaching. It judges Islam's claims by Islam's own standards. Read [NOTES.md](NOTES.md) before relying on any of it.

| Grade | Meaning | Entries |
| --- | --- | --- |
| A | Both readings cannot be true, or a teaching fails, even after the strongest Muslim defence | 0 |
| B | A defence exists but is strained | 3 |
| C | The meaning differs, but the defence holds | 727 |
| D | No effect on meaning or on any teaching | 708 in `graded.csv`, more sorted in bulk in the database |

The three B entries are 5:6 (wash or wipe the feet), 6:137 (Ibn Amir's "their partners' killing of their children") and 81:24 ("not stingy" or "not suspected").

## Files

- `data/graded.csv`: the graded entries, sorted by grade, with each reading, the teachings, every test, the Muslim answer quoted and cited, al-Nashr's words on the other six readers, and the reason.
- `data/patterns.csv`: pairs of Muslim defences that cannot both be held, each with both quotes and the best Muslim answer.
- `data/readings.db`: the same in SQLite, plus every place where the readings were found to differ.
- `data/companions.csv`: readings of Muhammad's companions outside the ten, as met in the sources.
- `compare.py` finds the differences between the printed texts, `phase2.py` checks what was taken from al-Nashr, `build.py` makes the files, `teachings.json` holds the eight teachings with their Muslim sources, and `grades/` holds the gradings. `GRADING.md`, `batch-brief.md`, `phase2-brief.md` and `batch-brief2.md` are the briefs the graders worked from.

## How it was made

1. Four readers (Asim, Nafi, Abu Amr, Ibn Kathir) in eight transmissions: a script compared the printed texts word by word.
2. The other six (Ibn Amir, Hamza, al-Kisai, Abu Jafar, Yaqub, Khalaf): taken from Ibn al-Jazari's al-Nashr. What it says of the first four was checked against the printed texts.
3. Every meaning difference was graded by an agent against al-Tabari, al-Baghawi, al-Nashr and other works. A second agent on the strongest model argued the Muslim side on every B and lowered the grade where the defence held.
4. A third looked for defences that contradict each other, and a fourth argued the Muslim side against its findings.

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
-- what each reader has at one place
SELECT r.transmission, r.arabic FROM reading r JOIN difference d ON d.id = r.difference_id
WHERE d.sura = 6 AND d.verse = 137 AND d.word = 2;
```

For the skeleton test, a hit means the bare undotted letters differ.

## Rebuilding

```sh
python3 -m unittest test_compare   # fetches the sources on first run
python3 build.py
```

The texts come from [quran-data-kfgqpc](https://github.com/thetruetruth/quran-data-kfgqpc) (the King Fahd Complex transmissions) and the classical works from [OpenITI](https://github.com/OpenITI). Both are fetched at build time. The text repo states no licence, so only the words that differ are kept here.
