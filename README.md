# Bookworm

Two-player real-time vocab race. Cloudflare Worker + Durable Object (one per room), static front end.

    npx wrangler login
    npx wrangler dev        # test locally at http://localhost:8787
    npx wrangler deploy     # live at https://bookworm.<your-subdomain>.workers.dev

Pushing to `main` deploys automatically through GitHub Actions (needs repo secrets
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`).

Edit `src/words.js` to change the word list (`node scripts/check-words.mjs` checks it).
Tweak `ROUNDS` / `MS` at the top of `src/index.js`.
