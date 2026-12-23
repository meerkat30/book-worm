// The game itself, independent of how players connect. The Cloudflare Room wraps it with
// WebSockets; the offline download runs it inside the page with a local connection.
// A connection is any object with send(string) and close().
import { WORDS, LANGS, CATS, CATALOG, defaultCat, catLabel } from "./words/index.js";

const TIME = [5, 30];          // seconds per word: min, max
const ROUNDS = [3, 30];        // words per game: min, max
const OPTS = [2, 7];           // answer options per question: min, max
const PAUSES = [0.125, 0.25, 0.375, 0.5]; // pause after the reveal, as a share of the time per word
const MIN_PAUSE_MS = 1000;     // never shorter than this, so people can read the reveal
// Game modes: pick the meaning of a word, pick the word for a meaning, or fill in a blank.
const MODES = ["meaning", "word", "fill"];
const DEFAULTS = {
  mode: "meaning", langs: ["en"], cats: [defaultCat("en")], ans: "en", showCat: true, example: false,
  time: 10, rounds: 10, pause: 0.25, opts: 4, commit: false,
};

const shuf = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (v, [lo, hi], d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d);
const newId = () => (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "").slice(0, 8);
const catsOf = (l) => CATS[l].map((c) => c.id);
// The example sentence with its [marked] word blanked out.
const blank = (w) => w.ex.replace(/\[[^\]]+\]/, w.lang === "en" ? "_____" : "＿＿＿");

// The languages the quiz words come from. In "pick a word" mode the answer language
// decides the words (the quiz languages decide the explanation).
export const vocabLangs = (s) => (s.mode === "word" ? [s.ans] : s.langs);

export class Game {
  constructor({ maxPlayers = 10 } = {}) { this.maxPlayers = maxPlayers; this.reset(); }

  reset() {
    clearTimeout(this.timer);
    this.players = new Map(); this.host = null; this.phase = "lobby";
    this.round = 0; this.total = 0; this.q = null; this.deck = []; this.history = []; this.results = null;
    this.settings = { ...DEFAULTS, langs: [...DEFAULTS.langs], cats: [...DEFAULTS.cats] };
    this.order = [...DEFAULTS.langs]; // quiz languages in the order they were selected
  }

  pool(s = this.settings) {
    const ls = vocabLangs(s);
    return WORDS.filter((w) => ls.includes(w.lang) && s.cats.includes(w.cat) && (s.mode === "meaning" || w.ex));
  }
  online() { return [...this.players.values()].filter((p) => p.conn); }
  // Players still in the current game: connected and not quit to the lobby.
  active() { return this.online().filter((p) => !p.out); }
  inGame() { return this.phase === "q" || this.phase === "reveal"; }
  fixHost() { if (!this.players.get(this.host)?.conn) this.host = this.online()[0]?.id ?? null; }

  setSettings(n) {
    const s = { ...this.settings };
    if (MODES.includes(n.mode)) s.mode = n.mode;
    // Quiz languages (one or more). The answer language follows the latest selected one:
    // a newly added language becomes the answer language, and if the answer language is
    // removed, it falls back to the most recently selected language still on.
    if (Array.isArray(n.langs)) {
      const ok = Object.keys(LANGS).filter((l) => n.langs.includes(l));
      if (ok.length) {
        const added = n.langs.filter((l) => ok.includes(l) && !s.langs.includes(l));
        const removed = s.langs.filter((l) => !ok.includes(l));
        this.order = [...this.order.filter((l) => ok.includes(l)), ...added];
        for (const l of ok) if (!this.order.includes(l)) this.order.push(l);
        if (added.length || removed.includes(s.ans)) s.ans = this.order[this.order.length - 1];
        s.langs = ok;
      }
    }
    if (n.ans in LANGS) s.ans = n.ans;
    // Categories of every language are kept, so switching modes or languages back and forth
    // doesn't lose them. Every language the words come from keeps at least one category.
    if (Array.isArray(n.cats)) {
      const all = Object.keys(CATS).flatMap(catsOf);
      s.cats = [...new Set(n.cats)].filter((c) => all.includes(c));
    }
    s.cats = [...s.cats];
    for (const l of vocabLangs(s)) if (!s.cats.some((c) => catsOf(l).includes(c))) s.cats.push(defaultCat(l));
    if ("showCat" in n) s.showCat = !!n.showCat;
    if ("example" in n) s.example = !!n.example;
    if ("commit" in n) s.commit = !!n.commit;
    if ("time" in n) s.time = clamp(n.time, TIME, s.time);
    if ("rounds" in n) s.rounds = clamp(n.rounds, ROUNDS, s.rounds);
    if ("opts" in n) s.opts = clamp(n.opts, OPTS, s.opts);
    if (PAUSES.includes(+n.pause)) s.pause = +n.pause;
    this.settings = s;
  }

  // A join message from a connection. Returns the player, or null if refused.
  join(conn, m) {
    let p = this.players.get(m.id);
    if (!p) {
      if (this.players.size >= this.maxPlayers) { conn.send(JSON.stringify({ t: "full" })); conn.close(); return null; }
      if (this.inGame()) { conn.send(JSON.stringify({ t: "busy" })); conn.close(); return null; }
      p = { id: newId(), score: 0, pick: null, sel: null, gain: 0 };
      this.players.set(p.id, p);
    }
    p.name = String(m.name || "Player").slice(0, 12); p.conn = conn;
    this.fixHost();
    conn.send(JSON.stringify({ t: "hello", id: p.id }));
    this.send();
    return p;
  }

  // Any other message from a player who has joined.
  handle(me, m) {
    const isHost = me.id === this.host, between = this.phase === "lobby" || this.phase === "end";
    const playing = this.phase === "q" && !me.out && me.pick === null;
    const okIndex = Number.isInteger(m.i) && m.i >= 0 && m.i < (this.q?.options.length || 0);
    if (m.t === "set" && isHost && this.phase === "lobby" && m.s && typeof m.s === "object") {
      this.setSettings(m.s); this.send();
    } else if (m.t === "start" && isHost && between) {
      this.start();
    } else if (m.t === "lobby" && isHost && this.phase === "end") {
      this.phase = "lobby"; this.send();
    } else if (m.t === "kick" && isHost && between && m.id !== me.id && this.players.has(m.id)) {
      // Remove a player. They can come back with the invite link: this is not a ban.
      const p = this.players.get(m.id), conn = p.conn;
      this.players.delete(m.id); p.conn = null;
      try { conn?.send(JSON.stringify({ t: "kicked" })); conn?.close(); } catch {}
      this.send();
    } else if (m.t === "quit" && this.inGame() && !me.out) {
      // Quit the game in progress: the host ends it for everyone, anyone else sits out.
      if (isHost) return this.toLobby();
      me.out = true;
      this.afterLeave();
    } else if (m.t === "leave") {
      // Exit room: between games the seat is freed; during a game the player just goes away.
      me.conn = null;
      if (between) this.players.delete(me.id);
      this.afterLeave();
    } else if (m.t === "select" && playing && this.settings.commit && okIndex) {
      // Select before commit: remember the choice; it counts if time runs out.
      me.sel = m.i;
    } else if (m.t === "answer" && playing && okIndex) {
      me.pick = m.i;
      const ms = this.settings.time * 1000;
      me.gain = m.i === this.q.correct ? 100 + Math.round(100 * Math.max(0, this.deadline - Date.now()) / ms) : 0;
      this.send(); this.check();
    } else if (m.t === "skip" && this.phase === "reveal" && !me.skip && !me.out) {
      // Skip the wait only once every player still in the game has pressed Skip.
      me.skip = true;
      if (this.active().every((p) => p.skip)) { clearTimeout(this.timer); this.next(); } else this.send();
    }
  }

  // A connection closed (tab closed, network lost). The player can reconnect with their id.
  drop(me, conn) {
    if (me.conn !== conn) return;
    me.conn = null;
    if (this.phase === "lobby") this.players.delete(me.id);
    this.afterLeave();
  }

  afterLeave() {
    if (!this.online().length) return this.reset();
    this.fixHost();
    if (this.inGame() && !this.active().length) return this.toLobby();
    if (this.phase === "reveal" && this.active().every((p) => p.skip)) { clearTimeout(this.timer); return this.next(); }
    this.send(); this.check();
  }

  // End the game in progress without results and go back to the lobby.
  toLobby() {
    clearTimeout(this.timer);
    this.phase = "lobby"; this.q = null; this.round = 0; this.total = 0; this.results = null;
    for (const [id, p] of this.players) {
      if (!p.conn) { this.players.delete(id); continue; }
      p.out = false; p.pick = null; p.sel = null; p.gain = 0; p.skip = false;
    }
    this.fixHost();
    this.send();
  }

  check() {
    if (this.phase === "q" && [...this.players.values()].every((p) => p.pick !== null || !p.conn || p.out)) this.reveal();
  }

  start() {
    const s = this.settings;
    this.deck = shuf(this.pool()).slice(0, s.rounds);
    if (!this.deck.length) return;
    this.total = this.deck.length; this.round = 0; this.history = []; this.results = null;
    for (const p of this.players.values()) { p.score = 0; p.pick = null; p.sel = null; p.gain = 0; p.skip = false; p.out = false; }
    this.next();
  }

  // Build one question. Options are the right answer plus distractors from other words of
  // the same language, preferring the same part of speech, never two identical texts.
  question(w) {
    const s = this.settings;
    const same = WORDS.filter((x) => x.lang === w.lang && x !== w);
    const ordered = [...shuf(same.filter((x) => x.pos === w.pos)), ...shuf(same.filter((x) => x.pos !== w.pos))];
    const q = { w };
    let text = (x) => x.w, unfair = () => false;
    if (s.mode === "meaning") text = (x) => x.m[s.ans];
    if (s.mode === "word") {
      // The explanation is in one of the quiz languages; avoid one that gives the word away
      // (a Chinese translation of a Japanese kanji word is often the word itself).
      const fair = shuf(s.langs).filter((l) => !w.m[l].includes(w.w));
      q.explLang = fair[0] || w.lang;
      q.expl = w.m[q.explLang];
      unfair = (x) => x.m[q.explLang] === q.expl; // another word with the same explanation
    }
    const texts = new Set([text(w)]), wrong = [];
    for (const x of ordered) {
      if (wrong.length >= s.opts - 1) break;
      if (!texts.has(text(x)) && !unfair(x)) { texts.add(text(x)); wrong.push(x); }
    }
    const list = shuf([w, ...wrong]);
    q.options = list.map(text);
    q.correct = list.indexOf(w);
    // Readings (Japanese kana, Chinese pinyin) under word options.
    if (s.mode !== "meaning") q.subs = list.map((x) => x.r || "");
    // What the word summary shows as the meaning.
    q.meaning = s.mode === "meaning" ? text(w) : s.mode === "word" ? q.expl : w.m[w.lang];
    return q;
  }

  next() {
    if (this.round >= this.total) {
      // Keep a snapshot of the final standings, so the results stay the same for everyone
      // even if players leave or the host goes back to the lobby.
      this.phase = "end"; this.q = null;
      this.results = {
        settings: { ...this.settings }, history: this.history,
        players: [...this.players.values()].filter((p) => !p.out).map((p) => ({ id: p.id, name: p.name, score: p.score })),
      };
      return this.send();
    }
    const w = this.deck[this.round++];
    this.q = this.question(w);
    for (const p of this.players.values()) { p.pick = null; p.sel = null; p.gain = 0; }
    const ms = this.settings.time * 1000;
    this.phase = "q"; this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => this.reveal(), ms);
    this.send();
  }

  reveal() {
    clearTimeout(this.timer);
    if (this.phase !== "q") return;
    const { w, options, correct, meaning } = this.q;
    for (const p of this.players.values()) {
      // Time is up: a selected but uncommitted option counts, with no speed bonus.
      if (p.pick === null && p.sel != null && !p.out) { p.pick = p.sel; p.gain = p.sel === correct ? 100 : 0; }
      p.score += p.gain; p.skip = false;
    }
    this.history.push({
      w: w.w, r: w.r, cat: catLabel(w.lang, w.cat), options, correct, meaning, ety: w.ety, ex: w.ex,
      picks: Object.fromEntries([...this.players.values()].filter((p) => !p.out).map((p) => [p.id, p.pick])),
    });
    const pause = Math.max(MIN_PAUSE_MS, this.settings.time * 1000 * this.settings.pause);
    this.phase = "reveal"; this.nextAt = Date.now() + pause;
    this.send();
    this.timer = setTimeout(() => this.next(), pause);
  }

  // What the question card shows, by mode.
  card(r) {
    const q = this.q, s = this.settings;
    if (!q) return {};
    const w = q.w, c = { mode: s.mode, lang: w.lang, pos: w.pos, options: q.options, subs: q.subs, cat: s.showCat ? catLabel(w.lang, w.cat) : undefined };
    if (s.mode === "meaning") Object.assign(c, { word: w.w, reading: w.r, ex: s.example ? w.ex : undefined });
    else {
      if (s.mode === "word") Object.assign(c, { expl: q.expl, explLang: q.explLang });
      // The blanked sentence; after the reveal, the full sentence with the word marked.
      if (s.mode === "fill" || s.example) c.ex = r ? w.ex : blank(w);
    }
    return c;
  }

  send() {
    const ph = this.phase, r = ph === "reveal", q = this.q, s = this.settings, between = ph === "lobby" || ph === "end";
    const msg = JSON.stringify({
      t: "s", phase: ph, host: this.host, settings: s, now: Date.now(),
      catalog: between ? CATALOG : undefined, langs: between ? LANGS : undefined,
      limits: between ? { time: TIME, rounds: ROUNDS, opts: OPTS, pauses: PAUSES, minPause: MIN_PAUSE_MS, players: this.maxPlayers } : undefined,
      poolSize: this.pool().length,
      round: this.round, total: this.total, deadline: this.deadline, nextAt: r ? this.nextAt : undefined,
      ...this.card(r), correct: r ? q.correct : undefined,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, score: p.score, online: !!p.conn, out: !!p.out, answered: p.pick !== null,
        gain: r ? p.gain : undefined, pick: r ? p.pick : undefined, skip: r ? !!p.skip : undefined,
      })),
      results: between ? this.results || undefined : undefined,
    });
    for (const p of this.players.values()) { try { p.conn?.send(msg); } catch {} }
  }
}
