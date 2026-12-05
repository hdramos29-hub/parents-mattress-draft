# Review: Luxury Mattresses for Less, launch build (2026-12-05)

Branch `claude/mattress-finish-line-r2`, from `bench/site-redesign` (v4 at `ce005f8`). Everything new is in `launch/`. Nothing at the repo root, in `v2/`–`v4/`, or on Vercel was changed.

## Result

- `node launch/tests/run.mjs`: **83 of 83 checks pass** (list in `tests/out/results.txt` after a run). Local JSON storage only; the test clears the KV variables before starting.
- 23 screenshots in `launch/shots/`, at 375×812 (iPhone, 2x) and 1440×900. I looked at each one; fixes made after looking are listed below.

## The v4 blockers, and what solved each

| Blocker in `v4/README.md` | Now |
| --- | --- |
| Example stock rows with made-up "our price" | No stock row exists unless a parent enters one. Empty list: the section is hidden and the hero link says "See mattresses from our floor". |
| "The list is live" only true once an inventory tool exists | `stock.html` + `/api/stock` are that tool. The sentence only shows when the list has beds. |
| Maker prices must really be current, or drop "live" and the dot | Each row says "checked [date]". The dot only shows within 24 hours of the daily check finding that exact price on the maker's page. |
| DRAFT bar, noindex, robots | Removed in `launch/`; `stock.html` and `/api/` stay noindex. The root preview's `vercel.json` still sends noindex until the folder is copied over. |
| Sanitized wording unconfirmed | The parents confirmed Sterifab on Nov 19, so it is on by default, with a one-tap switch in Settings that removes it everywhere. |

## Screenshots (launch/shots/)

| Case | 375 | 1440 |
| --- | --- | --- |
| Empty stock, first screen and full page | `site-empty-375-*` | `site-empty-1440-*` |
| 1 bed, no photo (type-only row) | `site-1-bed-no-photo-375` | `site-1-bed-no-photo-1440` |
| 5 beds with photos (one with the live dot, one with no maker price) | `site-5-beds-photos-375`, `site-5-beds-375-full` | `site-5-beds-photos-1440`, `site-5-beds-1440-full` |
| Scripts off | `site-scripts-off-375-full` | `site-scripts-off-1440-full` |
| Phone page: PIN, list, brand, model and size, details with photo, done, Sold with Undo, Edit price, Settings, practice mode | `app-375-1` to `app-375-9`, `app-375-practice-mode` | `app-1440-home` |

The five test beds use the parents' real floor photos. Their "our prices" are invented for the screenshots only and are not stored anywhere in the repo.

## Fixed after looking at the screenshots

1. Desktop stock rows: the text button wrapped to two lines and the maker label broke mid-phrase. The name, note and button now share the left column and the price pair gets the right side.
2. Size under a long model name started with an indent when it wrapped. The size now sits on its own line under the name.
3. Phone page: form labels were partly hidden under their boxes, and "Sold — take off site" wrapped. Labels now have their own space, and the two buttons stack full width. Both are now automatic checks.
4. Curly and straight apostrophes were mixed on the public page; all straight now, as in v4.

## Phone page, for a parent in their sixties

- One task per screen. Inputs 22–30px (never under 16px, so iPhone does not zoom), buttons 56–72px tall, `touch-action: manipulation`, plain sentences.
- Add a bed: tap brand, tap model, tap size, type our price, optional note, optional photo, **Put on website**. The machine-time run of that flow takes under a second; the rest is typing.
- Photos are shrunk on the phone to WebP (JPEG where WebP is missing), longest side 1400px. The test photo came out at about 250 KB.
- **Sold — take off site** acts at once, with an **Undo** bar for 12 seconds, and the bed stays in "Sold in the last 30 days" with **Put back on website**.
- The PIN is remembered on the phone. 8 wrong PINs in 15 minutes from one address get a 15-minute wait.

## Honest limits

- **Catalog prices.** Queen prices are pre-filled for 12 of 31 models, read from the maker's own site on Dec 5 (Saatva Classic $2,229 is Saatva's list price; the others are what the maker showed that day, often a sale price). Other sizes start empty with a link to the maker's page. Beautyrest links go to the brand home page because I could not confirm product URLs.
- **The daily check** can only confirm a price that appears in the page's HTML. Some makers draw prices with scripts or refuse automated visits; those beds show the date without the dot. I could not reach maker sites from this sandbox, so the check was tested end to end against the local server (it correctly marked the bed "could not reach") and its price matcher on sample text.
- **Not tested on a real iPhone.** Playwright's Chromium at iPhone size, with touch, is close but not Safari. The camera button uses `capture="environment"`, which opens the camera on iPhone.
- **One list key in KV.** Two people saving in the same second could overwrite each other. Fine for two parents; worth knowing.

## 5-minute go-live checklist (after Hunter approves)

1. **Storage (1 min):** Vercel project `parents-mattress-draft`, Storage, connect an Upstash Redis store. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. **PIN (30 s):** Settings, Environment Variables, add `STOCK_PIN` (pick 4 to 8 numbers) for Production.
3. **Move the folder (1 min):** copy everything in `launch/` (including `api/`, `scripts/`, `.github/`, `.gitignore`) to the repo root, replacing `index.html`, `styles.css`, `copy.js`, `config.js`, `robots.txt` and `vercel.json`. Commit to `main`. Vercel deploys.
4. **Check (1 min):** open the site on a phone. "In stock now" should not appear. Open `/stock.html`, type the PIN, add one real bed, and see it on the home page. Tap Sold, then Undo.
5. **Daily check (1 min):** GitHub, Settings, Secrets and variables, Actions: add `SITE_URL` (`https://luxurymattressesforless.com`) and `STOCK_PIN`. Run "Check maker prices" once by hand.
6. **Domain:** follow `v2/DNS.md` (Vercel Domains, then Namecheap Advanced DNS).
7. **Dad's phone:** open `/stock.html` in Safari, Share, **Add to Home Screen**. It opens as "Our stock".
