import { useEffect, useState } from 'react'
import type { StoreApi } from '../App'
import { leereTeilnahme, TAG_LABEL, telefonVoll, waNummer, whatsappLink } from '../logic'
import ZeitFeld from './ZeitFeld'
import { fenster, mitteilungText, nachrichtText, slotsVorNach, zeitstempel } from '../mitteilung'
import { uhrzeit } from '../plan'
import { mitteilungAlsPlan } from '../mitteilungPlan'
import type { Haushalt, Mitteilung } from '../types'

/**
 * Eingabe der mitgeteilten Besuchszeit: [3] [2] [1] [Uhrzeit] [1] [2] [3]
 * links = Viertelstunden davor, rechts = Viertelstunden danach.
 */
export default function MitteilungEingabe({
  api,
  h,
  geplant,
  vergleich,
}: {
  api: StoreApi
  h: Haushalt
  /** geplante Zeit (Tag + Minuten), falls eingeplant */
  geplant?: { tag: number; min: number }
  /** Vergleichszeiten für das Einsortieren (Tour: voraussichtliche Zeiten) */
  vergleich?: Map<string, number>
}) {
  const { aktion } = api.store
  const t = api.store.teilnahmen.find((x) => x.haushaltId === h.id) ?? leereTeilnahme(h.id)
  const mt = t.mitgeteilt
  const aktiveTage = aktion.tage.filter((d) => d.aktiv)

  const startTag = geplant?.tag ?? mt?.tag ?? aktiveTage[0]?.tag ?? 1
  const startZeit = geplant ? uhrzeit(geplant.min) : (mt?.zeit ?? '')
  const [tag, setTag] = useState(startTag)
  const [zeit, setZeit] = useState(startZeit)
  const [vor, setVor] = useState(mt ? slotsVorNach(mt).vor : 2)
  const [nach, setNach] = useState(mt ? slotsVorNach(mt).nach : 2)
  // geplante Zeit folgt der Planung, solange nichts von Hand geändert wurde
  useEffect(() => {
    setTag(startTag)
    setZeit(startZeit)
  }, [startTag, startZeit])

  const entwurf: Mitteilung | null = zeit ? { tag, zeit, vor, nach, erfasst: 0 } : null
  const [von, bis] = entwurf ? fenster(entwurf) : [0, 0]
  const tel = telefonVoll(waNummer(h), aktion.vorwahl)

  const mitteilen = () => {
    if (!entwurf) return
    // die mitgeteilte Zeit wird zur geplanten Zeit (Ankerzeit) und sortiert den Besuch ein
    const jetzt = Date.now()
    const m = { ...entwurf, erfasst: jetzt }
    const r = mitteilungAlsPlan({ ...t, mitgeteilt: m }, m, api.ergebnis, api.store.bezirksplan, vergleich)
    api.setTeilnahme({ ...r.t, geaendert: jetzt })
    if (r.bp) api.setBezirksPlan(r.bp)
  }

  const knopf = (seite: 'vor' | 'nach', n: number) => {
    const aktiv = (seite === 'vor' ? vor : nach) === n
    return (
      <button
        key={seite + n}
        className={aktiv ? 'slot aktiv' : 'slot'}
        onClick={() => (seite === 'vor' ? setVor(n) : setNach(n))}
        title={`${n} Viertelstunde(n) ${seite === 'vor' ? 'davor' : 'danach'}`}
      >
        {n}
      </button>
    )
  }

  return (
    <div className="mitteilung" onClick={(e) => e.stopPropagation()}>
      <div className="m-zeile">
        {!geplant && (
          <select className="mini" value={tag} onChange={(e) => setTag(Number(e.target.value))}>
            {aktiveTage.map((d) => (
              <option key={d.tag} value={d.tag}>
                {TAG_LABEL(d.tag)}
              </option>
            ))}
          </select>
        )}
        {geplant && <span className="gedimmt">{TAG_LABEL(tag)}</span>}
        {[3, 2, 1].map((n) => knopf('vor', n))}
        <ZeitFeld
          wert={zeit}
          platzhalter="Zeit"
          klasse="m-zeit"
          onSpeichern={(r) => {
            setZeit(r?.zeit ?? '')
            if (r?.tag) setTag(r.tag)
          }}
        />
        {[1, 2, 3].map((n) => knopf('nach', n))}
        {entwurf && (
          <span className="gedimmt">
            = {uhrzeit(von)}–{uhrzeit(bis)}
          </span>
        )}
        <button className="mini aktion" disabled={!entwurf} onClick={mitteilen}>
          ✉ mitgeteilt
        </button>
        {tel && h.whatsapp && entwurf && (
          <a href={whatsappLink(waNummer(h), aktion.vorwahl, nachrichtText(entwurf, aktion.jahr))} target="_blank" rel="noreferrer">
            💬 Text
          </a>
        )}
      </div>
      <div className="m-zeile gedimmt">
        {mt ? (
          <>
            zuletzt mitgeteilt ({zeitstempel(mt.erfasst || t.geaendert)}): <b className="hell">{mitteilungText(mt)}</b>
            <button
              className="mini"
              title="Mitteilung zurücknehmen"
              onClick={() => api.setTeilnahme({ ...t, mitgeteilt: undefined, geaendert: Date.now() })}
            >
              ×
            </button>
          </>
        ) : (
          'noch keine Zeit mitgeteilt'
        )}
      </div>
    </div>
  )
}
