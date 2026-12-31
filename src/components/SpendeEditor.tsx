import type { StoreApi } from '../App'
import { eingangsDatum, QUITTUNG_LABEL, quittungSetzen, quittungStand, spendeSetzen, type QuittungStand } from '../auswertung'
import type { Spende, Teilnahme } from '../types'
import BetragFeld from './BetragFeld'

/** Eingabezeile für die persönlich zugeordnete Spende einer Familie */
export default function SpendeEditor({ api, t, kompakt = false }: { api: StoreApi; t: Teilnahme; kompakt?: boolean }) {
  const jahr = api.store.aktion.jahr
  const s = t.spende
  if (!s)
    return (
      <button className="mini" onClick={() => spendeSetzen(api, t, { art: 'bar', quittung: true })}>
        ＋ Spende erfassen
      </button>
    )
  const set = (teil: Partial<Spende>) => spendeSetzen(api, t, { ...s, ...teil })
  const datum = eingangsDatum(t, jahr)
  return (
    <span className={`spende-editor ${kompakt ? 'kompakt' : ''}`}>
      <BetragFeld wert={s.betrag} onSpeichern={(v) => set({ betrag: v })} titel="Betrag in €" />
      <span className="gedimmt">€</span>
      <select className="mini" value={s.art ?? 'bar'} onChange={(e) => set({ art: e.target.value as Spende['art'] })}>
        <option value="bar">bar</option>
        <option value="ueberweisung">Überweisung</option>
      </select>
      <input
        type="date"
        className={`mini datum-feld ${!s.datum && datum ? 'abgeleitet' : ''}`}
        value={datum ?? ''}
        title={
          !s.datum && datum
            ? 'Eingang = Besuchstag (änderbar)'
            : s.art === 'ueberweisung'
              ? 'Überweisungstag'
              : 'Eingangsdatum'
        }
        onChange={(e) => set({ datum: e.target.value || undefined })}
      />
      <select
        className={`mini quittung-${quittungStand(s)}`}
        value={quittungStand(s)}
        title="Spendenquittung"
        onChange={(e) => set(quittungSetzen(s, e.target.value as QuittungStand))}
      >
        {(Object.keys(QUITTUNG_LABEL) as QuittungStand[]).map((q) => (
          <option key={q} value={q}>
            Quittung: {QUITTUNG_LABEL[q]}
          </option>
        ))}
      </select>
      <button
        className="mini"
        title="Spende entfernen"
        onClick={() => window.confirm('Spende dieser Familie entfernen?') && spendeSetzen(api, t, undefined)}
      >
        ✕
      </button>
    </span>
  )
}
