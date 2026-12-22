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
