"""Compare eight transmissions of the Qur'an word by word.

Every place where they differ is put in one of three classes:

  word      the consonants, long vowels, short vowels or doubling differ, so
            the meaning or the grammar may differ (a grader decides which)
  spelling  they sound the same but the bare letters are written differently
  sound     only the way of reciting differs (imala, softened hamza, joined
            pronoun vowels, assimilation, lengthening)

Separately, `rasm_differs` says whether the bare undotted letters differ.
"""
import difflib
import json
import pathlib
import re

from fetch import texts

# transmission: (reader, data file)
TRANSMISSIONS = {
    "hafs": ("Asim", "hafs/data/hafsData_v18.json"),
    "shuba": ("Asim", "shouba/data/ShoubaData08.json"),
    "warsh": ("Nafi", "warsh/data/warshData_v10.json"),
    "qalun": ("Nafi", "qaloon/data/QaloonData_v10.json"),
    "duri": ("Abu Amr", "doori/data/DooriData_v09.json"),
    "susi": ("Abu Amr", "soosi/data/SoosiData09.json"),
    "bazzi": ("Ibn Kathir", "bazzi/data/BazziData_v07.json"),
    "qunbul": ("Ibn Kathir", "qumbul/data/QumbulData_v07.json"),
}
BASE = "hafs"

FATHA, DAMMA, KASRA = "\u064e", "\u064f", "\u0650"
SHADDA, SUKUN = "\u0651", "\u0652"
FATHATAN, DAMMATAN, KASRATAN = "\u064b", "\u064c", "\u064d"
SHORT = FATHA + DAMMA + KASRA
VOWELS = SHORT + FATHATAN + DAMMATAN + KASRATAN

# Pause marks, verse signs and other things that are not part of a word.
DROP = re.compile("[\u0660-\u0669\u00a0\u06d6-\u06dc\u06de\u06e9\u06e4\u200d\u200f]")
# The open forms of tanween are the same vowels, drawn for assimilation.
OPEN_TANWEEN = {"\u0657": FATHATAN, "\u065e": DAMMATAN, "\u0656": KASRATAN}
HAMZAS = "ءأإؤئ\u0654\u0655"


def load(name):
    """[(sura, verse, word)] for one transmission, in order."""
    with open(texts() / TRANSMISSIONS[name][1], encoding="utf-8-sig") as f:
        rows = json.load(f)
    out = []
    for row in rows:
        sura = int(row.get("sura_no", row.get("sora")))
        for word in row["aya_text"].split():
            word = DROP.sub("", word)
            # 81:24: the text types both the letter written (dad) and the
            # letter read (za); only the za is said.
            word = word.replace("\u0636\u0638", "\u0638")
            if word:
                out.append((sura, int(row["aya_no"]), word))
    return out


TANWEEN = {FATHA: FATHATAN, DAMMA: DAMMATAN, KASRA: KASRATAN}
HAMZA_ON = {"ي": "ئ", "ى": "ئ", "ے": "ئ", "و": "ؤ", "ا": "أ"}


def full(word):
    """The word with encoding conventions removed and every sound kept."""
    w = "".join(OPEN_TANWEEN.get(c, c) for c in word)
    # "I do not swear" or "I surely swear": Qunbul's text keeps the alef of
    # la and marks it silent with a round sukun.
    w = re.sub("^([وف]?ل\u064e)ا\u0652$", r"\1", w)
    w = w.replace("\u06e1", SUKUN)
    # A hamza drawn above or below a carrier is one letter.
    w = re.sub("([يىےوا])([\u064b-\u0651]*)[\u0654\u0655]",
               lambda m: HAMZA_ON[m[1]] + m[2], w).replace("ے", "ي")
    # Tanween before a b is drawn as one vowel with a small m.
    w = re.sub(f"ا{FATHA}[\u06e2\u06ed]", FATHATAN + "ا", w)
    w = re.sub(f"([{SHORT}])[\u06e2\u06ed]", lambda m: TANWEEN[m[1]], w)
    # A dot shows which vowel to start with after a pause.
    w = re.sub(f"^ا[{SHORT}]?\u06df", "ا", w)
    # Small signs for silent letters and for assimilation of noon.
    w = re.sub("[\u06df\u06e0\u06e2\u06ed]", "", w)
    # Alef of connection: written ٱ in some texts, alef plus a starting vowel
    # (and sometimes a dot) in others.
    w = w.replace("ٱ", "ا")
    w = re.sub(f"(^|[وفبلكت][{SHORT}]|أَ?)ا[{SHORT}]?[\u06ec\u06ea]", r"\1ا", w)
    w = re.sub(f"([وفبلك]{SHADDA}?[{SHORT}]{SHADDA}?)ا[{SHORT}]", r"\1ا", w)
    w = w.replace("\u0640", "").replace(SUKUN, "")
    # Order the vowel and the doubling sign the same way everywhere.
    w = re.sub(f"([{VOWELS}])({SHADDA})", r"\2\1", w)
    w = re.sub(f"ى([{FATHATAN}{DAMMATAN}{KASRATAN}])", r"\1ى", w)
    w = re.sub(f"ا({FATHATAN})", r"\1ا", w)
    return w


def core(word):
    """The word reduced to what it says, without the features of recitation."""
    w = full(word)
    # Long joined vowels after a final pronoun, and the extra final ya.
    w = re.sub(f"م{DAMMA}\u06e5\u0653?$", "م", w)
    w = re.sub(f"([هن][{SHORT}])[\u06e5\u06e6]\u0653?$", r"\1", w)
    w = w.replace("أَ\u0653", "ءا").replace("أ\u0653", "ءا")
    # Imala drawn where the fatha would stand.
    w = w.replace("\u06ea\u0670", FATHA + "\u0670")
    w = re.sub("[\u06ea\u06ec\u0653]", "", w)
    w = w.replace("\u06e5", "و").replace("\u06e6", "ي").replace("\u06e7", "ي")
    w = w.replace("\u06e8", "ن").replace("ٮ", "")
    w = w.replace("ي\u0670", "ى")
    # Assimilation doubles the first letter; it is never part of the word.
    w = re.sub(f"^(.){SHADDA}", r"\1", w)
    w = re.sub(f"^((?:[وفبكأ][{SHORT}])*(?:ا|ل{KASRA})ل)(.){SHADDA}", r"\1\2", w)
    w = re.sub(f"ق{FATHA}?ك{SHADDA}", f"ق{FATHA}ك", w)  # qaf run into kaf
    # Some texts leave the lam of the article bare in alladhi, al-layl.
    w = re.sub(f"ل{SHADDA}?{FATHA}?(?=ذ{KASRA}|ت{KASRA}ي|ي{FATHA}?ل)", "ل", w)
    # Wa-huwa, la-hiya: the h read with or without its vowel.
    w = re.sub(f"^([وفل]{FATHA})ه[{DAMMA}{KASRA}](?=[وي])", r"\1ه", w)
    # The vowel joining "them" to a following article.
    w = re.sub(f"(ه[{DAMMA}{KASRA}]م)[{DAMMA}{KASRA}]$", r"\1", w)
    # The divine name is written with and without its marks.
    w = re.sub(f"(ل[{SHORT}]?ل){SHADDA}?{FATHA}?\u0670?(?=ه)", r"\1", w)
    w = w.replace("آ", "ءا")
    w = re.sub(f"[{HAMZAS}]", "ء", w)
    # A softened hamza becomes the long vowel before it.
    w = re.sub(f"{DAMMA}ء(?![{VOWELS}{SHADDA}])", DAMMA + "و", w)
    w = re.sub(f"{KASRA}ء(?![{VOWELS}{SHADDA}])", KASRA + "ي", w)
    w = re.sub(f"{FATHA}ء(?![{VOWELS}{SHADDA}])", FATHA + "ا", w)
    w = re.sub(f"{DAMMA}ء(?=[{FATHA}])", DAMMA + "و", w)
    w = re.sub(f"{KASRA}ء(?=[{FATHA}])", KASRA + "ي", w)
    w = w.replace("ءءا", "ءا").replace("ءاا", "ءا")
    w = re.sub(f"^ء([{VOWELS}])", r"ا\1", w)  # opening hamza carried by alef
    # Long a is written many ways.
    w = w.replace("و\u0670", "\u0670").replace("ى\u0670", "ى").replace("\u0670", "ا")
    w = re.sub(f"{FATHA}(?=[اى])", "", w)
    w = w.replace("اا", "ا")
    w = re.sub("ى$", "ا", w)
    w = re.sub("وا$", "و", w)
    w = re.sub(f"ي{FATHA}$", "ي", w)  # the speaker's ya, read open or closed
    w = re.sub(f"{DAMMA}و(?![{VOWELS}{SHADDA}])", "و", w)
    w = re.sub(f"{KASRA}ي(?![{VOWELS}{SHADDA}])", "ي", w)
    w = re.sub(f"(ل{FATHA}ء{KASRA})ا(?=ل)", r"\1", w)  # silent alef in la-ila
    return w.replace("ى", "ي")


DOTLESS = str.maketrans({
    "ب": "ٮ", "ت": "ٮ", "ث": "ٮ", "ن": "ٮ", "ي": "ٮ", "ى": "ٮ", "ئ": "ٮ",
    "ج": "ح", "خ": "ح", "ذ": "د", "ز": "ر", "ش": "س", "ض": "ص", "ظ": "ط",
    "غ": "ع", "ف": "ڡ", "ق": "ڡ", "ة": "ه", "أ": "ا", "إ": "ا", "آ": "ا",
    "ٱ": "ا", "ؤ": "و", "ے": "ٮ", "ء": "",
})


def rasm(word):
    """The bare undotted letters, as an unmarked codex would carry them."""
    letters = re.sub("[^\u0621-\u063a\u0641-\u064a\u0671\u06d2\u066e]", "", word)
    if not letters:
        return ""
    head, last = letters[:-1].translate(DOTLESS), letters[-1]
    # Final noon, yeh and qaf keep their own shapes even without dots.
    last = {"ن": "ں", "ي": "ى", "ى": "ى", "ے": "ى", "ئ": "ى", "ق": "ٯ"}.get(last, last.translate(DOTLESS))
    return head + last


def align(base, other):
    """Spans [i, j) of base words, each with the words of `other` that stand there."""
    a = [rasm(w) for _, _, w in base]
    b = [rasm(w) for _, _, w in other]
    spans = []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag == "equal" or (tag == "replace" and i2 - i1 == j2 - j1):
            spans += [(i1 + k, i1 + k + 1, j1 + k, j1 + k + 1) for k in range(i2 - i1)]
        elif i1 == i2:  # words only in `other`: hang them on the next base word
            spans.append((i1, min(i1 + 1, len(a)), j1, j2 + 1))
        else:
            spans.append((i1, i2, j1, j2))
    return spans


def shadda_start(words, j):
    return j < len(words) and re.match(f"^.[{VOWELS}]?{SHADDA}", words[j][2]) is not None


def naql_start(words, j):
    """The next word has lost its hamza and passed the vowel back (Warsh)."""
    return j < len(words) and re.match(f"^ا([\u06df\u0670]|[{SHORT}](?![\u06ec\u06ea]))", words[j][2]) is not None


# A question's hamza followed by a second hamza, which some readers soften.
DOUBLE_HAMZA = re.compile(f"^[وف]?{FATHA}?[أء]{FATHA}[أإؤئءآ]")


def without_naql(w):
    """Warsh drops a hamza and moves its vowel to the letter before."""
    w = re.sub(f"(و[{SHORT}])ا$", r"\1", w)
    w = w.replace("أَ\u0653", "ا").replace("أ\u0653", "ا").replace("ءا", "ا")
    w = re.sub(f"[أإء]([{SHORT}])", r"\1ا", w)
    w = re.sub(f"ا([{SHORT}])", r"\1ا", w)
    return re.sub(f"{FATHA}ا", "ا", w).replace("اا", "ا")


def without_weak(w):
    """For a hamza that is half sounded: ignore it and its neighbours."""
    return re.sub(f"[ءاوي][{SHORT}]?", "", w)


def classify(a_words, a_next, b_words, b_next, pair=()):
    """None when identical, else 'sound', 'spelling' or 'word'."""
    a = [full(w) for w in a_words]
    b = [full(w) for w in b_words]
    if "".join(a) == "".join(b):
        return None
    ra = "".join(rasm(w) for w in a_words)
    rb = "".join(rasm(w) for w in b_words)
    # The letters that open some chapters carry no vowels, only lengthening.
    if ra == rb and any("\u0653" in w and not re.search(f"[{VOWELS}]", w) for w in a_words):
        return "sound"
    ca = "".join(core(w) for w in a_words)
    cb = "".join(core(w) for w in b_words)
    final = re.compile(f"[{SHORT}]$")
    if ca != cb and (a_next or b_next):
        # The last vowel was moved or swallowed by the word that follows.
        ca, cb = final.sub("", ca), final.sub("", cb)
    if ca != cb and re.sub(f"ه[{SHORT}]?$", "ه", ca) == re.sub(f"ه[{SHORT}]?$", "ه", cb):
        return "sound"  # the vowel of the pronoun "him", short or silent
    if ca != cb and "warsh" in pair:
        # A word Warsh opens with a bare alef has lost its hamza and vowel.
        bare = [w.startswith("ا") for w in b]
        moved = lambda words: "".join(
            core(without_naql(re.sub(f"^[أإءا][{SHORT}]?", "ا", w) if i < len(bare) and bare[i] else w))
            for i, w in enumerate(words))
        na, nb = moved(a), moved(b)
        if na == nb or ((a_next or b_next) and final.sub("", na) == final.sub("", nb)):
            return "sound"
    softened = any(re.search("[\u06ec\u06ea]", w) for w in a + b)
    inner_hamza = any(re.search("^..*[أإؤئءآ\u0654\u0655]", w) for w in a_words)
    if ca != cb and (softened and inner_hamza or any(DOUBLE_HAMZA.match(w) for w in a_words)):
        if without_weak(ca) == without_weak(cb):
            return "sound"
    if ca != cb:
        return "word"
    return "spelling" if ra != rb else "sound"


def compare(suras=None):
    """One record for every place where any transmission differs from Hafs."""
    data = {n: load(n) for n in TRANSMISSIONS}
    records = []
    for sura in suras or range(1, 115):
        words = {n: [w for w in data[n] if w[0] == sura] for n in data}
        base = words[BASE]
        aligned = {n: align(base, words[n]) for n in words if n != BASE}
        # Merge spans that overlap in any transmission.
        joined = [False] * (len(base) + 1)
        for spans in aligned.values():
            for i1, i2, _, _ in spans:
                for k in range(i1 + 1, i2):
                    joined[k] = True
        i = 0
        while i < len(base):
            j = i + 1
            while j < len(base) and joined[j]:
                j += 1
            readings = {BASE: ([w for _, _, w in base[i:j]], shadda_start(base, j) or naql_start(base, j), i)}
            for n, spans in aligned.items():
                inside = [s for s in spans if s[0] >= i and s[1] <= j]
                lo = min((s[2] for s in inside), default=0)
                hi = max((s[3] for s in inside), default=0)
                nxt = shadda_start(words[n], hi) or naql_start(words[n], hi)
                readings[n] = ([w for _, _, w in words[n][lo:hi]], nxt, lo)
            classes = {n: classify(readings[BASE][0], readings[BASE][1], r[0], r[1], (n,))
                       for n, r in readings.items() if n != BASE}
            # Susi alone drops a last vowel to run two words together.
            if classes.get("susi") == "word" and classes.get("duri") != "word":
                hafs = "".join(core(re.sub(f"[{SHORT}]$", "", full(w))) for w in readings[BASE][0])
                susi = "".join(core(w) for w in readings["susi"][0])
                if susi == hafs:
                    classes["susi"] = "sound"
            found = {c for c in classes.values() if c}
            if found:
                level = next(c for c in ("word", "spelling", "sound") if c in found)
                skeletons = {"".join(rasm(w) for w in r[0]) for r in readings.values()}
                records.append({
                    "sura": sura,
                    "verse": base[i][1],
                    "word_index": 1 + sum(1 for w in base[:i] if w[1] == base[i][1]),
                    "class": level,
                    "rasm_differs": len(skeletons) > 1,
                    "readings": {n: " ".join(r[0]) for n, r in readings.items()},
                    "against_hafs": {n: c for n, c in classes.items() if c},
                })
            i = j
    return records


if __name__ == "__main__":
    import collections
    import sys

    found = compare([int(s) for s in sys.argv[1:]] or None)
    print(len(found), "places differ:", dict(collections.Counter(r["class"] for r in found)))
