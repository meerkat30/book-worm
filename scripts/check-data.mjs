// Runs before every deploy so a typo in the word lists can't break the live game.
import { WORDS, CATS, LANGS } from "../src/words/index.js";
import { EXAMPLES } from "../src/words/examples.js";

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
  // A Chinese entry's explanations must not share a single character with it (that gives the answer away).
  if (w.lang === "zh") for (const l of ["zh", "ja"]) {
    const shared = [...new Set([...w.w].filter((c) => w.m[l].includes(c)))];
    if (shared.length) errors.push(`${at}: its ${l} explanation shares "${shared.join("")}" with the word`);
  }
  // Example sentence: exactly one [marked] part, containing the word or its stem.
  const marks = (w.ex || "").match(/\[[^\]]+\]/g) || [];
  const stem = w.lang === "en" ? w.w.slice(0, Math.max(3, w.w.length - 2)) : w.w.length > 1 ? w.w.slice(0, -1) : w.w;
  if (w.lang === "zh" && !/^[a-z\u00c0-\u01ff\u0300-\u036f ]+$/i.test(w.r || "")) errors.push(`${at}: missing or odd pinyin "${w.r}"`);
  if (!w.ex) errors.push(`${at}: missing example sentence`);
  else if (marks.length !== 1) errors.push(`${at}: example needs exactly one [marked] word`);
  else if (!marks[0].toLowerCase().includes(stem.toLowerCase())) errors.push(`${at}: example's [marked] part doesn't contain "${stem}"`);
  // Fill-in-the-blank: once the marked part is blanked out, the word must not show elsewhere.
  else if (w.ex.replace(marks[0], "").toLowerCase().includes(stem.toLowerCase())) errors.push(`${at}: example still shows "${stem}" outside the [marked] part`);
});

// Every category needs words, and each quiz language needs at least 7 different meanings
// in every answer language, or a question can't get the maximum of 7 options.
for (const [lang, cats] of Object.entries(CATS)) {
  for (const c of cats) if (!WORDS.some((w) => w.lang === lang && w.cat === c.id)) errors.push(`${lang}/${c.id}: no words`);
  for (const a of langs) {
    const n = new Set(WORDS.filter((w) => w.lang === lang).map((w) => w.m[a])).size;
    if (n < 7) errors.push(`${lang} words: only ${n} different ${a} meanings (need 7)`);
  }
}

for (const [lang, ex] of Object.entries(EXAMPLES)) for (const k of Object.keys(ex))
  if (!WORDS.some((w) => w.lang === lang && w.w === k)) errors.push(`example for unknown ${lang} word "${k}"`);

if (errors.length) {
  console.error("Word list problems:\n- " + errors.join("\n- "));
  process.exit(1);
}
const counts = Object.fromEntries(Object.entries(CATS).map(([l, cs]) => [l, Object.fromEntries(cs.map((c) => [c.id, WORDS.filter((w) => w.lang === l && w.cat === c.id).length]))]));
console.log(`Word lists OK: ${WORDS.length} entries`, JSON.stringify(counts));
