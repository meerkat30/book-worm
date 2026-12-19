import { WORDS, LANGS, CATS, CATALOG, defaultCat, catLabel } from "./words/index.js";

const MAX_PLAYERS = 10;
const TIME = [5, 30];          // seconds per word: min, max
const ROUNDS = [3, 30];        // words per game: min, max
const PAUSES = [0.25, 0.5, 0.75, 1]; // pause after the reveal, as a share of the time per word
const MIN_PAUSE_MS = 2000;     // never shorter than this, so people can read the reveal
const DEFAULTS = { langs: ["en"], cats: [defaultCat("en")], ans: "en", showCat: true, example: false, time: 10, rounds: 10, pause: 0.5 };

const shuf = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (v, [lo, hi], d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d);

// One Room object per room code. The server holds the answers, so nobody can cheat from the browser.
export class Room {
  constructor() { this.reset(); }

  reset() {
    clearTimeout(this.timer);
    this.players = new Map(); this.host = null; this.phase = "lobby";
    this.round = 0; this.total = 0; this.q = null; this.deck = []; this.history = [];
    this.settings = { ...DEFAULTS, langs: [...DEFAULTS.langs], cats: [...DEFAULTS.cats] };
  }

  pool(s = this.settings) { return WORDS.filter((w) => s.langs.includes(w.lang) && s.cats.includes(w.cat)); }
  online() { return [...this.players.values()].filter((p) => p.ws); }
  fixHost() { if (!this.players.get(this.host)?.ws) this.host = this.online()[0]?.id ?? null; }

  setSettings(n) {
    const s = { ...this.settings };
    // Quiz languages (one or more) and their categories. Every chosen language keeps at least
    // one category: a newly added language starts with its default one.
    if (Array.isArray(n.langs)) {
      const ok = Object.keys(LANGS).filter((l) => n.langs.includes(l));
      if (ok.length) s.langs = ok;
    }
    const catsOf = (l) => CATS[l].map((c) => c.id);
    if (Array.isArray(n.cats)) {
      const ok = [...new Set(n.cats)].filter((c) => s.langs.some((l) => catsOf(l).includes(c)));
      if (ok.length) s.cats = ok;
    }
    s.cats = s.cats.filter((c) => s.langs.some((l) => catsOf(l).includes(c)));
    for (const l of s.langs) if (!s.cats.some((c) => catsOf(l).includes(c))) s.cats.push(defaultCat(l));
    if (n.ans in LANGS) s.ans = n.ans;
    if ("showCat" in n) s.showCat = !!n.showCat;
    if ("example" in n) s.example = !!n.example;
    if ("time" in n) s.time = clamp(n.time, TIME, s.time);
    if ("rounds" in n) s.rounds = clamp(n.rounds, ROUNDS, s.rounds);
    if (PAUSES.includes(+n.pause)) s.pause = +n.pause;
    this.settings = s;
  }

  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    let me = null;
    ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      const isHost = me && me.id === this.host;
      if (m.t === "join") {
        let p = this.players.get(m.id);
        if (!p) {
          if (this.players.size >= MAX_PLAYERS) { ws.send(JSON.stringify({ t: "full" })); return ws.close(); }
          if (this.phase !== "lobby" && this.phase !== "end") { ws.send(JSON.stringify({ t: "busy" })); return ws.close(); }
          p = { id: crypto.randomUUID().slice(0, 8), score: 0, pick: null, gain: 0 };
          this.players.set(p.id, p);
        }
        p.name = String(m.name || "Player").slice(0, 12); p.ws = ws; me = p;
        this.fixHost();
        ws.send(JSON.stringify({ t: "hello", id: p.id }));
        this.send();
      } else if (!me) {
        return;
      } else if (m.t === "set" && isHost && this.phase === "lobby" && m.s && typeof m.s === "object") {
        this.setSettings(m.s); this.send();
      } else if (m.t === "start" && isHost && (this.phase === "lobby" || this.phase === "end")) {
        this.start();
      } else if (m.t === "lobby" && isHost && this.phase === "end") {
        this.phase = "lobby"; this.send();
      } else if (m.t === "answer" && this.phase === "q" && me.pick === null && [0, 1, 2, 3].includes(m.i) && m.i < this.q.options.length) {
        me.pick = m.i;
        const ms = this.settings.time * 1000;
        me.gain = m.i === this.q.correct ? 100 + Math.round(100 * Math.max(0, this.deadline - Date.now()) / ms) : 0;
        this.send(); this.check();
      } else if (m.t === "skip" && this.phase === "reveal" && !me.skip) {
        // Skip the wait only once every connected player has pressed Skip.
        me.skip = true;
        if (this.online().every((p) => p.skip)) { clearTimeout(this.timer); this.next(); } else this.send();
      }
    });
    ws.addEventListener("close", () => {
      if (!me || me.ws !== ws) return;
      me.ws = null;
      if (this.phase === "lobby") this.players.delete(me.id);
      if (!this.online().length) return this.reset();
      this.fixHost();
      if (this.phase === "reveal" && this.online().every((p) => p.skip)) { clearTimeout(this.timer); return this.next(); }
      this.send(); this.check();
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  check() { if (this.phase === "q" && [...this.players.values()].every((p) => p.pick !== null || !p.ws)) this.reveal(); }

  start() {
    const s = this.settings;
    this.deck = shuf(this.pool()).slice(0, s.rounds);
    if (!this.deck.length) return;
    this.total = this.deck.length; this.round = 0; this.history = [];
    for (const p of this.players.values()) { p.score = 0; p.pick = null; p.gain = 0; }
    this.next();
  }

  // Four options in the answer language: the right meaning plus three from other words
  // of the same language, preferring the same part of speech, never two identical texts.
  options(w) {
    const a = this.settings.ans;
    const same = WORDS.filter((x) => x.lang === w.lang && x !== w);
    const texts = new Set([w.m[a]]), wrong = [];
    for (const x of [...shuf(same.filter((x) => x.pos === w.pos)), ...shuf(same.filter((x) => x.pos !== w.pos))]) {
      if (wrong.length === 3) break;
      if (!texts.has(x.m[a])) { texts.add(x.m[a]); wrong.push(x.m[a]); }
    }
    const options = shuf([w.m[a], ...wrong]);
    return { options, correct: options.indexOf(w.m[a]) };
  }

  next() {
    if (this.round >= this.total) { this.phase = "end"; this.q = null; return this.send(); }
    const w = this.deck[this.round++];
    this.q = { w, ...this.options(w) };
    for (const p of this.players.values()) { p.pick = null; p.gain = 0; }
    const ms = this.settings.time * 1000;
    this.phase = "q"; this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => this.reveal(), ms);
    this.send();
  }

  reveal() {
    clearTimeout(this.timer);
    if (this.phase !== "q") return;
    const { w, options, correct } = this.q;
    for (const p of this.players.values()) { p.score += p.gain; p.skip = false; }
    this.history.push({
      w: w.w, r: w.r, cat: catLabel(w.lang, w.cat), options, correct, meaning: options[correct], ety: w.ety, ex: w.ex,
      picks: Object.fromEntries([...this.players.values()].map((p) => [p.id, p.pick])),
    });
    const pause = Math.max(MIN_PAUSE_MS, this.settings.time * 1000 * this.settings.pause);
    this.phase = "reveal"; this.nextAt = Date.now() + pause;
    this.send();
    this.timer = setTimeout(() => this.next(), pause);
  }

  send() {
    const ph = this.phase, r = ph === "reveal", q = this.q, s = this.settings;
    const msg = JSON.stringify({
      t: "s", phase: ph, host: this.host, settings: s, now: Date.now(),
      catalog: ph === "lobby" ? CATALOG : undefined, langs: ph === "lobby" ? LANGS : undefined,
      limits: ph === "lobby" ? { time: TIME, rounds: ROUNDS, pauses: PAUSES, minPause: MIN_PAUSE_MS, players: MAX_PLAYERS } : undefined,
      poolSize: this.pool().length,
      round: this.round, total: this.total, deadline: this.deadline, nextAt: r ? this.nextAt : undefined,
      word: q?.w.w, reading: q?.w.r, lang: q?.w.lang, pos: q?.w.pos, cat: q && s.showCat ? catLabel(q.w.lang, q.w.cat) : undefined, ex: q && s.example ? q.w.ex : undefined,
      options: q?.options, correct: r ? q.correct : undefined,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, score: p.score, online: !!p.ws, answered: p.pick !== null,
        gain: r ? p.gain : undefined, pick: r ? p.pick : undefined, skip: r ? !!p.skip : undefined,
      })),
      history: ph === "end" ? this.history : undefined,
    });
    for (const p of this.players.values()) { try { p.ws?.send(msg); } catch {} }
  }
}

export default {
  fetch(req, env) {
    const m = new URL(req.url).pathname.match(/^\/ws\/(\w{3,8})$/);
    if (!m) return new Response("Not found", { status: 404 });
    return env.ROOM.get(env.ROOM.idFromName(m[1].toUpperCase())).fetch(req);
  },
};
