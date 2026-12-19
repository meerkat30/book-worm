// Runs before every deploy so a typo in the word lists can't break the live game.
import { WORDS, CATS, LANGS } from "../src/words/index.js";

const errors = [];
const seen = new Set();
const langs = Object.keys(LANGS);

WORDS.forEach((w, i) => {
  const at = `${w.lang} entry "${w.w}"`;
  for (const k of ["w", "lang", "cat", "pos", "ety"]) if (typeof w[k] !== "string" || !w[k].trim()) errors.push(`${at}: missing ${k}`);
  for (const l of langs) if (typeof w.m[l] !== "string" || !w.m[l].trim()) errors.push(`${at}: missing ${l} meaning`);
  if (!CATS[w.lang]?.some((c) => c.id === w.cat)) errors.push(`${at}: unknown category ${w.cat}`);
  const key = w.lang + ":" + w.w.toLowerCase();
  if (seen.has(key)) errors.push(`${at}: duplicate word`);
  seen.add(key);
  // The meaning in the word's own language must not give the word away.
  if (w.m[w.lang]?.toLowerCase().includes(w.w.toLowerCase())) errors.push(`${at}: its ${w.lang} meaning contains the word`);
});

// Every category needs words, and each quiz language needs at least 4 different meanings
// in every answer language, or a question can't get 4 options.
for (const [lang, cats] of Object.entries(CATS)) {
  for (const c of cats) if (!WORDS.some((w) => w.lang === lang && w.cat === c.id)) errors.push(`${lang}/${c.id}: no words`);
  for (const a of langs) {
    const n = new Set(WORDS.filter((w) => w.lang === lang).map((w) => w.m[a])).size;
    if (n < 4) errors.push(`${lang} words: only ${n} different ${a} meanings (need 4)`);
  }
}

if (errors.length) {
  console.error("Word list problems:\n- " + errors.join("\n- "));
  process.exit(1);
}
const counts = Object.fromEntries(Object.entries(CATS).map(([l, cs]) => [l, Object.fromEntries(cs.map((c) => [c.id, WORDS.filter((w) => w.lang === l && w.cat === c.id).length]))]));
console.log(`Word lists OK: ${WORDS.length} entries`, JSON.stringify(counts));
