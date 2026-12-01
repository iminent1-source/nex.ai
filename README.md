# NEX AI

A neon pink & black AI assistant. Plain HTML/CSS/JS frontend plus a tiny Node backend that keeps your API key private and streams real AI replies (Anthropic Claude).

```
nex-ai/
├── server.js          # backend: serves the app, proxies /api/chat, holds the API key
├── package.json
├── .env.example       # copy to .env and add your key
└── public/
    ├── index.html     # app markup
    ├── style.css      # neon theme, light/dark, responsive
    ├── app.js         # chat, streaming, history, voice, settings
    └── favicon.svg    # logo
```

## Run it

1. Install **Node.js 18 or newer** (https://nodejs.org). No `npm install` is needed — there are no dependencies.
2. Get an API key from https://console.anthropic.com.
3. In the `nex-ai` folder, copy `.env.example` to `.env` and paste your key:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
4. Start the server:
   ```
   node server.js
   ```
5. Open **http://localhost:3000**.

## Use it on your Android phone

- Same Wi-Fi: find your computer's IP (e.g. `192.168.1.20`) and open `http://192.168.1.20:3000` in Chrome. Chat, history and voice replies work.
- **Microphone input needs a secure origin** (https or localhost). Over plain `http://` on a LAN address Chrome blocks the mic. Either deploy the app (below) or run `chrome://flags/#unsafely-treat-insecure-origin-as-secure` and add your address.
- In Chrome, tap ⋮ → *Add to Home screen* for an app-like launcher.

## Deploy online

Host the folder on any Node host (Render, Railway, Fly.io, a VPS). Set `ANTHROPIC_API_KEY` as an **environment variable** in the host's dashboard and use `node server.js` as the start command. Hosts provide https, so the microphone works.

## Features

- Real streaming AI replies, with a Stop button and animated loading dots
- Chat history, new chat, rename, delete (saved in your browser)
- Voice input (Web Speech API) and voice replies (speech synthesis), with voice, speed and language settings
- Copy any message or code block; read any reply aloud
- Enter to send, Shift+Enter for a new line
- Dark neon and light themes
- Settings page: theme, voice, custom instructions, export chats, delete all chats
- Mobile drawer navigation, responsive from phones to desktops

## Security notes

- The API key exists only in `.env` / server environment and is never sent to the browser.
- The server rate-limits to 30 requests per minute per IP and caps request size.
- Never commit `.env`. If you deploy publicly, consider adding user login so strangers can't spend your API credits.

## Browser support

Voice input works in Chrome, Edge and Safari (Android Chrome included). Firefox does not support speech recognition; everything else still works there.

## Configuration

Optional `.env` values: `MODEL` (default `claude-sonnet-4-6`), `PORT` (default `3000`).
