import { WORDS } from "./words.js";

const MS = 10000;     // time per question
const ROUNDS = 10;    // questions per game
const shuf = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// One Room object per room code. The server holds the answers, so nobody can cheat from the browser.
export class Room {
  constructor() { this.reset(); }
  reset() { clearTimeout(this.timer); this.players = new Map(); this.phase = "lobby"; this.round = 0; this.q = null; this.deck = []; }

  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    let me = null;
    ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "join") {
        let p = this.players.get(m.id);
        if (!p) {
          if (this.players.size >= 2 || this.phase !== "lobby") { ws.send(JSON.stringify({ t: "full" })); return ws.close(); }
          p = { id: crypto.randomUUID().slice(0, 8), score: 0, pick: null, gain: 0 };
          this.players.set(p.id, p);
        }
        p.name = String(m.name || "Player").slice(0, 12); p.ws = ws; me = p;
        ws.send(JSON.stringify({ t: "hello", id: p.id }));
        this.send();
      } else if (!me) {
        return;
      } else if (m.t === "start" && this.players.size === 2 && (this.phase === "lobby" || this.phase === "end")) {
        this.start();
      } else if (m.t === "answer" && this.phase === "q" && me.pick === null && [0, 1, 2, 3].includes(m.i)) {
        me.pick = m.i;
        me.gain = m.i === this.q.correct ? 100 + Math.round(100 * Math.max(0, this.deadline - Date.now()) / MS) : 0;
        this.send(); this.check();
      }
    });
    ws.addEventListener("close", () => {
      if (!me || me.ws !== ws) return;
      me.ws = null;
      if (this.phase === "lobby") this.players.delete(me.id);
      if (![...this.players.values()].some((p) => p.ws)) return this.reset();
      this.send(); this.check();
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  check() { if (this.phase === "q" && [...this.players.values()].every((p) => p.pick !== null || !p.ws)) this.reveal(); }
  start() { this.deck = shuf(WORDS).slice(0, ROUNDS); this.round = 0; for (const p of this.players.values()) p.score = 0; this.next(); }

  next() {
    if (this.round >= ROUNDS) { this.phase = "end"; this.q = null; return this.send(); }
    const [word, pos, def] = this.deck[this.round++];
    const wrong = shuf(WORDS.filter((w) => w[0] !== word && w[1] === pos)).slice(0, 3).map((w) => w[2]);
    const options = shuf([def, ...wrong]);
    this.q = { word, pos, options, correct: options.indexOf(def) };
    for (const p of this.players.values()) { p.pick = null; p.gain = 0; }
    this.phase = "q"; this.deadline = Date.now() + MS;
    this.timer = setTimeout(() => this.reveal(), MS);
    this.send();
  }

  reveal() {
    clearTimeout(this.timer);
    if (this.phase !== "q") return;
    for (const p of this.players.values()) p.score += p.gain;
    this.phase = "reveal"; this.send();
    this.timer = setTimeout(() => this.next(), 3000);
  }

  send() {
    const r = this.phase === "reveal", q = this.q;
    const msg = JSON.stringify({
      t: "s", phase: this.phase, round: this.round, total: ROUNDS, ms: MS, now: Date.now(), deadline: this.deadline,
      word: q?.word, pos: q?.pos, options: q?.options, correct: r ? q.correct : undefined,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, score: p.score, online: !!p.ws, answered: p.pick !== null, gain: r ? p.gain : undefined })),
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
