"""Writes grades/phase2/farsh-E.json: al-Nashr's word differences for surahs 17 to 21."""
import json
import re

import compare
from fetch import CACHE
from phase2 import NARRATORS

V = {}
for s, v, w in compare.load("hafs"):
    V.setdefault((s, v), []).append(w)
RAW = (CACHE / "books/nashr.txt").read_text(encoding="utf-8")
# Page and milestone marks become a bar, so no quote can run over one.
FLAT = " ".join(re.sub(r"^# |~~", " ", re.sub(r"# PageV\d+P\d+|\bms\d+\b", " | ", RAW), flags=re.M).split())
KUF, MAD, BAS = "asim hamza kisai khalaf", "nafi abujafar", "abuamr yaqub"
HKK = "hamza kisai khalaf"
items = []


def I(places, readings, quote, note="", span=1):
    """readings: (arabic or None for the Hafs form, readers or 'rest', english)."""
    places = places.split()
    s, v, w = map(int, places[0].split(":"))
    hafs = " ".join(V[s, v][w - 1:w - 1 + span])
    left = [(r, n) for r, pair in NARRATORS.items() for n in pair]
    sets = []
    for _, who, _ in readings:
        got = []
        for name in ([] if who == "rest" else who.split()):
            r, _, n = name.partition("/")
            got += [(r, x) for x in ([n] if n else NARRATORS[r])]
        for g in got:
            left.remove(g)
        sets.append(got)
    out = []
    for (arabic, who, english), got in zip(readings, sets):
        got = left if who == "rest" else got
        assert got, places
        names = []
        for r, pair in NARRATORS.items():
            mine = [n for n in pair if (r, n) in got]
            names += [r] if len(mine) == 2 else [f"{r}/{n}" for n in mine]
        out.append({"arabic": arabic or hafs, "readers": names, "english": english})
    assert sum(a is None for a, _, _ in readings) == 1, places
    home = next(x for x in out if x["arabic"] == hafs)["readers"]
    assert "asim" in home or "asim/hafs" in home, places
    if " ".join(quote.split()) not in FLAT:
        print("QUOTE", places, quote)
    items.append({"places": places, "hafs": hafs, "kind": "word", "readings": out,
                  "quote": quote, "note": note})


# ---- 17
I("17:2:9", [("يَتَّخِذُواْ", "abuamr", "that they not take a guardian besides Me"), (None, "rest", "that you not take a guardian besides Me")],
  "ألا تتخذوا فقرأ أبو عمرو بالغيب، وقرأ الباقون بالخطاب")
I("17:7:12", [("لِيَسُوٓأَ", "ibnamir hamza khalaf asim/shuba", "that he (or it) may disfigure your faces"), ("لِنَسُوٓأَ", "kisai", "that We may disfigure your faces"), (None, "rest", "that they may disfigure your faces")],
  "فقرأ ابن عامر وحمزة وخلف وأبو بكر بالياء ونصب الهمزة على لفظ الواحد، وقرأ الكسائي بالنون ونصب الهمزة على لفظ الجمع للمتكلمين")
I("17:13:7", [("وَيُخۡرَجُ", "abujafar", "and it will be brought out for him as a book"), ("وَيَخۡرُجُ", "yaqub", "and it will come out for him as a book"), (None, "rest", "and We will bring out for him a book")],
  "فقرأ أبو جعفر بالياء وضمها وفتح الراء، وقرأ يعقوب بالباء وفتحها وضم الراء، وقرأ الباقون بالنون وضمها وكسر الراء",
  "The digital text prints Yaqub's letter as ba (بالباء), a slip for ya (بالياء). All ten read kitaban in the accusative.")
I("17:13:12", [("يُلَقَّىٰهُ", "abujafar ibnamir", "which he is made to meet"), (None, "rest", "which he will meet")],
  "يلقاه فقرأ أبو جعفر وابن عامر بضم الياء وفتح اللام وتشديد القاف، وقرأ الباقون بفتح الياء، وإسكان اللام وتخفيف القاف")
I("17:16:6", [("ءَامَرۡنَا", "yaqub", "We made its wealthy ones many"), (None, "rest", "We commanded its wealthy ones")],
  "أمرنا مترفيها فقرأ يعقوب بمد الهمزة، وقرأ الباقون بقصرها")
I("17:23:10", [("يَبۡلُغَٰنِّ", HKK, "if they both reach old age with you, one of them or both"), (None, "rest", "if one of them or both reach old age with you")],
  "فقرأ حمزة والكسائي وخلف (يبلغان) بألف مطولة بعد الغين وكسر النون على التثنية، وقرأ الباقون بغير ألف وفتح النون على التوحيد")
I("17:23:19 21:67:1 46:17:4", [("أُفَّ", "ibnkathir ibnamir yaqub", "Uff! (a cry of disgust), ending -a"), (None, "nafi abujafar asim/hafs", "Uff! (a cry of disgust), ending -in"), ("أُفِّ", "rest", "Uff! (a cry of disgust), ending -i")],
  "ويعقوب بفتح الفاء من غير تنوين في الثلاثة، وقرأ المدنيان وحفص بكسر الفاء مع التنوين، وقرأ الباقون بكسر الفاء من غير تنوين فيهن",
  "Ibn Kathir and Ibn Amir are named with Yaqub just before the page break. The rule covers all three places.")
I("17:31:12", [("خِطَآءٗ", "ibnkathir", "killing them is a great sin"), ("خَطَـٔٗا", "abujafar ibnamir", "killing them is a great wrong"), (None, "rest", "killing them is a great sin")],
  "فقرأ ابن كثير بكسر الخاء وفتح الطاء وألف ممدودة بعدها، وقرأ أبو جعفر، وابن ذكوان بفتح الخاء والطاء من غير ألف، ولا مد",
  "Hisham has two ways. al-Nashr first gives him the form of Ibn Dhakwan (al-Dajuni by most routes); al-Hulwani by all his routes gives him the form of the rest, khit'an.")
I("17:33:17", [("تُسۡرِف", HKK, "so do not go to excess in killing"), (None, "rest", "so let him not go to excess in killing")],
  "فلا يسرف فقرأ حمزة والكسائي، وخلف بالخطاب، وقرأ الباقون بالغيب")
I("17:35:6 26:182:2", [(None, HKK + " asim/hafs", "weigh with the straight balance"), ("بِٱلۡقُسۡطَاسِ", "rest", "weigh with the straight balance")],
  "بالقسطاس هنا والشعراء، فقرأ حمزة والكسائي وخلف وحفص بكسر القاف في الموضعين، وقرأ الباقون بضمها فيهما")
I("17:38:4", [(None, KUF + " ibnamir", "the evil of all that is hateful to your Lord"), ("سَيِّئَةٗ", "rest", "all that is an evil deed, hateful to your Lord")],
  "كان سيئه فقرأ الكوفيون، وابن عامر بضم الهمزة والهاء وإلحاقها الواو في اللفظ على الإضافة والتذكير، وقرأ الباقون بفتح الهمزة، ونصب تاء التأنيث مع التنوين على التوحيد")
I("17:41:6 25:50:4", [("لِيَذۡكُرُواْ", HKK, "that they may remember"), (None, "rest", "that they may take heed")],
  "ليذكروا هنا، والفرقان، فقرأ حمزة والكسائي وخلف بإسكان الذال وضم الكاف مع تخفيفها في الموضعين، وقرأ الباقون بفتح الذال والكاف مع تشديدها فيهما")
I("17:42:7", [(None, "ibnkathir asim/hafs", "gods with Him, as they say"), ("تَقُولُونَ", "rest", "gods with Him, as you say")],
  "كما يقولون فقرأ ابن كثير وحفص بالغيب، وقرأ الباقون بالخطاب")
I("17:43:4", [("تَقُولُونَ", HKK, "exalted is He above what you say"), (None, "rest", "exalted is He above what they say")],
  "عما يقولون فقرأ حمزة والكسائي وخلف وأبو الطيب عن التمار عن رويس بالخطاب، وقرأ الباقون بالغيب",
  "Ruways has two ways: Abu al-Tayyib from al-Tammar gives him 'you say'; his other routes fall under the rest, so he is put with the rest.")
I("17:44:1", [("يُسَبِّحُ", MAD + " ibnkathir ibnamir asim/shuba", "the seven heavens glorify Him (masculine verb)"), (None, "rest", "the seven heavens glorify Him (feminine verb)")],
  "بالياء على التذكير، وقرأ الباقون بالتاء على التأنيث، وتقدم أئذا",
  "The ya readers are named just before a milestone mark: the two Medinans, Ibn Kathir, Ibn Amir, Abu Bakr (Shu'ba), and Abu al-Tayyib from al-Tammar from Ruways. Ruways has two ways; his other routes fall under the rest, so he is put there.")
I("17:64:9", [(None, "asim/hafs", "your cavalry and your men on foot (rajil)"), ("وَرَجۡلِكَ", "rest", "your cavalry and your foot-soldiers (rajl)")],
  "ورجلك، فروى حفص بكسر الجيم، وقرأ الباقون بإسكانها")
FIVE = "فقرأ ابن كثير وأبو عمرو بالنون في الخمسة، وقرأ الباقون بالياء إلا أبا جعفر ورويسا في فيغرقكم فقرأ بالتاء على التأنيث"
for place, form, he, we in [
        ("17:68:3", "نَخۡسِفَ", "that He will make the land swallow you", "that We will make the land swallow you"),
        ("17:68:8", "نُرۡسِلَ", "or He will send a storm of stones on you", "or We will send a storm of stones on you"),
        ("17:69:4", "نُعِيدَكُمۡ", "that He will return you to the sea", "that We will return you to the sea"),
        ("17:69:8", "فَنُرۡسِلَ", "and He will send a gale on you", "and We will send a gale on you")]:
    I(place, [(form, "ibnkathir abuamr", we), (None, "rest", he)], FIVE)
I("17:69:13", [("فَنُغۡرِقَكُم", "ibnkathir abuamr", "and We will drown you"), ("فَتُغۡرِقَكُم", "abujafar yaqub/ruways", "and it (the wind) will drown you"), (None, "rest", "and He will drown you")], FIVE,
  "One isolated route gives Ibn Wardan a doubled ra (fa-tugharriqakum).")
I("17:76:11", [("خَلۡفَكَ", MAD + " ibnkathir abuamr asim/shuba", "they would not remain after you except a little"), (None, "rest", "they would not remain after you except a little")],
  "خلافك فقرأ المدنيان، وابن كثير وأبو عمرو وأبو بكر (خلفك) بفتح الخاء، وإسكان اللام من غير ألف",
  "One isolated route lets Rawh read either way.")
I("17:83:6 41:51:6", [("وَنَآءَ", "abujafar ibnamir/ibndhakwan", "and he rises heavily with his side (or: turns away)"), (None, "rest", "and he turns away on his side")],
  "ونأى بجانبه هنا، وفي فصلت فقرأ أبو جعفر وابن ذكوان بألف قبل الهمزة مثل: وناع في الموضعين، وقرأهما الباقون بألف بعد الهمزة")
I("17:90:6", [(None, KUF + " yaqub", "until you make a spring burst out for us"), ("تُفَجِّرَ", "rest", "until you make a spring gush out for us")],
  "حتى تفجر لنا فقرأ الكوفيون ويعقوب بفتح التاء، وإسكان الفاء وضم الجيم وتخفيفها، وقرأ الباقون بضم التاء وفتح الفاء وكسر الجيم وتشديدها")
KISAF = "كسفا هنا والشعراء والروم وسبأ فقرأ المدنيان، وابن عامر وعاصم بفتح السين هنا خاصة، وكذلك روى حفص في الشعراء وسبأ، وقرأ الباقون بإسكان السين في الثلاثة السور"
I("17:92:7", [(None, MAD + " ibnamir asim", "make the sky fall on us in pieces"), ("كِسۡفًا", "rest", "make the sky fall on us as a piece (or in pieces)")], KISAF)
I("26:187:3", [(None, "asim/hafs", "make pieces of the sky fall on us"), ("كِسۡفٗا", "rest", "make a piece (or pieces) of the sky fall on us")], KISAF, "From the rule stated at 17:92.")
I("34:9:20", [(None, "asim/hafs", "or make pieces of the sky fall on them"), ("كِسۡفٗا", "rest", "or make a piece (or pieces) of the sky fall on them")], KISAF, "From the rule stated at 17:92.")
I("30:48:13", [("كِسۡفٗا", "abujafar ibnamir/ibndhakwan", "and He makes it (the cloud) a mass (or pieces)"), (None, "rest", "and He breaks it (the cloud) into pieces")],
  "وأما حرف الروم فقرأه أبو جعفر وابن ذكوان بإسكان السين، واختلف فيه عن هشام، فروى الداجوني عن أصحابه عنه فتح السين",
  "From the rule stated at 17:92. Hisham has two ways, both accepted: al-Nashr first gives kisafan (al-Dajuni); Ibn Mujahid by all his routes gives kisfan.")
I("17:93:19", [("قَالَ", "ibnkathir ibnamir", "He said, 'Glory to my Lord!'"), (None, "rest", "Say, 'Glory to my Lord!'")],
  "قل سبحان فقرأ ابن كثير وابن عامر (قال) بالألف على الخبر، وكذا هو في مصاحف أهل مكة والشام، وقرأ الباقون قل بغير ألف على الأمر",
  "al-Nashr says the codices of Mecca and Syria write it with the alif.")
I("17:102:3", [("عَلِمۡتُ", "kisai", "I have surely known that none but the Lord sent these down"), (None, "rest", "you have surely known that none but the Lord sent these down")],
  "لقد علمت فقرأ الكسائي بضم التاء، وقرأ الباقون بفتحها")
# ---- 18
I("18:2:6", [("لَّدۡنِهِۦ", "asim/shuba", "a severe punishment from Him"), (None, "rest", "a severe punishment from Him")],
  "من لدنه، فروى أبو بكر بإسكان الدال وإشمامها الضم وكسر النون والهاء ووصلها بياء اللفظ",
  "Shu'ba rounds the lips toward u on the vowelless dal. The meaning is the same.")
I("18:16:19", [("مَرۡفِقٗا", MAD + " ibnamir", "He will provide ease for you in your affair"), (None, "rest", "He will provide ease for you in your affair")],
  "مرفقا فقرأ المدنيان، وابن عامر بفتح الميم وكسر الفاء، وقرأ الباقون بكسر الميم وفتح الفاء")
I("18:17:5", [("تَّزۡوَرُّ", "ibnamir yaqub", "the sun swerving from their cave"), (None, KUF, "the sun turning aside from their cave"), ("تَّزَّٰوَرُ", "rest", "the sun turning aside from their cave")],
  "وقرأ الكوفيون بفتح الزاي وتخفيفها وألف بعدها وتخفيف الراء، وقرأ الباقون كذلك إلا أنهم شددوا الزاي",
  "Just before, al-Nashr gives Ibn Amir and Yaqub tazwarru, like tahmarru.")
I("18:18:20", [("وَلَمُلِّئۡتَ", MAD + " ibnkathir", "you would have been filled full with terror of them"), (None, "rest", "you would have been filled with terror of them")],
  "ولملئت فقرأ المدنيان، وابن كثير بتشديد اللام الثانية، وقرأ الباقون بتخفيفها")
I("18:19:23", [("بِوَرۡقِكُمۡ", "abuamr hamza khalaf asim/shuba yaqub/rawh", "send one of you with this silver coin of yours"), (None, "rest", "send one of you with this silver coin of yours")],
  "بورقكم فقرأ أبو عمرو وحمزة وخلف وأبو بكر وروح بإسكان الراء، وقرأ الباقون بكسرها")
I("18:25:5", [("مِاْئَةِ", HKK, "they stayed three hundred years"), (None, "rest", "they stayed three hundred, in years")],
  "ثلاث مائة سنين فقرأ حمزة والكسائي وخلف بغير تنوين على الإضافة; وقرأ الباقون بالتنوين")
I("18:26:20", [("تُشۡرِكۡ", "ibnamir", "and do not make anyone share in His judgment"), (None, "rest", "and He makes no one share in His judgment")],
  "ولا يشرك فقرأ ابن عامر بالخطاب وجزم الكاف على النهي، وقرأ الباقون بالغيب ورفع الكاف على الخبر")
THMR = "فقرأ أبو جعفر وعاصم وروح بفتح الثاء والميم، وافقهم رويس في الأول، وقرأ أبو عمرو بضم الثاء، وإسكان الميم فيهما، وقرأ الباقون بضم الثاء والميم في الموضعين"
I("18:34:3", [(None, "abujafar asim yaqub", "and he had fruit"), ("ثُمۡرٞ", "abuamr", "and he had fruits (or wealth)"), ("ثُمُرٞ", "rest", "and he had fruits (or wealth)")], THMR)
I("18:42:2", [(None, "abujafar asim yaqub/rawh", "and his fruit was encompassed by ruin"), ("بِثُمۡرِهِۦ", "abuamr", "and his fruits (or wealth) were encompassed by ruin"), ("بِثُمُرِهِۦ", "rest", "and his fruits (or wealth) were encompassed by ruin")], THMR,
  "Ruways reads thamar in 18:34 only; here he is with the rest.")
I("18:36:11", [("مِّنۡهُمَا", MAD + " ibnkathir ibnamir", "I shall find better than both of them (the two gardens)"), (None, "rest", "I shall find better than it (the garden)")],
  "وابن كثير وابن عامر (منهما) بميم بعد الهاء على التثنية، وكذلك هي في مصاحفهم، وقرأ الباقون بحذف الميم على الإفراد، وكذلك هي في مصاحفهم",
  "The two Medinans open the sentence just after the page mark. al-Nashr says each group's codices write it as they read it.")
I("18:38:1", [("لَّٰكِنَّا", "abujafar ibnamir yaqub/ruways", "but as for me, He is God, my Lord"), (None, "rest", "but as for me, He is God, my Lord")],
  "لكنا هو الله فقرأ أبو جعفر وابن عامر ورويس لكنا بإثبات الألف بعد النون وصلا، وقرأ الباقون بغير ألف",
  "The difference is only the final long a when reading on; all ten sound it when they stop. The Hafs spelling keeps the alif and marks it silent.")
I("18:43:2", [("يَكُن", HKK, "and he had no company to help him (masculine verb)"), (None, "rest", "and he had no company to help him (feminine verb)")],
  "ولم تكن له فقرأ حمزة والكسائي وخلف بالياء على التذكير، وقرأ الباقون بالتاء على التأنيث")
I("18:44:4", [("ٱلۡحَقُّ", "abuamr kisai", "there the true protection belongs to God"), (None, "rest", "there protection belongs to God, the True")],
  "لله الحق فقرأ أبو عمرو والكسائي برفع القاف، وقرأ الباقون بخفضها")
I("18:47:2", [("تُسَيَّرُ ٱلۡجِبَالُ", "ibnkathir abuamr ibnamir", "the day the mountains are set moving"), (None, "rest", "the day We set the mountains moving")],
  "نسير الجبال فقرأ ابن كثير وأبو عمرو، وابن عامر بالتاء وضمها وفتح الياء ورفع \" الجبال \"، وقرأ الباقون بالنون وضمها وكسر الياء، ونصب الجبال", span=2)
I("18:51:2", [("أَشۡهَدۡنَٰهُمۡ", "abujafar", "We did not make them witness the creation of the heavens"), (None, "rest", "I did not make them witness the creation of the heavens")],
  "ما أشهدتهم خلق فقرأ أبو جعفر (أشهدناهم) بالنون والألف على الجمع للعظمة، وقرأ الباقون بالتاء مضمومة من غير ألف على ضمير المتكلم")
I("18:51:10", [("كُنتَ", "abujafar", "and you were not one to take misleaders as helpers"), (None, "rest", "and I was not one to take misleaders as helpers")],
  "وما كنت متخذ المضلين فقرأ أبو جعفر بفتح التاء",
  "One isolated route gives Ibn Jammaz the u of the rest.")
I("18:52:2", [("نَقُولُ", "hamza", "the day We say, 'Call My partners'"), (None, "rest", "the day He says, 'Call My partners'")],
  "ويوم يقول فقرأ حمزة بالنون، وقرأ الباقون بالياء")
I("18:55:19", [(None, "abujafar " + KUF, "or the punishment comes to them in kinds (or face to face)"), ("قِبَلٗا", "rest", "or the punishment comes to them face to face")],
  "العذاب قبلا فقرأ أبو جعفر، والكوفيون بضم القاف والباء، وقرأ الباقون بكسر القاف وفتح الباء")
MHLK = "لمهلكهم هنا، وفي النمل مهلك أهله، فروى أبو بكر بفتح الميم واللام التي بعد الهاء فيهما، وروى حفص بفتح الميم وكسر اللام في الموضعين، وقرأ الباقون بضم الميم وفتح اللام"
I("18:59:7", [("لِمَهۡلَكِهِم", "asim/shuba", "We set a time for their perishing"), (None, "asim/hafs", "We set a time for their perishing"), ("لِمُهۡلَكِهِم", "rest", "We set a time for their being destroyed")], MHLK)
I("27:49:11", [("مَهۡلَكَ", "asim/shuba", "we did not witness the perishing of his family"), (None, "asim/hafs", "we did not witness the perishing of his family"), ("مُهۡلَكَ", "rest", "we did not witness the destroying of his family")], MHLK, "From the rule stated at 18:59.")
I("18:66:11", [("رَشَدٗا", BAS, "that you teach me right guidance from what you were taught"), (None, "rest", "that you teach me right guidance from what you were taught")],
  "مما علمت رشدا فقرأ البصريان بفتح الراء والشين، وقرأ الباقون بضم الراء، وإسكان الشين",
  "al-Nashr says all ten read rashadan at 18:10 and 18:24.")
I("18:70:5", [("تَسۡـَٔلَنِّي", MAD + " ibnamir", "do not ask me at all about anything"), (None, "rest", "do not ask me about anything")],
  "فلا تسألني فقرأ المدنيان، وابن عامر بفتح اللام وتشديد النون، وقرأ الباقون بإسكان اللام وتخفيف النون",
  "Ibn Dhakwan has two ways with the final ya, kept or dropped; al-Nashr calls keeping it the well-known one.")
I("18:71:10", [("لِيَغۡرَقَ أَهۡلُهَا", HKK, "did you hole it so that its people would drown?"), (None, "rest", "did you hole it to drown its people?")],
  "لتغرق أهلها فقرأ حمزة والكسائي وخلف بالياء وفتحها وفتح الراء و \" أهلها \" بالرفع، وقرأ الباقون بالتاء وضمها وكسر الراء، ونصب أهلها", span=2)
I("18:74:10", [(None, KUF + " ibnamir yaqub/rawh", "have you killed a pure soul?"), ("زَٰكِيَةَۢ", "rest", "have you killed a pure (sinless) soul?")],
  "زكية فقرأ الكوفيون، وابن عامر وروح بغير ألف بعد الزاي وتشديد الياء، وقرأ الباقون بالألف وتخفيف الياء")
I("18:76:12", [("لَّدُنِي", MAD, "you have had an excuse from me"), ("لَّدۡنِي", "asim/shuba", "you have had an excuse from me"), (None, "rest", "you have had an excuse from me")],
  "من لدني فقرأ المدنيان بضم الدال وتخفيف النون، وروى أبو بكر بتخفيف النون، واختلف عنه في ضمة الدال، فأكثر أهل الأداء على إشمامها الضم بعد إسكانها",
  "Shu'ba has two ways: a vowelless dal with the lips rounded (most transmitters), or a snatched u. The meaning is the same.")
I("18:77:22", [("لَتَخِذۡتَ", BAS + " ibnkathir", "you could have taken a wage for it"), (None, "rest", "you could have taken a wage for it")],
  "لاتخذت فقرأ البصريان، وابن كثير (لتخذت) بتخفيف التاء وكسر الخاء من غير ألف وصل، وقرأ الباقون بتشديد التاء وفتح الخاء وألف وصل")
BDL = "هنا، وفي التحريم أن يبدله، وفي \" ن \" أن يبدلنا فقرأ المدنيان، وأبو عمرو بتشديد الدال في الثلاثة"
I("18:81:3", [("يُبَدِّلَهُمَا", MAD + " abuamr", "that their Lord give them a better in exchange"), (None, "rest", "that their Lord give them a better in exchange")], BDL)
I("66:5:6", [("يُبَدِّلَهُۥٓ", MAD + " abuamr", "that his Lord give him better wives in exchange"), (None, "rest", "that his Lord give him better wives in exchange")], BDL, "From the rule stated at 18:81.")
I("68:32:4", [("يُبَدِّلَنَا", MAD + " abuamr", "that our Lord give us a better in exchange"), (None, "rest", "that our Lord give us a better in exchange")], BDL, "From the rule stated at 18:81.")
ATB = "فقرأ ابن عامر، والكوفيون بقطع الهمزة، وإسكان التاء فيهن، وقرأ الباقون بوصل الهمزة وتشديد التاء في الثلاثة"
I("18:85:1", [(None, KUF + " ibnamir", "so he followed (caught up with) a way"), ("فَٱتَّبَعَ", "rest", "so he followed a way")], ATB, "One isolated route gives Ibn Dhakwan the form of the rest.")
I("18:89:2 18:92:2", [(None, KUF + " ibnamir", "then he followed (caught up with) a way"), ("ٱتَّبَعَ", "rest", "then he followed a way")], ATB, "One isolated route gives Ibn Dhakwan the form of the rest.")
I("18:86:10", [(None, "nafi ibnkathir asim/hafs " + BAS, "he found it setting in a spring of black mud"), ("حَامِيَةٖ", "rest", "he found it setting in a hot spring")],
  "عين حمئة فقرأ نافع وابن كثير، والبصريان وحفص بغير ألف بعد الحاء، وهمز الياء، وقرأ الباقون بالألف وفتح الياء من غير همز")
I("18:88:7", [(None, "yaqub asim/hafs " + HKK, "he will have the best (Paradise) as a reward"), ("جَزَآءُ", "rest", "he will have the reward of the best")],
  "جزاء الحسنى فقرأ يعقوب وحمزة والكسائي وخلف وحفص بالنصب والتنوين وكسره للساكنين، وقرأ الباقون بالرفع من غير تنوين")
I("18:93:5", [(None, "ibnkathir abuamr asim/hafs", "between the two barriers"), ("ٱلسُّدَّيۡنِ", "rest", "between the two barriers")],
  "بين السدين فقرأ ابن كثير وأبو عمرو وحفص بفتح السين، وقرأ الباقون بضمها")
I("18:93:12", [("يُفۡقِهُونَ", HKK, "who could hardly make any speech understood"), (None, "rest", "who could hardly understand any speech")],
  "يفقهون فقرأ حمزة والكسائي وخلف بضم الياء وكسر القاف، وقرأ الباقون بفتح الياء والقاف")
KHRJ = "خرجا هنا والحرف الأول من المؤمنون فقرأ حمزة والكسائي وخلف بفتح الراء وألف بعدها في الموضعين، وقرأ الباقون بإسكان الراء من غير ألف فيهما"
I("18:94:13", [("خَرَاجًا", HKK, "shall we pay you a tribute?"), (None, "rest", "shall we pay you a fee?")], KHRJ)
I("23:72:3", [("خَرَاجٗا", HKK, "or do you ask them for a tribute?"), (None, "rest", "or do you ask them for a fee?")], KHRJ, "From the rule stated at 18:94.")
I("23:72:4", [("فَخَرۡجُ", "ibnamir", "the payment of your Lord is better"), (None, "rest", "the bounty of your Lord is better")],
  "ثاني المؤمنين بإسكان الراء، وقرأ الباقون بالألف",
  "al-Nashr treats this word with 18:94; Ibn Amir is named just before a milestone mark: وقرأ ابن عامر فخرج ربك.")
SDD = "سدا هنا، وفي الموضعين من يس فقرأ حمزة والكسائي وخلف وحفص بفتح السين في الثلاثة، وافقهم ابن كثير وأبو عمرو هنا، وقرأ الباقون بضم السين في الثلاثة"
I("18:94:19", [(None, HKK + " asim/hafs ibnkathir abuamr", "that you set a barrier between us and them"), ("سُدّٗا", "rest", "that you set a barrier between us and them")], SDD)
I("36:9:5 36:9:8", [(None, HKK + " asim/hafs", "We set a barrier before them and a barrier behind them"), ("سُدّٗا", "rest", "We set a barrier before them and a barrier behind them")], SDD, "From the rule stated at 18:94.")
I("18:96:1", [("ٱئۡتُونِي", "asim/shuba", "bring me lumps of iron"), (None, "rest", "give me lumps of iron")],
  "كلاهما عن أبي بكر بكسر التنوين في الأول، وهمزة ساكنة بعده، وبعد اللام في الثاني من المجيء",
  "Shu'ba has two ways: al-Nashr first gives 'bring me' (al-Ulaymi, and Ibn Hamdun from Yahya) and calls that account the right one; al-Sarifini from Yahya gives 'give me' in both places.")
I("18:96:16", [("ٱئۡتُونِيٓ", "asim/shuba hamza", "he said, 'Come to me, that I may pour molten copper on it'"), (None, "rest", "he said, 'Give me molten copper to pour on it'")],
  "وافقهما حمزة في الثاني، وبذلك قرأ الداني أعني في رواية أبي بكر على فارس بن أحمد",
  "Shu'ba has two ways here as in the word at the start of the verse; al-Nashr leads with this one.")
I("18:96:8", [("ٱلصُّدُفَيۡنِ", "ibnkathir ibnamir " + BAS, "between the two mountain-sides"), ("ٱلصُّدۡفَيۡنِ", "asim/shuba", "between the two mountain-sides"), (None, "rest", "between the two mountain-sides")],
  "الصدفين فقرأ ابن كثير، والبصريان، وابن عامر بضم الصاد والدال، وروى أبو بكر بضم الصاد، وإسكان الدال، وقرأ الباقون بفتحهما")
I("18:109:12", [("يَنفَدَ", HKK, "before my Lord's words run out (masculine verb)"), (None, "rest", "before my Lord's words run out (feminine verb)")],
  "أن تنفد فقرأ حمزة، والكسائي، وخلف بالياء على التذكير، وقرأ الباقون بالتاء على التأنيث")
# ---- 19
YR = "يرثني ويرث فقرأ أبو عمرو والكسائي بجزمهما، وقرأ الباقون برفعهما"
I("19:6:1", [("يَرِثۡنِي", "abuamr kisai", "give me an heir; then he will inherit from me"), (None, "rest", "give me an heir who will inherit from me")], YR)
I("19:6:2", [("وَيَرِثۡ", "abuamr kisai", "and he will inherit from the family of Jacob"), (None, "rest", "and who will inherit from the family of Jacob")], YR)
KSR = "عتيا، وجثيا، وصليا، وبكيا فقرأ حمزة والكسائي بكسر، أوائل الأربعة، وافقهما حفص إلا في وبكيا، وقرأ الباقون بضم أوائلهن"
I("19:8:14 19:69:10", [(None, "hamza kisai asim/hafs", "to the extreme (of old age, 19:8; of rebellion, 19:69)"), ("عُتِيّٗا", "rest", "to the extreme (of old age, 19:8; of rebellion, 19:69)")], KSR)
I("19:68:8 19:72:8", [(None, "hamza kisai asim/hafs", "on their knees"), ("جُثِيّٗا", "rest", "on their knees")], KSR)
I("19:70:8", [(None, "hamza kisai asim/hafs", "most worthy to burn in it"), ("صُلِيّٗا", "rest", "most worthy to burn in it")], KSR)
I("19:58:29", [("وَبِكِيّٗا", "hamza kisai", "they fell down prostrate and weeping"), (None, "rest", "they fell down prostrate and weeping")], KSR)
I("19:9:9", [("خَلَقۡنَٰكَ", "hamza kisai", "We created you before, when you were nothing"), (None, "rest", "I created you before, when you were nothing")],
  "وقد خلقتك فقرأ حمزة والكسائي، (خلقناك) بالنون والألف على لفظ الجمع، وقرأ الباقون بالتاء مضمومة من غير ألف على لفظ التوحيد")
I("19:19:6", [("لِيَهَبَ", "abuamr yaqub nafi", "that He may give you a pure boy"), (None, "rest", "that I may give you a pure boy")],
  "لأهب لك فقرأ أبو عمرو ويعقوب وورش، بالياء بعد اللام، واختلف عن قالون",
  "Qalun has two ways: al-Nashr first gives him the ya; other routes, and the printed Qalun text, give him the hamza of the rest. The printed Warsh text spells the word with an alif, so the comparison counts it as sound only; al-Nashr says plainly that Warsh reads ya.")
I("19:23:12", [(None, "hamza asim/hafs", "and were a thing forgotten"), ("نِسۡيٗا", "rest", "and were a thing forgotten")],
  "وكنت نسيا فقرأ حمزة وحفص بفتح النون وقرأ الباقون بكسرها")
I("19:24:2", [(None, MAD + " " + HKK + " asim/hafs yaqub/rawh", "he (or a voice) called to her from beneath her"), ("مَن تَحۡتَهَآ", "rest", "the one beneath her called to her")],
  "من تحتها فقرأ المدنيان، وحمزة والكسائي وخلف وحفص وروح بكسر الميم وخفض التاء، وقرأ الباقون بفتح الميم، ونصب التاء", span=2)
I("19:25:5", [("تَسَٰقَطۡ", "hamza", "it will fall on you as fresh dates (the palm)"), (None, "asim/hafs", "it will drop fresh dates on you (the palm)"), ("يَسَّٰقَطۡ", "yaqub", "it will fall on you as fresh dates (the trunk)"), ("تَسَّٰقَطۡ", "rest", "it will fall on you as fresh dates (the palm)")],
  "تساقط فقرأ حمزة بفتح التاء والقاف وتخفيف السين، ورواه حفص بضم التاء وكسر القاف وتخفيف السين أيضا، وقرأ يعقوب بالياء على التذكير وفتحها وتشديد السين وفتح القاف",
  "Shu'ba has two ways: al-Ulaymi (named first) and one route from Yahya give Yaqub's ya; the rest of Yahya's students give ta, as the printed Shu'ba text has. He is put with the ta because al-Nashr gives it to the main body of Yahya's students.")
I("19:34:5", [(None, "ibnamir asim yaqub", "that is Jesus son of Mary: I state the word of truth"), ("قَوۡلُ", "rest", "that is Jesus son of Mary, the word of truth")],
  "قول الحق فقرأ ابن عامر وعاصم ويعقوب بنصب اللام، وقرأ الباقون برفعها")
I("19:36:1", [(None, KUF + " ibnamir yaqub/rawh", "and indeed God is my Lord and your Lord"), ("وَأَنَّ", "rest", "and because (or that) God is my Lord and your Lord")],
  "ربي فقرأ الكوفيون، وابن عامر وروح بكسر الهمزة، وقرأ الباقون بفتحها")
I("19:63:4", [("نُوَرِّثُ", "yaqub/ruways", "which We give as inheritance to Our servants"), (None, "rest", "which We give as inheritance to Our servants")],
  "نورث فروى رويس بفتح الواو وتشديد الراء، وقرأ الباقون بالإسكان والتخفيف")
I("19:67:2", [(None, "nafi ibnamir asim", "does man not remember"), ("يَذَّكَّرُ", "rest", "does man not take heed")],
  "أولا يذكر الإنسان فقرأ نافع وابن عامر وعاصم بتخفيف الذال والكاف مع ضم الكاف، وقرأ الباقون بتشديدهما وفتح الكاف")
I("19:73:14", [("مُّقَامٗا", "ibnkathir", "which of the two parties has the better dwelling"), (None, "rest", "which of the two parties has the better standing-place")],
  "في خير مقاما فقرأ ابن كثير بضم", "The sentence goes on after the page break: الميم، وقرأ الباقون بفتحها.")
WLD = "فقرأ حمزة والكسائي بضم الواو، وإسكان اللام في الخمسة، وقرأ الباقون بفتح الواو واللام فيهن"
I("19:77:8", [("وَوُلۡدًا", "hamza kisai", "I will surely be given wealth and children"), (None, "rest", "I will surely be given wealth and children")], WLD)
I("19:88:4 19:91:4 19:92:6", [("وُلۡدٗا", "hamza kisai", "that the Merciful has taken a child (or children)"), (None, "rest", "that the Merciful has taken a child")], WLD)
I("43:81:5", [("وُلۡدٞ", "hamza kisai", "if the Merciful had a child (or children)"), (None, "rest", "if the Merciful had a child")], WLD, "From the rule stated at surah 19.")
I("19:90:1 42:5:1", [("يَكَادُ", "nafi kisai", "the heavens almost (masculine verb)"), (None, "rest", "the heavens almost (feminine verb)")],
  "تكاد السماوات هنا، وفي عسق فقرأ نافع والكسائي بالياء على التذكير فيهما، وقرأهما الباقون بالتاء على التأنيث")
I("19:90:3", [(None, MAD + " ibnkathir kisai asim/hafs", "the heavens are almost torn to pieces at it"), ("يَنفَطِرۡنَ", "rest", "the heavens almost split at it")],
  "يتفطرن هنا، وفي عسق فقرأ المدنيان، وابن كثير والكسائي وحفص هنا بالتاء وفتح الطاء مشددة")
I("42:5:3", [("يَنفَطِرۡنَ", "abuamr yaqub asim/shuba", "the heavens almost split from above them"), (None, "rest", "the heavens are almost torn to pieces from above them")],
  "وكذلك قرأ الجميع في عسق سوى أبي عمرو ويعقوب وأبي بكر، فقرءوا بالنون وكسر الطاء مخففة", "From the rule stated at 19:90.")
# ---- 20
I("20:12:1", [("أَنِّيٓ", "ibnkathir abuamr abujafar", "he was called: that I am your Lord"), (None, "rest", "he was called: 'Indeed, I am your Lord'")],
  "إني أنا ربك فقرأ ابن كثير وأبو عمرو وأبو جعفر بفتح الهمزة، وقرأ الباقون بكسرها")
I("20:12:9 79:16:6", [(None, KUF + " ibnamir", "the holy valley, Tuwa"), ("طُوَىٰ", "rest", "the holy valley, Tuwa")],
  "طوى هنا والنازعات، فقرأ ابن عامر، والكوفيون بالتنوين فيهما، وقرأ الباقون بغير تنوين في الموضعين")
I("20:13:1", [("وَأَنَّا ٱخۡتَرۡنَٰكَ", "hamza", "and We have chosen you"), (None, "rest", "and I have chosen you")],
  "وأنا اخترتك فقرأ حمزة \" وأنا \" بتشديد النون \" اخترناك \" بالنون مفتوحة وألف بعدها على لفظ الجمع", span=2)
ASHD = "أخي اشدد، وفي وأشركه فقرأ ابن عامر بقطع همزة \" اشدد \" وفتحها وضم همزة \" أشركه \" مع القطع، واختلف عن عيسى بن وردان"
WRD = "Ibn Wardan has two ways: al-Nahrawani and al-Hudhali give him Ibn Amir's form; al-Nashr gives the form of the rest to all his other transmitters, so he is put there."
I("20:31:1", [("أَشۡدُدۡ", "ibnamir", "I will strengthen my back with him"), (None, "rest", "strengthen my back with him (a prayer)")], ASHD, WRD)
I("20:32:1", [("وَأُشۡرِكۡهُ", "ibnamir", "and I will make him share in my task"), (None, "rest", "and make him share in my task (a prayer)")], ASHD, WRD)
I("20:39:20", [("وَلۡتُصۡنَعۡ", "abujafar", "and be brought up under My eye (a command)"), (None, "rest", "and that you might be brought up under My eye")],
  "ولتصنع على فقرأ أبو جعفر بإسكان اللام وجزم العين فيجب له إدغامها، وقرأ الباقون بكسر اللام والنصب")
I("20:53:5 43:10:5", [(None, KUF, "who made the earth a cradle for you"), ("مِهَٰدٗا", "rest", "who made the earth a bed for you")],
  "الأرض مهادا هنا، وفي الزخرف فقرأ الكوفيون بفتح الميم، وإسكان الهاء من غير ألف في الموضعين",
  "al-Nashr says all ten read mihadan at 78:6. One isolated route, which he calls a mistake, gives Rawh the Kufan form.")
I("20:58:9", [("نُخۡلِفۡهُ", "abujafar", "set a time: let us not break it"), (None, "rest", "set a time that we will not break")],
  "فقرأ أبو جعفر بإسكان الفاء جزما فتمتنع الصلة له لذلك، وقرأ الباقون بالرفع والصلة")
I("20:58:14", [(None, "ibnamir yaqub asim hamza khalaf", "a place midway (or level)"), ("سِوٗى", "rest", "a place midway (or level)")],
  "سوى فقرأ ابن عامر ويعقوب وعاصم وحمزة وخلف بضم السين، وقرأ الباقون بكسرها")
I("20:61:10", [(None, HKK + " asim/hafs yaqub/ruways", "lest He destroy you with a punishment"), ("فَيَسۡحَتَكُم", "rest", "lest He destroy you with a punishment")],
  "فيسحتكم فقرأ حمزة والكسائي وخلف وحفص ورويس بضم الياء")
I("20:63:2", [(None, "ibnkathir asim/hafs", "they said: these two are only sorcerers"), ("إِنَّ", "rest", "they said: indeed these two are sorcerers")],
  "وحفص بتخفيف النون، وقرأ الباقون بتشديدها", "Ibn Kathir is named just before the page break: قالوا إن فقرأ ابن كثير.")
I("20:63:3", [("هَٰذَيۡنِ", "abuamr", "indeed these two are sorcerers (accusative)"), ("هَٰذَٰنِّ", "ibnkathir", "these two are only sorcerers"), (None, "rest", "these two are sorcerers (nominative form)")],
  "هذان فقرأ أبو عمرو هذين بالياء، وقرأ الباقون بالألف، وابن كثير على أصله في تشديد النون")
I("20:64:1", [("فَٱجۡمَعُواْ", "abuamr", "so gather your plan together"), (None, "rest", "so settle your plan")],
  "فأجمعوا كيدكم فقرأ أبو عمر بوصل الهمزة وفتح الميم، وقرأ الباقون بالقطع وكسر الميم",
  "The digital text prints 'Abu Umar', a slip for Abu Amr; the printed texts of both his narrators have this form.")
I("20:66:7", [("تُخَيَّلُ", "ibnamir/ibndhakwan yaqub/rawh", "they (the ropes) were made to seem to him to move (feminine verb)"), (None, "rest", "it was made to seem to him that they moved (masculine verb)")],
  "يخيل إليه، فروى ابن ذكوان وروح بالتاء على التأنيث، وقرأ الباقون بالياء على التذكير")
I("20:69:5", [("تَلَقَّفُ", "ibnamir/ibndhakwan", "throw what is in your right hand; it swallows what they made"), (None, "asim/hafs", "throw what is in your right hand, and it will swallow what they made"), ("تَلَقَّفۡ", "rest", "throw what is in your right hand, and it will swallow what they made")],
  "تلقف، فروى ابن ذكوان رفع الفاء، وروى حفص إسكان اللام مع تخفيف القاف كما تقدم في الأعراف، وقرأ الباقون بالجزم والتشديد",
  "Hafs's light form is a rule from surah 7, so that range's list may hold this place too; Ibn Dhakwan's u is stated only here. Al-Bazzi doubles the ta when reading on, a matter of sound.")
I("20:69:11", [("سِحۡرٖ", HKK, "what they made is a trick of sorcery"), (None, "rest", "what they made is a sorcerer's trick")],
  "كيد ساحر فقرأ حمزة والكسائي وخلف، (سحر) بكسر السين، وإسكان الحاء من غير ألف، وقرأ الباقون بالألف وفتح السين وكسر الحاء")
I("20:77:15", [("تَخَفۡ", "hamza", "do not fear being overtaken"), (None, "rest", "you will not fear being overtaken")],
  "لا تخاف دركا فقرأ حمزة (تخف) بالجزم، وقرأ الباقون بالرفع")
NJ = "أنجيناكم وواعدنا ورزقناكم فقرأ حمزة والكسائي وخلف، (أنجيتكم) و (واعدتكم) و (رزقتكم) بالتاء مضمومة على لفظ الواحد من غير ألف في الثلاثة"
I("20:80:4", [("أَنجَيۡتُكُم", HKK, "I saved you from your enemy"), (None, "rest", "We saved you from your enemy")], NJ)
I("20:80:7", [("وَوَٰعَدتُّكُمۡ", HKK, "and I made an appointment with you"), ("وَوَعَدۡنَٰكُمۡ", "abujafar " + BAS, "and We promised you"), (None, "rest", "and We made an appointment with you")], NJ,
  "The form without the alif (Abu Ja'far and the two Basrans) is a rule from surah 2, recalled here: وتقدم حذف الألف بعد الواو من وواعدناكم لأبي جعفر، والبصريين في البقرة.")
I("20:81:5", [("رَزَقۡتُكُمۡ", HKK, "eat of the good things I have provided you"), (None, "rest", "eat of the good things We have provided you")], NJ)
HLL = "فيحل عليكم، ومن يحلل فقرأ الكسائي بضم الحاء من (فيحل) واللام من (يحلل) ، وقرأ الباقون بكسر الحاء واللام منهما"
I("20:81:9", [("فَيَحُلَّ", "kisai", "lest My anger descend on you"), (None, "rest", "lest My anger become due on you")], HLL, "al-Nashr says all ten read yahilla at 20:86.")
I("20:81:13", [("يَحۡلُلۡ", "kisai", "he on whom My anger descends"), (None, "rest", "he on whom My anger becomes due")], HLL)
I("20:84:5", [("إِثۡرِي", "yaqub/ruways", "they are close on my track"), (None, "rest", "they are close on my track")],
  "على أثري، فروى رويس بكسر الهمزة، وإسكان الثاء، وقرأ الباقون بفتحهما")
I("20:87:5", [(None, MAD + " asim", "we did not break our promise to you by our own power"), ("بِمُلۡكِنَا", HKK, "we did not break our promise to you by our own authority"), ("بِمِلۡكِنَا", "rest", "we did not break our promise to you by what we own (or control)")],
  "بملكنا فقرأ المدنيان، وعاصم", "The sentence goes on after the page break: بفتح الميم، وقرأ حمزة والكسائي وخلف بضمها، وقرأ الباقون بكسرها.")
I("20:87:7", [("حَمَلۡنَآ", "abuamr " + HKK + " asim/shuba yaqub/rawh", "but we carried loads of the people's ornaments"), (None, "rest", "but we were made to carry loads of the people's ornaments")],
  "حملنا أوزارا فقرأ أبو عمرو وحمزة والكسائي وخلف وأبو بكر وروح بفتح الحاء والميم مخففة، وقرأ الباقون بضم الحاء وكسر الميم مشددة")
I("20:96:5", [("تَبۡصُرُواْ", HKK, "I saw what you did not see"), (None, "rest", "I saw what they did not see")],
  "يبصروا به فقرأ حمزة والكسائي وخلف بالخطاب، وقرأ الباقون بالغيب")
I("20:97:15", [("تُخۡلِفَهُۥ", "ibnkathir " + BAS, "an appointment you will not fail to keep"), (None, "rest", "an appointment that will not be broken for you")],
  "لن تخلفه فقرأ ابن كثير، والبصريان بكسر اللام، وقرأ الباقون بفتحها")
I("20:97:23", [("لَّنَحۡرُقَنَّهُۥ", "abujafar/ibnwardan", "we will surely file it down (or burn it)"), ("لَّنُحۡرِقَنَّهُۥ", "abujafar/ibnjammaz", "we will surely burn it"), (None, "rest", "we will surely burn it up")],
  "لنحرقنه فقرأ أبو جعفر بإسكان الحاء وتخفيف الراء، وقرأ الباقون بفتح الحاء وتشديد الراء، وروى ابن وردان عنه بفتح النون وضم الراء",
  "Isolated reports swap the two narrators of Abu Ja'far; al-Nashr says the right account is the one given here.")
I("20:102:2", [("نَنفُخُ", "abuamr", "the day We blow the Trumpet"), (None, "rest", "the day the Trumpet is blown")],
  "ينفخ في الصور فقرأ أبو عمرو بالنون وفتحها وضم الفاء، وقرأ الباقون بالياء وضمها وفتح الفاء")
I("20:112:8", [("يَخَفۡ", "ibnkathir", "let him not fear injustice"), (None, "rest", "he will not fear injustice")],
  "فلا يخاف ظلما فقرأ ابن كثير (يخف) بالجزم، وقرأ الباقون بالرفع")
I("20:114:11", [("نَقۡضِيَ إِلَيۡكَ وَحۡيَهُۥ", "yaqub", "before We complete its revelation to you"), (None, "rest", "before its revelation to you is completed")],
  "يقضى إليك وحيه فقرأ يعقوب (نقضي) بالنون وكسر الضاد وفتح الياء نصبا على تسمية الفاعل (وحيه) بالنصب، وقرأ الباقون يقضى بالياء مضمومة وفتح الضاد ورفع وحيه", span=3)
I("20:119:1", [("وَإِنَّكَ", "nafi asim/shuba", "and indeed you will not thirst in it"), (None, "rest", "and that you will not thirst in it")],
  "إنك لا فقرأ نافع وأبو بكر بكسر الهمزة، وقرأ الباقون بفتحها")
I("20:130:20", [("تُرۡضَىٰ", "kisai asim/shuba", "that you may be made content"), (None, "rest", "that you may be content")],
  "ترضى فقرأ الكسائي وأبو بكر بضم التاء، وقرأ الباقون بفتحها")
I("20:131:10", [("زَهَرَةَ", "yaqub", "the flower of the life of this world"), (None, "rest", "the flower of the life of this world")],
  "زهرة الحياة فقرأ يعقوب بفتح الهاء وقرأ الباقون بإسكانها")
I("20:133:8", [(None, "nafi " + BAS + " abujafar asim/hafs", "has the clear proof not come to them (feminine verb)"), ("يَأۡتِهِم", "rest", "has the clear proof not come to them (masculine verb)")],
  "أولم تأتهم فقرأ نافع، والبصريان، وابن جماز وحفص بالتاء على التأنيث، واختلف عن ابن وردان",
  "Ibn Wardan has two ways: al-Nashr first gives him the ta (Ibn al-Allaf, Ibn Mihran, al-Hammami); al-Nahrawani, Ibn Harun and al-Hanbali give him the ya.")
# ---- 21
I("21:4:1", [(None, HKK + " asim/hafs", "He said, 'My Lord knows what is spoken'"), ("قُل", "rest", "Say, 'My Lord knows what is spoken'")],
  "قال ربي يعلم فقرأ حمزة والكسائي وخلف وحفص قال بألف على الخبر، والباقون (قل) بغير ألف على الأمر")
I("21:30:1", [("أَلَمۡ", "ibnkathir", "have the unbelievers not seen"), (None, "rest", "and have the unbelievers not seen")],
  "أولم ير الذين كفروا فقرأ ابن كثير ألم بغير واو، وقرأ الباقون بالواو")
I("21:45:6", [("تُسۡمِعُ ٱلصُّمَّ", "ibnamir", "and you do not make the deaf hear the call"), (None, "rest", "and the deaf do not hear the call")],
  "ولا تسمع الصم فقرأ ابن عامر بتاء مضمومة وكسر الميم، ونصب الصم، وقرأ الباقون بالياء غيبا وفتحها وفتح الميم", span=2)
MTQ = "وإن كان مثقال حبة هنا، وفي لقمان إنها إن تك مثقال حبة فقرأ المدنيان برفع اللام في الموضعين، وقرأ الباقون بالنصب فيهما"
I("21:47:12", [("مِثۡقَالُ", MAD, "and if there is the weight of a mustard seed"), (None, "rest", "and if it is the weight of a mustard seed")], MTQ)
I("31:16:5", [("مِثۡقَالُ", MAD, "if there is the weight of a mustard seed"), (None, "rest", "if it is the weight of a mustard seed")], MTQ, "From the rule stated at 21:47.")
I("21:58:2", [("جِذَٰذًا", "kisai", "he broke them into pieces"), (None, "rest", "he broke them into pieces")],
  "جذاذا فقرأ الكسائي بكسر الجيم، وقرأ الباقون بضمها")
I("21:80:5", [(None, "abujafar ibnamir asim/hafs", "that it (the armour, or the craft) may protect you"), ("لِنُحۡصِنَكُم", "asim/shuba yaqub/ruways", "that We may protect you"), ("لِيُحۡصِنَكُم", "rest", "that He (or it) may protect you")],
  "التأنيث، ورواه أبو بكر ورويس بالنون، وقرأ الباقون بالياء على التذكير",
  "The ta readers are named just before a milestone mark: لتحصنكم فقرأ أبو جعفر وابن عامر وحفص بالتاء على.")
I("21:87:9", [("يُقۡدَرَ", "yaqub", "he thought that no power would be used against him (or he would not be straitened)"), (None, "rest", "he thought that We would have no power over him (or would not straiten him)")],
  "أن لن نقدر عليه فقرأ يعقوب بالياء مضمومة وفتح الدال، وقرأ الباقون بالنون مفتوحة وكسر الدال")
I("21:88:7", [("نُجِّي", "ibnamir asim/shuba", "thus We save the believers"), (None, "rest", "thus We save the believers")],
  "ننجي المؤمنين فقرأ ابن عامر وأبو بكر بنون واحدة وتشديد الجيم على معنى ننجي، ثم حذفت إحدى النونين تخفيفا",
  "al-Nashr explains the one-nun form as nunajji with a nun dropped, so the sense is the same.")
I("21:95:1", [("وَحِرۡمٌ", "hamza kisai asim/shuba", "and it is forbidden to a town We destroyed"), (None, "rest", "and it is forbidden to a town We destroyed")],
  "وحرام على فقرأ حمزة والكسائي وأبو بكر (وحرم) بكسر الحاء، وإسكان الراء من غير ألف، والباقون بفتح الحاء والراء وألف بعدها")
I("21:104:2", [("تُطۡوَى ٱلسَّمَآءُ", "abujafar", "the day the sky is rolled up"), (None, "rest", "the day We roll up the sky")],
  "نطوي السماء فقرأ أبو جعفر بالتاء مضمومة على التأنيث وفتح الواو ورفع السماء", span=2)
I("21:104:6", [(None, HKK + " asim/hafs", "as the scroll is rolled up for the writings"), ("لِلۡكِتَٰبِ", "rest", "as the scroll is rolled up for the writing (or book)")],
  "السجل للكتب فقرأ حمزة والكسائي وخلف وحفص للكتب بضم الكاف والتاء من غير ألف على الجمع، وقرأ الباقون بكسر الكاف وفتح التاء مع الألف على الإفراد")
I("21:112:1", [(None, "asim/hafs", "He said, 'My Lord, judge with truth'"), ("قُل", "rest", "Say, 'My Lord, judge with truth'")],
  "قال رب، فروى حفص قال بالألف على الخبر، وقرأ الباقون على الأمر من غير ألف")
I("21:112:2", [("رَبُّ", "abujafar", "My Lord, judge with truth"), (None, "rest", "My Lord, judge with truth")],
  "رب احكم فقرأ أبو جعفر بضم الباء، ووجهه أنه لغة معروفة جائزة في نحو يا غلامي",
  "al-Nashr explains the u as a known way of saying 'my Lord', not a different sense.")
I("21:112:10", [("يَصِفُونَ", "ibnamir/ibndhakwan", "whose help is sought against what they describe"), (None, "rest", "whose help is sought against what you describe")],
  "ما تصفون، فروى الصوري عن ابن ذكوان بالغيب", "Ibn Dhakwan has two ways: al-Nashr first gives him 'they' (al-Suri); al-Akhfash gives him 'you', as the rest.")

with open("grades/phase2/farsh-E.json", "w", encoding="utf-8") as f:
    json.dump({"items": items}, f, ensure_ascii=False, indent=1)
print(len(items), "items", sum(len(i["places"]) for i in items), "places")
