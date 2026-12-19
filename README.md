# Bookworm

Real-time vocabulary race for 1-10 players. Cloudflare Worker + Durable Object (one per room), static front end.

    npx wrangler dev        # test locally at http://localhost:8787
    npx wrangler deploy     # manual deploy (pushing to main deploys automatically)

## How a game works
- Someone creates a room and shares the invite link. The first player in is the host; if they leave, the next player takes over.
- The host picks the settings in the lobby: quiz languages and difficulties (one or more of each; words are mixed),
  the language the answers are shown in, whether the difficulty and an example sentence are shown during the quiz, time per word (5-30 s), rounds (3-30) and the pause after each answer
  (¼ to 1× the time per word, at least 2 s).
- After each word, everyone sees who picked what and a countdown to the next word. When every connected player
  presses Skip wait, the next word starts at once.
- Everyone can go Back to lobby from the end screen when they're ready (the results stay put for the others); when
  the host goes back, the settings open up again. Exit room in the lobby frees your seat.
- The end screen has a leaderboard with each player's A/B/C/D answer per question, a list of the words with the right
  answer, meaning and etymology, and a button that copies it all (tab-separated, so it pastes into a spreadsheet).

## Offline solo version
The landing page links to `/bookworm-offline`, a single HTML file with the game and every word list inlined,
for solo play without internet. `scripts/build-offline.mjs` builds it into `public/bookworm-offline.html`
(git-ignored); wrangler runs that script before `wrangler dev` and `wrangler deploy` (`[build]` in wrangler.toml).
The game logic lives in `src/game.js`, shared by the server (`src/index.js`) and the offline file.

## Word lists
`src/words/en.js`, `zh.js`, `ja.js`: each entry has meanings in English, Traditional Chinese and Japanese, plus an
etymology in English. `src/words/examples.js` has one example sentence per word, in the word's own language, with
the word in [brackets]. Categories are listed in `src/words/index.js`. `node scripts/check-data.mjs` checks the lists
and runs before every deploy. JLPT levels are approximate: there has been no official JLPT word list since 2010.
