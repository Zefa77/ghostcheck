<div align="center">

# Footprint

**Local-first, privacy-respecting OSINT tool for auditing your public digital footprint.**

Check public username, email, and breach exposure across hundreds of platforms — **100% local on your machine**, zero accounts, zero tracking, zero databases.

[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-339933.svg)](#quickstart)
[![Tests](https://img.shields.io/badge/Tests-31%20Passing-22c55e.svg)](#development--tests)
[![100% Local](https://img.shields.io/badge/Storage-Zero%20History%20%2F%20No%20DB-111827.svg)](#privacy--ethics)

[Quickstart](#quickstart) · [What It Checks](#what-it-checks) · [Privacy & Ethics](#privacy--ethics) · [Development & Tests](#development--tests)

</div>

---

<p align="center">
  <img src="assets/home.jpg" alt="Footprint orbital landing UI for username and digital footprint search" width="100%" />
</p>

## Why Footprint?

Many public "people search" and OSINT websites quietly log what you search, harvest personal data, or push sketchy paywalls. **Footprint** runs directly on `127.0.0.1` on your own computer so you can audit what is publicly visible for a username or email — with direct source links, an interactive connection graph, and zero third-party tracking.

<p align="center">
  <img src="assets/graph.jpg" alt="Footprint interactive connection graph and categorized search map" width="100%" />
</p>

<p align="center">
  <img src="assets/results.jpg" alt="Footprint verified match table with evidence links and unverified-ownership disclaimer" width="100%" />
</p>

---

## What It Checks

- **Streaming Username Search:** Checks hundreds of public APIs and profile pages across social, developer, and gaming platforms, streaming confirmed matches live into the **Connection Graph** and **Search Map** with timeouts, retry support, and inconclusive-check reporting.
- **Email & Public Footprint Audit:** Checks public GitHub profiles and commits, Gravatar links, Launchpad profiles, verified OpenPGP keys (`keys.openpgp.org`), domain mail routing, and signup availability signals — no paid API keys required.
- **Public Breach Context:** Queries free public website breach catalogs by domain, links directly to Have I Been Pwned for personal checks, and supports an optional local `HIBP_API_KEY` environment variable if you want inline breach results.
- **Offline Sample Report & Exports:** Includes a built-in fictional sample report (works with zero internet access) plus **Export JSON** and **Print / Save PDF** reports.

---

## Privacy & Ethics

- **Local-only server:** Listens on `127.0.0.1:4177` only. No search history, no database, and no analytics.
- **Evidence-first, never assumes ownership:** Every match links straight back to its public source and clearly notes *"Same username · ownership unverified"* — a matching handle is a lead, not proof of identity.
- **Intended for legitimate self-audits and security research** using publicly accessible endpoints only.

---

## Quickstart

Requires **Node.js 22+**.

```bash
git clone https://github.com/Zefa77/footprint.git
cd footprint
node source/server.mjs
```

Then open **http://127.0.0.1:4177** in your browser.  
Click **View sample report** near the bottom of the page to explore the full graph and report UI offline with fictional data.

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
