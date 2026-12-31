import { describe, expect, it } from "vitest";
import { newPracticeSession, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";
import { endingToSay } from "../src/ending";
import type { Ended } from "../src/ending";
import { GROUPS } from "../src/materials";
import { PRACTICE_TOPICS, practiceMembers } from "../src/practice";
import type { GroupId } from "../src/card";

// Blueprint #511, T4: what the website reads aloud in practice sounds like speech.

// C7: the next practice names a person as someone would say it aloud, for every kind of member practice offers.
const SAID_AS: Record<string, string> = {
  "Layperson": "a layperson",
  "Street apologist (dawah)": "a street apologist",
  "Academic": "an academic",
  "Shia (Twelver)": "a Twelver Shia Muslim",
  "Ahmadi": "an Ahmadi",
  "Quran-only": "a Muslim who follows the Qur'an alone",
  "Mosque elder": "a mosque elder",
  "New publisher": "a new publisher",
  "Senior publisher": "a senior publisher",
  "Elder": "an elder",
  "Fading Witness": "a fading Witness",
  "Secular Jew": "a secular Jew",
  "Traditional Jew": "a traditional Jew",
  "Counter-missionary student": "a counter-missionary student",
  "Haredi on the street": "a Haredi Jew on the street",
  "Orthodox outreach (Aish)": "someone from an Orthodox Jewish outreach group",
  "Raised Orthodox, now atheist": "someone raised Orthodox who is now an atheist",
  "Casual unbeliever": "a casual unbeliever",
  "Online atheist": "an online atheist",
  "Philosophy student": "a philosophy student",
  "Ex-Christian": "a former Christian",
  "Humanist chaplain": "a humanist chaplain",
  "Seasoned debater": "a seasoned debater",
  "Scientist-materialist": "a scientist who holds that only matter is real",
  "Contemplative naturalist": "a contemplative naturalist",
  "Agnostic": "an agnostic",
  "Spiritual but not religious": "someone who is spiritual but not religious",
  "Cradle Orthodox": "a cradle Orthodox Christian",
  "Cradle Catholic": "a cradle Catholic",
  "Convert apologist": "a convert apologist",
  "Priest": "a priest",
  "Eastern Catholic": "an Eastern Catholic",
  "Anglo-Catholic": "an Anglo-Catholic",
  "Junior missionary": "a junior missionary",
  "Senior missionary": "a senior missionary",
  "Returned missionary": "a returned missionary",
  "Active member": "an active member",
  "Fading member": "a fading member",
  "Ex-member, done with religion": "a former member who is done with religion",
  "Cultural Sikh": "a cultural Sikh",
  "Gurdwara volunteer": "a gurdwara volunteer",
  "Initiated Sikh": "an initiated Sikh",
  "Student speaker": "a student speaker",
  "Gurdwara reader": "a gurdwara reader",
  "Reformist Sikh": "a reformist Sikh",
  "Convert to Sikhism": "a convert to Sikhism",
  "Doubting Sikh": "a doubting Sikh",
};

describe("the next practice, named as a person would say it aloud", () => {
  for (const group of Object.keys(GROUPS) as GroupId[]) {
    it(`names every kind of member of ${group} as a person`, () => {
      const topic = PRACTICE_TOPICS[group][0];
      for (const member of practiceMembers(group)) {
        const said = endingToSay(group, { end: { reply_to_them: "", next_topic: topic.id, next_member: member } } as unknown as Ended);
        const want = SAID_AS[member];
        expect(want, `${member} has a spoken form`).toBeTruthy();
        expect(said, member).toContain(`${topic.name}" with ${want}.`);
        expect(said, member).not.toMatch(/with an? Orthodox outreach/);
      }
    });
  }
});

// C8: an opening written with a label is spoken without it.
const SETUP = "You're at a literature cart. Here's Tom. <member>Hello there.</member>";
function models(text: string): Models {
  return { async coach(_m, say = () => {}): Promise<CoachReply> { for (let i = 0; i < text.length; i += 3) say(text.slice(i, i + 3)); return { text }; } };
}
const topic = { id: "wonder-icons", name: "Wonder", rows: [1] } as never;

describe("a practice opening written with a label", () => {
  for (const label of ["Scene: ", "**Scene:** ", "Scene - ", "Setting: "]) {
    it(`is spoken without "${label.trim()}"`, async () => {
      const session = newPracticeSession("2026-12-22", topic, "a parishioner");
      let heard = "";
      const result = await takeTurn(session, "Hi.", models(label + SETUP), (t) => { heard += t; });
      expect(heard).toBe(SETUP);
      expect(result.reply).toBe(SETUP);
      expect(session.lines.at(-1)!.text).toBe(SETUP);
    });
  }

  it("is left whole when it has no label, and a later reply that begins with the word is not touched", async () => {
    const session = newPracticeSession("2026-12-22", topic, "a parishioner");
    let heard = "";
    await takeTurn(session, "Hi.", models(SETUP), (t) => { heard += t; });
    expect(heard).toBe(SETUP);
    const later = "<member>Scene: that is what I call it.</member>";
    expect((await takeTurn(session, "Why?", models(later))).reply).toBe(later);
  });
});
