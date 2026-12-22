import { useState } from "react";
import { api } from "../../lib/api";
import { mettiCopertina } from "../../lib/copertine";
import { aggiungiLista, giocoPerNome, linkValido, nudo, salvaGioco, togliLista, useMio } from "../../lib/mio";
import { useT } from "../../i18n";
import { errorText } from "../../i18n/errors";
import { useExtra } from "../../i18n/extra";
import type { GameView, HubGame } from "../../types";

const ok = (...link: string[]) => link.every((l) => l === "" || linkValido(l));

function Campo({ nome, hint, value, onChange }: { nome: string; hint?: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="extra-field">
      <span>{nome}</span>
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <span className="settings-row-hint">{hint}</span>}
    </label>
  );
}

/** Sito, traduzione e codici propri di un gioco già nel launcher. */
export function DatiMiei({ game, hub }: { game: GameView; hub: HubGame | undefined }) {
  const x = useExtra();
  const mio = useMio().giochi[game.id];
  const [sito, setSito] = useState(mio?.sito ?? "");
  const [trad, setTrad] = useState(mio?.trad ?? "");
  const [ver, setVer] = useState(mio?.tradVer ?? "");
  const [code, setCode] = useState("");
  const [premio, setPremio] = useState("");
  const [msg, setMsg] = useState("");
  const codici = mio?.codici ?? [];
  const [cerco, setCerco] = useState(false);

  const copertina = async () => {
    setCerco(true);
    setMsg(x.cercoCopertina);
    setMsg((await mettiCopertina(game, mio, hub).catch(() => false)) ? x.copertinaMessa : x.copertinaNo);
    setCerco(false);
  };

  return (
    <div className="extra-form">
      <Campo nome={x.sito} value={sito} onChange={setSito} hint={hub?.siteUrl ? x.trovato : undefined} />
      <Campo nome={x.linkTrad} value={trad} onChange={setTrad} hint={hub?.tradUrl ? x.trovato : undefined} />
      <Campo nome={x.verTrad} value={ver} onChange={setVer} />
      <div className="extra-actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            const dati = { sito: sito.trim(), trad: trad.trim(), tradVer: ver.trim() };
            if (!ok(dati.sito, dati.trad)) return setMsg(x.linkErrato);
            salvaGioco(game.id, dati);
            setMsg(x.salvato);
          }}
        >
          {x.salva}
        </button>
        {(mio?.sito || hub?.siteUrl) && (
          <button type="button" className="button" onClick={() => void api.openSafeUrl(mio?.sito || hub?.siteUrl || "")}>
            {x.scarica}
          </button>
        )}
        <button type="button" className="button" disabled={cerco} onClick={() => void copertina()}>
          {mio?.copertina?.url ? x.altraCopertina : x.copertina}
        </button>
        <span role="status">{msg}</span>
      </div>
      <h3 className="extra-title">{x.codici}</h3>
      {codici.map((c) => (
        <div key={c.code} className="extra-actions">
          <code>{c.code}</code>
          <span className="settings-row-hint">{c.rewards}</span>
          <button type="button" className="button danger" onClick={() => salvaGioco(game.id, { codici: codici.filter((k) => k !== c) })}>
            {x.togli}
          </button>
        </div>
      ))}
      <Campo nome={x.codice} value={code} onChange={setCode} />
      <Campo nome={x.premio} value={premio} onChange={setPremio} />
      <div className="extra-actions">
        <button
          type="button"
          className="button"
          disabled={code.trim() === "" || codici.some((c) => c.code === code.trim())}
          onClick={() => {
            salvaGioco(game.id, { codici: [...codici, { code: code.trim(), rewards: premio.trim() }] });
            setCode("");
            setPremio("");
          }}
        >
          {x.aggiungiCodice}
        </button>
      </div>
    </div>
  );
}

/** Aggiungi un gioco, installato o no, ed elenco di quelli da scaricare. */
export function AltriGiochi({ games, hubGames, onChanged }: { games: GameView[]; hubGames: HubGame[]; onChanged: () => Promise<void> }) {
  const t = useT();
  const x = useExtra();
  const { lista } = useMio();
  const [cerca, setCerca] = useState("");
  const [tutti, setTutti] = useState(false);
  const [aperto, setAperto] = useState(false);
  const [nome, setNome] = useState("");
  const [sito, setSito] = useState("");
  const [trad, setTrad] = useState("");
  const [msg, setMsg] = useState("");

  /** Sceglie l'exe, aggiunge il gioco e lo collega ai dati. Falso: annullato o fallito. */
  const installa = async (titolo: string, dati: { sito: string; trad: string }): Promise<boolean> => {
    try {
      const exe = await api.pickExe();
      if (!exe) return false;
      const id = await api.addGame(titolo, exe);
      if (dati.sito || dati.trad) salvaGioco(id, dati);
      const h = giocoPerNome({ games: hubGames }, titolo);
      if (h) await api.updateGame({ gameId: id, contentId: h.id });
      await onChanged();
      return true;
    } catch (e) {
      setMsg(errorText(t, e));
      return false;
    }
  };
  const valida = () => {
    const m = nome.trim() === "" ? x.serveNome : ok(sito.trim(), trad.trim()) ? "" : x.linkErrato;
    setMsg(m);
    return m === "";
  };
  const pulisci = () => {
    setNome("");
    setSito("");
    setTrad("");
    setAperto(false);
  };

  const mancanti = hubGames.filter((h) => h.siteUrl && !games.some((g) => g.contentId === h.id || giocoPerNome({ games: [h] }, g.title)));
  const righe = [
    ...lista.map((g) => ({ ...g, mio: true })),
    ...mancanti.map((h) => ({ id: h.id, nome: h.title, sito: h.siteUrl ?? "", trad: "", mio: false })),
  ].filter((g) => nudo(g.nome).includes(nudo(cerca)));
  const vuota = mancanti.length + lista.length === 0;
  const visibili = tutti || cerca.trim() !== "" ? righe : righe.slice(0, 8);

  return (
    <div className="extra-more">
      <button type="button" className="button accent" aria-expanded={aperto} onClick={() => setAperto(!aperto)}>
        + {x.aggiungi}
      </button>
      {msg && <div className="settings-error" role="status">{msg}</div>}
      {aperto && (
        <div className="settings-card extra-form">
          <Campo nome={x.nome} value={nome} onChange={setNome} />
          <Campo nome={x.sito} value={sito} onChange={setSito} />
          <Campo nome={x.linkTrad} value={trad} onChange={setTrad} />
          <div className="extra-actions">
            <button
              type="button"
              className="button accent"
              onClick={() => {
                if (valida()) void installa(nome.trim(), { sito: sito.trim(), trad: trad.trim() }).then((fatto) => fatto && pulisci());
              }}
            >
              {x.scegliExe}
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                if (!valida()) return;
                aggiungiLista({ id: `mio-${Date.now()}`, nome: nome.trim(), sito: sito.trim(), trad: trad.trim() });
                pulisci();
              }}
            >
              {x.salvaLista}
            </button>
          </div>
        </div>
      )}
      {!vuota && (
        <>
          <h3 className="extra-title">{x.daScaricare}</h3>
          <p className="settings-hint">{x.daScaricareHint}</p>
          <div className="extra-search">
            <Campo nome={x.cercaGioco(mancanti.length + lista.length)} value={cerca} onChange={setCerca} />
          </div>
          {righe.length === 0 && <p className="settings-hint">{x.nessunGioco}</p>}
          <div className="settings-card">
            {visibili.map((g) => (
              <div key={g.id} className="settings-row">
                <div className="settings-row-text">
                  <span className="settings-row-title">{g.nome}</span>
                </div>
                <div className="settings-row-control">
                  {g.sito && (
                    <button type="button" className="button accent" onClick={() => void api.openSafeUrl(g.sito)}>
                      {x.scarica}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button"
                    onClick={() => void installa(g.nome, g.mio ? { sito: g.sito, trad: g.trad } : { sito: "", trad: "" }).then((fatto) => fatto && togliLista(g.id))}
                  >
                    {x.celho}
                  </button>
                  {g.mio && (
                    <button type="button" className="button danger" onClick={() => togliLista(g.id)}>
                      {x.togli}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {visibili.length < righe.length && (
            <button type="button" className="button" onClick={() => setTutti(true)}>
              {x.mostraTutti(righe.length)}
            </button>
          )}
        </>
      )}
    </div>
  );
}
