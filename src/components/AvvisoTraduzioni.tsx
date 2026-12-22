import { useEffect, useRef } from "react";
import { controllaTrad } from "../lib/controllo";
import { giocoPerNome, sitoTrad, tradNuova, useMio } from "../lib/mio";
import { useExtra } from "../i18n/extra";
import type { GameView, HubData } from "../types";

const OGNI = 6 * 3600;
const dati = (hub: HubData | null, g: GameView) => hub?.games.find((h) => h.id === g.contentId) ?? giocoPerNome(hub, g.title);

/** Controlla i siti delle traduzioni all'avvio e poi ogni 6 ore, uno alla volta. */
export function useControlloTraduzioni(games: GameView[], hub: HubData | null) {
  const { giochi } = useMio();
  const ora = useRef({ games, hub, giochi });
  ora.current = { games, hub, giochi };
  const tentati = useRef(new Map<string, number>());
  const pronto = hub !== null && games.length > 0;
  useEffect(() => {
    if (!pronto) return;
    const giro = async () => {
      const adesso = Date.now() / 1000;
      for (const g of ora.current.games) {
        const mio = ora.current.giochi[g.id];
        const h = dati(ora.current.hub, g);
        const url = sitoTrad(mio, h);
        const chiave = `${g.id} ${url}`;
        const ultimo = Math.max(mio?.vista?.url === url ? mio.vista.il : 0, tentati.current.get(chiave) ?? 0);
        if (!url || adesso - ultimo < OGNI) continue;
        tentati.current.set(chiave, adesso);
        await controllaTrad(g.id, url, h);
      }
    };
    void giro();
    const id = window.setInterval(() => void giro(), 30 * 60_000);
    return () => window.clearInterval(id);
  }, [pronto]);
}

/** Avviso in alto quando esce una traduzione più nuova di quella installata. */
export default function AvvisoTraduzioni({ games, hub, onSelect }: { games: GameView[]; hub: HubData | null; onSelect: (id: string) => void }) {
  const x = useExtra();
  const { giochi } = useMio();
  const nuove = games.filter((g) => tradNuova(giochi[g.id], dati(hub, g)));
  if (nuove.length === 0) return null;
  return (
    <div className="extra-alert" role="status">
      <span>{x.avvisoHome(nuove.map((g) => g.title).join(", "))}</span>
      <button type="button" className="button accent" onClick={() => onSelect(nuove[0].id)}>
        {x.vedi}
      </button>
    </div>
  );
}
