# Agent notes

Do not change product behavior to satisfy a check. If a rule is wrong, change the rule in its own commit and say why.

## Gate

```bash
npx playwright install chromium   # once per machine
npm run gate
```

`npm run gate` is what CI runs after `npm ci`. It fails if any step fails:

1. `npm run check` — `astro check` (strictest TypeScript)
2. `npm test` — `node:test` over `src/**/*.test.ts` (do not hand-list files)
3. `npm run lint` — ESLint (`typescript-eslint` + `eslint-plugin-astro`)
4. `npm run format:check` — Prettier
5. `npm run knip` — unused files, exports, and dependencies. The three `@fontsource` packages are imported from `src/styles/tokens.css`; Knip does not follow CSS `@import`, so they are listed in `knip.json`.
6. `npm run build` — production build with the Vercel adapter
7. `npm run test:e2e` — Playwright against a local production build

## Playwright

`@astrojs/vercel` cannot `astro preview`. The e2e server sets `E2E_PREVIEW=1`, which swaps in `@astrojs/node` (`standalone`) for that build only. A plain `npm run build` still targets Vercel.

The smoke covers the landing at desktop 1440 and mobile 360: one `h1`, no horizontal overflow, the section anchors, the "soon" CTA (no external signup link), and the disabled entrega form. It also checks the unconfigured API: `/api/me` reports `configured: false`, anonymous `POST /api/entrega` is 401, admin ranking and auth are 503.

Not covered, because they need Google OAuth plus Postgres: sign-in, a 100% profile, and a real entrega submit (including the closed-window 403, which only runs after a session). A disposable database does not unlock Google. Do not invent secrets.

## Layout

- `src/config.ts` is the switch for registration, workshops, jury, and ticket counts.
- `src/content/dates.ts` closes the entrega editor. The smoke expects that window to be in the past (`#entrega-locked` visible).
- Secrets are optional. The site builds and the landing renders without `.env`.
