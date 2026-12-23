// Builds public/bookworm-offline.html: the normal page plus the game and every word list,
// in one file that works without internet (solo only). Wrangler runs this before
// `wrangler dev` and `wrangler deploy` (see [build] in wrangler.toml), so it never goes stale.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");

// Inline the ES modules in dependency order, dropping import/export keywords.
// They run inside one function, so their names don't clash with the page's own script.
const modules = ["src/words/en.js", "src/words/zh.js", "src/words/zhv.js", "src/words/ja.js", "src/words/examples.js", "src/words/index.js", "src/game.js"]
  .map((f) => `// ---- ${f}\n` + read(f).replace(/^import .*;$/gm, "").replace(/^export (const|class|function|let) /gm, "$1 "))
  .join("\n")
  .replace(/<\/script/gi, "<\\/script"); // a word list can never end the <script> early

const bundle = `<script>
window.BookwormOffline = (() => {
${modules}
// ---- local connection: the page talks to the game in memory instead of a WebSocket
const game = new Game({ maxPlayers: 1 });
class LocalSocket {
  constructor() {
    this.readyState = 0; this.me = null;
    this.conn = { send: (s) => setTimeout(() => this.readyState === 1 && this.onmessage?.({ data: s })), close: () => this.close() };
    setTimeout(() => { this.readyState = 1; this.onopen?.(); });
  }
  send(s) { const m = JSON.parse(s); if (m.t === "join") this.me = game.join(this.conn, m) || this.me; else if (this.me) game.handle(this.me, m); }
  close() { if (this.readyState === 3) return; this.readyState = 3; if (this.me) game.drop(this.me, this.conn); this.onclose?.(); }
}
return { connect: () => new LocalSocket() };
})();
</script>
`;

let html = read("public/index.html");
const marker = "</main>\n<script>";
if (!html.includes(marker)) throw new Error("build-offline: page layout changed; update the marker");
html = html.replace("<title>Bookworm</title>", "<title>Bookworm (offline)</title>").replace(marker, "</main>\n" + bundle + "<script>");
writeFileSync(new URL("public/bookworm-offline.html", root), html);
console.log(`Built public/bookworm-offline.html (${Math.round(html.length / 1024)} KB)`);
