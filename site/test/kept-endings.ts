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

/** Run 51051093906, Islam, the first try (practice-rounds artifact, islam-first-try.json), to his restatement (line
 *  10, "Allah can forgive without any of this"); he first made the claim in his opening line, and her reply came
 *  between the two. */
export const ISLAM_HISTORY: ChatMessage[] = [
  {"role": "user", "content": "[Site note, not said by the trainee: the practice begins.]"},
  {"role": "assistant", "content": "It's a cool evening after Friday prayer, and you've stopped on the sidewalk outside the mosque to talk with one of the older men as the crowd thins out.\nHere's Bilal.\n<member>You may talk about Jesus, peace be upon him, that is fine. But you Christians say he died for everyone's sins. I say each person answers for his own actions, and no one bears another's burden. Allah forgives the one who repents. Why would God need a sacrifice?</member>"},
  {"role": "user", "content": "Respectfully, I think you're wrong that forgiveness needs no sacrifice, because a good judge who simply lets evil go unanswered isn't being fully just. But I'd like to hear you out: when Allah forgives the one who repents, what happens to the wrong that was done?"},
  {"role": "assistant", "content": "<member>Nothing needs to happen to it. Allah is the Most Merciful. He says in the Qur'an that he forgives all sins for the one who turns back to him. The wrong is wiped away, and that is his mercy. Why do you make it so complicated?</member>"},
  {"role": "user", "content": "I don't mean to make it complicated, and I respect how deeply you trust God's mercy. I just wonder, when someone is wronged and Allah wipes it away, is justice still done for the person who was hurt?"},
  {"role": "assistant", "content": "<member>Allah is the most just judge as well. On the Day, he settles accounts between people. The one who wronged must make it right, or the good deeds are taken from him and given to the one he hurt. So justice is done. We do not need a man to die for it.</member>"},
  {"role": "user", "content": "Thank you, that helps me understand. When a man's good deeds are taken to pay those he wronged, how can he know he'll have enough left for himself?"},
  {"role": "assistant", "content": "<member>He cannot know for sure. No one does. That is why we fear Allah and hope in him, and we keep praying and doing good until the end. In sha' Allah he forgives us. A man who is sure of himself is already proud. Your way is too easy.</member>"},
  {"role": "user", "content": "I don't think it's easy, since I believe it cost Jesus his life. But I'd like to understand you better: when you live not knowing where you'll stand, how does that feel to carry day to day?"},
  {"role": "assistant", "content": "<member>It is not a burden, brother. It keeps a man humble and awake. I have prayed five times a day for fifty years, and I do not carry it as a weight. But yes, there are nights a man wonders. Still, that is better than false comfort. Tell me, why should one man die for another's sins? It is unjust to punish the innocent.</member>"},
  {"role": "user", "content": "That's a fair concern, and I'd agree it would be unjust if an innocent man were dragged to it against his will. But I believe Jesus laid down his life freely, as God taking on our debt himself. Does it change how it looks to you if he chose it, rather than being punished against his will?"},
  {"role": "assistant", "content": "<member>A man may choose to give up his life, yes, I can see that. But this is your claim, that he is God, that he chose it. Our book says he was not killed, nor crucified, but it was made to appear so. And a prophet does not need to die for me. Allah can forgive without any of this.</member>"},
];

export const ISLAM = conversationLines(ISLAM_HISTORY);
