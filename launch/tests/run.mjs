// End-to-end check of the launch site and the stock app, with screenshots.
//   node tests/run.mjs          (needs the playwright package; uses the local JSON storage, never a live KV)
// Writes screenshots to shots/ and a results list to tests/out/results.txt.
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require("playwright"); } catch { playwright = require("/opt/node22/lib/node_modules/playwright"); }
const { chromium } = playwright;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const shots = path.join(root, "shots");
const out = path.join(root, "tests", "out");
const dataFile = path.join(out, "stock.json");
const PORT = 4180, BASE = `http://localhost:${PORT}`, PIN = "2468";
const PHONE = { width: 375, height: 812 }, DESK = { width: 1440, height: 900 };

await fs.mkdir(shots, { recursive: true });
await fs.mkdir(out, { recursive: true });
await fs.rm(dataFile, { force: true });

const results = [];
let failed = 0;
function check(name, ok, detail = "") {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
  if (!ok) failed++;
}

// ---------- local server with local storage only ----------
const env = { ...process.env, PORT: String(PORT), STOCK_PIN: PIN, STOCK_DATA_FILE: dataFile };
for (const k of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "VERCEL"]) delete env[k];
const server = spawn(process.execPath, [path.join(root, "scripts", "dev-server.mjs")], { env, stdio: "pipe" });
await new Promise((r) => server.stdout.once("data", r));

async function api(body) {
  const r = await fetch(`${BASE}/api/stock`, { method: "POST", headers: { "Content-Type": "application/json", "x-family-pin": PIN }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j));
  return j;
}
async function reset() { await fs.rm(dataFile, { force: true }); }
async function photo(name) { return "data:image/jpeg;base64," + (await fs.readFile(path.join(root, "img", name))).toString("base64"); }

// TEST DATA ONLY: our prices here are invented for the screenshots. Maker prices are the catalog's 2026-12-05 Queen prices where one exists.
const FIVE = [
  { brand: "Saatva", model: "Saatva HD", size: "Queen", ourPrice: 900, makerPrice: 3499, makerUrl: "https://www.saatva.com/mattresses/saatva-hd", photo: "floor-saatva-hd.jpg", note: "Like new, about six weeks old" },
  { brand: "Nectar", model: "Nectar Premier Hybrid", size: "Queen", ourPrice: 400, makerPrice: 1199, makerUrl: "https://www.nectarsleep.com/mattresses/premier-hybrid-mattress", photo: "floor-nectar-premier-hybrid.jpg" },
  { brand: "DreamCloud", model: "DreamCloud Premier Hybrid", size: "King", ourPrice: 550, makerPrice: 1798, makerUrl: "https://www.dreamcloudsleep.com/mattresses/premier-hybrid-mattress", photo: "floor-dreamcloud-premier-hybrid.jpg", note: "Brand new, cancelled order" },
  { brand: "Saatva", model: "Saatva Latex Hybrid", size: "Twin XL", ourPrice: 350, makerPrice: null, makerUrl: "https://www.saatva.com/mattresses/saatva-latex-hybrid", photo: "floor-saatva-latex-hybrid.jpg" },
  { brand: "Helix", model: "Helix Midnight Luxe", size: "Cal King", ourPrice: 700, makerPrice: 2499, makerUrl: "https://helixsleep.com/products/midnight-luxe", photo: "floor-helix-midnight-luxe.jpg" }
];

// ---------- page checks ----------
async function noClipping(page, label) {
  const issues = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth, bad = [];
    if (document.documentElement.scrollWidth > vw + 1) bad.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || el.closest("[hidden]")) continue;
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!hasText) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.right > vw + 1 || r.left < -1) bad.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}" runs off screen`);
      if ((cs.overflow.includes("hidden") || cs.overflow.includes("clip") || cs.textOverflow === "ellipsis") && el.scrollWidth > el.clientWidth + 1)
        bad.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}" is cut off`);
    }
    return bad.slice(0, 8);
  });
  check(`${label}: no clipped or off-screen text`, issues.length === 0, issues.join("; "));
}
async function shoot(page, name, opts = {}) { await page.screenshot({ path: path.join(shots, name + ".png"), ...opts }); }
async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  // run the arrow/price animation to its end so screenshots show the settled state
  await page.evaluate(() => document.querySelectorAll(".pairs").forEach((p) => p.classList.add("on")));
  await page.waitForTimeout(1600);
}
async function publicPage(browser, vp, { js = true } = {}) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: vp.width < 500 ? 2 : 1, javaScriptEnabled: js, isMobile: vp.width < 500, hasTouch: vp.width < 500 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await settle(page);
  return { ctx, page, errors };
}

const browser = await chromium.launch();

// ---------- 1. empty stock ----------
await reset();
for (const [vp, tag] of [[PHONE, "375"], [DESK, "1440"]]) {
  const { ctx, page, errors } = await publicPage(browser, vp);
  check(`empty ${tag}: In stock section hidden`, await page.locator("#in-stock").isHidden());
  check(`empty ${tag}: no "In stock now" text visible`, !(await page.getByText("In stock now").isVisible()));
  check(`empty ${tag}: headline, assurances, starting prices, story, questions present`,
    (await page.locator("h1").isVisible()) && (await page.locator(".assure-list").isVisible()) && (await page.locator(".starts").isVisible())
    && (await page.getByText("Bought new. Returned within weeks.").isVisible()) && (await page.getByText("What people ask us first.").isVisible()));
  check(`empty ${tag}: hero link points at the floor photos`, (await page.locator("#hero-more").getAttribute("href")) === "#floor");
  if (vp === PHONE) {
    check("empty 375: sticky Text and Email buttons visible", await page.locator(".thumb-bar").isVisible());
    const smsHref = await page.locator(".thumb-bar a[data-sms]").getAttribute("href");
    check("empty 375: Text button opens a started message", /^sms:\+18592404514\?&body=/.test(smsHref), smsHref);
    const sizeHref = await page.locator('a[data-size="Queen"]').getAttribute("href");
    check("empty 375: size button opens a text naming the size", sizeHref.includes(encodeURIComponent("Queen mattress")), sizeHref);
  }
  check(`empty ${tag}: no script errors`, errors.length === 0, errors.join("; "));
  await noClipping(page, `empty ${tag}`);
  await shoot(page, `site-empty-${tag}-first-screen`);
  await shoot(page, `site-empty-${tag}-full`, { fullPage: true });
  await ctx.close();
}

// ---------- 2. one bed, no photo ----------
await reset();
await api({ action: "add", brand: "Saatva", model: "Saatva Classic", size: "Queen", ourPrice: 550, makerPrice: 2229, makerUrl: "https://www.saatva.com/mattresses/saatva-classic" });
for (const [vp, tag] of [[PHONE, "375"], [DESK, "1440"]]) {
  const { ctx, page, errors } = await publicPage(browser, vp);
  check(`1 bed ${tag}: In stock section shows`, await page.locator("#in-stock").isVisible());
  check(`1 bed ${tag}: one row, no photo`, (await page.locator("#stock-list .q-row").count()) === 1 && (await page.locator("#stock-list img").count()) === 0);
  const rowText = await page.locator("#stock-list .q-row").innerText();
  check(`1 bed ${tag}: maker label, checked date, our price`, /Maker.s list price at Saatva/.test(rowText) && /checked Dec 5/.test(rowText) && /\$550/.test(rowText), rowText.replace(/\n/g, " | "));
  check(`1 bed ${tag}: no live dot without a check in the last 24h`, (await page.locator("#stock-list .pulse").count()) === 0);
  const ask = page.locator("#stock-list .q-ask");
  check(`1 bed ${tag}: text button names size and brand`, (await ask.innerText()).trim() === "Text about this Queen Saatva");
  check(`1 bed ${tag}: text button message`, decodeURIComponent(await ask.getAttribute("href")).includes("Queen Saatva Classic ($550) still available"));
  check(`1 bed ${tag}: maker link goes to the maker`, (await page.locator("#stock-list .q-maker").getAttribute("href")) === "https://www.saatva.com/mattresses/saatva-classic");
  check(`1 bed ${tag}: hero link now points at stock`, (await page.locator("#hero-more").getAttribute("href")) === "#in-stock");
  check(`1 bed ${tag}: no script errors`, errors.length === 0, errors.join("; "));
  await noClipping(page, `1 bed ${tag}`);
  await page.locator("#in-stock").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.locator("#in-stock").screenshot({ path: path.join(shots, `site-1-bed-no-photo-${tag}.png`) });
  await ctx.close();
}

// ---------- 3. five beds with photos ----------
await reset();
const added = [];
for (const b of FIVE) { const { photo: p, ...rest } = b; const r = await api({ action: "add", ...rest, photo: await photo(p) }); added.push(r.items[0]); }
await api({ action: "verify", id: added[1].id, ok: true }); // the Nectar row was just confirmed on the maker's page
for (const [vp, tag] of [[PHONE, "375"], [DESK, "1440"]]) {
  const { ctx, page, errors } = await publicPage(browser, vp);
  await page.evaluate(async () => { for (const i of document.querySelectorAll("#stock-list img")) { i.loading = "eager"; await i.decode().catch(() => {}); } });
  check(`5 beds ${tag}: five rows with photos`, (await page.locator("#stock-list .q-row.has-photo").count()) === 5);
  const order = await page.locator("#stock-list .q-name small").allInnerTexts();
  check(`5 beds ${tag}: largest size first`, order.join(",") === "Cal King,King,Queen,Queen,Twin XL", order.join(","));
  check(`5 beds ${tag}: live dot only on the bed checked today`, (await page.locator("#stock-list .pulse").count()) === 1);
  check(`5 beds ${tag}: bed with no maker price shows our price alone`, (await page.locator("#stock-list .q-pair.solo").count()) === 1);
  const broken = await page.evaluate(() => [...document.querySelectorAll("#stock-list img")].filter((i) => !i.complete || i.naturalWidth === 0).length);
  check(`5 beds ${tag}: all photos load`, broken === 0, `${broken} broken`);
  check(`5 beds ${tag}: no script errors`, errors.length === 0, errors.join("; "));
  await noClipping(page, `5 beds ${tag}`);
  await page.locator("#in-stock").screenshot({ path: path.join(shots, `site-5-beds-photos-${tag}.png`) });
  await shoot(page, `site-5-beds-${tag}-full`, { fullPage: true });
  await ctx.close();
}

// ---------- 4. scripts off ----------
for (const [vp, tag] of [[PHONE, "375"], [DESK, "1440"]]) {
  const { ctx, page } = await publicPage(browser, vp, { js: false });
  check(`scripts off ${tag}: stock list stays hidden (nothing made up)`, await page.locator("#in-stock").isHidden());
  check(`scripts off ${tag}: Text button still opens a text`, (await page.locator("a[data-sms]").first().getAttribute("href")) === "sms:+18592404514");
  check(`scripts off ${tag}: size buttons fall back to email`, (await page.locator('a[data-size="King"]').getAttribute("href")).startsWith("mailto:"));
  await noClipping(page, `scripts off ${tag}`);
  await shoot(page, `site-scripts-off-${tag}-full`, { fullPage: true });
  await ctx.close();
}

// ---------- 5. the stock app on a phone ----------
{
  const ctx = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/stock.html", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  check("app: asks for the PIN first", await page.locator("#s-pin").isVisible());
  await shoot(page, "app-375-1-pin");
  await page.fill("#pin", "1111"); await page.click("#pin-form button");
  await page.waitForSelector("#pin-err:not(:empty)");
  check("app: wrong PIN refused", (await page.locator("#pin-err").innerText()).includes("not right"));
  await page.fill("#pin", PIN); await page.click("#pin-form button");
  await page.waitForSelector("#s-home:not([hidden])");
  check("app: home lists the 5 beds", (await page.locator("#beds .bed").count()) === 5);
  await noClipping(page, "app home 375");
  await shoot(page, "app-375-2-home", { fullPage: true });

  // sizes of tap targets and inputs
  const small = await page.evaluate(() => [...document.querySelectorAll("button, a, input")].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44 && !e.classList.contains("visually-hidden")).map((e) => e.textContent.trim() || e.id));
  check("app: every tap target at least 44px tall", small.length === 0, small.join(", "));

  // add a bed: brand, model, size, then price
  const t0 = Date.now();
  await page.click("#go-add");
  await shoot(page, "app-375-3-brand");
  await page.click("#brands >> text=Helix");
  await page.click("#models >> text=Helix Midnight Luxe");
  await shoot(page, "app-375-4-model-size", { fullPage: true });
  await page.click("#sizes >> text=King");
  check("app: brand, model, size reach the price screen", await page.locator("#s-details").isVisible());
  check("app: title names the bed", (await page.locator("#details-h").innerText()) === "King Helix Midnight Luxe");
  const fontSizes = await page.evaluate(() => [...document.querySelectorAll("#s-details input:not([type=file])")].map((i) => parseFloat(getComputedStyle(i).fontSize)));
  check("app: inputs 16px or larger (no iPhone zoom)", fontSizes.every((f) => f >= 16), fontSizes.join(","));
  const touch = await page.evaluate(() => getComputedStyle(document.querySelector(".btn")).touchAction);
  check("app: touch-action manipulation on buttons", touch === "manipulation", touch);
  await page.fill("#our", "700");
  await page.fill("#maker", "2,749");
  await page.fill("#note", "Like new, about two months old");
  await page.setInputFiles("#photo", path.join(root, "img", "quilt.jpg"));
  await page.waitForSelector("#photo-preview:not([hidden])");
  const photoLen = await page.evaluate(() => document.getElementById("photo-preview").src.length);
  const photoType = await page.evaluate(() => document.getElementById("photo-preview").src.slice(0, 15));
  check("app: photo shrunk on the phone to WebP or JPEG", /image\/(webp|jpeg)/.test(photoType) && photoLen < 620000, `${photoType} ${Math.round(photoLen / 1024)} KB as text`);
  const overlaps = await page.evaluate(() => [...document.querySelectorAll("#s-details .lbl")].filter((l) => {
    const n = l.nextElementSibling; return n && l.getBoundingClientRect().bottom > n.getBoundingClientRect().top + 1; }).map((l) => l.textContent));
  check("app: no label hidden under its box", overlaps.length === 0, overlaps.join(", "));
  const wraps = await page.evaluate(() => [...document.querySelectorAll("#s-home .btn, #s-details .btn")].filter((b) => b.offsetParent && b.getBoundingClientRect().height > 80).map((b) => b.textContent.trim()));
  check("app: no button wraps onto two lines", wraps.length === 0, wraps.join(", "));
  await shoot(page, "app-375-5-details", { fullPage: true });
  await page.click("#save");
  await page.waitForSelector("#s-done:not([hidden])");
  check("app: whole add flow under 30 seconds of machine time", Date.now() - t0 < 30000, `${Date.now() - t0} ms`);
  await shoot(page, "app-375-6-done");
  let pub = await (await fetch(`${BASE}/api/stock`)).json();
  check("app: new bed is on the website", pub.items.some((i) => i.model === "Helix Midnight Luxe" && i.size === "King" && i.ourPrice === 700 && i.makerPrice === 2749 && i.photo));

  // sold, then undo
  await page.click("#s-done >> text=Back to the list");
  const card = page.locator("#beds .bed", { hasText: "Helix Midnight Luxe" }).filter({ hasText: "King" }).first();
  await card.locator("text=Sold — take off site").click();
  await page.waitForSelector("#toast:not([hidden])");
  pub = await (await fetch(`${BASE}/api/stock`)).json();
  check("app: Sold takes it off the website", !pub.items.some((i) => i.model === "Helix Midnight Luxe" && i.size === "King"));
  check("app: Undo offered", await page.locator("#toast-undo").isVisible());
  await shoot(page, "app-375-7-sold-undo", { fullPage: true });
  await page.click("#toast-undo");
  await page.waitForFunction(() => document.querySelectorAll("#beds .bed").length === 6);
  pub = await (await fetch(`${BASE}/api/stock`)).json();
  check("app: Undo puts it back", pub.items.some((i) => i.model === "Helix Midnight Luxe" && i.size === "King"));

  // edit price
  await page.locator("#beds .bed", { hasText: "Nectar Premier Hybrid" }).locator("text=Edit price").click();
  await page.fill("#edit-our", "375");
  await shoot(page, "app-375-8-edit-price");
  await page.click("#edit-form button[type=submit]");
  await page.waitForSelector("#s-home:not([hidden])");
  pub = await (await fetch(`${BASE}/api/stock`)).json();
  check("app: Edit price saves", pub.items.some((i) => i.model === "Nectar Premier Hybrid" && i.ourPrice === 375));

  // settings: sanitized wording off, then on
  await page.click("#go-settings");
  await page.click("#clean");
  await page.waitForSelector("#toast:not([hidden])");
  await shoot(page, "app-375-9-settings");
  const { ctx: c2, page: p2 } = await publicPage(browser, PHONE);
  const sterifab = await p2.getByText("Sterifab").count();
  const visibleSterifab = await p2.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.offsetParent && [...e.childNodes].some((n) => n.nodeType === 3 && /Sterifab/.test(n.textContent))).length);
  check("site: Sterifab wording hidden when the switch is off", visibleSterifab === 0, `${sterifab} in page, ${visibleSterifab} visible`);
  check("site: plain inspected wording shown instead", await p2.getByText("Inspected first").isVisible());
  await c2.close();
  await page.click("#clean");
  await page.waitForTimeout(400);
  const { ctx: c3, page: p3 } = await publicPage(browser, PHONE);
  check("site: Sterifab wording back when switched on", await p3.getByText("Inspected and sanitized").isVisible());
  await c3.close();
  check("app: no script errors", errors.length === 0, errors.join("; "));
  await ctx.close();
}

// ---------- 6. stock app on a desktop, for Hunter ----------
{
  const ctx = await browser.newContext({ viewport: DESK });
  const page = await ctx.newPage();
  await page.goto(BASE + "/stock.html");
  await page.fill("#pin", PIN); await page.click("#pin-form button");
  await page.waitForSelector("#s-home:not([hidden])");
  await noClipping(page, "app home 1440");
  await shoot(page, "app-1440-home");
  await ctx.close();
}

// ---------- 7. practice mode (no API: file opened straight from disk) ----------
{
  const ctx = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(path.join(root, "stock.html")).href);
  await page.fill("#pin", "0000"); await page.click("#pin-form button");
  await page.waitForSelector("#s-home:not([hidden])");
  check("practice: banner says changes stay on this phone", await page.locator("#practice").isVisible());
  await page.click("#go-add");
  await page.click("#brands >> text=Saatva");
  await page.click("#models >> text=Saatva Classic");
  await page.click("#sizes >> text=Queen");
  check("practice: Queen maker price pre-filled from the catalog", (await page.inputValue("#maker")) === "2229");
  await page.fill("#our", "550");
  await page.click("#save");
  await page.waitForSelector("#s-done:not([hidden])");
  await page.click("#s-done >> text=Back to the list");
  await shoot(page, "app-375-practice-mode");
  await page.goto(pathToFileURL(path.join(root, "index.html")).href);
  await settle(page);
  check("practice: site preview shows the practice bed", (await page.locator("#stock-list .q-row").count()) === 1);
  await ctx.close();
}

await browser.close();
server.kill();
await fs.rm(dataFile, { force: true });

const summary = `${results.length - failed} of ${results.length} checks passed\n` + results.join("\n");
await fs.writeFile(path.join(out, "results.txt"), summary + "\n");
console.log(summary);
process.exit(failed ? 1 : 0);
