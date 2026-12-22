// Codici dal feed pubblico di Gachafeed, letto al massimo una volta ogni 6 ore.
// Il feed tiene solo gli ultimi 50 codici di tutti i giochi: quelli già visti
// restano in memoria finché scadono, o per 45 giorni se la scadenza manca.
import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import { nudo } from "./mio";
import type { Code, HubGame } from "../types";

const FEED = "https://gachafeed.moe/codes.xml";
const CHIAVE = "launcher-gacha-feed";
const OGNI = 6 * 3600;
const SENZA_SCADENZA = 45 * 86400;

export interface VoceFeed { gioco: string; code: string; rewards: string; scade: number | null; il: number }
interface Stato { letto: number; voci: VoceFeed[] }

/** Una voce: "Nome gioco code: ABC123", categoria = gioco, descrizione = premi e "Expires 2026-12-31". */
export function leggiFeed(xml: string): VoceFeed[] {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.querySelector("parsererror")) throw new Error("feed non leggibile");
  const voci: VoceFeed[] = [];
  for (const item of doc.querySelectorAll("item")) {
    const t = (tag: string) => item.querySelector(tag)?.textContent?.trim() ?? "";
    const m = /^(.*?)\s+code:\s*(\S{3,40})$/i.exec(t("title"));
    const il = Math.floor(Date.parse(t("pubDate")) / 1000);
    if (!m || !Number.isFinite(il)) continue;
    const testo = t("description").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    const fine = /Expires\s+(\d{4}-\d{2}-\d{2})/i.exec(testo);
    voci.push({
      gioco: t("category") || m[1],
      code: m[2],
      rewards: testo.replace(/[\s·]*Expires\s+\d{4}-\d{2}-\d{2}.*$/i, "").slice(0, 200),
      // Il feed dà solo il giorno: si tiene fino alla sua fine.
      scade: fine ? Math.floor(Date.parse(`${fine[1]}T23:59:59Z`) / 1000) : null,
      il,
    });
  }
  return voci;
}

const viva = (v: VoceFeed, ora: number) => (v.scade === null ? ora - v.il < SENZA_SCADENZA : v.scade > ora);
const chiave = (v: VoceFeed) => `${nudo(v.gioco)}:${v.code}`;
/** Le voci nuove sostituiscono le stesse già viste; quelle finite escono. */
export function fondi(prima: VoceFeed[], dopo: VoceFeed[], ora: number): VoceFeed[] {
  const m = new Map([...prima, ...dopo].map((v) => [chiave(v), v]));
  return [...m.values()].filter((v) => viva(v, ora));
}

function carica(): Stato {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE) ?? "") as Partial<Stato>;
    return { letto: Number(v.letto) || 0, voci: Array.isArray(v.voci) ? v.voci : [] };
  } catch {
    return { letto: 0, voci: [] };
  }
}
let stato = carica();
let tentato = 0;
const ascolta = new Set<() => void>();

async function aggiorna() {
  const ora = Math.floor(Date.now() / 1000);
  if (ora - Math.max(stato.letto, tentato) < OGNI) return;
  tentato = ora;
  try {
    stato = { letto: ora, voci: fondi(stato.voci, leggiFeed(await api.leggiPagina(FEED)), ora) };
    localStorage.setItem(CHIAVE, JSON.stringify(stato));
  } catch {
    return; // Restano i codici già letti.
  }
  for (const f of ascolta) f();
}

export const useFeed = (): VoceFeed[] =>
  useSyncExternalStore(
    (f: () => void) => {
      ascolta.add(f);
      return () => ascolta.delete(f);
    },
    () => stato,
  ).voci;

/** Legge il feed all'avvio e controlla ogni mezz'ora se è ora di rileggerlo. */
export function useAggiornaFeed() {
  useEffect(() => {
    void aggiorna();
    const id = window.setInterval(() => void aggiorna(), 30 * 60_000);
    return () => window.clearInterval(id);
  }, []);
}

/** Codici del feed per un gioco, riconosciuto dal nome: vale anche per quelli aggiunti a mano. */
export function codiciFeed(voci: VoceFeed[], titolo: string | null, h: HubGame | undefined, gameId: string, ora: number): Code[] {
  const nomi = new Set([titolo ?? "", h?.title ?? "", ...(h?.match?.folderNames ?? [])].filter(Boolean).map(nudo));
  return voci
    .filter((v) => nomi.has(nudo(v.gioco)) && viva(v, ora))
    .map((v) => ({ gameId, code: v.code, rewards: v.rewards, expiresAt: v.scade, ...(v.scade === null ? {} : { expiresDayOnly: true }), region: "all", source: FEED }));
}
