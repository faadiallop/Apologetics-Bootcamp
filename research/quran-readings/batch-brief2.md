# Phase 2 grading brief

First read `batch-brief.md`: its skills, teachings, grades, categories, tests, law rule and quote rules all hold here. What differs:

- The differences here come from the other six readers (Ibn Amir, Hamza, al-Kisai, Abu Jafar, Yaqub, Khalaf), taken from Ibn al-Jazari's al-Nashr. Their forms are worked out from al-Nashr's description, not copied from a printed text.
- Your dossier is `.cache/dossiers6/batch-NN.md`. Each item is one ruling of al-Nashr, with the places it covers where it brings something new. Where the dossier shows a grade already given "for the four", a new form has come in: grade all the forms together.
- If al-Nashr was taken wrongly (check the quote against the Hafs verse), mend the reading and say so in the reason.

Test one speech matters here too: one person's single statement now standing in two versions (17:102 is the pattern). Test speaker: who is said to speak or act.

## Output
`grades/phase2/grade-NN.json`:
```json
{"entries": [
 {"item": "A15", "places": ["2:36:1"], "title": "a few plain words", "category": "meaning",
  "readings": [
    {"arabic": "...", "readers": ["hamza"], "english": "..."},
    {"arabic": "...", "readers": ["nafi", "ibnkathir", "abuamr", "ibnamir", "asim", "kisai", "abujafar", "yaqub", "khalaf"], "english": "..."}],
  "teachings": [1], "hits": {"context": "note"},
  "muslim_answer": {"quote": "exact Arabic", "source": "books/baghawi.txt", "english": "your translation"},
  "other_quotes": [],
  "grade": "C", "reason": "one to three short sentences", "confidence": "high"}
],
 "companion_readings": []}
```
- Every place of every item in your dossier is in exactly one entry. An item may be split into several entries where the context makes the judgment differ. Each entry names all ten readers once (`reader/narrator` where narrators differ, as the item does).
- Pronunciation, dialect or a vowel that changes no sense is category `sound`, grade D, with one sentence of reason and no Muslim answer. Grammar with the same sense is D unless a teaching is still touched.

Check with `python3 phase2.py --check-grades grades/phase2/grade-NN.json` and mend it until it says `all good`. Write any helper script under a name with your batch number. Do not commit and do not call any mcp__hearthbot__ tool.

Final message, under 150 words: count of each grade, each A or B in one line, and anything you could not check.
