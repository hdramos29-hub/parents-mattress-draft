// /api/stock: the live list of mattresses on the website.
//
// GET  /api/stock              public list: { items, settings, updatedAt, storage }
// GET  /api/stock?all=1        (family PIN) also returns beds marked sold in the last 30 days
// GET  /api/stock?photo=ID     one photo
// POST /api/stock              (family PIN in the x-family-pin header) { action, ... }
//      actions: check-pin, add, sold, unsold, price, edit, remove, settings, verify
//
// Storage, picked automatically:
//   1. Upstash Redis / Vercel KV REST: KV_REST_API_URL + KV_REST_API_TOKEN
//      (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
//   2. Local JSON file, only when NOT running on Vercel (preview and testing):
//      STOCK_DATA_FILE, or .data/stock.json next to this folder.
//   On Vercel with no KV set up, the public list is simply empty and saving is refused.
//
// Family PIN: STOCK_PIN (4 to 12 digits). Locally it defaults to 1234 when not set.

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const SIZES = ["Twin", "Twin XL", "Full", "Queen", "King", "Cal King"];
const KEY = "lmfl:stock";
const SOLD_KEEP_DAYS = 30;
const MAX_PHOTO_BYTES = 900 * 1024; // after compression on the phone; usually 150 to 350 KB

// ---------- storage ----------
function kvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

function kvStore({ url, token }) {
  async function cmd(args) {
    const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
    if (!r.ok) throw new Error(`KV ${args[0]} failed: ${r.status}`);
    return (await r.json()).result;
  }
  return {
    kind: "kv",
    async get(k) { const v = await cmd(["GET", k]); return v == null ? null : JSON.parse(v); },
    async set(k, v) { await cmd(["SET", k, JSON.stringify(v)]); },
    async del(k) { await cmd(["DEL", k]); }
  };
}

function fileStore(file) {
  let chain = Promise.resolve();
  async function readAll() { try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return {}; } }
  async function writeAll(obj) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(obj));
    await fs.rename(tmp, file);
  }
  const serial = (fn) => (chain = chain.then(fn, fn));
  return {
    kind: "file",
    async get(k) { const all = await readAll(); return k in all ? all[k] : null; },
    set(k, v) { return serial(async () => { const all = await readAll(); all[k] = v; await writeAll(all); }); },
    del(k) { return serial(async () => { const all = await readAll(); delete all[k]; await writeAll(all); }); }
  };
}

function getStore() {
  const kv = kvConfig();
  if (kv) return kvStore(kv);
  if (process.env.VERCEL) return null; // never pretend a read-only server disk is storage
  const here = path.dirname(fileURLToPath(import.meta.url));
  return fileStore(process.env.STOCK_DATA_FILE || path.join(here, "..", ".data", "stock.json"));
}

// ---------- helpers ----------
function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return null; } }
    if (Buffer.isBuffer(req.body)) { try { return JSON.parse(req.body.toString("utf8")); } catch { return null; } }
    return req.body;
  }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 4_000_000) return null; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return null; }
}

function pinOk(given) {
  const want = process.env.STOCK_PIN || (process.env.VERCEL ? "" : "1234");
  if (!want || typeof given !== "string") return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(want).digest();
  return crypto.timingSafeEqual(a, b);
}

const money = (v) => {
  if (v === "" || v == null) return null;
  const n = Math.round(Number(String(v).replace(/[$,\s]/g, "")));
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : NaN;
};
const text = (v, max) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
const today = () => new Date().toISOString().slice(0, 10);
const httpsUrl = (v) => { try { const u = new URL(String(v)); return u.protocol === "https:" ? u.href : ""; } catch { return ""; } };

function publicItem(it) {
  const { photoKey, ...rest } = it;
  return { ...rest, photo: photoKey ? `/api/stock?photo=${encodeURIComponent(it.id)}&v=${encodeURIComponent(it.photoV || "1")}` : null };
}

async function load(store) {
  const data = (await store.get(KEY)) || {};
  data.items = Array.isArray(data.items) ? data.items : [];
  data.settings = { sanitized: true, ...(data.settings || {}) };
  // forget beds sold more than 30 days ago
  const cutoff = Date.now() - SOLD_KEEP_DAYS * 864e5;
  const gone = data.items.filter((i) => i.status === "sold" && Date.parse(i.soldAt || 0) < cutoff);
  for (const g of gone) if (g.photoKey) await store.del(g.photoKey);
  data.items = data.items.filter((i) => !gone.includes(i));
  return data;
}

async function savePhoto(store, id, dataUrl) {
  const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) throw Object.assign(new Error("That photo did not come through. Try taking it again."), { status: 400 });
  if (Buffer.from(m[2], "base64").length > MAX_PHOTO_BYTES) throw Object.assign(new Error("That photo is too large."), { status: 413 });
  await store.set(`lmfl:photo:${id}`, { type: m[1], b64: m[2] });
  return `lmfl:photo:${id}`;
}

// ---------- wrong-PIN slowdown: 8 tries per 15 minutes per address ----------
async function tooManyTries(store, req) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "x").split(",")[0].trim();
  const k = `lmfl:pinfail:${crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16)}`;
  const rec = (await store.get(k)) || { n: 0, t: Date.now() };
  if (Date.now() - rec.t > 15 * 60e3) { rec.n = 0; rec.t = Date.now(); }
  return { blocked: rec.n >= 8, async fail() { rec.n += 1; await store.set(k, rec); } };
}

// ---------- handler ----------
export default async function handler(req, res) {
  const store = getStore();
  const url = new URL(req.url, "http://local");

  if (req.method === "GET") {
    if (!store) return send(res, 200, { items: [], settings: { sanitized: true }, updatedAt: null, storage: "none" }, { "Cache-Control": "no-store" });
    const photoId = url.searchParams.get("photo");
    if (photoId) {
      const p = await store.get(`lmfl:photo:${photoId}`);
      if (!p) return send(res, 404, { error: "not-found" });
      res.statusCode = 200;
      res.setHeader("Content-Type", p.type);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.end(Buffer.from(p.b64, "base64"));
    }
    const data = await load(store);
    const wantAll = url.searchParams.get("all") === "1";
    if (wantAll && !pinOk(req.headers["x-family-pin"])) return send(res, 401, { error: "pin" });
    const items = (wantAll ? data.items : data.items.filter((i) => i.status === "active")).map(publicItem);
    return send(res, 200, { items, settings: data.settings, updatedAt: data.updatedAt || null, storage: store.kind },
      { "Cache-Control": wantAll ? "no-store" : "public, max-age=0, s-maxage=10, stale-while-revalidate=30" });
  }

  if (req.method !== "POST") return send(res, 405, { error: "method" }, { Allow: "GET, POST" });
  if (!store) return send(res, 503, { error: "storage", message: "Saving is not set up yet. Hunter needs to connect the storage (see the README)." });

  const guard = await tooManyTries(store, req);
  if (guard.blocked) return send(res, 429, { error: "slow", message: "Too many wrong PINs. Wait 15 minutes and try again." });
  if (!pinOk(req.headers["x-family-pin"])) {
    await guard.fail();
    await new Promise((r) => setTimeout(r, 400));
    return send(res, 401, { error: "pin", message: "That PIN is not right." });
  }

  const body = await readBody(req);
  if (!body || typeof body !== "object") return send(res, 400, { error: "body" });
  const data = await load(store);
  const find = (id) => data.items.find((i) => i.id === id);
  const now = new Date().toISOString();

  try {
    switch (body.action) {
      case "check-pin": return send(res, 200, { ok: true, storage: store.kind });

      case "add": {
        const size = SIZES.includes(body.size) ? body.size : null;
        const brand = text(body.brand, 40), model = text(body.model, 80);
        const ourPrice = money(body.ourPrice), makerPrice = money(body.makerPrice);
        if (!size || !brand || !model) return send(res, 400, { error: "fields", message: "Pick the brand, model and size." });
        if (!ourPrice) return send(res, 400, { error: "price", message: "Type your price." });
        if (Number.isNaN(makerPrice)) return send(res, 400, { error: "maker", message: "The maker's price does not look right." });
        const id = crypto.randomUUID().slice(0, 12);
        const item = {
          id, status: "active", size, brand, model,
          ourPrice, makerPrice: makerPrice || null, makerUrl: httpsUrl(body.makerUrl) || null,
          makerCheckedAt: makerPrice ? today() : null, makerVerifiedAt: null,
          note: text(body.note, 140), createdAt: now, soldAt: null
        };
        if (body.photo) { item.photoKey = await savePhoto(store, id, body.photo); item.photoV = Date.now().toString(36); }
        data.items.unshift(item);
        break;
      }

      case "sold": case "unsold": {
        const it = find(body.id); if (!it) return send(res, 404, { error: "not-found" });
        it.status = body.action === "sold" ? "sold" : "active";
        it.soldAt = body.action === "sold" ? now : null;
        break;
      }

      case "price": case "edit": {
        const it = find(body.id); if (!it) return send(res, 404, { error: "not-found" });
        if ("ourPrice" in body) { const v = money(body.ourPrice); if (!v) return send(res, 400, { error: "price", message: "Type your price." }); it.ourPrice = v; }
        if ("makerPrice" in body) {
          const v = money(body.makerPrice);
          if (Number.isNaN(v)) return send(res, 400, { error: "maker", message: "The maker's price does not look right." });
          if (v !== it.makerPrice) { it.makerPrice = v; it.makerCheckedAt = v ? today() : null; it.makerVerifiedAt = null; }
        }
        if ("note" in body) it.note = text(body.note, 140);
        if ("makerUrl" in body) it.makerUrl = httpsUrl(body.makerUrl) || null;
        if (body.photo) { it.photoKey = await savePhoto(store, it.id, body.photo); it.photoV = Date.now().toString(36); }
        if (body.removePhoto && it.photoKey) { await store.del(it.photoKey); delete it.photoKey; delete it.photoV; }
        break;
      }

      case "remove": {
        const it = find(body.id); if (!it) return send(res, 404, { error: "not-found" });
        if (it.photoKey) await store.del(it.photoKey);
        data.items = data.items.filter((i) => i !== it);
        break;
      }

      case "settings": {
        if (typeof body.sanitized === "boolean") data.settings.sanitized = body.sanitized;
        break;
      }

      // written by scripts/check-maker-prices.mjs
      case "verify": {
        const it = find(body.id); if (!it) return send(res, 404, { error: "not-found" });
        if (body.ok) { it.makerVerifiedAt = now; it.makerCheckedAt = today(); it.makerCheckNote = null; }
        else { it.makerVerifiedAt = null; it.makerCheckNote = text(body.reason, 120) || "Could not check"; }
        break;
      }

      default: return send(res, 400, { error: "action" });
    }
  } catch (e) {
    return send(res, e.status || 500, { error: "save", message: e.status ? e.message : "Could not save. Try again." });
  }

  data.updatedAt = now;
  await store.set(KEY, data);
  return send(res, 200, { ok: true, items: data.items.map(publicItem), settings: data.settings, updatedAt: now });
}
