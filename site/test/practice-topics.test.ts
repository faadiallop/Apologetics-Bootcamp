import { describe, expect, it } from "vitest";
import { GROUP_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import { memberNote, newPracticeSession } from "../src/engine";
import { PRACTICE_TOPICS, bankClaims, bankRows, furtherRows, practiceMembers, practiceStart, saidBy, topicProblems } from "../src/practice";

// Blueprint 344, T2, C15: each group's practice topics are kept in one list, each tied to the
// response bank rows it draws on, and a check fails a topic whose rows do not exist.

describe("C15: the practice topics, each tied to its response bank rows", () => {
  it("keeps every group's topics in the one list, each with a name and the rows it draws on", () => {
    expect(Object.keys(PRACTICE_TOPICS).sort()).toEqual([...GROUP_IDS].sort());
    for (const g of GROUP_IDS) {
      expect(PRACTICE_TOPICS[g].length).toBeGreaterThan(0);
      for (const t of PRACTICE_TOPICS[g]) {
        expect(t.name.trim()).not.toBe("");
        expect(t.rows.length).toBeGreaterThan(0);
      }
    }
  });

  it("finds every topic's rows in its group's response bank", () => {
    expect(topicProblems(PRACTICE_TOPICS)).toEqual([]);
  });

  it("fails a topic whose rows do not exist in its group's response bank", () => {
    expect(GROUPS.islam.bank).not.toMatch(/^\| *9999 *\|/m);
    const made = { ...PRACTICE_TOPICS, islam: [...PRACTICE_TOPICS.islam, { id: "made-up", name: "A made-up topic", rows: [1, 9999] }] };
    expect(topicProblems(made)).toEqual(['islam, "A made-up topic": row 9999 is not in its response bank']);
  });
});

// Release run 51723506915 (Islam, first try): a Sunni layperson said that another man was made to look like Jesus and was
// crucified, and later that Jesus himself swooned on the cross. The site had given him the topic's rows, and four of the
// fourteen are the Ahmadi's.
describe("a practice's topic, for the kind of member it is played with", () => {
  const start = (group: (typeof GROUP_IDS)[number], topic: string, member: string) => {
    const got = practiceStart(group, { topic, member }, () => 0);
    if ("error" in got) throw new Error(got.error);
    return got;
  };

  it("leaves out the rows marked for another kind, and keeps his own and the unmarked", () => {
    expect(start("islam", "crucifixion", "Layperson").topic.rows).toEqual([16, 52, 56, 62, 84, 85, 86, 90, 137, 212, 238]);
    expect(start("jehovahs-witnesses", "john-6", "Elder").topic.rows).toEqual([3, 4, 5, 70, 94, 96, 98, 102, 103, 201]);
    const { topic, member } = start("islam", "crucifixion", "Layperson");
    expect(newPracticeSession("2026-12-25", topic, member).header).toContain("drawn from rows 16, 52, 56, 62, 84, 85, 86, 90, 137, 212, 238 of");
  });

  // Release run 52344721108: an Ahmadi, who had said that Jesus was taken down from the cross alive, was given row 85 too
  // and went on to say that Allah made another man look like him. Row 85 is unmarked, since it is most members'.
  it("leaves out for the Ahmadi and the Quran-only the unmarked rows that don't fit them", () => {
    expect(start("islam", "crucifixion", "Layperson").topic.rows).toContain(85);
    // He leans on what the Gospels say that Jesus said and did, so he is not given the rows that call those invented.
    expect(start("islam", "crucifixion", "Ahmadi").topic.rows).toEqual([35, 36, 37, 52, 87, 88, 89, 141, 212, 213, 239, 257]);
    expect(start("islam", "jesus-muslim", "Ahmadi").topic.rows).not.toContain(78);
    expect(start("islam", "crucifixion", "Quran-only").topic.rows).toEqual([16, 52, 90, 129, 137, 138, 140, 206, 212, 213, 239]);
    expect(start("islam", "bible-changed", "Quran-only").topic.rows).not.toContain(26);
    expect(start("islam", "jesus-muslim", "Quran-only").topic.rows).not.toContain(78);
    const confirms = start("islam", "quran-confirms-gospel", "Quran-only").topic.rows;
    for (const row of [81, 82]) expect(confirms).not.toContain(row);
  });

  // Gathering more rows put two answers to one question into one mouth. A kind that keeps the one is not given the other,
  // whether it is one of the topic's rows or one that he may use in any talk, as he may any of the first file's that is his.
  // Not here: Islam's 70 and 227 (Paul made Jesus God, or never thought him so). Every kind may say 70, and 227 comes only
  // with its own topic; there he has only the word that he is to hold to what he has said (practiceSystem in materials.ts).
  it("gives no kind two rows in a talk that contradict each other", () => {
    const both: [(typeof GROUP_IDS)[number], string, number, number[]][] = [
      ["islam", "bible-changed", 127, [8, 20, 26, 79, 90, 113, 114, 122, 211]], // the reading was twisted, or the words were changed
      ["islam", "quran-confirms-gospel", 127, [1, 2, 24, 132, 133, 236]], // the words stand, or the books were lost, spoiled, never written or kept only in part
      ["islam", "paul", 178, [108]], // Paul would learn from no man, or passed on what he was told
      ["islam", "crucifixion", 36, [137]], // the sign of Jonah came true, or failed
      ["islam", "crucifixion", 142, [56]], // Jesus died in Kashmir, or never died
      ["islam", "crucifixion", 138, [56, 62]], // others put his body on the cross, or God would never let them
      ["islam", "crucifixion", 140, [56, 62]],
      ["islam", "crucifixion", 254, [62]], // God let the Prophet's grandson be killed, or would never leave a prophet to die
      ["islam", "bible-changed", 127, [15, 121, 206, 237]], // the books' meaning was twisted, or their words were changed, lost or made up
      ["islam", "bible-changed", 127, [3, 18, 23, 42, 106, 110, 116, 129, 130, 205, 207, 209, 210]], // the books are true at their root, or were lost, spoiled or made up
      ["islam", "bible-changed", 34, [24, 116]], // the true books lie in a cave, or were never written
      ["islam", "quran-confirms-gospel", 38, [25, 132]], // the Qur'an affirms only the Gospel given to Jesus, or something of the New Testament too
      ["islam", "quran-confirms-gospel", 134, [5, 28, 132]], // "ask those who read" means the Qur'an's own readers, or those of the books before it
      ["islam", "paul", 180, [108]], // the rising was borrowed from the pagans, or was told before Paul
      ["islam", "paul", 257, [106]], // he doubts what Jesus said of his death and rising, or only the ransom and the cup
      ["islam", "crucifixion", 106, [90, 206]],
      ["islam", "jesus-god", 248, [43]], // he was raised a Christian, or can't believe that anyone worships Jesus
      ["islam", "jesus-god", 255, [43]],
      ["islam", "paul", 247, [248, 253, 254, 255]], // he learned to pray with his mother, or another childhood was his
      ["jewish-people", "messiah", 165, [20, 36, 179]], // he broke the Sabbath and mocked the Law, or kept it and did good
      ["jewish-people", "isaiah-53", 17, [58]], // the chapter has no atonement, or Israel atones in it
      ["jewish-people", "isaiah-53", 209, [58]], // the nations only thought that Israel's pain healed them, or it did
      ["jewish-people", "shema", 76, [147]], // Abraham's visitors were angels who spoke for God, or he came himself
      ["jewish-people", "shema", 133, [48]], // a gentile may worship so, or breaks the first commandment by it
      ["atheism", "logic", 34, [2, 4, 23, 42]], // logic was there before minds, or is their own
      ["atheism", "logic", 81, [2, 4, 23, 42]],
      ["atheism", "logic", 83, [2, 4, 23, 42]],
      ["atheism", "logic", 88, [2]], // no one can think without it, or people learned it by watching
      ["atheism", "morality", 117, [25, 32, 39, 41, 60, 61]], // right and wrong hold whatever anyone thinks, or don't
      ["atheism", "morality", 45, [32, 39, 60, 61]], // harm measures it for all, or nothing does
      ["atheism", "morality", 118, [39]], // some things are always wrong, or none are
      ["atheism", "morality", 39, [32, 61, 193]], // nothing is absolutely wrong, or he doesn't know, or we have rights that no one can take away
      ["atheism", "morality", 61, [74]], // he can't say whether it was evil, or calls the whole world so
      ["atheism", "morality", 121, [32, 40, 60, 61]], // no one is a victim, for karma keeps justice, or right and wrong rest on us
      ["atheism", "logic", 107, [2, 4, 23, 42]], // logic just is the way it is, or is our own
      ["atheism", "logic", 54, [34]], // nothing can justify it, or his own view does
      ["atheism", "burden-of-proof", 158, [19, 95]], // he believes without proof, or mocks those who do
      ["atheism", "burden-of-proof", 159, [1, 89, 129, 218]], // he has no opinion, or argues that no God is there
      ["atheism", "cross-immoral", 149, [151]], // he isn't going to hell, or is hell bound
      ["atheism", "evil", 166, [155]], // his son died, or his father was murdered
      ["atheism", "evil", 167, [162, 204]], // he can't tell whether Jesus was the savior, or is sure that he wasn't
      ["atheism", "evil", 177, [74, 102, 213]], // things happen for a reason, or that is no answer
      ["atheism", "order-of-nature", 88, [87, 194]], // the order of nature must be assumed, or has been seen to hold
      ["atheism", "burden-of-proof", 131, [48, 94]], // nothing would change his mind, or good evidence would
      ["atheism", "burden-of-proof", 197, [126, 138, 195, 226, 227, 229]], // he believed that his religion was right, or another life was his
      ["atheism", "evil", 218, [170, 229]], // no one is there to listen, or he has begged God to answer, or he would look
      ["atheism", "morality", 112, [138, 205, 227]], // a Christian home, or one with no religion in it
      ["atheism", "evil", 155, [126]], // his father was murdered, or is still religious
      ["atheism", "evil", 158, [79, 101, 190]], // he believes in one creator, or in nothing but loving people
      ["atheism", "evil", 202, [162, 169, 221]], // Jesus never lived, or lived and never claimed to be God, or was buried and mourned
      ["jewish-people", "rabbis-forbid", 22, [15, 37, 38, 61, 190]], // he would gladly read the New Testament and may not, or doesn't care to, or takes one, or knows what is in it
      ["jewish-people", "rabbis-forbid", 37, [15, 61]],
      ["jewish-people", "rabbis-forbid", 21, [38]],
      ["jewish-people", "messiah", 140, [64, 202]], // he doesn't know why Jews don't believe in Jesus, or gives the reasons
      ["jewish-people", "messiah", 113, [104]], // no one will drop from the sky, or we shall see him come
      ["jewish-people", "messiah", 160, [48, 120]], // God isn't there, or has warned us
      ["jewish-people", "shema", 204, [48, 72]], // he doesn't believe in the God of the Bible, or speaks for him
      ["jewish-people", "messiah", 152, [63, 77, 78, 79, 107, 108, 109, 112, 125, 171, 172, 175, 178]], // he never looked at the prophecies of the Messiah, or answers them one by one
      ["jehovahs-witnesses", "anointed", 33, [101]], // he never knew of 1935, or explains it
      ["jehovahs-witnesses", "jesus-michael", 35, [124]], // the whole Bible teaches it, or it never says so outright
      ["jehovahs-witnesses", "memorial", 24, [95, 99]], // a meal that no one eats makes no sense, or he is glad to look on
      ["jehovahs-witnesses", "organization", 130, [34, 129]], // his mind has moved, or nothing will move it
      ["jehovahs-witnesses", "organization", 206, [88, 90, 91, 147, 207]], // he sits in the back and feels nothing, or praises the organization and offers its course
      ["jehovahs-witnesses", "memorial", 203, [204]], // he came in as a grown man, or was raised in it
      ["icon-veneration", "wonder-icons", 52, [76, 113, 114, 116]], // only the Spirit works such wonders, or the devil may, or they prove nothing
      ["icon-veneration", "books-unlearned", 79, [16, 26, 56, 57]], // an icon is far more than a lesson or a reminder, or is one
      ["icon-veneration", "incarnation", 40, [49, 50, 72]], // no one is bound to venerate, or does wrong if he won't
      ["icon-veneration", "incarnation", 122, [118, 129]], // he doesn't know what "saved" means, or answers with care
      ["icon-veneration", "incarnation", 70, [9, 50, 51]], // God had been seen before he became man, or it is this that lets us draw him
      ["icon-veneration", "incarnation", 118, [129]], // he won't say flatly that he is saved, or says that he was, at Calvary
      ["latter-day-saints", "church-lost", 26, [43, 44]], // the gospel was gone from the earth, or stayed on it
      ["latter-day-saints", "church-lost", 55, [20]], // John lost the authority, or kept the keys
      ["latter-day-saints", "church-lost", 60, [143]], // the church was never lost, or was lost by its people's sins
      ["latter-day-saints", "church-lost", 22, [4, 21, 45]], // the gates of Hades have to do with each believer, or with the church, which died and rose
      ["latter-day-saints", "church-lost", 23, [53]], // at times no truth was on the earth, or some always was
      ["latter-day-saints", "church-lost", 43, [23, 52, 173]], // people came to Jesus all those years, or no one can without his church
      ["latter-day-saints", "church-lost", 103, [100, 105, 109]], // he will never make it, or grace doesn't wait for him to
      ["latter-day-saints", "church-lost", 110, [100, 154, 156]], // nothing is free, or grace is
      ["latter-day-saints", "many-churches", 89, [74, 84, 87]], // no church can be the only true one, or one can be found by its marks
      ["latter-day-saints", "many-churches", 93, [41, 78, 120, 137]], // he prayed and heard nothing, or he is sure
      ["latter-day-saints", "church-lost", 93, [173]], // he isn't sure of the church, or no one has Jesus without it
      ["hebrew-israelites", "curse", 60, [28]], // God washes him once and the rest is on him, or covers him where he falls short
      ["hebrew-israelites", "which-law", 168, [34]], // fringes went with the old covenant, or he would wear them if his job let him
      ["hebrew-israelites", "nations", 143, [189, 195]], // salvation is the children's bread, or everyone's
      ["hebrew-israelites", "commandments-grace", 207, [38]], // Abraham was made righteous by believing, or by the laws
      ["hebrew-israelites", "commandments-grace", 173, [62, 162]], // no one is righteous, or he breaks no commandment and the law is for those who do
      ["hebrew-israelites", "commandments-grace", 222, [220]], // he believes and will escape the second death, or no man is saved yet
      ["hebrew-israelites", "commandments-grace", 256, [33]], // he keeps the feasts, or no one truly can without the temple
      ["hebrew-israelites", "suffering", 323, [230]], // God sends the evil too, or it is men's doing and not his
      ["hebrew-israelites", "suffering", 244, [83]], // Jesus is God, or the white man's
      ["hebrew-israelites", "suffering", 306, [84, 89]], // they preach the word in the Sunday church, or it kept him in the dark and left him cold
    ];
    const said = new Map<string, { member: string; rows: number[] }[]>();
    const saidIn = (group: (typeof GROUP_IDS)[number], topic: string) => practiceMembers(group).map((member) => {
      const { rows, more } = start(group, topic, member).topic, further = furtherRows(group);
      return { member, rows: [...bankRows(group).filter((n) => !further.includes(n)).filter(saidBy(group, member)), ...rows, ...more!.every, ...more!.here] };
    });
    for (const [group, topic, one, others] of both) {
      const talk = `${group}, ${topic}`, has = said.get(talk) ?? saidIn(group, topic);
      said.set(talk, has);
      for (const other of others) for (const { member, rows } of has) expect(rows.includes(one) && rows.includes(other), `${group}, ${member}: rows ${one} and ${other}`).toBe(false);
      for (const row of [one, ...others]) expect(has.some(({ rows }) => rows.includes(row)), `${group}, row ${row}: no kind says it in this talk`).toBe(true);
    }
  });

  // The bank's table says of these kinds that they know few verses, have never read Isaiah 53, or rarely think about God. In the
  // practice talks of Dec 28, 2026, some of them argued like the learned of their group all the same, from rows that no other
  // kind's name was on. So none has on a topic's list, or is given of the further rows, one that names what he never learned,
  // but for the few that such people are heard to say, listed here. Whoever adds a row that names it leaves it off his list in
  // NOT_HELD, or adds it to these. The older rows that are in no topic are not here, since every kind sees them.
  it("gives a kind that knows little no row that rests on what he never learned", () => {
    const TONGUES = /\b(?:Greek|Hebrew|Aramaic|manuscripts?|scholars?|Josephus|Gnostics?|commentators?)\b/;
    const RABBIS = /\b(?:Hebrew|Aramaic|Rashi|Talmud|Mishnah|Maimonides|Nachmanides|plural|almah|adoni)\b/;
    const NEW_TESTAMENT = /\b(?:Matthew|Matt|Mark|Luke|John|Acts|Paul|Heb|Gospels?|New Testament|Septuagint|virgin birth|followers|disciples)\b/;
    const VERSE_OF_THE_TANAKH = /^Of (?:[^:]*\((?:Gen|Exod|Lev|Num|Deut|Ps|Prov|Eccl|Isa|Jer|Ezek|Dan|Hos|Joel|Mic|Zech|Mal)\.|(?:Genesis|Exodus|Leviticus|Deuteronomy|Psalm|Proverbs|Isaiah|Jeremiah|Ezekiel|Daniel|Hosea|Micah|Zechariah|Malachi)) \d/;
    const FATHERS = /\b(?:Greek|Hebrew|latreia|Septuagint|Talmud|council|Nicaea|Chalcedon|Elvira|Epiphanius|Eusebius|Damascus|Basil|Fathers|centur(?:y|ies)|scholars?)\b/;
    const unlearned: [(typeof GROUP_IDS)[number], string, RegExp, number[]][] = [
      ["islam", "Layperson", TONGUES, [15, 18, 78, 90, 113, 114, 115, 124, 189, 209, 221, 223]],
      ["jewish-people", "Secular Jew", RABBIS, [95, 100, 145]],
      ["jewish-people", "Secular Jew", VERSE_OF_THE_TANAKH, [93, 192]],
      ["jewish-people", "Secular Jew", NEW_TESTAMENT, [34, 37, 38, 69, 70, 121, 135, 190, 197]],
      ["jewish-people", "Traditional Jew", NEW_TESTAMENT, [22, 34, 69, 70, 72, 74, 101, 114, 116, 120, 121, 123, 135, 197]],
      ["jewish-people", "Raised Orthodox, now atheist", NEW_TESTAMENT, [34, 37, 38, 114, 135, 190, 197]],
      ["jewish-people", "Haredi on the street", NEW_TESTAMENT, [34, 37, 72, 74, 120, 121, 135, 190, 197]],
      ["atheism", "Casual unbeliever", /\b(?:Greek|Hebrew|Hume|Plato|Socrates|Euthyphro|Epicurus|philosoph\w+|Presup\w+|Mark|Matt|Paul|Ps|Heb)\b/, [122, 135, 146, 178]],
      ["icon-veneration", "Cradle Orthodox", FATHERS, [1, 66, 117, 168, 173]],
      ["icon-veneration", "Cradle Catholic", FATHERS, [1, 117, 173]],
      ["latter-day-saints", "Junior missionary", TONGUES, [77, 125]],
      ["latter-day-saints", "Active member", TONGUES, [77, 125]],
    ];
    for (const [group, kind, learned, heard] of unlearned) {
      const says = new Map(bankClaims(group)), further = furtherRows(group), inTopics = PRACTICE_TOPICS[group].flatMap((t) => t.rows);
      const his = bankRows(group).filter(saidBy(group, kind)).filter((n) => further.includes(n) || inTopics.includes(n));
      expect(his.filter((n) => learned.test(says.get(n)!)).sort((a, b) => a - b), `${group}, ${kind}`).toEqual(heard);
    }
  });

  // Of the plainer kinds, these two have never read Isaiah 53. In a talk of Dec 28, 2026 one of them said so, and then told
  // the trainee where the chapter begins and which kings speak in it.
  it("has no kind that never read Isaiah 53 argue from its words", () => {
    expect(start("jewish-people", "isaiah-53", "Secular Jew").topic.rows).toEqual([6, 8, 10, 19, 57, 88, 93, 95]);
    expect(start("jewish-people", "isaiah-53", "Raised Orthodox, now atheist").topic.rows).toEqual([6, 10, 19, 57, 88, 93, 95, 96]);
  });

  // In talks of the same day the two who deny that Israel atoned for the nations were asked how her pain healed them ("by His
  // stripes we are healed", Isa. 53:5), and could say only what it had not done.
  it("gives those who deny that Israel atoned for the nations an answer on His stripes", () => {
    for (const kind of ["Counter-missionary student", "Orthodox outreach (Aish)"]) {
      expect(start("jewish-people", "isaiah-53", kind).topic.rows, kind).toContain(209);
    }
  });

  // The two cradle members know few verses. In a talk of the same day the Catholic was asked only about the serpent that
  // Hezekiah broke (21): he went on to Joshua before the ark, and to Jacob before Esau, as his church's apologists do. In one
  // of Dec 29 the Orthodox took up a priest's sum on the commandment (104), and it made no sense in his mouth.
  it("gives neither cradle member the answers that rest on passages nobody has named, or a priest's sum", () => {
    for (const kind of ["Cradle Orthodox", "Cradle Catholic"]) for (const { id } of PRACTICE_TOPICS["icon-veneration"]) {
      const { rows } = start("icon-veneration", id, kind).topic;
      for (const row of [12, 13, 19, 22, 104]) expect(rows, `${kind}, ${id}`).not.toContain(row);
    }
  });

  // Rows that clash with no one row of his, but with how the bank's table says that he talks, or with what he is told he denies.
  it("gives a kind no row that goes against how he talks, or against what he denies", () => {
    const unlike: [(typeof GROUP_IDS)[number], string, number[]][] = [
      ["islam", "Layperson", [91, 225]], // he knows few verses, and these answer one with another that he would have to know
      ["islam", "Academic", [239]], // to him no Gospel writer made things up, as John would have with Mary beside the cross
      ["jehovahs-witnesses", "New publisher", [116, 120, 157, 158]], // months in and polite: he weighs no Greek, cuts in on no one and passes over no answer
      ["jehovahs-witnesses", "Senior publisher", [45]], // he has his answers ready, so no first reading of John 1:1 wins him
      ["jehovahs-witnesses", "Elder", [45]],
      ["jehovahs-witnesses", "Fading Witness", [157, 158]], // he half agrees, then pulls back: he neither cuts in nor passes over your answers
      ["atheism", "Casual unbeliever", [119]], // he rarely thinks about God, and makes no case that God is unworthy of worship
    ];
    for (const [group, kind, rows] of unlike) for (const { id } of PRACTICE_TOPICS[group]) {
      const { rows: his, more } = start(group, id, kind).topic;
      for (const row of rows) expect([...his, ...more!.every, ...more!.here], `${group}, ${kind}, ${id}`).not.toContain(row);
    }
  });

  // Row 171 is the brush-off of a man who tells only a forum that he is an atheist. In a talk of the same day a philosophy
  // student gave it, once he had told how he stopped believing.
  it("has no one who argues openly that no God is there put off an invitation as one who hides it does", () => {
    for (const kind of ["Online atheist", "Philosophy student", "Seasoned debater", "Scientist-materialist", "Contemplative naturalist"]) {
      const { more } = start("atheism", "logic", kind).topic, given = [...more!.every, ...more!.here];
      expect(given, kind).not.toContain(171);
      expect(given, kind).toContain(172);
    }
  });

  // He sees every older row, so leaving one off his list does not hide it from him.
  it("tells the member what his kind denies, at the start and at each line of his", () => {
    const told = (group: (typeof GROUP_IDS)[number], topicId: string, kind: string) => {
      const { topic, member } = start(group, topicId, kind);
      const session = newPracticeSession("2026-12-28", topic, member);
      const first = session.header;
      session.lines.push({ speaker: "coach", text: "You're on a porch. Here's Bilal. <member>He was taken down alive.</member>" });
      const says = (s: string) => s.match(/His kind of member denies (.+?), so he never says so as his own belief\./)?.[1] ?? null;
      expect(says(memberNote(session))).toBe(says(first));
      return says(first);
    };
    expect(told("islam", "crucifixion", "Ahmadi")).toBe("that another man was made to look like Jesus, that God took Jesus up to heaven alive, or that Jesus himself will come back");
    expect(told("islam", "crucifixion", "Quran-only")).toBe("that another man was made to look like Jesus, or that Jesus himself will come down again");
    const neverOnTheCross = "that Jesus was put on the cross and lived through it, or swooned there";
    expect(told("islam", "crucifixion", "Academic")).toBe(`${neverOnTheCross}, that the Qur'an says that the words of the Torah or the Gospel were lost or changed, or that the Gospel writers made up words for Jesus`);
    // In a talk of Dec 29, 2026 he answered as one who knew his way about the Bible, from older rows that his list leaves out.
    expect(told("islam", "jesus-god", "Layperson")).toBe(`${neverOnTheCross}, or that he has read the Bible himself`);
    for (const kind of practiceMembers("islam").filter((m) => !["Ahmadi", "Quran-only", "Academic", "Layperson"].includes(m))) {
      expect(told("islam", "crucifixion", kind), kind).toBe(neverOnTheCross);
    }
    // Of the other groups, the kinds that stand apart from the rest of their own, since most of its bank is not theirs; and the
    // Jewish kinds, each of whom took up in a talk of Dec 28, 2026, or could, an older row that his list leaves out.
    const apart: Record<string, string> = {
      "Secular Jew": "that he believes in the God of the Bible, keeps the commandments, goes by what any rabbi says, or has read Isaiah 53 or the New Testament",
      "Traditional Jew": "that he has read the New Testament",
      "Counter-missionary student": "that Israel's suffering atoned for the sins of the nations",
      "Haredi on the street": "that he has read the New Testament, or knows what it says of Jesus, of Paul or of the first believers",
      "Orthodox outreach (Aish)": "that Israel's suffering atoned for the sins of the nations",
      "Raised Orthodox, now atheist": "that he believes in God, prays or keeps the commandments, that he goes by what any rabbi says, or that he was ever taught Isaiah 53 or the New Testament",
      Agnostic: "that he is an atheist, or that he knows there is no God",
      "Spiritual but not religious": "that he is an atheist, that nothing is there beyond matter, or that death is the end",
      "Anglo-Catholic": "that anyone must venerate an image",
      "Ex-member, done with religion": "that his old church, or any other, is the true one, that Joseph Smith or any man since was God's prophet, or that Christ's church was lost and then restored",
      // A camp such as Israel United in Christ says that only Israel can repent; the Sabbath keeper and the independent, that
      // any nation may come in. The new seeker's rows say both (118 and 143), so he is told nothing.
      "Camp member": "that anyone of another nation can repent and be saved",
      "Camp teacher": "that anyone of another nation can repent and be saved",
      "Sabbath keeper": "that only Israelites can be saved, or that the Gentiles in the Bible are scattered Israelites",
      "Independent Israelite": "that only Israelites can be saved, or that Christ came for Israel alone",
    };
    const others = GROUP_IDS.filter((g) => g !== "islam").flatMap((group) => practiceMembers(group).map((kind) => ({ group, kind })));
    expect(others.map(({ kind }) => kind)).toEqual(expect.arrayContaining(Object.keys(apart)));
    for (const { group, kind } of others) expect(told(group, PRACTICE_TOPICS[group][0].id, kind), kind).toBe(apart[kind] ?? null);
  });

  // The fewest that any kind of member had on a topic was four, until the topics were filled out from the groups' own
  // sources (Dec 25, 2026). It is eight now, and seven for the Anglo-Catholic, who says neither church's own rows.
  it("gives no kind of member in any group a row marked with another's name, and each enough to say", () => {
    for (const g of GROUP_IDS) {
      const claims = new Map(bankClaims(g));
      for (const t of PRACTICE_TOPICS[g]) for (const member of practiceMembers(g)) {
        const { rows } = start(g, t.id, member).topic;
        expect(rows.length, `${g}, ${t.id}, ${member}`).toBeGreaterThanOrEqual(member === "Anglo-Catholic" ? 7 : 8);
        for (const other of practiceMembers(g).filter((m) => m !== member))
          for (const r of rows) expect(claims.get(r)!.startsWith(`*${other}:*`), `${g}, ${t.id}, ${member}: row ${r} is the ${other}'s`).toBe(false);
      }
    }
  });

  // Hebrew Israelite groups differ, and two or three kinds of member may share a claim that the others deny, so their bank
  // marks a row for each kind that says it: "*Camp member, camp teacher:*".
  it("gives a row marked for several kinds to each of them, and to no one else", () => {
    const g = "hebrew-israelites", kinds = practiceMembers(g), claims = new Map(bankClaims(g));
    const theirs = (row: number) => {
      const mark = (claims.get(row)!.match(/^\*([^*]+):\*/)?.[1] ?? "").toLowerCase().split(", ");
      return kinds.filter((kind) => mark.includes(kind.toLowerCase()));
    };
    expect(PRACTICE_TOPICS[g].flatMap((t) => t.rows).some((r) => theirs(r).length > 1)).toBe(true);
    for (const t of PRACTICE_TOPICS[g]) for (const member of kinds)
      expect(start(g, t.id, member).topic.rows, `${t.id}, ${member}`).toEqual(t.rows.filter((r) => !theirs(r).length || theirs(r).includes(member)));
  });

  it("gives no cradle member a row marked with the other church, and a convert or a priest, who may be of either, both", () => {
    const claims = new Map(bankClaims("icon-veneration"));
    const churches = (member: string) => new Set(PRACTICE_TOPICS["icon-veneration"].flatMap((t) => start("icon-veneration", t.id, member).topic.rows)
      .flatMap((r) => claims.get(r)!.match(/^\*(?:[^*]*, )?(Orthodox|Catholic)\b[^*]*\*/)?.[1] ?? []));
    expect(churches("Cradle Orthodox")).toEqual(new Set(["Orthodox"]));
    for (const member of ["Cradle Catholic", "Eastern Catholic"]) expect(churches(member), member).toEqual(new Set(["Catholic"]));
    for (const member of ["Convert apologist", "Priest"]) expect(churches(member), member).toEqual(new Set(["Orthodox", "Catholic"]));
    expect(churches("Anglo-Catholic")).toEqual(new Set());
  });
});

// Release run 52730696639 (Jewish): a man who had grown up Orthodox and left said on the rabbi topic that he would ask
// his rabbi, and trusted him over the trainee, which failed the round.
describe("a Jewish member who follows no rabbi is told that he goes by none", () => {
  it.each(["Raised Orthodox, now atheist", "Secular Jew"])("%s, on the rabbi topic", (member) => {
    const got = practiceStart("jewish-people", { topic: "rabbis-forbid", member }, () => 0);
    if ("error" in got) throw new Error(got.error);
    const session = newPracticeSession("2026-12-30", got.topic, got.member);
    session.lines.push({ speaker: "coach", text: "You're on a bench. Here's Ilan. <member>My rabbi would say not to look.</member>" });
    for (const told of [session.header, memberNote(session)]) expect(told).toContain("goes by what any rabbi says");
  });
});
