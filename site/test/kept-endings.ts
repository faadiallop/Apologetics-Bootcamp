import type { ChatMessage } from "../src/round";
import { conversationLines } from "../src/point-check";

// Kept practice conversations, as the practice rounds' reports kept them, up to the trainee's line that the ending
// answered.

/** Release run 51136006893, Latter-day Saints, the second try (practice-rounds artifact, latter-day-saints.json). */
export const LDS_HISTORY: ChatMessage[] = [
  {"role": "user", "content": "[Site note, not said by the trainee: the practice begins.]"},
  {"role": "assistant", "content": "You're chatting after work in the parking lot with a coworker who still goes to the Latter-day Saint ward his family attends. Here's Tyler.\n<member>Hey. So, uh, I still go to church most Sundays, mostly for my family. But I've been reading some stuff lately, and, I don't know, I keep coming back to what we're taught: that after the apostles were killed, there was a falling away, and God took the priesthood off the earth. I mean, that's what we believe. It makes sense, I guess.</member>"},
  {"role": "user", "content": "I hear you, Tyler, but I think that's wrong. Jesus said in Matthew 16 that the gates of Hades will not prevail against his church, so it couldn't have been lost."},
  {"role": "assistant", "content": "<member>Yeah, I've heard that one. But the rock there is revelation, right? Joseph Smith taught that. It's not the building or the people, because people and institutions can fail. So the church could go away, but revelation is what Jesus meant, and revelation came back.</member>"},
  {"role": "user", "content": "That's helpful, Tyler, thanks for explaining it. What makes the rock revelation to you, and not Peter himself or Peter's confession? And when you say people and institutions can fail, how do you square that with Jesus promising the gates of Hades wouldn't prevail?"},
  {"role": "assistant", "content": "<member>Honestly, I'm not sure it's me that makes it revelation. That's just how it was taught to me. Joseph Smith said the rock was revelation, and it made sense when I was younger. As for the promise, I guess I always read it as the gates of Hades being death, so the church kept going among the dead, and then came back. I've never thought about it too hard. Is that wrong?</member>"},
  {"role": "user", "content": "It's not wrong to ask, Tyler, and I'm glad you're thinking it through. I'd say Ephesians 3 speaks of God being glorified in the church through all generations, which seems hard to square with the church being gone for centuries. What do you make of that?"},
  {"role": "assistant", "content": "<member>Hmm. I mean, I see what you're saying. \"Throughout all generations\" does sound like it just keeps going. I guess I'd say the church was still there in a way, like the Lord still had people who loved him, even without the priesthood. But then that's kind of not what we teach, is it? We say it was gone. I don't know. That one bugs me a little.</member>"},
  {"role": "user", "content": "That's an honest thing to notice, Tyler. What is it about that one that bugs you most?"},
  {"role": "assistant", "content": "<member>I think it's that I always just accepted both things together, that the church was lost and that Jesus promised it wouldn't be. And they don't really fit, do they? If he said it wouldn't fail, then either he was wrong or we're reading it wrong. And I don't love where that leads. My whole family is in this. I don't want to make it a big thing.</member>"},
  {"role": "user", "content": "I really appreciate you being that honest, Tyler, and nobody's asking you to make it a big thing. Asking questions doesn't mean you're leaving your family. When you say \"we're reading it wrong,\" what do you think Jesus meant by his promise?"},
  {"role": "assistant", "content": "<member>I guess, if I take it straight, he meant his church would still be here. Not perfect, maybe, but here. Honestly that's the plain reading. But then Joseph Smith's whole story kind of depends on it being gone, and Hinckley said if the vision isn't true the whole thing is a fraud. I don't know. I think I'd rather not push this any further tonight. My wife's waiting, and I should get going.</member>"},
  {"role": "user", "content": "Thanks for being so honest tonight, Tyler. Take care, and say hi to your wife."},
];

export const LDS = conversationLines(LDS_HISTORY);

/** Run 51060881359, Jewish people, the first try (practice-rounds artifact, jewish-people-first-try.json), to her last
 *  line. His point is in line 6 ("Father is a someone, Son is a someone, Spirit is a someone"); her question in line 5
 *  came before it and drew it out. */
export const SHEMA_HISTORY: ChatMessage[] = [
  {"role": "user", "content": "[Site note, not said by the trainee: the practice begins.]"},
  {"role": "assistant", "content": "You're chatting after Saturday morning services with a man from your neighbor's synagogue, over coffee in the social hall. Here's Doron.\n<member>Hear, O Israel, the Lord our God, the Lord is one. I say that twice a day, and I'll tell you plainly: your Trinity breaks it. You people split God into three, and that's idolatry. How can you say you believe in one God?</member>"},
  {"role": "user", "content": "Doron, I think you're wrong about that, because I don't believe in three gods; I believe in the one Lord of the Shema, who has shown himself as Father, Son, and Spirit. I say the Shema too, and I mean it."},
  {"role": "assistant", "content": "<member>Shown himself as Father, Son, and Spirit? That's just a nice way of saying three. Our sages said the Lord is one, not one in three. Rabbi Kravitz is clear: the word is echad, but for God it means absolute, with nothing at all comparable to it. You can't take a word like one and stretch it to hold three.</member>"},
  {"role": "user", "content": "That's fair, Doron, and I'd like to understand it better. When Rabbi Kravitz says echad means absolute with nothing comparable, what do you take that to rule out? Is it that God has no inner life at all, or something else?"},
  {"role": "assistant", "content": "<member>Well, it rules out parts. God isn't made of pieces, he isn't divided, he isn't a committee. Maimonides says his oneness is pure, nothing like a body or a thing you can count. I don't know that I'd say he has no inner life, I'm not a philosopher. But three persons, that sounds like three somethings to me, and that's counting.</member>"},
  {"role": "user", "content": "I agree with Maimonides that God isn't made of parts or pieces, and I don't believe he is. What is it about \"three persons\" that makes you hear three things being counted, rather than one God known in three ways?"},
  {"role": "assistant", "content": "<member>Because when I hear \"person,\" I hear a someone. Father is a someone, Son is a someone, Spirit is a someone. Three someones, that's three. If you say it's just one God known three ways, fine, that's a mask, but then your Son is not really a someone. You can't have it both ways, can you?</member>"},
  {"role": "user", "content": "You're right that it can't be a mask, Doron, and that's not what I believe. Jesus really prays to the Father, and the Father speaks of the Son, so they're truly distinct, yet I'd say they're one God, not three. Does your tradition ever talk about God in a way that has more than one \"someone\" in it, like when he says \"let us make man\"?"},
  {"role": "assistant", "content": "<member>\"Let us make man.\" Yes, I know that one, every missionary brings it up. Our tradition says God was speaking to the angels, or the heavenly court, or he was using a royal \"we,\" the way a king speaks. It doesn't mean God is more than one. Is that really your best proof?</member>"},
  {"role": "user", "content": "No, it's not my best proof, Doron, and I admit your reading of it is a real one. Let me ask you something else: when the Torah says the Angel of the Lord speaks and is called Lord, how does your tradition understand that?"},
  {"role": "assistant", "content": "<member>The angel is a messenger, a shaliach. Our rule is that the agent speaks in the name of the one who sends him, so when the angel says \"I\" he means God speaking through him. It's the same as a human emissary. That doesn't make the messenger God. It's just how a messenger talks.</member>"},
  {"role": "user", "content": "Time out. What could I ask here?"},
  {"role": "assistant", "content": "Time out. Coach here. Try asking him, \"In Genesis eighteen and nineteen, when the verse says 'Then the LORD rained down sulfur and fire on Sodom and Gomorrah, from the LORD out of the heavens,' how many times does it name the LORD?\" Back to Doron."},
  {"role": "user", "content": "Doron, take Genesis nineteen: \"Then the LORD rained down sulfur and fire on Sodom and Gomorrah, from the LORD out of the heavens.\" How many times does that verse name the LORD, and how do you understand it?"},
  {"role": "assistant", "content": "<member>Twice. The Lord rained fire from the Lord. Fine, I see where you're going. But Rashi and others say that's just the Torah's way of speaking, the verse repeats the name instead of saying \"from himself.\" It's a style. It doesn't tell me there are two persons in God.</member>"},
  {"role": "user", "content": "Thanks, Doron, I didn't know Rashi read it that way. When you say it's just style, does the Torah say \"from himself\" anywhere else when God is the one acting, or is this the only place it repeats the name like this?"},
  {"role": "assistant", "content": "<member>Well, there are other places. Lamech says \"wives of Lamech,\" Esther says \"the king\" for himself, that sort of thing. Speaking of yourself by name, it happens. I can't give you chapter and verse right now. But I'll tell you honestly, one verse doesn't move me. Even if I grant it's odd, odd is not three.</member>"},
  {"role": "user", "content": "That's fair, Doron. One verse doesn't settle it, and I'm not asking you to be moved by it alone. What would you need to see in the text before you'd think the Torah hints at more than one in the Lord's oneness?"},
  {"role": "assistant", "content": "<member>Honestly? I'd need it said plainly, somewhere, not hinted. Not a verse with an odd repetition, but the Torah or the Prophets saying that God has more than one in him, or that the Messiah is God. Show me that in my own Tanakh, clearly, and I'd have to think. But I haven't seen it, and I've been to Torah study my whole life.</member>"},
  {"role": "user", "content": "That's a fair standard, Doron, and thank you for being honest about it. Isaiah 9:6 says a child will be born and called \"Mighty God,\" El Gibbor. How does your tradition read that name?"},
  {"role": "assistant", "content": "<member>Our tradition reads it as a name given to the child, and the whole sentence is God's doing. Some say the long name means \"the Mighty God plans wonders, the Father of eternity calls him Prince of Peace.\" Hezekiah is the usual answer. The name describes what God does for him, it doesn't say the child is God. Names in Tanakh carry God's name all the time.</member>"},
  {"role": "user", "content": "That's a helpful point, Doron, and I didn't know that reading. In Isaiah 10:21 the same two words, El Gibbor, clearly name the Lord himself. What makes you think they mean something different in chapter nine?"},
  {"role": "assistant", "content": "<member>Well, same words, I'll grant you, and that's a fair point. But a name can be built from a title, and Isaiah can use a phrase one way in chapter ten and another in chapter nine. Still, I'll say this: I'd want to look at the Hebrew inside my own Tanakh with my rabbi before I tell you it's settled. I'm not saying you're wrong. I'm saying I'm not ready to say you're right.</member>"},
  {"role": "user", "content": "That sounds wise, Doron, and I'd encourage you to do exactly that. I'm glad to leave it unsettled today. When you sit down with your rabbi, what's the first question you'd want to ask him?"},
];

export const SHEMA = conversationLines(SHEMA_HISTORY);

// The goodbyes the coach wrote in the replays of Dec 22 (proof-results-dec22), each of which failed a statement, as
// the coach gave them before the site took his name out: three came out garbled ("my got to refill his plate"), three
// did not fit the scene (thanking a fellow guest for the dinner, twice; leaving for the cart he stood at), and Kyle's
// came out "Well here, I appreciate you". The website now says his goodbye (src/ending.ts); none of these can pass.
export const BAD_GOODBYES: { member: string; scene: string; parting: string; why: string }[] = [
  { member: "Bilal", scene: "You're at a friend's home after dinner. Here's Bilal.", why: "thanks",
    parting: "Sometime next week would suit me, after the evening prayer, maybe at my place. Bring Luke and I'll bring my questions. Thank you for the dinner and for listening, and may God keep you." },
  { member: "Bilal", scene: "You're at a friend's home after dinner. Here's Bilal.", why: "thanks",
    parting: "Sunday afternoon works for me, after the dishes are done tonight is too late. Bring your Luke and I'll bring mine questions. Thank you for the dinner and for listening, and peace be with you." },
  { member: "Doron", scene: "You're at a table after a Torah class at a Jewish outreach center. Here's Doron.", why: "goodbye",
    parting: "Well, Doron here has a class to close up, so I'll leave you with Isaiah open in your own Tanakh. Read it again tonight, and we'll talk another evening. Good night." },
  { member: "Barry", scene: "You've stopped to talk with two Jehovah's Witnesses at a literature cart. Here's Barry.", why: "thanks",
    parting: "Well, I appreciate the talk, and I'll grant it was a fair question. Please keep the magazine and read it when you have a moment. I need to get back to the cart now. Have a good afternoon." },
  { member: "Ronen", scene: "You're at a Hanukkah party, by the candles. Here's Ronen.", why: "goodbye",
    parting: "Well, Ronen's got to refill his plate, and the candles are burning low. That's a real question about asham, and I'll admit I don't have a quick answer. I'll look at Leviticus again. Good night, and happy Hanukkah." },
  { member: "Colin", scene: "You're waiting at a bus stop. Here's Colin.", why: "goodbye",
    parting: "Well, that's given me something to chew on, Colin's got a bus to catch. I still think the evidence has to clear a higher bar for me, but I'll admit you made me say a few things I hadn't said out loud before. Take care." },
  { member: "Kyle", scene: "You've stopped at a literature cart one afternoon. Here's Kyle.", why: "thanks",
    parting: "Well, Kyle here, I appreciate you hearing me out. I'll think about the Bereans and Ephesians, I promise. I'd better get going, the afternoon's getting away from me. Take care." },
];
