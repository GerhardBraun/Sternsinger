import { abschnittLesen } from '../bezirksplan'

/**
 * Auswahl des Abschnitts eines Besuchs (TAG.NUM, Bezirk bleibt): die bestehenden Abschnitte des Bezirks
 * und zuletzt „neu …“ (fragt TAG.NUM ab, Vorschlag = nächste freie Nummer am selben Tag).
 */
export default function AbschnittFeld({
  wert,
  optionen,
  vorschlag,
  bezirk,
  titel = 'Abschnitt TAG.NUM – bestehende Abschnitte des Bezirks oder „neu …“',
  onSpeichern,
}: {
  /** „TAG.NUM“ des jetzigen Abschnitts */
  wert: string
  /** bestehende Abschnitte des Bezirks als „TAG.NUM“ */
  optionen: string[]
  vorschlag: string
  bezirk: number
  titel?: string
  onSpeichern: (r: { tag: number; num: number }) => void
}) {
  const liste = optionen.includes(wert) ? optionen : [...optionen, wert]
  const waehlen = (v: string) => {
    if (v === wert) return
    if (v === 'neu') {
      const e = window.prompt(`Neuer Abschnitt für Bezirk ${bezirk} – TAG.NUM (z. B. 1.2 = Teilabschnitt 2 am 1.1., 2 = 2.0):`, vorschlag)
      const r = e ? abschnittLesen(e) : null
      if (e && !r) window.alert(`„${e}“ ist kein Abschnitt im Format TAG.NUM.`)
      if (r) onSpeichern(r)
      return
    }
    const r = abschnittLesen(v)
    if (r) onSpeichern(r)
  }
  return (
    <select
      className="mini ab-feld"
      value={wert}
      title={titel}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => waehlen(e.target.value)}
    >
      {liste.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
      <option value="neu">neu …</option>
    </select>
  )
}
