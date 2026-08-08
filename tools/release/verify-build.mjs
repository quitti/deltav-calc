import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.join(root, "dist");
const maxStaticFileBytes = 25 * 1024 * 1024;
const maxStaticFiles = 20_000;
const codeBudgets = {
  ".js": 100 * 1024,
  ".css": 100 * 1024,
  ".html": 20 * 1024,
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function filesUnder(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  }));
  return nested.flat();
}

const config = JSON.parse(await readFile(path.join(root, "wrangler.jsonc"), "utf8"));
assert(config.assets?.directory === "./dist", "Wrangler must serve ./dist");
assert(config.assets?.not_found_handling === "single-page-application", "Wrangler SPA fallback is missing");
assert(config.assets?.run_worker_first === false, "Static assets must remain asset-first");

const files = await filesUnder(dist);
assert(files.length <= maxStaticFiles, "Static file count exceeds the free-plan limit");
for (const file of files) {
  const details = await stat(file);
  const relative = path.relative(dist, file).replaceAll("\\", "/");
  assert(details.size <= maxStaticFileBytes, `${relative} exceeds 25 MiB`);
  const extension = path.extname(file);
  const budget = codeBudgets[extension];
  if (budget !== undefined && relative !== "theme-bootstrap.js") {
    assert(details.size <= budget, `${relative} exceeds its ${budget}-byte release budget`);
  }
  if (relative.startsWith("assets/")) {
    assert(/-[A-Za-z0-9_-]{8,}\.(?:js|css)$/.test(relative), `${relative} is not content-addressed`);
  }
}

const manifest = JSON.parse(await readFile(path.join(dist, "ephemeris/manifest.json"), "utf8"));
const ephemerisFilename = path.basename(manifest.asset.url);
assert(ephemerisFilename === `de442-browser-v1.${manifest.asset.sha256}.bin`, "Ephemeris filename/hash mismatch");
const ephemeris = await readFile(path.join(dist, "ephemeris", ephemerisFilename));
assert(ephemeris.length === manifest.asset.bytes, "Built ephemeris byte length mismatch");
assert(createHash("sha256").update(ephemeris).digest("hex") === manifest.asset.sha256, "Built ephemeris hash mismatch");

const headers = await readFile(path.join(dist, "_headers"), "utf8");
for (const required of [
  "/assets/*",
  "/ephemeris/*.bin",
  "/ephemeris/manifest.json",
  "/index.html",
  "max-age=31536000, immutable",
  "max-age=300, must-revalidate",
  "max-age=0, must-revalidate",
  "Content-Security-Policy:",
  "X-Content-Type-Options: nosniff",
]) assert(headers.includes(required), `Built _headers is missing ${required}`);

console.log(JSON.stringify({
  files: files.length,
  largestBytes: Math.max(...await Promise.all(files.map(async (file) => (await stat(file)).size))),
  ephemerisSha256: manifest.asset.sha256,
  spaFallback: "single-page-application",
  cacheRules: "pass",
  securityHeaders: "pass",
}, null, 2));
