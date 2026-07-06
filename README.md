# Panora — Couverture Cotation

Interactive **insurer × product coverage matrix** for Panora, built to be embedded
inside the existing **Webflow** marketing site. It reads its data live from Notion
and lets a broker ask to be notified about gaps ("Être prévenu"), writing those
requests back to Notion.

- **Stack:** React 18 + Vite 5 + TypeScript.
- **Data source of truth:** Notion (4 databases — see below).
- **Origin:** implemented from a Claude Design hand-off (`.context/design-handoff/`).

---

## 1. Quick start

```bash
npm install
npm run dev      # dev server → http://localhost:5173
npm run build    # tsc type-check + production bundle → dist/
npm run preview  # serve the built bundle locally
```

Without a Notion token (next section) the app still runs — it falls back to a
bundled snapshot of the data, and the "Être prévenu" submit is disabled.

---

## 2. Connect Notion (one-time, ~5 min)

The app talks to Notion through a **server-side** integration token so the secret
never reaches the browser.

1. Create an internal integration → https://www.notion.so/my-integrations
   (any name). Copy the **Internal Integration Secret** (starts with `ntn_` /
   `secret_`).
2. Open each of these **4 databases** in Notion → `•••` → **Connections** → add
   your integration:

   | Database (open in Notion) | Role | Access |
   | --- | --- | --- |
   | [Matrice assureur × produit](https://www.notion.so/hexacc/caad2035e1df43e5a9c573e2b3bcc601?v=3951cc0bd5bc80788087000cdec20f75) | the couples (Assureur × Produit + Statut + Date) | read |
   | [Assureurs](https://www.notion.so/hexacc/57d8861d5afd4779951691b36761e351?v=f100d024f69c4ffc91a8c3f7024b8ccb) | insurer list + `Disponible` | read |
   | [Produits](https://www.notion.so/hexacc/addd55d9a40442f3a03eee3c443eafb5) | product list + `Disponible` | read |
   | [Demandes de couverture](https://www.notion.so/hexacc/e0e9ba2dc3644e2db5daae9af903a212) | receives "Être prévenu" requests | **write** |

   These are the single source of truth. Their IDs are hardcoded in
   `notion/matrix.mjs` (reads) and `notion/notify.mjs` (write) — update them there
   if the databases ever move.
3. `cp .env.example .env` and paste the token into `NOTION_TOKEN=`.
4. Restart `npm run dev`. Editing a Notion table + refreshing the page updates the
   grid.

`.env` is gitignored. See `.env.example` for the same steps.

---

## 3. How it works

```
Notion  ──(server-side fetch)──►  /api/matrix  ──►  React app (grid)
React app  ──(POST)──►  /api/notify  ──(server-side write)──►  Notion « Demandes »
```

- **`notion/matrix.mjs`** — queries the 3 read databases and normalizes them into
  the app's `Dataset` shape (`{ INSURERS, PRODUCTS, COUPLES, ROADMAP_I, ROADMAP_P,
  INSURERS_EXTRA }`).
- **`notion/notify.mjs`** — writes one row to *Demandes de couverture* per request.
  It resolves the target property names/types from the live schema, so it keeps
  working if the columns are renamed or switched between text / multi-select /
  relation.
- **`vite.config.ts`** — a small Vite dev-server plugin exposing two endpoints and
  holding `NOTION_TOKEN` server-side:
  - `GET  /api/matrix` → live dataset (cached ~10s). `503` if no token.
  - `POST /api/notify` → `{ email, insurers[], products[] }` → creates a Notion row.
- **`src/components/CouvertureCotation.tsx`** — the whole UI. On load it fetches
  `/api/matrix`; on failure it keeps `defaultDataset` (the bundled snapshot in
  `src/components/couvertureData.ts`).

> ⚠️ **These two endpoints are Vite dev middleware — they are NOT part of the
> static `dist/` build.** See §7 for how to host them in production.

---

## 4. Data model & mapping (read)

| Notion | App behaviour |
| --- | --- |
| *Matrice* row: Assureur × Produit + `Statut` (+ optional `Date`) | one couple in the grid |
| `Statut = Bloqué`, or a row missing status/relation | excluded |
| *Assureurs* `Disponible` ✔ | default-axis insurer (shown when nothing is selected) |
| *Assureurs* `Disponible` ✘ | roadmap insurer — selectable, listed under "Pas encore planifié" |
| *Produits* `Disponible` ✔ | default-axis product |
| *Produits* `Disponible` ✘ | roadmap product |
| `Date` (start) | rendered as "Q3 · Sept 26" etc. |

Statuses: **Disponible** (green), **En cours** (amber, pulsing dot), **Prévu**
(blue). `Bloqué` is intentionally not rendered.

Two things Notion does **not** provide:
- **Product emoji** — kept as a name→emoji map in `couvertureData.ts`
  (`PRODUCT_EMOJI`, fallback `📄`). Add new products there, or add an emoji column
  in Notion and read it in `matrix.mjs`.
- **Axis order** — there's no order column, so insurers/products are sorted by
  Notion row **creation time**. Add an "Ordre" number property + sort in
  `matrix.mjs` if you want explicit control.

---

## 5. "Être prévenu" capture (write)

Any unavailable cell/row shows an **Être prévenu** action:
- **Matrix:** revealed on cell hover.
- **Par assureur / Par produit cards:** always visible on "Pas disponible" rows.
- *En cours / Prévu* couples never show it — they already have a date.

The capture is **contextual**:
- Clicking **Être prévenu** on a specific gap opens a **modal scoped to that one
  couple** (e.g. `Assureurs: Acheel` / `Produits: Auto`).
- The dark **"Soyez prévenus…"** section at the bottom has an **inline** email +
  *Me prévenir* form that submits the whole current selection.

Each submit = **one row** in *Demandes de couverture* (`Email` title,
`Assureurs recherchés` / `Produits recherchés` multi-select, `Reçu le` = today,
`Suivi` = Nouveau). New option values (e.g. an insurer not yet in the multi-select)
are created automatically. The email is remembered within the session to prefill.

**RGPD:** the form shows a purpose notice ("aucune prospection"). Validate wording
+ storage with the team before public launch.

---

## 6. The six views

Switcher tabs (sliding pill): **Matrice**, **Par assureur**, **Par produit**,
**Par statut** (kanban), **Par date**, **Timeline**. Selecting insurers/products in
the two comboboxes filters every view to that perimeter (subtractive selection);
a selected entry never disappears when you change view. Empty **Par statut**
columns and an empty **Timeline** are hidden rather than shown as blank shells.

---

## 7. Webflow integration (production)

The site's **header (nav)** and **footer (CTA + copyright)** are **not** in this
app — they live in Webflow. In the running app they're replaced by dashed
`⌗ Webflow` placeholders. **Embed only the module between those two placeholders**
(hero → controls → views → the "Soyez prévenus" section).

To go live you must host the two endpoints the client calls, because they are
dev-only Vite middleware today:

- `GET /api/matrix` and `POST /api/notify` → deploy as **serverless functions**
  (Vercel / Netlify / Cloudflare, etc.) that import `fetchMatrix` /
  `submitDemande` from `notion/*.mjs` and read `NOTION_TOKEN` from the server env.
  Keep the token server-side — never ship it to the browser.
- Build the app (`npm run build`) and embed `dist/` in the Webflow page (custom
  code / embed, or host the bundle and iframe/script-mount it), pointing the two
  `/api/*` fetches at the deployed functions (same origin, or set CORS).
- If `/api/matrix` is unreachable, the grid still renders from the bundled
  snapshot; `/api/notify` has no fallback (the capture needs the endpoint).

---

## 8. Project structure

```
index.html, vite.config.ts, tsconfig.json, package.json
.env.example                     # Notion token setup
notion/
  matrix.mjs                     # read: Notion → Dataset
  notify.mjs                     # write: request → « Demandes de couverture »
src/
  main.tsx, App.tsx
  components/
    CouvertureCotation.tsx       # the whole screen + logic
    couvertureData.ts            # types, helpers, PRODUCT_EMOJI, bundled snapshot
    OptButton.tsx                # hover-styled dropdown option
  ds/                            # design-system components (from the hand-off)
    Button.tsx, Badge.tsx, Logo.tsx, PanoraMark.tsx
  styles/
    global.css, fonts.css, tokens/{colors,typography,spacing}.css
public/
  fonts/   (RL Albra woff2)      logos/ (insurer PNGs)
.context/design-handoff/         # original Claude Design bundle (reference)
```

`src/ds/Logo.tsx` and `PanoraMark.tsx` are no longer rendered (nav/footer are
Webflow's) but kept for reference / reuse.

---

## 9. Caveats / TODO

- [ ] Host `/api/matrix` + `/api/notify` as serverless functions for production (§7).
- [ ] Validate RGPD copy + storage for the email capture.
- [ ] Product emoji and axis order aren't in Notion — see §4 if you want them there.
- [ ] Insurer logos are local PNGs in `public/logos/`; add new ones there (mapped in
      `couvertureData.ts` `LOGOS`), otherwise an initials disc is shown.
- [ ] Fonts: **RL Albra** is a trial file — swap for a licensed copy before launch.
```
