import { useEffect, useState } from 'react'

/** Textfeld, das erst beim Verlassen (oder Enter) speichert. */
export function Feld({
  label,
  wert,
  onSpeichern,
  breit,
  liste,
  typ = 'text',
  platzhalter,
}: {
  label: string
  wert: string
  onSpeichern: (v: string) => void
  breit?: boolean
  liste?: string
  typ?: string
  platzhalter?: string
}) {
  const [v, setV] = useState(wert)
  useEffect(() => setV(wert), [wert])
  const fertig = () => {
    if (v !== wert) onSpeichern(v.trim())
  }
  return (
    <label className={breit ? 'feld breit' : 'feld'}>
      <span>{label}</span>
      <input
        type={typ}
        value={v}
        list={liste}
        placeholder={platzhalter}
        onChange={(e) => setV(e.target.value)}
        onBlur={fertig}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
      />
    </label>
  )
}

export function Haken({ label, wert, onAendern }: { label: string; wert: boolean; onAendern: (v: boolean) => void }) {
  return (
    <label className="haken">
      <input type="checkbox" checked={wert} onChange={(e) => onAendern(e.target.checked)} />
      {label}
    </label>
  )
}
