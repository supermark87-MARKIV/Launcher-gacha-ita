import extra from "../../dati/extra.json";
import type { Code, HubData, HubGame, News } from "../types";

const nostri = extra as unknown as { games: (Partial<HubGame> & { id: string })[]; codes: Code[]; news: News[] };

/**
 * Aggiunge ai dati di Kitsudock i giochi, i codici e le novità di
 * `dati/extra.json`, inclusi nel programma. Ripeterlo non cambia nulla. `app`
 * annuncia le versioni di Kitsudock originale, che sostituirebbe questo launcher.
 */
export function unisci(hub: HubData): HubData {
  const games: HubGame[] = hub.games.map((g) => ({ ...g, ...nostri.games.find((n) => n.id === g.id) }));
  for (const g of nostri.games) if (g.title && !games.some((x) => x.id === g.id)) games.push(g as HubGame);
  const noti = new Set(hub.codes.map((c) => `${c.gameId}:${c.code}`));
  const { app: _app, ...resto } = hub;
  return { ...resto, games, codes: [...hub.codes, ...nostri.codes.filter((c) => !noti.has(`${c.gameId}:${c.code}`))], news: nostri.news };
}
