<div align="center">

<img src="assets/ghostcheck-logo.png" alt="Ghostcheck" width="84" />

# Ghostcheck

**Local-first personal privacy self-audit tool for checking your own public digital footprint.**

Audit what is publicly visible for your own usernames, email addresses, profile links, local mailbox exports, and breach catalogs directly from your own computer — **zero accounts, zero tracking, zero databases.**

[![CI](https://github.com/Zefa77/ghostcheck/actions/workflows/ci.yml/badge.svg)](https://github.com/Zefa77/ghostcheck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-f5f0e6.svg)](LICENSE)
[![Live Preview](https://img.shields.io/badge/Live%20Preview-zefa77.github.io%2Fghostcheck-f5f0e6.svg)](https://zefa77.github.io/ghostcheck/)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933.svg)](#try-it-in-10-seconds)
[![100% Local](https://img.shields.io/badge/Storage-Zero%20History%20%2F%20No%20DB-111827.svg)](#privacy--ethics)

**[Live Browser Preview](https://zefa77.github.io/ghostcheck/)** · [Quickstart](#try-it-in-10-seconds) · [What You Can Check](#what-you-can-check) · [Privacy & Ethics](#privacy--ethics) · [Development & Tests](#development--tests)

</div>

---

<p align="center">
  <a href="https://zefa77.github.io/ghostcheck/">
    <img src="assets/ghostcheck-demo.webp" alt="Live demo of Ghostcheck: clicking the search bar, typing a username, clicking Scan, and streaming 550+ site checks in real time" width="840" />
  </a>
</p>

## Try It in 10 Seconds

| Mode | Best For | How to Start |
| :--- | :--- | :--- |
| **[Live Browser Preview](https://zefa77.github.io/ghostcheck/)** | Exploring the UI instantly with simulated results (zero install) | Open [zefa77.github.io/ghostcheck](https://zefa77.github.io/ghostcheck/) |
| **Local App (`127.0.0.1:4177`)** | Real live scans across 550+ sites, real email/DNS/GitHub checks, and offline `.mbox` scanning | Run the 3 commands below (requires **Node.js 22+**) |

```bash
git clone https://github.com/Zefa77/ghostcheck.git
cd ghostcheck
node source/server/server.mjs
```

Then open **http://127.0.0.1:4177** in your browser.  
*(Windows users can also double-click `source/server/Start-Ghostcheck.cmd`.)*

---

## Why Ghostcheck?

When you want to clean up old accounts or check what personal info is exposed online, most online lookup sites quietly log every query you run, harvest personal data, or lock basic results behind paywalls. **Ghostcheck** runs locally on `127.0.0.1` so you can self-audit your own handles, emails, and mailbox exports for defensive privacy cleanup — with real-time streaming checks, direct links to public sources, and zero third-party tracking.

<p align="center">
  <a href="https://zefa77.github.io/ghostcheck/">
    <img src="assets/ghostcheck-scan-v2.png" alt="Ghostcheck live streaming username scan showing 550 site checks and confirmed profile cards" width="100%" />
  </a>
</p>

---

## What You Can Check

Drop any of these straight into the search bar (or switch tools on the right):

| Input / Tool | What Ghostcheck Does |
| :--- | :--- |
| **Username** | Streams live checks across **550+ sites** (Social & Messaging, Creator & Media, Developer & Tech, Gaming, Commerce, and Long-Tail) with a live dot-matrix tracker, confirmed profile cards (avatars, stats, account age), and expandable source evidence. |
| **Email** | Checks public GitHub profiles & commits, Gravatar links, Launchpad profiles, verified OpenPGP keys (`keys.openpgp.org`), domain mail routing (MX), and signup availability signals (Spotify & X) — no paid API keys required. |
| **Profile Links & Discord IDs** | Paste a supported profile URL (GitHub, TikTok, Instagram) or a numeric **Discord User ID** to pull public profile metadata and follow linked evidence. |
| **Mailbox (`/inbox`)** | Parse your own Google Takeout `.mbox` export directly inside your browser (never uploaded; network requests blocked on `/inbox`) to surface old signups and verification emails. |
| **Website Breaches** | Query free public breach catalogs by domain, link out to Have I Been Pwned for personal checks, or optionally enable inline HIBP breach lookups. |
| **Sample Report & Exports** | Explore a built-in fictional sample report completely offline, or save any live report via **Export JSON** and **Print / Save PDF**. |

---

## Optional Environment Variables

Ghostcheck works out of the box with zero API keys. If you want extra detail during local runs, you can optionally set these in your terminal before starting `node source/server/server.mjs`:

| Variable | Optional Purpose |
| :--- | :--- |
| `HIBP_API_KEY` | Enables inline Have I Been Pwned email breach results (only sent when you check the consent box). |
| `FOOTPRINT_GITHUB_TOKEN` | Free GitHub token with public read access to avoid signed-out rate limits when following GitHub profile evidence. |

---

## Privacy & Ethics

- **Local-only server:** Listens on `127.0.0.1:4177` only. No search history, no database, no accounts, and no analytics.
- **Evidence-first, never assumes ownership:** Every result links straight back to its public source — a matching username is a lead, not proof that two accounts belong to the same person.
- **Built for legitimate self-audits and security research** using publicly accessible endpoints only.

---

## Project Structure

```text
ghostcheck/
├── source/
│   ├── server/           # Zero-dependency local HTTP server (127.0.0.1:4177) & launcher
│   ├── engine/           # Username scanner, email/profile checks, mailbox parser, & rules
│   ├── ui/               # Frontend HTML/CSS/JS and Three.js orbital background bundle
│   └── tests/            # 31 automated tests (Node built-in test runner)
├── components/           # React + Three.js orbital sphere component source
├── styles/               # Tailwind CSS entry stylesheet
└── docs/                 # Static browser preview for GitHub Pages
```

---

## Development & Tests

The local app runs on Node.js 22+ alone with zero runtime dependencies.

```bash
# Run automated tests (Node built-in test runner)
npm test

# Rebuild the Three.js orbital background + bundle after UI edits
npm ci
npm run typecheck
npm run build
```

---

## Attribution

- `source/engine/username-rules.json` and `source/engine/extended-username-rules.json` adapt public profile checks from [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) by Micah Hoffman and contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- The Three.js orbital background adapts the [ThreeUI](https://github.com/MengTo/threeui) orbital sphere renderer (MIT license included in `components/ui/orbital-sphere-utils/LICENSE`).

---

## License

MIT — see [LICENSE](LICENSE).
