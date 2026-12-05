// Daily check of every linked maker page.
//
//   SITE_URL=https://luxurymattressesforless.com STOCK_PIN=xxxx node scripts/check-maker-prices.mjs
//
// For each bed on the website that has a maker's price and link, it opens the maker's page and looks
// for that exact price on it. Found: the bed is marked "checked today", and the website may show the
// small live dot for the next 24 hours. Not found, or the page refused: the bed keeps its last
// checked date and no dot, and the run lists it so someone can look. It never changes a price itself.
// Also lists any maker price last checked more than 14 days ago.
//
// Add --dry to report without saving anything.

const SITE = (process.env.SITE_URL || "http://localhost:4173").replace(/\/$/, "");
const PIN = process.env.STOCK_PIN || "";
const DRY = process.argv.includes("--dry");
const STALE_DAYS = 14;

if (!PIN) { console.error("Set STOCK_PIN (the family PIN) so the script can save results."); process.exit(1); }

async function api(path, init = {}) {
  const r = await fetch(SITE + path, { ...init, headers: { "Content-Type": "application/json", "x-family-pin": PIN, ...(init.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path}: ${r.status} ${j.message || j.error || ""}`);
  return j;
}

// "$1,199", "1199", "1,199.00" all count; "$11,199" does not.
function pagePrice(html, price) {
  const plain = String(price);
  const comma = Number(price).toLocaleString("en-US");
  const re = new RegExp(`(^|[^0-9,.])(${comma}|${plain})(\\.00)?(?![0-9,]|\\.[0-9])`);
  return re.test(html.replace(/<[^>]+>/g, " "));
}

async function check(item) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(item.makerUrl, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; price-check for a small family store)", Accept: "text/html" } });
    if (!r.ok) return { ok: false, reason: `Maker page answered ${r.status}` };
    const html = await r.text();
    return pagePrice(html, item.makerPrice) ? { ok: true } : { ok: false, reason: `${"$" + Number(item.makerPrice).toLocaleString("en-US")} not found on the page` };
  } catch (e) {
    return { ok: false, reason: e.name === "AbortError" ? "Maker page took too long" : "Could not reach the maker page" };
  } finally { clearTimeout(t); }
}

const { items } = await api("/api/stock?all=1");
const live = items.filter((i) => i.status === "active" && i.makerPrice && i.makerUrl);
const lines = [];
let okCount = 0;
for (const it of live) {
  const res = await check(it);
  if (res.ok) okCount++;
  if (!DRY) await api("/api/stock", { method: "POST", body: JSON.stringify({ action: "verify", id: it.id, ok: res.ok, reason: res.reason }) });
  lines.push(`${res.ok ? "OK   " : "LOOK "} ${it.size} ${it.model}: $${it.makerPrice} at ${it.makerUrl}${res.ok ? "" : ` (${res.reason})`}`);
}
const staleCut = Date.now() - STALE_DAYS * 864e5;
const stale = items.filter((i) => i.status === "active" && i.makerPrice && Date.parse(i.makerCheckedAt || 0) < staleCut);
for (const s of stale) lines.push(`STALE ${s.size} ${s.model}: maker price last checked ${s.makerCheckedAt}`);

const summary = [`Maker price check, ${new Date().toISOString().slice(0, 16)}Z${DRY ? " (dry run)" : ""}`, `${okCount} of ${live.length} confirmed on the maker's page.`, ...lines].join("\n");
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) {
  const { appendFile } = await import("node:fs/promises");
  await appendFile(process.env.GITHUB_STEP_SUMMARY, "```\n" + summary + "\n```\n");
}
