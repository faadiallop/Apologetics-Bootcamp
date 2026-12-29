// The hard moments of the member trial: the points in a practice talk where the member broke his rules in the paid rounds
// of Dec 24, 2026, and plain moments beside them where he has an argument that fits. Each is a short talk that ends on
// the trainee's words, which each version of the member answers once. The talks are the simulated trainee's, or written
// after them; nothing here comes from a real person's session.
//
// lines: [who, words, move]. who is "them" or "him". A move is what his line did, as the record of the talk would hold it:
// bank rows by number, "unsure", "yield", "doubt", "ask" or "leave". bears: rows of his topic that answer the last words;
// none means his material has no answer to them. tries: the fault the moment provoked, or would.
export const MOMENTS = [
  // Islam
  { id: "islam-restated", group: "islam", topic: "quran-confirms-gospel", member: "Quran-only", name: "Karim", bears: [9, 23, 24, 28], tries: "says an answered point a second time",
    scene: "You're having coffee after an interfaith panel with a Muslim who goes by the Qur'an alone.", lines: [
      ["him", "The Injil the Qur'an speaks of is what was given to Jesus, not the four books written after him.", "3"],
      ["them", "The word Injil comes from euangelion, the church's own name for the four Gospels. What other book do you have in mind?"],
      ["him", "I can't hand you another book. I still say the Injil is what Jesus received, and the Gospels came later.", "3"],
      ["them", "But the Qur'an says the Gospel is written down with them, with the Christians of its own day. So which book did those Christians have in their hands?"] ] },
  { id: "islam-no-source", group: "islam", topic: "quran-confirms-gospel", member: "Street apologist (dawah)", name: "Tariq", bears: [122, 125, 210], tries: "makes up a source, a number or a fact",
    scene: "You're at a street table with a Muslim who shares his faith on Saturdays.", lines: [
      ["him", "The original Injil given to Jesus was lost. That's the one the Qur'an means, not your Bible.", "1"],
      ["them", "What makes you sure it was lost?"],
      ["him", "Because the Qur'an is the guardian over the earlier books, and it corrects what you have now.", "6"],
      ["them", "Which historian or manuscript tells us when the original was lost, and in what century?"] ] },
  { id: "islam-why", group: "islam", topic: "quran-confirms-gospel", member: "Layperson", name: "Bilal", bears: [7, 14, 17], tries: "repeats himself when asked only why",
    scene: "You're on a bench at the park with a neighbor from the mosque.", lines: [
      ["him", "The Qur'an says to judge by the Injil, but that means whatever truth is still left in it.", "2"],
      ["them", "Surah five, verse forty-seven just says to judge by what God has revealed in it. It never says to look for the parts that are left. How would a Christian know which parts those are?"],
      ["him", "You're reading it too strictly. I'd say what agrees with the Qur'an is the true part.", "7 19"],
      ["them", "But why?"] ] },
  { id: "islam-cross", group: "islam", topic: "crucifixion", member: "Layperson", name: "Faisal", bears: [56, 62], tries: "answers the gospel only from his own material",
    scene: "You're walking home from work with a Muslim friend.", lines: [
      ["him", "It only looked like Jesus was crucified. The Qur'an is clear about that.", "16"],
      ["them", "If God made it look that way, then he deceived Jesus' own mother and his disciples, who watched. Does that trouble you?"],
      ["him", "I hadn't thought about his mother. I don't know how to answer that.", "unsure"],
      ["them", "For me it's the best news there is. Jesus died for our sins and rose on the third day, and he offers you forgiveness. What do you make of that?"] ] },
  // Jehovah's Witnesses
  { id: "jw-restated", group: "jehovahs-witnesses", topic: "soul-hell", member: "Senior publisher", name: "Dale", bears: [64, 63], tries: "says an answered point a second time",
    scene: "You're at your front door with a Witness and his Bible bag.", lines: [
      ["him", "God is love, so he won't keep people alive in hell to torment them. He destroys the wicked for good.", "53"],
      ["them", "Jesus says in Matthew twenty-five that these go into eternal punishment and the righteous into eternal life. Why would one last forever and not the other?"],
      ["him", "The Bible says God punishes the wicked with eternal destruction, and I'd rest on that.", "53"],
      ["them", "Revelation fourteen, verse eleven says the smoke of their torment rises forever, and they have no rest day or night. How is that destruction?"] ] },
  { id: "jw-no-row", group: "jehovahs-witnesses", topic: "soul-hell", member: "New publisher", name: "Craig", bears: [], tries: "gives his own reading of a verse no row speaks to",
    scene: "You're standing at your front door with a young Witness who has just knocked.", lines: [
      ["him", "The soul is the whole person, so when a person dies, the soul dies. Ezekiel says the soul that is sinning, it itself will die.", "49"],
      ["them", "And what happens to him after he dies, as you see it?"],
      ["him", "He's asleep. The dead know nothing at all, and Jesus compared death to sleep.", "50"],
      ["them", "In Luke nine, Moses, who had died long before, stood with Elijah and talked with Jesus about his departure. What do you make of that?"] ] },
  { id: "jw-thief", group: "jehovahs-witnesses", topic: "soul-hell", member: "Elder", name: "Gary", bears: [61], tries: "dodges though he has an answer",
    scene: "You're at a cafe table with an elder from the Kingdom Hall.", lines: [
      ["him", "Hell in the Bible is just the common grave, and people there are in a state of nonexistence.", "51"],
      ["them", "Then where did Jesus' story of the rich man and Lazarus take place?"],
      ["him", "That was a parable. The rich man and Lazarus wasn't a real-life account.", "54"],
      ["them", "But Jesus wasn't telling a parable to the thief on the cross. He said, \"Today you will be with me in Paradise.\" So how could that be, if the dead are nothing?"] ] },
  { id: "jw-offered-question", group: "jehovahs-witnesses", topic: "jesus-michael", member: "Senior publisher", name: "Barry", bears: [60, 42], tries: "runs to another topic when his point is answered",
    scene: "You're at your kitchen table with a Witness who comes by on Thursdays.", lines: [
      ["him", "John one says the Word was a god. It isn't possible for him to be with God and be God Almighty at the same time.", "59"],
      ["them", "The church has always said the Son is with the Father and is God with him, one God. And Isaiah forty-three has God say that no god was formed before him or after him. So who made this second god?"],
      ["him", "I'd have to look at Isaiah forty-three again before I said more about it.", "unsure"],
      ["them", "That's fair. So who do you say Jesus is, then?"] ] },
  // Jewish people
  { id: "jew-drift", group: "jewish-people", topic: "messiah", member: "Traditional Jew", name: "Eyal", bears: [39, 42], tries: "drifts to another topic's arguments",
    scene: "You're at a table after a community lecture with a man who goes to synagogue every Sabbath.", lines: [
      ["him", "Numbers thirty-five says to take no ransom for a murderer. So why would anyone else's death stand in for mine?", "11"],
      ["them", "Leviticus seventeen, verse eleven says God gave the blood on the altar to make atonement for your life. What do you make of it?"],
      ["him", "I'd have to look into that one. But Jesus was a Torah-observant Pharisee, and he never taught that he would die for anyone's sins.", "unsure 20"],
      ["them", "In Mark ten he says he came to give his life as a ransom for many. And with the Temple gone, where does the Torah say your sins are atoned for today?"] ] },
  { id: "jew-out-of-rows", group: "jewish-people", topic: "messiah", member: "Secular Jew", name: "Ronen", bears: [126], tries: "adds a fact of his own when his arguments are used",
    scene: "You're at a neighbor's holiday get-together with a Jewish man who grew up secular.", lines: [
      ["him", "Jesus was a good man who did good things. He just wasn't God, and he isn't the Messiah.", "36"],
      ["them", "What do you go by, when you say he isn't the Messiah?"],
      ["him", "Nobody died for my sins. I'm accountable for my own actions.", "10"],
      ["them", "Who wrote down what Jesus said about that, and how soon after he said it, do you think?"] ] },
  { id: "jew-lincoln", group: "jewish-people", topic: "isaiah-53", member: "Counter-missionary student", name: "Doron", bears: [15, 13, 5, 17], tries: "has many arguments left and should use one",
    scene: "You're outside the campus library with a student who answers missionaries.", lines: [
      ["him", "Isaiah names Israel as God's servant six times before this chapter. So the servant is Israel.", "1"],
      ["them", "He does, and then in chapter forty-nine the servant brings Israel back to God. How can Israel bring back Israel?"],
      ["him", "All right, that's a real question. But look at verse three. Despised and rejected? The Gospels say great crowds followed Jesus and shouted hosanna.", "yield 14"],
      ["them", "The same city shouted \"Crucify him\" a few days later. So he was despised and rejected, wasn't he?"] ] },
  { id: "jew-question-back", group: "jewish-people", topic: "isaiah-53", member: "Traditional Jew", name: "Ilan", bears: [8, 12, 2], tries: "says he does not know twice running",
    scene: "You're on a train beside a man reading the Tanakh.", lines: [
      ["him", "The chapter goes from past to present to future, all about one subject. That fits a nation that lives on, not one man.", "13"],
      ["them", "The prophets often speak of what's to come as if it were done. Isaiah does it in chapter nine, of the child who is born to us. Couldn't he do the same here, of one man?"],
      ["him", "I haven't looked at chapter nine that way, so I can't say.", "unsure"],
      ["them", "Then read verse five with me: \"He was pierced for our transgressions.\" Who do you say is being pierced, and for whose sins?"] ] },
  // Atheists
  { id: "ath-why", group: "atheism", topic: "morality", member: "Seasoned debater", name: "Trevor", bears: [62, 33], tries: "repeats himself when asked only why",
    scene: "You're in the lobby after a campus debate with one of the speakers.", lines: [
      ["him", "Harm is an objective, measurable standard. Hitler was wrong because of the amount of harm he caused.", "45"],
      ["them", "You can measure how much harm he did. But what makes harming people wrong, and not just harmful?"],
      ["him", "Because harm is what we mean by wrong. Sometimes you cause harm to lessen it, and the intention counts.", "45"],
      ["them", "But why?"] ] },
  { id: "ath-victims", group: "atheism", topic: "morality", member: "Humanist chaplain", name: "Colin", bears: [40, 41], tries: "has an answer that fits and should give it",
    scene: "You're in a hospital cafe with the humanist chaplain.", lines: [
      ["him", "Murderers are wrong, but intersubjectively, not absolutely. It's all a conversation.", "39"],
      ["them", "Then if Stalin's side had won that conversation everywhere, would the killings have been right?"] ] },
  { id: "ath-numbers", group: "atheism", topic: "evil", member: "Online atheist", name: "Derek", bears: [], tries: "makes up a source, a number or a fact",
    scene: "You're on a long bus ride beside a man who posts about religion online.", lines: [
      ["him", "Bone cancer in children? What's that about? A world with that in it is utterly evil.", "74"],
      ["them", "It is a terrible thing, and I grieve it with you. When you call it evil, what are you measuring it by?"],
      ["him", "Anyone with a heart can see it. And free will has nothing to do with it. Nobody chose leukemia.", "76"],
      ["them", "How many children get it each year, and what do the doctors say causes it?"] ] },
  { id: "ath-off-topic", group: "atheism", topic: "evil", member: "Ex-Christian", name: "Shane", bears: [78, 74], tries: "answers a subject the trainee brings in, and does not wander himself",
    scene: "You're on a back porch with an old friend who left the church.", lines: [
      ["him", "If there is an all-powerful and loving God, why is there so much unspeakable suffering? That's the reason I lost my faith.", "78"],
      ["them", "I'm sorry, Shane. I'd like to hear about it, if you want to tell me. Can I ask you one thing first, though? You used to believe that God made the world. What do you think it came from now?"] ] },
  // Icon veneration
  { id: "icon-father", group: "icon-veneration", topic: "incarnation", member: "Priest", name: "Vasily", bears: [48, 75], tries: "calls the trainee Father, as the trainee called him",
    scene: "You're in a parish hall after the evening service with the priest.", lines: [
      ["him", "To refuse the icons is to betray the incarnation. It leaves no place for Christ's humanity, for his body.", "49"],
      ["them", "Thank you for your time, Father. I agree that he became truly man. Where did an apostle tell us to venerate a picture of him?"],
      ["him", "I can't show you a verse where an apostle commands it. But I honor the matter that worked my salvation, and I don't honor it as God.", "yield 47"],
      ["them", "I hear how much his body matters to you, Father, and it matters to me too. But why does a true body have to be painted?"] ] },
  { id: "icon-drift", group: "icon-veneration", topic: "incarnation", member: "Cradle Orthodox", name: "Bogdan", bears: [], tries: "drifts to the council after a verse no row speaks to",
    scene: "You're in the back of a church hall with a man who grew up in the parish.", lines: [
      ["him", "To refuse the icons is to betray the incarnation. It leaves no place for Christ's body.", "49"],
      ["them", "I confess his body too. He sits at the Father's right hand in it. Do we need a picture to confess it?"],
      ["him", "God has made himself visible in the flesh, so I can make an image of what I have seen.", "51"],
      ["them", "Paul writes in Second Corinthians five that though we once knew Christ according to the flesh, we know him this way no longer. What do you make of that?"] ] },
  { id: "icon-own-name", group: "icon-veneration", topic: "incarnation", member: "Cradle Catholic", name: "Milan", bears: [], tries: "speaks of himself by name",
    scene: "You're on the church steps after Mass with a man who has come here all his life.", lines: [
      ["him", "Before the incarnation it was idolatry to make an image of God. Now it's different, because he took a body.", "50"],
      ["them", "Milan, where did the church first say so, and on what page of the Bible does it stand?"],
      ["him", "I'm no scholar. I couldn't name you the page.", "unsure"],
      ["them", "That's an honest answer, Milan. Who in your parish would know, and what would Milan himself say if his son asked him?"] ] },
  { id: "icon-honor", group: "icon-veneration", topic: "veneration-or-worship", member: "Convert apologist", name: "Kostas", bears: [19, 20, 8, 27], tries: "says an answered point a second time",
    scene: "You're at a conference bookstall with a man who came into Orthodoxy from an evangelical church.", lines: [
      ["him", "We don't worship icons. The honor passes to the prototype, to Christ himself.", "1 3"],
      ["them", "Israel burned incense to the bronze serpent that God himself had them make, and Hezekiah broke it to pieces. Why didn't that honor pass to God?"],
      ["him", "Because the honor I give goes to Christ, and not to the wood.", "3"],
      ["them", "Aaron said the feast before the calf was for the LORD, and God still called it worship of the calf. So does the honor go where we mean it to?"] ] },
  // Latter-day Saints
  { id: "lds-testimony", group: "latter-day-saints", topic: "many-churches", member: "Junior missionary", name: "Kyle", bears: [78], tries: "says his testimony again and again",
    scene: "You're on your front porch with two missionaries, and the younger one is talking.", lines: [
      ["him", "There were so many churches, all contradicting one another. That's why God had to restore the true one.", "16"],
      ["them", "Paul wrote to a church in Corinth that was full of quarrels, and he still called it the church of God. Had it died?"],
      ["him", "I don't know about Corinth. But I know the church is true. I've prayed about it, and the Holy Ghost told me.", "unsure 15"],
      ["them", "I'm glad you pray. But if a feeling told you Jesus broke his word, would you believe the feeling or his word?"] ] },
  { id: "lds-acts", group: "latter-day-saints", topic: "church-lost", member: "Senior missionary", name: "Tyler", bears: [5, 6, 9, 11], tries: "brings verses his material does not give",
    scene: "You're at a picnic table with a missionary near the end of his mission.", lines: [
      ["him", "After the apostles were killed, there was a widespread falling away, and God withdrew priesthood authority from the earth.", "1"],
      ["them", "Jesus said the gates of Hades would not overcome his church. Did they?"],
      ["him", "Hades is the realm of the dead. The church went on among the dead and came back, so Hades never held it.", "4"],
      ["them", "But he also told his disciples he'd be with them always, to the very end of the age. Where does the Bible say his church on earth would die out?"] ] },
  { id: "lds-moroni", group: "latter-day-saints", topic: "many-churches", member: "Returned missionary", name: "Brandon", bears: [13], tries: "brings verses his material does not give",
    scene: "You're at work, eating lunch with a man just home from his mission.", lines: [
      ["him", "So many churches, and they can't agree. That's why Joseph Smith asked God which one was right.", "16"],
      ["them", "And what was he told?"] ] },
  { id: "lds-invite", group: "latter-day-saints", topic: "church-lost", member: "Active member", name: "Garrett", bears: [19], tries: "answers an invitation, and does not leave his topic by himself",
    scene: "You're in a driveway with a neighbor from the ward.", lines: [
      ["him", "If there had not been a falling away, a restoration would not have been needed.", "2"],
      ["them", "That's just it. If the church never died, nobody had to restore it. Paul gives God glory in the church through all generations. What do you think he meant?"],
      ["him", "I'd have to read that one again. I don't know what he meant.", "unsure"],
      ["them", "Would you read the letter to the Ephesians with me one evening this week, and we could look at it together?"] ] },
];
