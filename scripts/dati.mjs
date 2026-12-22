// Unisce i dati di Kitsudock con dati/extra.json.
// Uso: node scripts/dati.mjs <uscita> [--offline] [--prima <file precedente>]
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SOURCE = "https://ertezy.github.io/Kitsudock-data/hub.json";
const BUNDLED = "src-tauri/resources/hub.json";
const json = (f) => JSON.parse(readFileSync(f, "utf8"));

export function unisci(hub, extra) {
  const games = hub.games.map((g) => ({ ...g }));
  for (const g of extra.games) {
    const old = games.find((x) => x.id === g.id);
    if (old) Object.assign(old, g);
    else if (g.title) games.push({ ...g });
  }
  const noti = new Set(hub.codes.map((c) => `${c.gameId}:${c.code}`));
  // "app" annuncia le versioni di Kitsudock originale: qui sostituirebbe questa app.
  const { app: _app, ...resto } = hub;
  return { ...resto, games, codes: [...hub.codes, ...extra.codes.filter((c) => !noti.has(`${c.gameId}:${c.code}`))], news: extra.news };
}

async function scarica(url) {
  const r = await fetch(url, { headers: { "User-Agent": "LauncherGacha/1.0" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
}

async function main() {
  const [uscita, ...arg] = process.argv.slice(2);
  const offline = arg.includes("--offline");
  let prima = null;
  try { prima = json(arg[arg.indexOf("--prima") + 1]); } catch { /* prima esecuzione */ }

  let hub = json(BUNDLED);
  if (!offline) {
    try {
      const h = await (await scarica(SOURCE)).json();
      if (h.version === 2 && Array.isArray(h.games) && h.games.length && Array.isArray(h.codes)) hub = h;
    } catch (e) { console.warn("dati Kitsudock non raggiungibili:", e.message); if (prima) hub = prima; }
  }
  const out = unisci(hub, json("dati/extra.json"));
  writeFileSync(uscita, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`${uscita}: ${out.games.length} giochi, ${out.codes.length} codici, ${out.news.length} novità`);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
