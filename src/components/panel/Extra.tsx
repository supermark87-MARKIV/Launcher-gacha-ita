import { useState, type ReactNode } from "react";
import { confirm } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/api";
import { salvaGioco, sitoTrad, tradNuova, useMio } from "../../lib/mio";
import { controllaTrad } from "../../lib/controllo";
import { timeAgo } from "../../lib/time";
import { plainSpaces } from "../../lib/panel";
import { useLang } from "../../i18n";
import { useExtra } from "../../i18n/extra";
import type { HubGame, News } from "../../types";

const apri = (url: string) => void api.openSafeUrl(url).catch(() => undefined);

function Sezione({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <section className="panel-section">
      <div className="panel-label">
        <span>{titolo}</span>
      </div>
      {children}
    </section>
  );
}

/** Elenchi di codici da aprire nel browser, per un controllo in più. */
export function AltriCodici({ game }: { game: HubGame | undefined }) {
  const x = useExtra();
  if (!game?.codiciUrl?.length) return null;
  return (
    <div className="extra-links">
      <span>{x.altriElenchi}</span>
      {game.codiciUrl.map((c) => (
        <button key={c.url} type="button" className="link-button" onClick={() => apri(c.url)}>
          {c.nome}
        </button>
      ))}
    </div>
  );
}

/** Novità scritte del gioco scelto, le più recenti prima. */
export function Novita({ news, nowSec }: { news: News[]; nowSec: number }) {
  const lang = useLang();
  const x = useExtra();
  if (news.length === 0) return null;
  return (
    <Sezione titolo={x.news}>
      {[...news]
        .sort((a, b) => b.publishedAt - a.publishedAt)
        .slice(0, 5)
        .map((n) => (
          <div key={n.url + n.title} className="extra-news">
            <button type="button" className="link-button" onClick={() => apri(n.url)}>
              {plainSpaces(n.title)}
            </button>
            <div className="video-meta">{timeAgo(n.publishedAt, nowSec, lang)}</div>
          </div>
        ))}
    </Sezione>
  );
}

/** Traduzione ITA: controlla la versione sul sito, installa lo ZIP, ripristina. */
export function Traduzione({ gameId, game, nowSec }: { gameId: string; game: HubGame | undefined; nowSec: number }) {
  const lang = useLang();
  const x = useExtra();
  const mio = useMio().giochi[gameId];
  const [msg, setMsg] = useState("");
  const [occupato, setOccupato] = useState(false);
  const link = sitoTrad(mio, game);
  if (!link) return null;
  const guida = game?.tradUrl === link ? game.tradGuida : undefined;
  const vista = mio?.vista?.url === link ? mio.vista : undefined;
  const ultima = vista?.ver ?? null;
  const nuova = tradNuova(mio, game);

  const fai = async (lavoro: () => Promise<string>) => {
    setOccupato(true);
    try {
      setMsg(await lavoro());
    } catch (e) {
      setMsg(String(e).includes("CARTELLA") ? x.cartellaSbagliata : String(e));
    } finally {
      setOccupato(false);
    }
  };
  const file = game?.tradUrl === link ? game.tradFile : undefined;
  // Un clic: file unico indicato nei dati, o l'unico ZIP della release su GitHub.
  const diretto = guida ? undefined : file ? (vista?.tag ? file.url.replace("{tag}", vista.tag) : undefined) : vista?.zip;

  /** `prepara` scarica o apre la patch per una cartella e dice quali file copierebbe. */
  const installa = (prepara: (dove: string) => Promise<string[]>, fonte: string) =>
    fai(async () => {
      let dove = mio?.cartella ?? null;
      let elenco: string[] | null = null;
      if (dove) {
        elenco = await prepara(dove).catch((e: unknown) => {
          if (String(e).includes("CARTELLA")) return null;
          throw e;
        });
      }
      if (!elenco) {
        dove = await api.pickCartella(x.cartella);
        if (!dove) return "";
        elenco = await prepara(dove);
      }
      if (!dove) return "";
      const programmi = elenco.filter((f) => /\.(dll|exe|bat|cmd|ps1|sys|asi)$/i.test(f));
      const si = await confirm(x.conferma(elenco.length, dove) + fonte + (programmi.length ? x.programmi(programmi.join("\n")) : ""), { title: x.ita, kind: "warning" });
      if (!si) return "";
      await api.applicaTraduzione(gameId, dove);
      salvaGioco(gameId, { cartella: dove, installata: true, ...(ultima ? { tradVer: ultima } : {}) });
      return x.fatta;
    });
  const daZip = async () => {
    const zip = await api.pickZip();
    if (zip) await installa((dove) => api.esaminaTraduzione(gameId, zip, dove), "");
  };
  const daSito = (url: string) =>
    installa((dove) => api.scaricaTraduzione(gameId, url, dove, file?.nome ?? null, file?.percorsi ?? []), x.fonte(url));

  return (
    <Sezione titolo={x.ita}>
      <div className={nuova ? "extra-box is-new" : "extra-box"}>
        {ultima && <strong>{nuova ? x.nuova(nuova) : mio?.tradVer === ultima ? x.aggiornata : x.sulSito(ultima)}</strong>}
        <div className="code-meta">{mio?.tradVer ? x.tua(mio.tradVer) : x.nessuna}</div>
        {vista && <div className="code-meta">{ultima ? x.controllata(timeAgo(Math.min(vista.il, nowSec), nowSec, lang)) : x.nonLetta}</div>}
        <div className="extra-actions">
          {diretto && (
            <button type="button" className="button accent" disabled={occupato} onClick={() => void daSito(diretto)}>
              {occupato ? x.attendi : mio?.installata ? x.aggiornaOra : x.scaricaInstalla}
            </button>
          )}
          <button type="button" className={diretto ? "button" : "button accent"} onClick={() => apri(link)}>
            {x.apri}
          </button>
          {!guida && !file && (
            <button type="button" className="button" disabled={occupato} onClick={() => void daZip()}>
              {mio?.installata ? x.aggiornaZip : x.installaZip}
            </button>
          )}
        </div>
        <div className="code-meta">{guida ?? (diretto ? x.unClic : file ? x.primaControlla : x.passi)}</div>
        <div className="extra-actions">
          <button
            type="button"
            className="link-button"
            disabled={occupato}
            onClick={() => void fai(async () => ((await controllaTrad(gameId, link, game)) ? "" : x.nonRaggiunto))}
          >
            {x.controlla}
          </button>
          {ultima && mio?.tradVer !== ultima && (
            <button type="button" className="link-button" onClick={() => salvaGioco(gameId, { tradVer: ultima })}>
              {x.hoInstallato}
            </button>
          )}
          {mio?.installata && mio.cartella && (
            <button
              type="button"
              className="link-button"
              disabled={occupato}
              onClick={() =>
                void fai(async () => {
                  await api.ripristinaTraduzione(gameId, mio.cartella ?? "");
                  salvaGioco(gameId, { installata: false, tradVer: "" });
                  return x.ripristinata;
                })
              }
            >
              {x.ripristina}
            </button>
          )}
        </div>
        {msg && <div role="status">{msg}</div>}
        <div className="code-meta">{x.avviso}</div>
      </div>
    </Sezione>
  );
}
