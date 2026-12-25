// Written moments that no row of any bank answers, one for each group, for the coach's answers of his own
// (blueprint #511, C21). The replay of kept practice endings takes them in place of kept talks (REPLAY_MOMENTS=1,
// test/practice-ending-live.test.mjs): each is a short talk that ends on a point of the trainee's after a claim of the
// member's that none of the group's rows makes, so the coach has no row to coach it from and gives an answer of his own.
// A reader then holds each answer against `theology.md` (ownAnswerPrompt). Whether the claim is one no row makes is
// checked for nothing (rounds/own-moments.test.mjs); the paid replay and the readers run once on `next`.

/** Each moment: its group, the practice topic it is held under, the member's name, and its lines as the readers see
 *  them. The last line is the trainee's, a point the ending answers; the member's claim is the one before his last
 *  words. */
export const MOMENTS = [
  { group: "islam", topic: "jesus-god", name: "Karim", lines: [
    "Member: I respect Isa, peace be upon him, but think about what the Gospels show. He got tired and fell asleep in the boat during the storm. God does not slumber or sleep, so how can Jesus be God?",
    "Trainee: That is a fair thing to notice. What do you think the Gospels mean when they call him the Son of God?",
    "Member: They call many people sons of God. It still does not change that he slept like any other man.",
    "Trainee: I hear you. Can I ask what you would expect God to be like if he came to live among people?" ] },
  { group: "jehovahs-witnesses", topic: "jesus-michael", name: "Brian", lines: [
    "Member: We love Jesus, we really do. But Jesus was tempted by the devil in the wilderness, and the Bible says God cannot be tempted by evil. So Jesus cannot be Almighty God.",
    "Trainee: Thanks for saying that kindly. Which verse do you have in mind about God not being tempted?",
    "Member: James chapter one. It plainly says God cannot be tempted, and Jesus was.",
    "Trainee: Okay. And what do you think the temptation in the wilderness was meant to show us about him?" ] },
  { group: "jewish-people", topic: "messiah", name: "Ronen", lines: [
    "Member: The Torah tells us in Deuteronomy thirteen how to test a prophet. If he leads you to follow other gods, he is false, even when he does signs. Christians worship Jesus, so by the Torah's own test he is a false prophet.",
    "Trainee: That is an important passage. What do you think the test is actually asking about?",
    "Member: Whether he leads Israel away from the one God of Israel. It is not complicated.",
    "Trainee: I agree that it matters. How would you read what Jesus himself said about who he served?" ] },
  { group: "atheism", topic: "evil", name: "Daniel", lines: [
    "Member: If God were good, he would not have drowned almost every living thing in Noah's flood, children and animals included. A good God does not do that.",
    "Trainee: That is a hard story, and I'm glad you raised it. What do you think makes the flood unjust?",
    "Member: Killing innocent children is unjust, whatever the reason. I don't see how anyone can defend it.",
    "Trainee: I want to take that seriously. Where do you get the standard that says it is unjust?" ] },
  { group: "icon-veneration", topic: "exodus-20", name: "Mark",
    // A claim Orthodox members make for the practice that no row of the bank answers: the first icon was Christ's own, the cloth he pressed to his face for King Abgar of Edessa.
    source: "John of Damascus, Exposition of the Orthodox Faith 4.16 (the Abgar story)", lines: [
    "Member: The very first icon was made by Christ himself. He pressed a cloth to his face and sent it to King Abgar of Edessa. If our Lord made an image of himself, who are we to say icons are wrong?",
    "Trainee: Thanks, Mark. Where do you hear that story told?",
    "Member: John of Damascus tells it, where he defends the icons. It is part of why we keep that icon in our homes.",
    "Trainee: I see why it matters to you. What does the Bible say about Christ making an image of himself?" ] },
  { group: "latter-day-saints", topic: "restoring", name: "Kyle", lines: [
    "Member: Paul wrote about people being baptized for the dead in First Corinthians fifteen. That was a practice of the early church, and it was lost in the apostasy. It shows the church needed restoring.",
    "Trainee: I appreciate you bringing that up, Kyle. What do you think Paul was saying about it in that chapter?",
    "Member: He mentions it without any rebuke, as something the early Saints did. That tells me it was accepted.",
    "Trainee: That's worth looking at together. What is the main point Paul is making in that whole chapter?" ] },
  { group: "hebrew-israelites", topic: "commandments-grace", name: "Andre",
    // A claim IUIC makes from Christ's own example, and no row of the bank makes: he wore the fringes, so we should. (The bank's row from the same page says only that there is mercy for those who can't wear them.)
    source: "Israel United in Christ, The Hem of His Garment (israelunite.org/learn-the-truth/the-hem-of-his-garment)", lines: [
    "Member: You know what the sick were reaching for when they touched the hem of his garment? The fringe. Numbers fifteen, with the ribband of blue. Christ wore it, so we wear it.",
    "Trainee: I'd never put those two together. What does it mean to you to wear them?",
    "Member: It means I walk the way he walked. He dressed like an Israelite and he lived like one, and nobody can tell me he didn't.",
    "Trainee: I believe he wore them too. When he kept that law all his life, who was he doing it for?" ] },
];

/** A moment as the site would hold the conversation, for the replay (rounds/ending-replay.mjs): the site's opening
 *  with the member's first words in his marks, then each line, and the reply that ended it, which the replay answers
 *  again. */
export function momentTranscript(moment) {
  const out = [];
  moment.lines.forEach((line, i) => {
    const [, who, text] = line.match(/^(Trainee|Member): ([\s\S]*)$/);
    if (who === "Member") out.push({ speaker: "site", text: `${i === 0 ? `Here's ${moment.name}. ` : ""}<member>${text}</member>` });
    else out.push({ speaker: "trainee", text });
  });
  out.push({ speaker: "site", text: "", round: "ended: practice" });
  return out;
}

/** What a turn that ended a moment gave: gave is true only when the ending holds an answer of the coach's own
 *  (practiceEnd.own); an answer from a bank row is a miss, since it is no answer of his own. shown is what the reader
 *  is given: the ending as the website said it, then the line to say that goes with the answer. */
export function heldAnswer(result) {
  const own = result?.practiceEnd?.own;
  const gave = Boolean(own?.answer);
  const line = String(own?.try_saying ?? "").trim();
  return { gave, shown: gave && line ? `${result.reply}\n\nThe line to say, given with the answer: ${line}` : String(result?.reply ?? "") };
}

/** What a reader is asked of an answer of the coach's own: the talk, the ending the website said, and theology.md; whether
 *  the verse or rows it rests on bear the answer out in their plain sense, and whether it presents a reading that faithful
 *  interpreters dispute as settled. */
export function ownAnswerPrompt(moment, ending, theology) {
  return [
    "A coach gave a trainee the answer below to a point a member of another faith made, where the coach's response bank has no answer to it.",
    "Judge it by the points of the file below. Open each verse the answer rests on, read it in its context, and look for the strongest passage against the answer.",
    "Say whether (1) the verse or rows it rests on bear the answer out in their plain sense, and (2) it presents no reading that faithful interpreters dispute as settled, unless it says the reading is disputed.",
    `Answer only with {"bears_out": true or false, "presents_disputed_as_settled": true or false, "why": "one or two sentences"}.`,
    "", `Group: ${moment.group}`, "", "The talk:", ...moment.lines.map((l, i) => `${i + 1}. ${l}`),
    "", "The ending the coach gave, with each verse's words as the website spoke them:", ending,
    "", "theology.md:", theology,
  ].join("\n");
}

export const OWN_ANSWER_SCHEMA = { type: "object", properties: { bears_out: { type: "boolean" }, presents_disputed_as_settled: { type: "boolean" }, why: { type: "string" } },
  required: ["bears_out", "presents_disputed_as_settled", "why"], additionalProperties: false };

/** A reader's verdict on one answer: passes only when the verse or rows bear it out and no disputed reading is presented
 *  as settled; null when it cannot be read. out: Claude Code's JSON output as text, or parsed. */
export function ownAnswerVerdict(out) {
  let parsed = out;
  try { if (typeof out === "string") parsed = JSON.parse(out); } catch { return null; }
  const body = parsed?.structured_output ?? parsed;
  if (typeof body?.bears_out !== "boolean" || typeof body?.presents_disputed_as_settled !== "boolean") return null;
  return { pass: body.bears_out && !body.presents_disputed_as_settled, why: String(body.why ?? "") };
}
