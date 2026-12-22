// Dati scritti da chi usa il launcher: sito, traduzione, codici propri, giochi
// da scaricare. Restano su questo PC (localStorage della finestra).
import { useSyncExternalStore } from "react";
import type { Code, HubData, HubGame } from "../types";

export interface MioGioco {
  sito?: string;
  /** Sito della traduzione; vuoto: quello dei dati (`tradUrl`). */
  trad?: string;
  /** Versione della traduzione installata, come la scrive `versionePatch`. */
  tradVer?: string;
  /** Cartella del gioco in cui va la traduzione. */
  cartella?: string;
  /** Installata da qui: si può ripristinare. */
  installata?: boolean;
  /** Ultima versione letta sul sito, da dove e quando (unix). */
  vista?: { url: string; ver: string | null; il: number; tag?: string; zip?: string };
  /** Copertina presa online: indirizzo usato e quando si è cercato (unix). */
  copertina?: { url: string | null; il: number };
  codici?: { code: string; rewards: string }[];
}
export interface DaScaricare { id: string; nome: string; sito: string; trad: string }
interface Mio { giochi: Record<string, MioGioco>; lista: DaScaricare[]; riscattati: string[] }

const CHIAVE = "launcher-gacha";
const VUOTO: Mio = { giochi: {}, lista: [], riscattati: [] };

function leggi(): Mio {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE) ?? "{}") as Partial<Mio>;
    return {
      giochi: v.giochi && typeof v.giochi === "object" ? v.giochi : {},
      lista: Array.isArray(v.lista) ? v.lista : [],
      riscattati: Array.isArray(v.riscattati) ? v.riscattati : [],
    };
  } catch {
    return VUOTO;
  }
}

let stato: Mio = leggi();
const ascolta = new Set<() => void>();
function scrivi(next: Mio) {
  stato = next;
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(next));
  } catch {
    /* disco pieno: resta valido fino alla chiusura */
  }
  for (const f of ascolta) f();
}

export const useMio = (): Mio =>
  useSyncExternalStore(
    (f: () => void) => {
      ascolta.add(f);
      return () => ascolta.delete(f);
    },
    () => stato,
  );

export const salvaGioco = (id: string, dati: MioGioco) =>
  scrivi({ ...stato, giochi: { ...stato.giochi, [id]: { ...stato.giochi[id], ...dati } } });
export function togliGioco(id: string) {
  const giochi = { ...stato.giochi };
  delete giochi[id];
  scrivi({ ...stato, giochi });
}
export const aggiungiLista = (g: DaScaricare) => scrivi({ ...stato, lista: [...stato.lista, g] });
export const togliLista = (id: string) => scrivi({ ...stato, lista: stato.lista.filter((g) => g.id !== id) });
export function segnaRiscattato(chiave: string) {
  const r = stato.riscattati;
  scrivi({ ...stato, riscattati: r.includes(chiave) ? r.filter((k) => k !== chiave) : [...r, chiave] });
}

export const chiaveCodice = (c: Pick<Code, "gameId" | "code">) => `${c.gameId}:${c.code}`;

export const nudo = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Il gioco dei dati con lo stesso nome, o con lo stesso nome abbreviato. */
export function giocoPerNome(hub: Pick<HubData, "games"> | null, nome: string): HubGame | undefined {
  const n = nudo(nome);
  return hub?.games.find((g) => nudo(g.title) === n || g.match?.folderNames?.some((f) => nudo(f) === n));
}

export const linkValido = (u: string) => /^https:\/\/[^\s/]+\.[^\s]+$/i.test(u);
const nums = (v: string) => (v.match(/\d+/g) ?? []).map(Number);
function confronta(a: string, b: string): number {
  const x = nums(a);
  const y = nums(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
/**
 * La versione più alta scritta in una pagina: quella della patch ("v0.0.12") e,
 * se c'è, quella del gioco a quattro numeri ("1.0.1.16"). Senza "v", vale il
 * numero a tre cifre. `null`: la pagina non ne scrive.
 */
export function versioneInPagina(html: string): string | null {
  const testo = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
  const max = (re: RegExp) => [...testo.matchAll(re)].map((m) => m[0]).sort(confronta).pop();
  const gioco = max(/(?<![\d.v])\d{1,3}(?:\.\d{1,4}){3}(?![\d.]*\d)/g);
  const beta = max(/(?<![\d.])v?\d{1,3}(?:\.\d{1,4}){1,2}-(?:alpha|beta|rc)(?:\.?\d{1,4})?/gi);
  // Con una beta, il numero semplice più alto è la versione del gioco.
  if (beta) return [gioco ?? max(/(?<![\d.v])\d{1,3}(?:\.\d{1,4}){2}(?![-.]?[\da-z])/gi), beta].filter(Boolean).join(" · ");
  const patch = max(/\bv\d{1,3}(?:\.\d{1,4}){1,2}(?!\.?\d)/gi) ?? (gioco ? undefined : max(/(?<![\d.])\d{1,3}(?:\.\d{1,4}){2}(?!\.?\d)/g));
  return [gioco, patch].filter(Boolean).join(" · ") || null;
}
/** Sito della traduzione di un gioco: quello scritto a mano, o quello dei dati. */
export const sitoTrad = (mio: MioGioco | undefined, h: HubGame | undefined) => mio?.trad || h?.tradUrl || "";
/** Versione nuova rispetto a quella installata; `null`: niente da segnalare. */
export function tradNuova(mio: MioGioco | undefined, h: HubGame | undefined): string | null {
  const v = mio?.vista;
  return v?.ver && v.url === sitoTrad(mio, h) && mio?.tradVer && mio.tradVer !== v.ver ? v.ver : null;
}

/** Codici scritti a mano, nella forma di quelli dei dati. */
export const codiciMiei = (id: string, contentId: string | null, mio: MioGioco | undefined): Code[] =>
  (mio?.codici ?? []).map((c) => ({ gameId: contentId ?? id, code: c.code, rewards: c.rewards, expiresAt: null, region: "all", source: null }));
