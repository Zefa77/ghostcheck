# Ghostcheck

Extract the ZIP, double-click **Start-Ghostcheck.cmd**, and open **http://127.0.0.1:4177** when the terminal says Ghostcheck is ready. Keep the terminal open while using the app. You need Node.js 22 or newer. The packaged app runs with Node alone. You can also run `node server.mjs` from this folder.

## Lookups

- **Username** checks hundreds of public APIs and profile pages. Enter a handle and choose **Scan**. The checked count tracks all scheduled sites, and a dot lights up as each confirmed profile card appears. Open a profile from its card or expand **Details** for source evidence, join information, and account ID where available. A finished scan reports inconclusive checks and offers **New search**.
- **Email** checks Spotify and X signup availability, public GitHub profiles and commits, Gravatar links, Launchpad profiles, and verified addresses published on keys.openpgp.org. The signup checks use validation requests and report whether an address is already in use. These checks require no subscription or API key. The report also checks the domain's mail routing and links to the free Have I Been Pwned website.
- **Optional inline breach results** use the Have I Been Pwned API. Set `HIBP_API_KEY` in your own terminal before starting the app. An API subscription is required. The app sends the full email to Have I Been Pwned when you select the consent checkbox and run a lookup. It displays breach names, dates, and exposed data categories.
- **Follow evidence** from a GitHub profile URL to its public bio, join date, and linked sites. When GitHub returns a public contact email, load it into the search box and decide whether to run an email lookup. GitHub may withhold this field from signed-out requests. You can optionally set `FOOTPRINT_GITHUB_TOKEN` to use a free GitHub token with public read access.
- **Free breach checks** link to Have I Been Pwned for a personal email check. The Website breach history form inside Ghostcheck queries the free public breach catalog by domain and shows public incident details. A website report does not establish that a particular account was affected.
- **Sample report** uses fictional data and needs no Internet access. Live reports can be downloaded as JSON or saved as PDF through the browser's print dialog.

The server listens on your computer only. Ghostcheck has no search history, database, or analytics. The lookup providers receive the identifiers required for their checks. A username match is a lead. It does not establish that accounts belong to the same person.

## Edit the orbital background

The homepage renders the ThreeUI Orbital Sphere behind the search form. Its TypeScript component is in `components/ui/orbital-sphere.tsx`, and `components/ui/demo.tsx` shows it with text layered over the canvas. The main page passes animation speed, orbit opacity, and halo opacity. The component also accepts scale, particle size and opacity, hue, and a CSS class. It uses React hooks and Three.js without a context provider or image assets.

Ghostcheck uses the shadcn `@/components/ui` path for reusable UI. The UI component placement is configured by the `aliases.ui` field in `components.json`, which keeps registry installs and imports pointed at the same directory. Tailwind's entry stylesheet is `styles/globals.css`; the existing page styles are in `source/style.css`.

From the Ghostcheck folder, rebuild after editing TypeScript or Tailwind styles.

```powershell
npm ci
npm run build
```

The build writes the local browser assets into `source/` and updates `dist/server/index.js`. The Windows launcher serves those files directly. You can use `npm run typecheck` to check types without rebuilding. For a new project in a separate folder, run `npx shadcn@latest init -t vite` and follow the prompts. The [shadcn Vite setup guide](https://ui.shadcn.com/docs/installation/vite) also covers adding Tailwind and TypeScript path aliases to an existing Vite project.

The orbital renderer comes from the [ThreeUI Community catalog](https://github.com/MengTo/threeui) under the MIT license included with the renderer.

## References

[EmailOSINT](https://emailosint.org/) informed the email-first report layout.
