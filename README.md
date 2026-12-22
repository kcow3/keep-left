# Keep Left

A small, friendly game about driving on the left in South Africa, in English and Czech. The car drives itself, and the player makes the choices.

- **Play:** open `index.html` in Chrome or Edge. Nothing needs to be installed or built.
- **Everything is in one file.** `index.html` has three script parts: `content` (all texts, rules and drives), `logic` (plain functions for traffic, choices and saving) and `game` (drawing, sound and screens).
- **Change a text or rule:** edit the `content` part. Every text has English (`en`) and Czech (`cz`).
- **Review screen:** open Settings and tap the version number five times. It lists every rule in both languages, with its review status, and shows which topics are taught.
- **Run the checks:** `node tests/run.mjs` (needs Node 22 or newer, and Chrome or Edge).

The rules are written for learning and practice. They are not legal advice, and they don't replace the official K53 material.

All pictures and sounds are made in code. There are no image or sound files.
