import { TAG_LABEL, wochentagLang } from './logic'
import { minuten, uhrzeit } from './plan'
import type { Mitteilung } from './types'

export const VIERTEL = 15

/** auf die Viertelstunde runden: 14:10 und 14:20 → 14:15, 14:40 und 14:50 → 14:45 */
export function viertel(min: number): number {
  return Math.round(min / VIERTEL) * VIERTEL
}

/** Slots vor/nach – auch für ältere Mitteilungen mit Toleranz in Minuten */
export function slotsVorNach(m: Mitteilung): { vor: number; nach: number } {
  if (m.vor !== undefined && m.nach !== undefined) return { vor: m.vor, nach: m.nach }
  const s = Math.max(1, Math.round((m.toleranz ?? 30) / VIERTEL))
  return { vor: s, nach: s }
}

/** mitgeteiltes Zeitfenster in Minuten [von, bis] */
export function fenster(m: Mitteilung): [number, number] {
  const q = viertel(minuten(m.zeit))
  const { vor, nach } = slotsVorNach(m)
  return [q - vor * VIERTEL, q + nach * VIERTEL]
}

/** „14:40 ± 2“ bzw. „14:40 −1/+2“ */
export function slotText(m: Mitteilung): string {
  const { vor, nach } = slotsVorNach(m)
  return vor === nach ? `${m.zeit} ± ${vor}` : `${m.zeit} −${vor}/+${nach}`
}

/** „1.1. 14:40 ± 2 (14:15–15:15)“ */
export function mitteilungText(m: Mitteilung): string {
  const [von, bis] = fenster(m)
  return `${TAG_LABEL(m.tag)} ${slotText(m)} (${uhrzeit(von)}–${uhrzeit(bis)})`
}

/** Text für WhatsApp/SMS */
export function nachrichtText(m: Mitteilung, jahr: number): string {
  const [von, bis] = fenster(m)
  return `Die Sternsinger kommen voraussichtlich am ${wochentagLang(jahr, m.tag)}, ${TAG_LABEL(m.tag)}, zwischen ${uhrzeit(von)} und ${uhrzeit(bis)} Uhr.`
}

export function liegtImFenster(m: Mitteilung, tag: number, min: number): boolean {
  const [von, bis] = fenster(m)
  return m.tag === tag && min >= von && min <= bis
}

/** Mitteilung für eine Gruppe: Mitte, Fenster deckt ersten bis letzten Besuch (mind. ± 2) */
export function gruppenMitteilung(tag: number, erster: number, letzter: number): Omit<Mitteilung, 'erfasst'> {
  const mitte = Math.round((erster + letzter) / 2 / 10) * 10
  const q = viertel(mitte)
  const vor = Math.max(2, Math.ceil((q - erster) / VIERTEL))
  const nach = Math.max(2, Math.ceil((letzter - q) / VIERTEL))
  return { tag, zeit: uhrzeit(mitte), vor, nach }
}

export function zeitstempel(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getDate()}.${d.getMonth() + 1}. ${p(d.getHours())}:${p(d.getMinutes())}`
}
