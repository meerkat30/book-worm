# Bookworm

Real-time vocabulary race for 1-10 players. Cloudflare Worker + Durable Object (one per room), static front end.

    npx wrangler dev        # test locally at http://localhost:8787
    npx wrangler deploy     # manual deploy (pushing to main deploys automatically)

## How a game works
- The landing page shows the version (`VERSION` in `public/index.html`; v1.0.0 was the first numbered release; each update adds 0.1.0).
- Someone creates a room and shares the invite link. The first player in is the host; if they leave, the next player
  takes over. Between games the host can remove a player (they can rejoin with the link: it isn't a ban).
- Three game modes:
  - **Pick an explanation**: see a word, pick its meaning in the answer language.
  - **Pick a word**: see an explanation in one of the quiz languages, pick the word; the answer language decides
    which words are quizzed. The sample-sentence switch adds the word's sentence with a blank. If an explanation would
    give the word away (a Chinese translation of a Japanese kanji word), the word's own-language explanation is used.
  - **Fill in the blank**: see only a sample sentence with a blank, pick the missing word (same language).
- The host picks the settings in the lobby: mode, languages and difficulties (one or more of each; words are mixed; the difficulty menu has Unselect all and applies
  when it closes),
  the answer language (it follows the latest selected quiz language: adding one makes it the answer language, and
  removing the answer language falls back to the most recently selected language still on), the sample sentence switch, time per
  word (5-30 s) and rounds (3-30). Under More options: the pause after each answer (⅛ to ½ of the time per word, at
  least 1 s), whether the word tier is shown, 2-7 answer options (default 4), and Select before commit (tap to
  select, Submit to lock in; when time runs out a selected option counts, scoring 100 with no speed bonus).
- After each word, everyone sees who picked what and a countdown to the next word. When every player still in the
  game presses Skip wait, the next word starts at once.
- Quit at the top of the game screen (with a confirm): the host's ends the game for everyone and returns to the lobby
  without results; anyone else sits the rest out in the lobby view.
- Everyone can go Back to lobby from the end screen when they're ready (the results stay put for the others); when
  the host goes back, the settings open up again. Exit room in the lobby frees your seat.
- The end screen has a leaderboard with each player's letter answer per question and a list of the words with the
  right answer, meaning, example and etymology. Each column has a tick box; Copy Word List to Clipboard copies the
  ticked columns (tab-separated, so it pastes into a spreadsheet), for revision. Who answered what is never copied.

## Offline solo version
Every deploy rebuilds it, so the download always matches the live version. The landing page links to `/bookworm-offline`, a single HTML file with the game and every word list inlined,
for solo play without internet. `scripts/build-offline.mjs` builds it into `public/bookworm-offline.html`
(git-ignored); wrangler runs that script before `wrangler dev` and `wrangler deploy` (`[build]` in wrangler.toml).
The game logic lives in `src/game.js`, shared by the server (`src/index.js`) and the offline file.

## Word lists
`src/words/en.js`, `zh.js` (idioms), `zhv.js` (vocabulary), `ja.js`: each entry has meanings in English, Traditional Chinese and Japanese, plus an
etymology in English. `src/words/examples.js` has one example sentence per word, in the word's own language, with
the word in [brackets]. Categories are listed in `src/words/index.js`. `node scripts/check-data.mjs` checks the lists
and runs before every deploy: every language needs at least 7 different meanings per answer language (the most
options a question can have), Chinese entries need pinyin and their Chinese and Japanese explanations must not share a character with the word, and a sample sentence must not show its word outside the
blank.

Lists, with about 100 words each in the newer tiers:
- English: Tier 1-5.
- Chinese idioms (成語), named after the Hong Kong school year they suit: 成語-中一S1, 中三S3, 中五S5, 中六S6.
- Chinese vocabulary (詞語), university level: 詞語-法律系Y1 (legal and formal), 中文系Y2 (literary), 言語學系Y3
  (linguistics and scholarly).
- Japanese: N5-N1, Beyond N1, slang, 擬音語・擬態語 (onomatopoeia), and compound words (複合語・初級, 中級, 上級, such as
  取り寄せ and 見守る).

Category ids are shared by all languages, so each must be unique (Japanese compound words use k1-k3). JLPT levels are approximate: there has
been no official JLPT word list since 2010.
