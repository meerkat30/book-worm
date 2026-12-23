import { EN } from "./en.js";
import { ZH } from "./zh.js";
import { JA } from "./ja.js";
import { ZHV } from "./zhv.js";
import { EXAMPLES } from "./examples.js";

// Languages for the quiz word and for the answer options.
export const LANGS = { en: "English", zh: "繁體中文", ja: "日本語" };

// Difficulty / category lists per quiz language. The first `def` entry is the default.
export const CATS = {
  en: [
    { id: "t1", label: "Tier 1 · Upper-intermediate" },
    { id: "t2", label: "Tier 2 · Advanced" },
    { id: "t3", label: "Tier 3 · Proficient", def: true },
    { id: "t4", label: "Tier 4 · GRE" },
    { id: "t5", label: "Tier 5 · Rare and obscure" },
  ],
  zh: [
    // Idiom tiers are named after the Hong Kong school year they suit.
    { id: "i1", label: "成語-中一S1", def: true },
    { id: "i2", label: "成語-中三S3" },
    { id: "i3", label: "成語-中五S5" },
    { id: "i4", label: "成語-中六S6" },
    // University-level vocabulary.
    { id: "c1", label: "詞語-法律系Y1" },
    { id: "c2", label: "詞語-中文系Y2" },
    { id: "c3", label: "詞語-言語學系Y3" },
  ],
  ja: [
    { id: "n5", label: "N5" },
    { id: "n4", label: "N4" },
    { id: "n3", label: "N3", def: true },
    { id: "n2", label: "N2" },
    { id: "n1", label: "N1" },
    { id: "n0", label: "Beyond N1" },
    { id: "slang", label: "Slang スラング" },
    { id: "ono", label: "擬音語・擬態語" },
    { id: "k1", label: "複合語・初級" },
    { id: "k2", label: "複合語・中級" },
    { id: "k3", label: "複合語・上級" },
  ],
};

// Every entry: { w word, r reading, lang, cat, pos, m: { en, zh, ja } meanings, ety, ex example sentence }
export const WORDS = [
  ...EN.map(([w, tier, pos, en, zh, ja, ety]) => ({ w, r: "", lang: "en", cat: "t" + tier, pos, m: { en, zh, ja }, ety })),
  ...ZH.map(([w, tier, r, en, zh, ja, ety]) => ({ w, r, lang: "zh", cat: "i" + tier, pos: "idiom", m: { en, zh, ja }, ety })),
  ...ZHV.map(([w, level, r, pos, en, zh, ja, ety]) => ({ w, r, lang: "zh", cat: "c" + level, pos, m: { en, zh, ja }, ety })),
  ...JA.map(([w, r, cat, pos, en, zh, ja, ety]) => ({ w, r, lang: "ja", cat, pos, m: { en, zh, ja }, ety })),
].map((w) => ({ ...w, ex: EXAMPLES[w.lang]?.[w.w] || "" }));

// What the lobby shows: categories with labels and word counts.
export const CATALOG = Object.fromEntries(Object.entries(CATS).map(([lang, cats]) => [
  lang, cats.map((c) => ({ id: c.id, label: c.label, n: WORDS.filter((w) => w.lang === lang && w.cat === c.id).length })),
]));
export const defaultCat = (lang) => (CATS[lang].find((c) => c.def) || CATS[lang][0]).id;
export const catLabel = (lang, id) => CATS[lang]?.find((c) => c.id === id)?.label || id;
