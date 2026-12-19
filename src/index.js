import { Game } from "./game.js";

// One Room object per room code. It connects players' WebSockets to a Game.
// The server holds the answers, so nobody can cheat from the browser.
export class Room {
  constructor() { this.game = new Game({ maxPlayers: 10 }); }

  async fetch(req) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const conn = { send: (s) => ws.send(s), close: () => ws.close() };
    let me = null;
    ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "join") me = this.game.join(conn, m) || me;
      else if (me) this.game.handle(me, m);
    });
    ws.addEventListener("close", () => { if (me) this.game.drop(me, conn); });
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  fetch(req, env) {
    const m = new URL(req.url).pathname.match(/^\/ws\/(\w{3,8})$/);
    if (!m) return new Response("Not found", { status: 404 });
    return env.ROOM.get(env.ROOM.idFromName(m[1].toUpperCase())).fetch(req);
  },
};
