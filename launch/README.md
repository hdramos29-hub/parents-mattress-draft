# Luxury Mattresses for Less: launch build

v4 "The quiet showroom", finished for launch, plus the live stock list and the family's phone page for it.
Everything Hunter approved on v4 is unchanged: white, soft linen gray, charcoal and deep navy; Newsreader and Hanken Grotesk; "The pair" price rows (maker's price as a link, a drawn arrow, our price in big navy).

This folder is meant to be copied to the repo root when Hunter approves. Until then it does not change the live preview.

## What is here

| File | What it does |
| --- | --- |
| `index.html`, `styles.css`, `config.js`, `copy.js` | The v4 page, with the DRAFT bar and noindex removed. |
| `stock-public.js` | Reads `/api/stock`. With no beds entered, "In stock now" stays hidden and nothing on the page claims stock. With one or more, the list appears under the four assurances. Also applies the Sterifab switch. |
| `stock.html`, `stock.css`, `stock.js` | "Our stock": the parents' phone page. PIN, then add a bed in three steps, Sold with Undo, Edit price, Settings. |
| `catalog.js` | 31 common models in 8 brands plus Other, each with the maker's page. Queen prices pre-filled only where the maker's own site showed one on 2026-12-05. |
| `api/stock.mjs` | The stock list. Vercel KV / Upstash in production, a local JSON file for previews and tests. |
| `scripts/check-maker-prices.mjs` | Daily check that each maker price still appears on the maker's page. |
| `.github/workflows/check-maker-prices.yml` | Runs that check every morning. |
| `scripts/dev-server.mjs` | Local preview with the local JSON storage. |
| `tests/run.mjs` | Playwright run: 83 checks, screenshots to `shots/`. |

## What the page says, and when

- **No beds entered:** headline, starting prices, assurances, where they come from, photos from the floor ("Real mattresses we have had in"), choose your size, how buying works, fair questions, contact. Phone: Text and Email stay at the bottom, and the size buttons open a text that names the size.
- **One or more beds:** "In stock now" appears with one row per bed: photo if there is one (no stand-in box when there isn't), model and size, the note, "Maker's list price at Saatva" linking to the maker's page with "checked Dec 5" under it, the arrow, our price, and "Text about this Queen Saatva".
- **The small green dot** only shows when the daily check found that exact price on the maker's page in the last 24 hours. Otherwise there is just the checked date.
- **Scripts off:** the stock list stays hidden; everything else works and the Text buttons open a blank text.
- **Sterifab switch** (Settings on the phone page): on by default, because the parents' answers (Nov 19) said they sanitize with Sterifab. Off removes the Sterifab wording in all three places and the "Are they cleaned?" question, and shows "Inspected first" instead.

## Try it on a computer

```
node scripts/dev-server.mjs
```
Open http://localhost:4173 and http://localhost:4173/stock.html (PIN 1234 locally, or set `STOCK_PIN`). Beds are saved to `.data/stock.json`, which git ignores. Opening `stock.html` straight from a file runs practice mode: changes stay in that browser and a yellow bar says so.

Run the checks: `node tests/run.mjs` (needs the `playwright` package and Chromium).

## Settings on Vercel (environment variables)

| Name | Value |
| --- | --- |
| `STOCK_PIN` | The family PIN, 4 to 12 numbers. Without it, nothing can be saved. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Added automatically when an Upstash Redis store (Vercel Marketplace) is connected to the project. `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` also work. |

With no storage connected, the public page simply shows no stock and the phone page says setup is not finished.

## Daily price check

Repository secrets `SITE_URL` and `STOCK_PIN`, then the workflow runs at 11:17 UTC. It never changes a price: it marks a bed "checked today" when the price is on the maker's page, and lists the ones to look at. Many maker sites build prices with scripts or refuse automated visits, so expect some "LOOK" lines; those beds keep their last checked date and no dot.
