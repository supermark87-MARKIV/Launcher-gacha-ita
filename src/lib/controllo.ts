import { api } from "./api";
import type { HubGame } from "../types";
import { salvaGioco, versioneInPagina } from "./mio";

/** Repository GitHub di un link, se lo è: "autore/progetto". */
const repoGithub = (url: string) => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/?#]|$)/i.exec(url)?.[1] ?? null;

/** Ultima versione pubblicata su GitHub, e il suo ZIP se ce n'è uno solo. */
export function leggiRelease(testo: string): { ver: string; tag: string; zip?: string } | null {
  const r = JSON.parse(testo) as { tag_name?: unknown; assets?: { browser_download_url?: unknown }[] };
  if (typeof r.tag_name !== "string" || !/^[\w.-]+$/.test(r.tag_name)) return null;
  const zip = (r.assets ?? []).map((a) => a.browser_download_url).filter((u): u is string => typeof u === "string" && /^https:\/\/github\.com\/.*\.zip$/i.test(u));
  return { ver: r.tag_name, tag: r.tag_name, ...(zip.length === 1 ? { zip: zip[0] } : {}) };
}

/** Legge il sito della traduzione e ricorda la versione trovata. Falso: sito non letto. */
export async function controllaTrad(gameId: string, url: string, h?: HubGame): Promise<boolean> {
  try {
    const repo = h?.tradUrl === url && h.tradRepo && /^[\w.-]+\/[\w.-]+$/.test(h.tradRepo) ? h.tradRepo : repoGithub(url);
    const letta = repo
      ? leggiRelease(await api.leggiPagina(`https://api.github.com/repos/${repo}/releases/latest`))
      : { ver: versioneInPagina(await api.leggiPagina(url)) };
    salvaGioco(gameId, { vista: { url, ver: null, ...letta, il: Math.floor(Date.now() / 1000) } });
    return true;
  } catch {
    return false;
  }
}
