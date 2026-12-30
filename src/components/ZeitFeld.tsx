import { useEffect, useState } from 'react'
import { kuerzelLesen } from '../bezirksplan'
import { uhrzeit } from '../plan'

/**
 * Zeitfeld mit Kürzel-Eingabe wie in Excel: „42“ = 14:20, „96“ = 20:00, „352“ = 3.1. 15:20,
 * außerdem „14:20“ oder „1420“. Speichert beim Verlassen oder mit Enter; leer = löschen.
 */
export default function ZeitFeld({
  wert,
  onSpeichern,
  platzhalter = 'Kürzel',
  titel,
  klasse = '',
}: {
  /** „HH:MM“ oder leer */
  wert: string
  onSpeichern: (r: { tag?: number; zeit: string } | null) => void
  platzhalter?: string
  titel?: string
  klasse?: string
}) {
  const [v, setV] = useState(wert)
  const [fehler, setFehler] = useState(false)
  useEffect(() => {
    setV(wert)
    setFehler(false)
  }, [wert])

  const fertig = () => {
    const s = v.trim()
    if (s === wert) return
    if (!s) {
      setFehler(false)
      onSpeichern(null)
      return
    }
    const r = kuerzelLesen(s)
    if (!r) {
      setFehler(true)
      return
    }
    setFehler(false)
    const zeit = uhrzeit(r.min)
    setV(zeit)
    onSpeichern({ tag: r.tag, zeit })
  }

  return (
    <input
      className={`zeitfeld ${klasse} ${fehler ? 'fehler' : ''}`}
      value={v}
      placeholder={platzhalter}
      title={titel ?? 'Kürzel: 42 = 14:20 · 96 = 20:00 · 352 = 3.1. 15:20 · oder 14:20'}
      inputMode="numeric"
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
