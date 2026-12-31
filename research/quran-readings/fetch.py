"""Fetch the source texts at pinned commits into a local cache.

Neither source is committed here: the text repo carries no licence, and the
classical works come from OpenITI (CC BY-NC-SA).
"""
import argparse
import pathlib
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
CACHE = HERE / ".cache"

TEXTS = ("https://github.com/thetruetruth/quran-data-kfgqpc",
         "281dbbe8eed1370daa5a023b6cd81655cbfd6473")

# name: (OpenITI repo, path)
BOOKS = {
    "tabari.txt": ("0325AH", "data/0310Tabari/0310Tabari.JamicBayan/"
                   "0310Tabari.JamicBayan.Shamela0007798-ara1.mARkdownSimple"),
    "sabca.txt": ("0325AH", "data/0324IbnMujahid/0324IbnMujahid.SabcaFiQiraat/"
                  "0324IbnMujahid.SabcaFiQiraat.Shamela0005530-ara1"),
    "hujja.txt": ("0375AH", "data/0370IbnAhmadIbnKhalawayh/0370IbnAhmadIbnKhalawayh.HujjaFiQiraatSabca/"
                  "0370IbnAhmadIbnKhalawayh.HujjaFiQiraatSabca.Shamela0026140-ara1"),
    "taysir.txt": ("0450AH", "data/0444AbuCamrDani/0444AbuCamrDani.TaysirFiQiraatSabc/"
                   "0444AbuCamrDani.TaysirFiQiraatSabc.Shamela0005527-ara1"),
    "baghawi.txt": ("0525AH", "data/0510IbnMascudBaghawi/0510IbnMascudBaghawi.Tafsir/"
                    "0510IbnMascudBaghawi.Tafsir.Shamela0000041-ara1.completed"),
    "nashr.txt": ("0850AH", "data/0833IbnJazari/0833IbnJazari.Nashr/"
                  "0833IbnJazari.Nashr.Shamela0022642-ara1"),
}


def git(*args, cwd=None):
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True).stdout


def texts():
    """The eight King Fahd Complex transmissions."""
    dest = CACHE / "kfgqpc"
    if not (dest / "hafs").is_dir():
        dest.mkdir(parents=True, exist_ok=True)
        git("init", "-q", cwd=dest)
        git("fetch", "-q", "--depth", "1", TEXTS[0], TEXTS[1], cwd=dest)
        git("checkout", "-q", "FETCH_HEAD", cwd=dest)
    return dest


def books():
    """The classical works, downloading only the files named above."""
    out = CACHE / "books"
    out.mkdir(parents=True, exist_ok=True)
    for name, (repo, path) in BOOKS.items():
        if (out / name).exists():
            continue
        clone = CACHE / "openiti" / repo
        if not clone.is_dir():
            git("clone", "-q", "--depth", "1", "--filter=blob:none", "--no-checkout",
                f"https://github.com/OpenITI/{repo}", str(clone))
        (out / name).write_bytes(git("show", f"HEAD:{path}", cwd=clone))
    return out


# The surah 3 part of each work: (first line's start, next surah's heading).
SURA_3 = {
    "tabari.txt": ("### | [003]", "### | [004]"),
    "baghawi.txt": ("### | سورة آل عمران", "### | سورة النساء"),
    "nashr.txt": ("### | سورة آل عمران", "### | سورة"),
    "hujja.txt": ("### | ومن سورة آل عمران", "### | ومن سورة"),
    "sabca.txt": ("### | سورة آل عمران", "### | سورة"),
    "taysir.txt": ("### | سورة آل عمران", "### | سورة"),
}


def sura_3():
    """Cut each work's surah 3 into its own file beside the whole books."""
    for name, (start, stop) in SURA_3.items():
        lines = (books() / name).read_text(encoding="utf-8").splitlines(keepends=True)
        first = next(i for i, line in enumerate(lines) if line.startswith(start))
        last = next(i for i in range(first + 1, len(lines)) if lines[i].startswith(stop))
        (CACHE / name.replace(".txt", "-3.txt")).write_text("".join(lines[first:last]), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--books", action="store_true", help="also fetch the classical works")
    args = parser.parse_args()
    print(texts())
    if args.books:
        sura_3()
        print(books())
