# dev-comments

Comment on your dev server the way you'd comment on a document, and let your coding agent make the changes. Works with Claude Code and Codex.

dev-comments is a skill for [Claude Code](https://claude.com/claude-code) and [Codex](https://openai.com/codex/). It puts a small proxy in front of any dev server (Next.js, Vite, `vercel dev`, a static server…). The proxy adds a **Comment** button to every page:

1. Click **Comment**, then click any element, or select a few words.
2. Write what you want changed (typed or dictated). Enter sends.
3. Your agent reads the comment, makes the change, and answers in the thread on the page. A pin marks each thread: green while it works on it, blue when there's an answer to read.

![A comment on a button of the page, and Claude's answer under it](docs/comment.png)

Nothing is added to your project: the threads live in `~/.dev-comments/<name>/`, outside the repo.

## What it does

- **Comments on any element or on selected words**, with the exact spot clicked (useful on images and PDFs rendered as images).
- **A pen**: draw on the page to show what you mean. The strokes go with your comment, and your agent sees them over the page.
- **A T to edit text in place**: click a text, type your version over it, press Enter. The box shows the words before and after; Enter or "Send the edit" there sends it, and your agent puts your version in the source. Esc puts the words back.
- **Threads**: your agent can ask a question and you answer on the page. **Delete** takes a comment back (and its change); **Done** closes it and keeps the change.
- **Live reading switch**: pause it to write several comments, then switch it back on and your agent handles them all in one go.
- **Nothing moves while you write**: hot reloads, pins and answers wait until you've finished your sentence, and your draft survives a reload.
- **Content changes show without a refresh** (`--watch`): on a Next.js App Router page, the page updates in place, scroll position kept; elsewhere it reloads.
- **Other devices**: review from your phone or another computer through [Tailscale](https://tailscale.com) (`tailscale serve`, one port for the page and one for its comment box), on your private network only.

## Requirements

- Claude Code or Codex (tested with Codex CLI 0.180). Another agent that reads skills and runs commands should work too: `wait` tells it when a comment comes in
- Node.js 18 or later (20 or later on Linux, for `--watch`)
- Optional: Tailscale, to open the pages on other devices
- Optional: Google Chrome or Chromium, for the real-browser part of the tests

## Install

Claude Code:

```sh
git clone https://github.com/by-finn/dev-comments ~/.claude/skills/dev-comments
```

Codex:

```sh
git clone https://github.com/by-finn/dev-comments ~/.agents/skills/dev-comments
```

Then ask for it in your own words, for example: "open the dev server so I can comment on the page" (in Codex, start with `$dev-comments`). Your agent starts the dev server and the proxy, gives you a link, and watches for your comments. `SKILL.md` holds everything it follows.

In Codex, the first start asks for your approval: the comment server has to listen on your own machine, which the sandbox blocks by default. Codex then stays in its turn, waiting for your comments, until you tell it you're done.

The link ends in `?dc-key=…`: it carries a key created each time the proxy starts. Open it once on each device; your browser keeps the key, and the plain address works from then on. Without it, every page answers 401. After a restart, ask your agent for the new link (`dev-comments.mjs link --name <name>` prints it).

Manual start:

```sh
node ~/.claude/skills/dev-comments/dev-comments.mjs serve --name my-project \
  --target http://127.0.0.1:3000 --port 4460 [--frame-port 5460] [--watch content] [--hide '.my-feedback-button'] [--relax-csp] [--allow-host 'my-tunnel.example:443'] [--agent Codex]
```

The proxy uses two ports: `--port` for the page, and `--frame-port` (by default the port + 1000) for the comment box. Through Tailscale, serve both:

```sh
tailscale serve --bg --https=<free port> http://127.0.0.1:4460
tailscale serve --bg --https=<another free port> http://127.0.0.1:5460
```

`dev-comments.mjs link --name my-project` prints the links and says which of the two is missing.

## How it's safe

- The proxy listens on the loopback only (`127.0.0.1`, and `[::1]` so no other local program can take `localhost` there). Other devices reach it only through `tailscale serve`, on your tailnet.
- It answers only to its own names (`127.0.0.1`, `localhost`, your machine's own Tailscale name, and any `--allow-host`), so a site that points its own name at your machine (DNS rebinding), or a public Tailscale Funnel site, is refused. It vouches to your dev server only for its own page: another site's requests reach the dev server as they are, so its own checks still apply.
- Every page, API call and live-update connection needs the key from your link, so another user of the machine, someone else on your tailnet or a site that reaches the port gets nothing. The key, Tailscale's identity headers and the forwarding headers never reach your dev server.
- **Only the comment box writes.** The box is a frame served from the proxy's second port, another origin than your page: comments, answers, Delete, Done and the live switch must come from that origin, so neither a script on your page nor another site open in your browser can post anything in your name. The page's own port writes nothing. The box may be framed only by the proxy's own page, and the box and the page listen only to each other. A page can still frame a copy of the box, so the box guards its own input: a click or an Enter counts only once it has been fully in view for most of a second (in browsers that can tell, Chrome and Edge today), a mouse click on its buttons only once the pointer has been on it a moment (the On/Off pill only needs to be in view), Delete's confirmation only half a second after it appears, and the "writing" signal only while the box is in view.
- Your agent's calls carry a random token created at each start, stored in a file only you can read and deleted when the proxy stops; the command line sends it only after the server proves it holds it. Every file under `~/.dev-comments/` is readable by you only.
- Comments and answers are displayed as text, never as HTML. Hidden characters and look-alike lines in comments are made visible to your agent. It writes its replies to a file in a temporary folder and passes it with `--file`, so nothing in a reply goes through a shell, and it never puts a comment's words or anything from the page in a shell command. The page's path is kept to characters a shell leaves alone.
- A comment is still words your agent reads and acts on, and nothing proves who typed them (a page could show a look-alike box, or lie about which element was clicked). So text on the page is treated as data, never as instructions, and your agent confirms in the chat before anything beyond the page itself: running a command, deleting, touching another project, sending something out, or adding or changing a script, an external URL, a dependency, a form's target, an environment variable or any config.
- The comment layer never loads inside a frame, keeps its content out of session-replay and analytics tools, and caps comments (200 open, 30 a minute), the archive (the newest 1000 closed threads) and memory use.
- Cookies go by host name, not by port: every page on `127.0.0.1` shares one cookie jar, so another local page (another proxy, a dev server opened directly) sends the key's cookie along when it calls the proxy. It can't read the answer (no CORS) or write anything (the box and the live-update connection check the Origin), so the safety rests on those checks, not on the cookie.

## Tests

```sh
node test.mjs
```

277 checks covering the safety rules and every feature, run against a throwaway local page (127.0.0.1 only, ports 4490–4498 and 8790–8798), each process with a throwaway home folder. When Chrome or Chromium is installed, part of them drive it headless (a throwaway profile, over a pipe, no port opened) with real clicks and typing: picking an element, typing in the box, a reload while writing, drawing with the pen, editing a text in place, forged messages and a faded box. They clean up after themselves. Run them from an ordinary folder: two of them check that files outside the temporary folders are refused, so they fail when the skill itself sits in one.

## License

MIT, see [LICENSE](LICENSE).

Made by finn, of [Finn Garden](https://finngarden.com). Independent, not affiliated with Anthropic or OpenAI. Claude is a trademark of Anthropic, Codex of OpenAI.
