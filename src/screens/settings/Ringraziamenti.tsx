import { api } from "../../lib/api";
import { useExtra } from "../../i18n/extra";

const FONTI = [
  ["Kitsudock, Ertezy", "https://github.com/Ertezy/Kitsudock"],
  ["Kitsudock-data", "https://github.com/Ertezy/Kitsudock-data"],
  ["Gachafeed", "https://gachafeed.moe/"],
  ["Silver Palace Patch ITA, Lobidan", "https://silverpalacepatchita.it/"],
  ["ItaPatch", "https://itapatch.it/"],
  ["Sici29", "https://sici29.github.io/gioca-in-italiano/"],
  ["Game8", "https://game8.co/"],
  ["Mobalytics", "https://mobalytics.gg/"],
] as const;

/** Chi ha fatto le parti e i dati usati dal launcher. */
export default function Ringraziamenti() {
  const x = useExtra();
  return (
    <>
      <h3 className="extra-title">{x.grazie}</h3>
      <p className="settings-hint">{x.grazieHint}</p>
      <div className="extra-links">
        {FONTI.map(([nome, url]) => (
          <button key={url} type="button" className="link-button" onClick={() => void api.openSafeUrl(url)}>
            {nome}
          </button>
        ))}
      </div>
    </>
  );
}
