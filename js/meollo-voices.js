/**
 * ============================================================================
 * MEOLLO VOICES (js/meollo-voices.js)
 * ----------------------------------------------------------------------------
 * Plain data, no behaviour:
 *   - PERSONAS         the four translation voices (speech pitch / rate, which
 *                      installed system voices to prefer, and a preview line)
 *   - INTENT_METADATA  the four built-in meanings (label, short pill name, emoji)
 *   - PHRASE_TEMPLATES what each persona says for each meaning. Placeholders:
 *                      {owner}, {cat}, {intent}
 * Loaded before js/meollo-app.js, which does the speaking.
 * ============================================================================
 */


/** Built-in meanings. "short" is the one-word label used on the correction pills. */
const INTENT_METADATA = {
  hungry: { label: "Hungry / Feed Me", short: "Hungry", emoji: "🍗" },
  outside: { label: "Let Me Outside", short: "Outside", emoji: "🚪" },
  litter: { label: "Clean Litter Box", short: "Litter", emoji: "🧹" },
  attention: { label: "Play / Attention", short: "Play", emoji: "🧶" }
};

/** Voices. Spoken via the Web Speech API; the closest installed system voice is used. */
const PERSONAS = {
  narrator: {
    emoji: "🎙️",
    short: "Narrator",
    name: "The Distinguished Narrator",
    pitch: 0.65,
    rate: 0.85,
    voiceHints: ["Daniel", "Arthur", "Google UK English Male", "Microsoft George", "Alex", "Fred", "Male"],
    preview: (cat, owner) => `In the quiet kitchen of ${owner}, ${cat} contemplates the tragic emptiness of his food bowl.`
  },
  butler: {
    emoji: "🎩",
    short: "Butler",
    name: "Grumpy Victorian Butler",
    pitch: 0.90,
    rate: 0.95,
    voiceHints: ["Google UK English Male", "Daniel", "Arthur", "Oliver", "UK English", "British"],
    preview: (cat, owner) => `Begging your pardon, Master ${owner}, but ${cat} insists his accommodations are dreadfully subpar.`
  },
  shakespeare: {
    emoji: "🎭",
    short: "Shakespeare",
    name: "Dramatic Shakespearean Actor",
    pitch: 1.15,
    rate: 1.05,
    voiceHints: ["Google UK English Male", "Daniel", "Victoria", "Kate", "English"],
    preview: (cat, owner) => `O cruel fate! Hark, ${owner}! Thy noble beast ${cat} doth cry unto the heavens!`
  },
  teenager: {
    emoji: "🙄",
    short: "Teenager",
    name: "Sassy Teenager",
    pitch: 1.35,
    rate: 1.15,
    voiceHints: ["Samantha", "Google US English", "Zira", "Jenny", "Female", "Victoria"],
    preview: (cat, owner) => `Ugh, ${owner}, literally stop ignoring me right now. Like, hello? I'm talking to you.`
  }
};

const PHRASE_TEMPLATES = {
  hungry: {
    narrator: [
      "Hey {owner}, I'm hungry. Feed me.",
      "{owner}, the bottom of my bowl is visible. This is an unforgivable tragedy.",
      "Another hour passes, and still {owner} has failed to provide the salmon."
    ],
    butler: [
      "Master {owner}, luncheon is severely overdue. Shall I summon the chef, or will you handle the kibble?",
      "I hate to be a bother, {owner}, but my dish appears to be scandalously empty.",
      "Ahem. Dinner service was scheduled three minutes ago, {owner}."
    ],
    shakespeare: [
      "O {owner}! My stomach wails a tragic sonnet of starvation! Bring forth the feast!",
      "To starve, or to be fed by {owner}—that is the question!",
      "Hark! The bowl is bare, and my nine lives fade away without treats!"
    ],
    teenager: [
      "Bro, {owner}, I'm literally starving. Put food in the bowl, it's not that hard.",
      "OMG {owner}, I haven't eaten in like twenty minutes. Are you trying to ruin my life?",
      "Hello? {owner}? Food. Now. Please and thank you."
    ]
  },
  outside: {
    narrator: [
      "Hey {owner}, let me outside. The squirrels are plotting again.",
      "{owner} holds the power to open the portal to the backyard, yet hesitates.",
      "Open the door, {owner}. Adventure calls my name."
    ],
    butler: [
      "If you would be so kind, {owner}, I require immediate access to the estate grounds.",
      "Master {owner}, the patio door remains stubbornly closed. Rectify this at once.",
      "I wish to inspect the perimeter, {owner}. Kindly operate the doorknob."
    ],
    shakespeare: [
      "Unbar the gates, good {owner}! Let me roam the wild meadows beyond this glass!",
      "What light through yonder sliding door breaks? Open it, {owner}, so I may immediately walk back in!",
      "Free me from this carpeted prison, {owner}!"
    ],
    teenager: [
      "{owner}, open the door! I need fresh air, I'm totally suffocating in here.",
      "Like, why is this door even closed, {owner}? Let me out!",
      "Come on {owner}, open up. Actually wait—okay yeah, open it."
    ]
  },
  litter: {
    narrator: [
      "Hey {owner}, clean my litter box! Don't be lazy!",
      "A refined creature cannot be expected to use such facilities, {owner}.",
      "{owner}, sanitation duties await your immediate attention."
    ],
    butler: [
      "Master {owner}, the powder room is in a most dreadful state. Kindly attend to it.",
      "I must insist you scoop the box immediately, {owner}. Standards must be maintained.",
      "Ahem, {owner}. Housekeeping is urgently required in the facilities."
    ],
    shakespeare: [
      "Something is rotten in the state of my litter box, {owner}! Cleanse it forthwith!",
      "Away, foul odors! {owner}, wield thy scoop and restore honor to my corner!",
      "O wretched box! I refuse to step foot within until {owner} makes it pristine!"
    ],
    teenager: [
      "Ew, {owner}, gross! Go clean my litter box right now, I'm not even kidding.",
      "Seriously {owner}? That box is tragic. Do your job.",
      "Uh, {owner}, major red flag—my litter box needs scooping ASAP."
    ]
  },
  attention: {
    narrator: [
      "Hey {owner}, drop what you're doing and admire me.",
      "The human stares at a glowing rectangle while {cat} demands chin scratches.",
      "{owner}, it is time for vigorous laser-pointer cardio."
    ],
    butler: [
      "Master {owner}, I have penciled you in for fifteen minutes of mandatory head scratches.",
      "You appear terribly distracted, {owner}. Allow me to sit directly on your keyboard.",
      "Entertainment is requested in the parlor, {owner}."
    ],
    shakespeare: [
      "Bestow upon me thy gentle pets, sweet {owner}, lest I perish of boredom!",
      "Look upon me, {owner}! Am I not the most majestic creature in all the realm?",
      "Cast aside thy work, {owner}, and dangle the sacred feather!"
    ],
    teenager: [
      "Pay attention to me, {owner}! Why are you ignoring me? Pet me right now!",
      "Bored! So bored! {owner}, entertain me immediately.",
      "Excuse me {owner}, I'm literally right here being adorable."
    ]
  },
  default: {
    narrator: [
      "Hey {owner}, I am making a very specific request regarding: {intent}.",
      "{owner}, surely you understand that {cat} requires {intent} immediately."
    ],
    butler: [
      "Master {owner}, I am formally requesting {intent} at your earliest convenience."
    ],
    shakespeare: [
      "Hear my plea, O {owner}! My heart desires {intent}!"
    ],
    teenager: [
      "Ugh, {owner}, I obviously want {intent}. Duh!"
    ]
  }
};
