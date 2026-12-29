// Existing After Hours member posts; not database records.
export const BUILTIN_POSTS = {
  "penny": [
    {
      "id": "nurse",
      "title": "Paging Nurse Morningstar ♏",
      "body": "Tonight's look? Nurse Morningstar. The heels are polished, the clipboard is ready, and my bedside manner comes with a wicked smile. ♠\n\nA little white coat, a little purple ink, and a look that says I already know what you're thinking. All dress-up, darling. 💋"
    },
    {
      "id": "velvet",
      "title": "Velvet After Dark ♠",
      "body": "Close the door, turn the lights down, and tell me you can handle a little temptation. 💋\n\nPink satin, wicked company, and just enough mystery to keep you coming back.\n\nPress play, darling. I make no promises about your concentration. 🔥"
    },
    {
      "id": "cover",
      "title": "A little more Penny after dark ♏",
      "body": "The velvet curtain is open, the lights are pink, and the Queen of Spades is waiting. Come on in, beautiful. 💋"
    },
    {
      "id": "throne",
      "title": "A seat at the table",
      "body": "A little velvet, a little candlelight, and an invitation to stay longer than you planned. There is always room for one more at my table. 💋"
    },
    {
      "id": "vault",
      "title": "The Velvet Vault",
      "body": "Every queen needs her circle. A little beauty, a little attitude, and friends who know how to make an entrance. ♠"
    },
    {
      "id": "letter",
      "title": "A note from Penny",
      "body": "Come for the glamour. Stay for the wicked conversation, late-night company, and whatever happens when the lights turn pink. 🖤"
    }
  ],
  "kandy": [
    {
      "id": "spotlight",
      "title": "Meet Kandy",
      "body": "Meet Kandy through her WildCard creator showcase, music, original art and creative projects."
    }
  ],
  "ashley": [
    {
      "id": "spotlight",
      "title": "Meet Ashley",
      "body": "Visit Ashley’s Time Capsule and memorial collection. Her story remains an important part of WildCard DEV."
    }
  ],
  "lucy": [{"id":"spotlight","title":"Meet Lucy","body":"Meet Lucy, WildCard DEV’s Athletic Director. Explore her creative projects and member collections."}],
  "erica": [{"id":"spotlight","title":"Meet Erica","body":"Meet Erica, WildCard DEV’s Director of IT. Explore her creative projects and member collections."}],
  "beth": [{"id":"spotlight","title":"Meet Beth","body":"Beth is Penny’s intern at WildCard DEV. Follow her creative work and behind-the-scenes updates."}],
  "jenna": [{"id":"spotlight","title":"Meet Jenna","body":"Jenna is Penny’s administrative assistant at WildCard DEV. Follow her office updates and creative projects."}],
  "annie": [{"id":"spotlight","title":"Meet Annie","body":"Annie is Erica’s administrative assistant at WildCard DEV. Follow her IT team updates and creative projects."}],
  "ling": [{"id":"spotlight","title":"Meet Ling","body":"Ling is Erica’s head server technician at WildCard DEV. Follow her server-room updates and creative projects."}],
  "jenn": [{"id":"spotlight","title":"Meet Jenn","body":"Explore original AI animations, HeroClix-inspired characters and creative artwork."}]
}
export const builtinPostIds = area => (BUILTIN_POSTS[area] || []).map(p=>p.id)
