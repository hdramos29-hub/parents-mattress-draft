// Local preview: serves this folder and runs /api/stock with the local JSON file.
// Never talks to a live KV: the KV variables are cleared before the API loads.
//   node scripts/dev-server.mjs            -> http://localhost:4173
//   PORT=5000 STOCK_PIN=2468 STOCK_DATA_FILE=/tmp/stock.json node scripts/dev-server.mjs
import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

for (const k of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "VERCEL"]) delete process.env[k];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { default: stock } = await import(path.join(root, "api", "stock.mjs"));
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain", ".json": "application/json" };

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://local");
    if (u.pathname === "/api/stock") return await stock(req, res);
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(root, path.normalize(p));
    if (!file.startsWith(root) || /[\\/]\.(data|git)/.test(file) || /[\\/](api|scripts|tests)[\\/]/.test(file.slice(root.length))) { res.statusCode = 404; return res.end("Not found"); }
    const buf = await fs.readFile(file);
    res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
    res.end(buf);
  } catch (e) {
    res.statusCode = e.code === "ENOENT" ? 404 : 500;
    res.end(res.statusCode === 404 ? "Not found" : String(e));
  }
});
const port = Number(process.env.PORT || 4173);
server.listen(port, () => console.log(`Preview: http://localhost:${port}  (stock app: /stock.html, PIN ${process.env.STOCK_PIN || "1234"})`));
