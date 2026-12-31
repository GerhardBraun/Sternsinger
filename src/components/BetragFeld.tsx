import { useEffect, useRef, useState } from 'react'
import { betragLesen, euro } from '../auswertung'

/**
 * Eingabe eines Betrags (€, Komma oder Punkt) bzw. einer Anzahl (ganzzahlig).
 * Gespeichert wird bei jeder gültigen Eingabe; ungültige Eingaben werden rot markiert.
 */
export default function BetragFeld({
  wert,
  onSpeichern,
  ganzzahl = false,
  titel,
  breit = false,
}: {
  wert: number | undefined
  onSpeichern: (v: number | undefined) => void
  ganzzahl?: boolean
  titel?: string
  breit?: boolean
}) {
  const anzeige = (v: number | undefined) => (v === undefined || v === 0 ? '' : ganzzahl ? String(v) : euro(v, false))
  const [text, setText] = useState(anzeige(wert))
  const fokus = useRef(false)
  useEffect(() => {
    if (!fokus.current) setText(anzeige(wert))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wert])
  const lesen = (s: string) => {
    const v = betragLesen(s)
    if (ganzzahl && v !== undefined && !Number.isInteger(v)) return NaN
    return v
  }
  const v = lesen(text)
  return (
    <input
      className={`betrag-feld ${breit ? 'breit' : ''} ${Number.isNaN(v) ? 'ungueltig' : ''}`}
      inputMode={ganzzahl ? 'numeric' : 'decimal'}
      value={text}
      title={titel}
      placeholder={ganzzahl ? '0' : '0,00'}
      onFocus={(e) => {
        fokus.current = true
        e.target.select()
      }}
      onChange={(e) => {
        setText(e.target.value)
        const n = lesen(e.target.value)
        if (!Number.isNaN(n)) onSpeichern(n)
      }}
      onBlur={() => {
        fokus.current = false
        if (!Number.isNaN(v)) setText(anzeige(v))
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
      }}
    />
  )
}
