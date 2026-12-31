import { abschnittKey, type PlanErgebnis } from './bezirksplan'
import { minuten } from './plan'
import type { BezirksPlan, Mitteilung, Teilnahme } from './types'

/**
 * Eine mitgeteilte Uhrzeit wird zur neuen geplanten Zeit (Benutzerentscheidung 31.12.):
 * Ankerzeit = mitgeteilte Zeit, fest im Abschnitt des mitgeteilten Tages (bisheriger Abschnitt, wenn er
 * an diesem Tag liegt, sonst BEZ.TAG.0), und der Besuch wird dort nach der Uhrzeit einsortiert.
 */
export function mitteilungAlsPlan(
  t: Teilnahme,
  m: Mitteilung,
  erg: PlanErgebnis,
  bp: BezirksPlan,
  /** Vergleichszeiten der anderen Besuche (Tour: voraussichtliche Zeiten); sonst die geplanten */
  vergleich?: Map<string, number>,
): { t: Teilnahme; bp: BezirksPlan | null } {
  const hid = t.haushaltId
  const uebernommen = { ...t, anker: m.zeit, mitteilungUebernommen: m.erfasst }
  const z = erg.zuordnung.get(hid)
  const bez = z?.bez ?? erg.bezirkVon.get(hid) ?? null
  if (bez === null) return { t: uebernommen, bp: null }
  const num = z && z.tag === m.tag ? z.num : 0
  const fest = num > 0 ? { tag: m.tag, num, teil: true } : { tag: m.tag, num: 0 }
  const key = abschnittKey(bez, m.tag, num)
  const abschnitt = erg.tage.find((d) => d.tag === m.tag)?.abschnitte.find((a) => a.key === key)
  const andere = (abschnitt?.besuche ?? []).filter((b) => b.haushaltId !== hid)
  const ankerMin = minuten(m.zeit)
  let i = andere.findIndex((b) => (vergleich?.get(b.haushaltId) ?? b.min) > ankerMin)
  if (i < 0) i = andere.length
  const ids = andere.map((b) => b.haushaltId)
  ids.splice(i, 0, hid)
  return { t: { ...uebernommen, fest }, bp: { ...bp, reihenfolge: { ...bp.reihenfolge, [key]: ids } } }
}

/** Muss die Mitteilung noch in den Plan übernommen werden? (ältere Stände: nur, wenn noch keine Ankerzeit gesetzt ist) */
export function mitteilungOffen(t: Teilnahme): 'uebernehmen' | 'nur-merken' | null {
  if (!t.mitgeteilt || t.mitteilungUebernommen === t.mitgeteilt.erfasst) return null
  if (t.mitteilungUebernommen === undefined && t.anker) return 'nur-merken'
  return 'uebernehmen'
}
