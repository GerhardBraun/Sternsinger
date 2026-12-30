import { useEffect, useState } from 'react'
import { abschnittLesen } from '../bezirksplan'

/**
 * Eingabe- und Anzeigefeld für den Abschnitt eines Besuchs im Format TAG.NUM (Bezirk bleibt).
 * Speichert beim Verlassen oder mit Enter; leer oder unverändert = keine Änderung, Escape = zurück.
 */
export default function AbschnittFeld({
  wert,
  onSpeichern,
}: {
  /** „TAG.NUM“ des jetzigen Abschnitts */
  wert: string
  onSpeichern: (r: { tag: number; num: number }) => void
}) {
  const [v, setV] = useState(wert)
  const [fehler, setFehler] = useState(false)
  useEffect(() => {
    setV(wert)
    setFehler(false)
  }, [wert])

  const fertig = () => {
    const s = v.trim()
    if (!s || s === wert) {
      setV(wert)
      setFehler(false)
      return
    }
    const r = abschnittLesen(s)
    if (!r) return setFehler(true)
    setFehler(false)
    setV(`${r.tag}.${r.num}`)
    if (`${r.tag}.${r.num}` !== wert) onSpeichern(r)
  }

  return (
    <input
      className={`zeitfeld ab-feld ${fehler ? 'fehler' : ''}`}
      value={v}
      title="Abschnitt TAG.NUM: 1.1 = Teilabschnitt 1 am 1.1. · 2 = 2.0 (Standardabschnitt am 2.1.)"
      inputMode="decimal"
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)}
      onBlur={fertig}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setV(wert)
          setFehler(false)
        }
      }}
    />
  )
}
