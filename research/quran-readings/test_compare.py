"""Checks on the comparison and the database. Fetches the sources on first run.

    python3 -m unittest test_compare
"""
import unittest

from build import Sources
from compare import TRANSMISSIONS, compare, core
from fetch import books, sura_3

HAFS_FAMILY = {"hafs", "shuba"}
NAFI = {"warsh", "qalun"}
ABU_AMR = {"duri", "susi"}
IBN_KATHIR = {"bazzi", "qunbul"}
OTHERS = set(TRANSMISSIONS) - {"hafs"}


class Comparison(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.found = compare([1, 2, 3, 21, 57, 75, 81, 112])

    def readers(self, sura, verse, hafs):
        """Who reads something else in words than Hafs, at the word starting `hafs`."""
        wanted = core(hafs)
        rows = [r for r in self.found if (r["sura"], r["verse"]) == (sura, verse)
                and core(r["readings"]["hafs"].split()[0]) == wanted]
        return {n for r in rows for n, c in r["against_hafs"].items() if c == "word"}

    def test_required_places(self):
        self.assertEqual(self.readers(2, 125, "وَٱتَّخِذُواْ"), NAFI)
        self.assertEqual(self.readers(2, 184, "طَعَامُ"), NAFI)
        self.assertEqual(self.readers(3, 133, "وَسَارِعُوٓاْ"), NAFI)
        self.assertEqual(self.readers(3, 146, "قَٰتَلَ"), NAFI | ABU_AMR | IBN_KATHIR)
        self.assertEqual(self.readers(21, 4, "قَالَ"), OTHERS)
        self.assertEqual(self.readers(57, 24, "هُوَ"), NAFI)

    def test_al_danis_list_for_surah_3(self):
        """Every difference al-Dani lists among these four readers (al-Taysir, surah 3)."""
        light = {"shuba"} | ABU_AMR | IBN_KATHIR
        expected = [
            (13, "يَرَوۡنَهُم", NAFI), (15, "وَرِضۡوَٰنٞ", {"shuba"}), (27, "ٱلۡمَيِّتِ", light),
            (36, "وَضَعَتۡ", {"shuba"}), (37, "وَكَفَّلَهَا", NAFI | ABU_AMR | IBN_KATHIR),
            (37, "زَكَرِيَّا", OTHERS), (48, "وَيُعَلِّمُهُ", ABU_AMR | IBN_KATHIR),
            (49, "أَنِّيٓ", NAFI), (49, "طَيۡرَۢا", NAFI), (57, "فَيُوَفِّيهِمۡ", OTHERS),
            (73, "أَن", IBN_KATHIR), (79, "تُعَلِّمُونَ", NAFI | ABU_AMR | IBN_KATHIR),
            (81, "ءَاتَيۡتُكُم", NAFI), (83, "يَبۡغُونَ", {"shuba"} | NAFI | IBN_KATHIR),
            (83, "يُرۡجَعُونَ", OTHERS), (97, "حِجُّ", OTHERS), (115, "يَفۡعَلُواْ", OTHERS),
            (115, "يُكۡفَرُوهُ", OTHERS), (120, "يَضُرُّكُمۡ", NAFI | ABU_AMR | IBN_KATHIR),
            (125, "مُسَوِّمِينَ", NAFI), (146, "وَكَأَيِّن", IBN_KATHIR), (154, "كُلَّهُۥ", ABU_AMR),
            (156, "تَعۡمَلُونَ", IBN_KATHIR), (157, "مُتُّمۡ", NAFI), (157, "يَجۡمَعُونَ", OTHERS),
            (161, "يَغُلَّ", NAFI), (176, "يَحۡزُنكَ", NAFI), (180, "تَعۡمَلُونَ", ABU_AMR | IBN_KATHIR),
            (187, "لَتُبَيِّنُنَّهُۥ", {"shuba"} | ABU_AMR | IBN_KATHIR),
            (188, "تَحۡسَبَنَّهُم", NAFI | ABU_AMR | IBN_KATHIR),
            (195, "وَقُتِلُواْ", IBN_KATHIR),
        ]
        for verse, word, readers in expected:
            with self.subTest(verse=verse, word=word):
                self.assertLessEqual(readers, self.readers(3, verse, word))

    def test_a_letter_marked_silent_is_not_read(self):
        # Both of Ibn Kathir's narrators swear without "not" at 75:1; Qunbul's
        # text keeps the alef and marks it silent (al-Sabca, al-Nashr).
        self.assertEqual(self.readers(75, 1, "لَآ"), IBN_KATHIR)

    def test_a_letter_typed_beside_the_one_read_is_not_both(self):
        # al-Taysir: Ibn Kathir and Abu Amr read za where the copies have dad.
        za = [r["readings"] for r in self.found if (r["sura"], r["verse"], r["word_index"]) == (81, 24, 5)]
        self.assertEqual(za[0]["duri"], "بِظَنِينٖ")

    def test_drawing_conventions_are_not_differences(self):
        # The same sounds drawn with different marks must never count as words.
        for verse, word in ((2, "لِّلۡمُتَّقِينَ"), (146, "رِبِّيُّونَ"), (147, "ذُنُوبَنَا")):
            sura = 2 if verse == 2 else 3
            with self.subTest(word=word):
                self.assertEqual(self.readers(sura, verse, word), set())


class Quotes(unittest.TestCase):
    def test_an_invented_quote_is_refused(self):
        books()
        sura_3()
        sources = Sources()
        with self.assertRaises(ValueError):
            sources.find("tabari-3.txt", "هذا كلام لم يقله الطبري قط في تفسيره")


if __name__ == "__main__":
    unittest.main()
