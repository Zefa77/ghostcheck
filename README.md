<div align="center">

# Ghostcheck

**Local-first, privacy-respecting OSINT tool for auditing your public digital footprint.**

Scan **550+ public sites**, email signals, and breach catalogs directly from your own computer — **zero accounts, zero tracking, zero databases.**

[![Live Preview](https://img.shields.io/badge/Live%20Preview-zefa77.github.io%2Fghostcheck-f5f0e6.svg)](https://zefa77.github.io/ghostcheck/)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933.svg)](#quickstart)
[![Tests](https://img.shields.io/badge/Tests-31%20Passing-22c55e.svg)](#development--tests)
[![100% Local](https://img.shields.io/badge/Storage-Zero%20History%20%2F%20No%20DB-111827.svg)](#privacy--ethics)

**[Live Interactive Preview](https://zefa77.github.io/ghostcheck/)** · [Quickstart](#quickstart) · [What It Checks](#what-it-checks) · [Privacy & Ethics](#privacy--ethics) · [Tests](#development--tests)

</div>

---

<p align="center">
  <a href="https://zefa77.github.io/ghostcheck/">
    <img src="assets/ghostcheck-hero.png" alt="Ghostcheck orbital landing UI for local username and email exposure checks" width="100%" />
  </a>
</p>

## Why Ghostcheck?

Many public "people search" and OSINT websites quietly log what you search, harvest personal data, or push sketchy paywalls. **Ghostcheck** runs directly on `127.0.0.1` on your own machine so you can audit what is publicly visible for a username or email — with real-time streaming site checks, direct source links, and zero third-party tracking.

<p align="center">
  <a href="https://zefa77.github.io/ghostcheck/">
    <img src="assets/ghostcheck-scan.png" alt="Ghostcheck live streaming username scan showing 550 site checks and confirmed profile cards" width="100%" />
  </a>
</p>

---

## What It Checks

- **Streaming 550+ Site Username Scan:** Streams live checks across Social & Messaging, Creator & Media, Developer & Tech, Gaming, Commerce, and Long-Tail platforms — lighting up the site-check dot matrix as confirmed profile cards arrive with avatars, stats, account age, and expandable source evidence.
- **Email & Public Footprint Audit:** Checks public GitHub profiles and commits, Gravatar links, Launchpad profiles, verified OpenPGP keys (`keys.openpgp.org`), domain mail routing (MX), and signup availability signals — no paid API keys required.
- **Local Mailbox Scanner (`/inbox`):** Parse your own Google Takeout `.mbox` export right in the browser (never uploaded) to find old signups and verification emails.
- **Public Breach Context:** Queries free public website breach catalogs by domain, links to Have I Been Pwned for personal checks, and optionally supports a local `HIBP_API_KEY`.
- **Offline Sample Report & Exports:** Includes a built-in fictional sample report (works offline) plus **Export JSON** and **Print / Save PDF**.

---

## Privacy & Ethics

- **Local-only server:** Listens on `127.0.0.1:4177` only. No search history, no database, and no analytics.
- **Evidence-first, never assumes ownership:** Every match links straight back to its public source — a matching handle is a lead, not proof that two accounts belong to the same person.
- **Intended for legitimate self-audits and security research** using publicly accessible endpoints only.

---

## Quickstart

Try the **[Live Interactive Preview](https://zefa77.github.io/ghostcheck/)** right in your browser, or run the full local OSINT engine with **Node.js 22+**:

```bash
git clone https://github.com/Zefa77/ghostcheck.git
cd ghostcheck
node source/server.mjs
```

Then open **http://127.0.0.1:4177** in your browser.  
*(Windows users can also double-click `source/Start-Footprint.cmd`.)*

---

## Development & Tests

```bash
# Run all 31 automated tests (Node built-in test runner, zero extra deps)
node --test source/lookup.test.mjs source/investigation.test.mjs

# Install UI dev dependencies and rebuild the Three.js orbital background + bundle
npm ci
npm run typecheck
npm run build
```

---

## Attribution

- `source/username-rules.json` and `source/extended-username-rules.json` adapt public profile checks from [WhatsMyName](https://github.com/WebBreacher/WhatsMyName) by Micah Hoffman and contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- The Three.js orbital background adapts the [ThreeUI](https://github.com/MengTo/threeui) orbital sphere renderer (MIT license included in `components/ui/orbital-sphere-utils/LICENSE`).
