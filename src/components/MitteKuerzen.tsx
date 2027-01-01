/**
 * Text, der bei Platzmangel in der Mitte gekürzt wird: das Ende (Standard 7 Zeichen, z. B. „aße 12b“)
 * bleibt immer sichtbar, davor wird mit „…“ abgeschnitten → „Musterstr…aße 12b“.
 */
export default function MitteKuerzen({ text, ende = 7 }: { text: string; ende?: number }) {
  if (text.length <= ende + 2) return <span title={text}>{text}</span>
  return (
    <span className="mitte-kuerzen" title={text}>
      <span className="mk-anfang">{text.slice(0, -ende)}</span>
      <span className="mk-ende">{text.slice(-ende)}</span>
    </span>
  )
}
