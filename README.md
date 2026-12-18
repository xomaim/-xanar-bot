# Xanar Bot

A multi-bot AI runner on NVIDIA's API. Create as many bots as you like, name them, give each an icon
(emoji or a colored shape), a personality prompt and its own model. Switch models any time from the
dropdown. Models are pulled live from your NVIDIA account.

## Run

```bash
cp .env.example .env     # then put your NVIDIA key in .env
node server.js           # Node 18+, no npm install needed
```

Open http://localhost:3000

## Notes
- The key lives only in `.env` (git-ignored) and is used server-side; the browser never sees it.
- Bots and chats are saved in your browser's localStorage.
- Hosting: any Node host works (Render, Railway, Fly). Set `NVIDIA_API_KEY` as an environment variable.
