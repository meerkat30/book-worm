// Runs before every deploy so a typo in words.js can't break the live game.
import { WORDS } from "../src/words.js";

const errors = [];
const seen = new Set();
const perPos = { adj: 0, v: 0, n: 0 };

WORDS.forEach((w, i) => {
  const at = `entry ${i + 1}${Array.isArray(w) ? ` (${w[0]})` : ""}`;
  if (!Array.isArray(w) || w.length !== 3 || !w.every((x) => typeof x === "string" && x.trim())) {
    return errors.push(`${at}: must be ["word", "adj|v|n", "definition"]`);
  }
  if (!(w[1] in perPos)) return errors.push(`${at}: part of speech must be adj, v or n`);
  perPos[w[1]]++;
  const key = w[0].toLowerCase();
  if (seen.has(key)) errors.push(`${at}: duplicate word`);
  seen.add(key);
});

for (const [pos, n] of Object.entries(perPos)) {
  if (n < 4) errors.push(`need at least 4 "${pos}" entries (found ${n})`);
}
if (WORDS.length < 10) errors.push(`need at least 10 words in total (found ${WORDS.length})`);

if (errors.length) {
  console.error("Word list problems:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`Word list OK: ${WORDS.length} words`, perPos);
