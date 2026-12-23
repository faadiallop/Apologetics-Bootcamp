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
