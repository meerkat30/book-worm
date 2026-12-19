# Bookworm

Real-time vocabulary race for 1-10 players. Cloudflare Worker + Durable Object (one per room), static front end.

    npx wrangler dev        # test locally at http://localhost:8787
    npx wrangler deploy     # manual deploy (pushing to main deploys automatically)

## How a game works
- Someone creates a room and shares the invite link. The first player in is the host; if they leave, the next player takes over.
- The host picks the settings in the lobby: quiz language, difficulty (one or more), the language the answers are shown in,
  whether the difficulty is shown during the quiz, time per word (5-30 s), rounds (3-30) and the pause after each answer
  (¼ to 1× the time per word, at least 2 s).
- After each word, everyone sees who picked what and a countdown to the next word.
- The end screen has a leaderboard with each player's A/B/C/D answer per question, a list of the words with the right
  answer, meaning and etymology, and a button that copies it all (tab-separated, so it pastes into a spreadsheet).

## Word lists
`src/words/en.js`, `zh.js`, `ja.js`: each entry has meanings in English, Traditional Chinese and Japanese, plus an
etymology in English. Categories are listed in `src/words/index.js`. `node scripts/check-data.mjs` checks the lists
and runs before every deploy. JLPT levels are approximate: there has been no official JLPT word list since 2010.
