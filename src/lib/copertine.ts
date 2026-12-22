// Copertine online: immagini del negozio Steam e del sito ufficiale del gioco.
import { useEffect, useRef } from "react";
import { api } from "./api";
import { giocoPerNome, nudo, salvaGioco, useMio, type MioGioco } from "./mio";
import type { GameView, HubData, HubGame } from "../types";

interface Candidata { url: string; minimo: number }
const STEAM = "https://store.steampowered.com";
/** Sotto questo peso un'immagine è quasi sempre una miniatura. */
const GRANDE = 90_000;
const RIPROVA = 7 * 86400;

/** L'app Steam con questo nome; vale anche "NTE: Neverness to Everness". */
export function appSteam(testo: string, nomi: string[]): number | null {
  const voci = (JSON.parse(testo) as { items?: { id?: unknown; name?: unknown }[] }).items ?? [];
  const cerca = new Set(nomi.map(nudo).filter((n) => n.length > 2));
  for (const v of voci) {
    if (typeof v.id !== "number" || typeof v.name !== "string") continue;
    const dopo = v.name.slice(v.name.indexOf(":") + 1);
    if (cerca.has(nudo(v.name)) || cerca.has(nudo(dopo))) return v.id;
  }
  return null;
}

/** L'immagine che un sito indica per le anteprime (`og:image`). */
export function immagineSito(html: string, pagina: string): string | null {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/(?:property|name)=["'](?:og:image|twitter:image)["']/i.test(m[0])) continue;
    const c = /content=["']([^"']+)["']/i.exec(m[0])?.[1];
    if (!c) continue;
    try {
      const u = new URL(c.replace(/&amp;/g, "&"), pagina);
      if (u.protocol === "https:") return u.href;
    } catch {
      /* indirizzo scritto male */
    }
  }
  return null;
}

async function candidate(titolo: string, mio: MioGioco | undefined, h: HubGame | undefined): Promise<Candidata[]> {
  const out: Candidata[] = [];
  let id = h?.match?.steamAppIds?.[0] ?? null;
  if (id === null) {
    const nome = h?.title ?? titolo;
    id = await api
      .leggiPagina(`${STEAM}/api/storesearch/?l=italian&cc=IT&term=${encodeURIComponent(nome)}`)
      .then((t) => appSteam(t, [nome, titolo]))
      .catch(() => null);
  }
  if (id !== null) out.push({ url: `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_hero.jpg`, minimo: GRANDE });
  const sito = mio?.sito || h?.siteUrl || "";
  if (sito && !sito.startsWith(STEAM)) {
    const og = await api.leggiPagina(sito).then((t) => immagineSito(t, sito)).catch(() => null);
    if (og) out.push({ url: og, minimo: GRANDE });
  }
  if (id !== null) {
    const app = id;
    const dati = await api
      .leggiPagina(`${STEAM}/api/appdetails?l=italian&appids=${app}`)
      .then((t) => (JSON.parse(t) as Record<string, { data?: { screenshots?: { path_full?: unknown }[]; background_raw?: unknown } }>)[app]?.data)
      .catch(() => undefined);
    for (const u of [...(dati?.screenshots ?? []).slice(0, 5).map((s) => s.path_full), dati?.background_raw])
      if (typeof u === "string" && u.startsWith("https://")) out.push({ url: u, minimo: GRANDE });
  }
  return out;
}

/** Mette la prima copertina adatta, o quella dopo la attuale. Falso: non trovata. */
export async function mettiCopertina(g: Pick<GameView, "id" | "title">, mio: MioGioco | undefined, h: HubGame | undefined): Promise<boolean> {
  const tutte = await candidate(g.title, mio, h);
  const qui = tutte.findIndex((c) => c.url === mio?.copertina?.url);
  const giro = [...tutte.slice(qui + 1), ...tutte.slice(0, Math.max(qui, 0))];
  const il = Math.floor(Date.now() / 1000);
  for (const c of giro) {
    try {
      const background = await api.scaricaCopertina(c.url, c.minimo);
      await api.updateGame({ gameId: g.id, background });
      salvaGioco(g.id, { copertina: { url: c.url, il } });
      return true;
    } catch {
      /* si prova la prossima */
    }
  }
  salvaGioco(g.id, { copertina: { url: mio?.copertina?.url ?? null, il } });
  return false;
}

/**
 * Cerca da solo la copertina dei giochi che non ne hanno. Non tocca quelli con
 * un'immagine propria, né quelli a cui la danno già Steam, Epic o HoYoPlay.
 */
export function useCopertine(games: GameView[], hub: HubData | null, ricarica: () => void) {
  const { giochi } = useMio();
  const ora = useRef({ giochi, ricarica });
  ora.current = { giochi, ricarica };
  const lavora = useRef(false);
  useEffect(() => {
    if (!hub || lavora.current) return;
    const adesso = Date.now() / 1000;
    const senza = games.filter((g) => {
      const h = hub.games.find((x) => x.id === g.contentId) ?? giocoPerNome(hub, g.title);
      return g.artSource === "fill" && !g.videoMissing && g.sourceKind !== "steam" && g.sourceKind !== "epic" && !h?.background && adesso - (ora.current.giochi[g.id]?.copertina?.il ?? 0) > RIPROVA;
    });
    if (senza.length === 0) return;
    lavora.current = true;
    void (async () => {
      let fatte = 0;
      try {
        if (!(await api.getStoreArt())) return;
        for (const g of senza) {
          const h = hub.games.find((x) => x.id === g.contentId) ?? giocoPerNome(hub, g.title);
          if (await mettiCopertina(g, ora.current.giochi[g.id], h)) fatte++;
        }
      } catch {
        /* si riprova al prossimo avvio */
      } finally {
        lavora.current = false;
        if (fatte > 0) ora.current.ricarica();
      }
    })();
  }, [games, hub]);
}
