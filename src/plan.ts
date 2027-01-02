import { liegtImFenster, mitteilungText } from './mitteilung'
import { istBesuch, neueId, TAG_LABEL } from './logic'
import type { Aktion, Haushalt, Plan, PlanEintrag, Teilnahme } from './types'

export const SLOT_MIN = 10

export function minuten(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function uhrzeit(min: number): string {
  const h = Math.floor(min / 60)
  const m = ((min % 60) + 60) % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function slots(e: PlanEintrag): number {
  return e.typ === 'besuch' ? 1 : e.slots
}

export interface TagesZeiten {
  /** Beginn je Eintrag (Minuten seit Mitternacht) */
  zeit: Map<string, number>
  ende: number
  besuche: number
}

/** Zeit je Eintrag: Tagesbeginn + Summe der Slots aller vorangehenden Einträge × 10 min */
export function tagesZeiten(liste: PlanEintrag[], start: string): TagesZeiten {
  let t = minuten(start)
  const zeit = new Map<string, number>()
  let besuche = 0
  for (const e of liste) {
    zeit.set(e.id, t)
    if (e.typ === 'besuch') besuche++
    t += slots(e) * SLOT_MIN
  }
  return { zeit, ende: t, besuche }
}

export interface Verplanung {
  tag: number
  min: number
  eintragId: string
  /** erfolgter Besuch (Zeit aus der Tour) statt geplanter Zeit */
  ist?: boolean
}

/** Geplante Zeit je Haushalt (mehrfach eingeplant → mehrere Einträge) */
export function geplanteZeiten(plan: Plan, aktion: Aktion): Map<string, Verplanung[]> {
  const m = new Map<string, Verplanung[]>()
  for (const d of aktion.tage) {
    const liste = plan.tage[d.tag] ?? []
    const { zeit } = tagesZeiten(liste, d.start)
    for (const e of liste) {
      if (e.typ !== 'besuch') continue
      const v = { tag: d.tag, min: zeit.get(e.id)!, eintragId: e.id }
      m.set(e.haushaltId, [...(m.get(e.haushaltId) ?? []), v])
    }
  }
  return m
}

export function geplantText(v: Verplanung): string {
  return `${TAG_LABEL(v.tag)} ${uhrzeit(v.min)}`
}

/** Hinweise zu einem eingeplanten Besuch (leere Liste = alles in Ordnung) */
export function konflikte(h: Haushalt | undefined, t: Teilnahme | undefined, tag: number, min: number, anzahl: number): string[] {
  const k: string[] = []
  if (!h) return ['Familie nicht gefunden']
  if (h.gestrichen) k.push('gestrichen')
  if (t?.status === 'abgesagt') k.push('abgesagt')
  if (anzahl > 1) k.push(`${anzahl}× eingeplant`)
  const zeiten = t?.zeiten ?? []
  for (const z of zeiten) {
    if (z.art !== 'nein' || z.tag !== tag) continue
    const von = z.von ? minuten(z.von) : 0
    const bis = z.bis ? minuten(z.bis) : 24 * 60
    if (min >= von && min < bis) k.push(z.von || z.bis ? `Ausschluss ${z.von ?? ''}–${z.bis ?? ''}` : 'Tag ausgeschlossen')
  }
  const wuensche = zeiten.filter((z) => z.art === 'wunsch')
  if (wuensche.length) {
    const passt = wuensche.some(
      (z) => z.tag === tag && min >= (z.von ? minuten(z.von) : 0) && min < (z.bis ? minuten(z.bis) : 24 * 60),
    )
    if (!passt)
      k.push(
        'Wunsch: ' +
          wuensche.map((z) => `${TAG_LABEL(z.tag)}${z.von || z.bis ? ` ${z.von ?? ''}–${z.bis ?? ''}` : ''}`).join(', '),
      )
  }
  const mt = t?.mitgeteilt
  if (mt && !liegtImFenster(mt, tag, min)) k.push(`mitgeteilt ${mitteilungText(mt)}`)
  return k
}

// ---------------------------------------------------------------- Verschieben

/** Indizes eines Blocks: die ganze Gruppe oder nur der Eintrag */
export function blockIds(liste: PlanEintrag[], id: string, ganzeGruppe: boolean): string[] {
  const e = liste.find((x) => x.id === id)
  if (!e) return []
  if (!ganzeGruppe || !e.gruppeId) return [id]
  return liste.filter((x) => x.gruppeId === e.gruppeId).map((x) => x.id)
}

export type Ziel =
  | { art: 'vor' | 'nach'; tag: number; eintragId: string }
  | { art: 'gruppe-vor' | 'gruppe-anfang'; tag: number; gruppeId: string }
  | { art: 'ende'; tag: number }

function kopie(plan: Plan): Plan {
  const tage: Plan['tage'] = {}
  for (const [k, v] of Object.entries(plan.tage)) tage[k] = [...v]
  return { ...plan, tage, gruppen: { ...plan.gruppen }, geaendert: Date.now() }
}

/** Gruppen ohne Mitglieder entfernen */
function aufraeumen(plan: Plan): Plan {
  const benutzt = new Set<string>()
  for (const l of Object.values(plan.tage)) for (const e of l) if (e.gruppeId) benutzt.add(e.gruppeId)
  for (const g of Object.keys(plan.gruppen)) if (!benutzt.has(g)) delete plan.gruppen[g]
  return plan
}

/**
 * Einträge an ein Ziel setzen (vorher aus dem Plan entfernen, falls vorhanden).
 * Einzelne Einträge übernehmen die Gruppe des Ziels; ganze Gruppen werden nie in andere Gruppen
 * geschachtelt, sondern vor bzw. hinter die Zielgruppe gesetzt.
 */
export function setzen(plan: Plan, eintraege: PlanEintrag[], ziel: Ziel, alsGruppe: boolean): Plan {
  const p = kopie(plan)
  const ids = new Set(eintraege.map((e) => e.id))
  for (const k of Object.keys(p.tage)) p.tage[k] = p.tage[k].filter((e) => !ids.has(e.id))
  const liste = (p.tage[ziel.tag] ??= [])

  let index = liste.length
  let gruppeId: string | undefined
  if (ziel.art === 'vor' || ziel.art === 'nach') {
    const i = liste.findIndex((e) => e.id === ziel.eintragId)
    if (i < 0) index = liste.length
    else {
      const zielG = liste[i].gruppeId
      if (alsGruppe && zielG) {
        // vor den Anfang bzw. hinter das Ende der Zielgruppe
        const first = liste.findIndex((e) => e.gruppeId === zielG)
        let last = first
        while (last + 1 < liste.length && liste[last + 1].gruppeId === zielG) last++
        index = ziel.art === 'vor' ? first : last + 1
      } else {
        index = ziel.art === 'vor' ? i : i + 1
        gruppeId = zielG
      }
    }
  } else if (ziel.art === 'gruppe-vor' || ziel.art === 'gruppe-anfang') {
    const first = liste.findIndex((e) => e.gruppeId === ziel.gruppeId)
    index = first < 0 ? liste.length : first
    if (ziel.art === 'gruppe-anfang' && !alsGruppe) gruppeId = ziel.gruppeId
  }

  const neu = alsGruppe ? eintraege : eintraege.map((e) => ({ ...e, gruppeId }))
  liste.splice(index, 0, ...neu)
  return aufraeumen(p)
}

export function entfernen(plan: Plan, ids: string[]): Plan {
  const p = kopie(plan)
  const s = new Set(ids)
  for (const k of Object.keys(p.tage)) p.tage[k] = p.tage[k].filter((e) => !s.has(e.id))
  return aufraeumen(p)
}

export function eintragAendern(plan: Plan, id: string, teil: Partial<PlanEintrag>): Plan {
  const p = kopie(plan)
  for (const k of Object.keys(p.tage)) p.tage[k] = p.tage[k].map((e) => (e.id === id ? ({ ...e, ...teil } as PlanEintrag) : e))
  return aufraeumen(p)
}

/** Eintrag um eine Position verschieben; über eine Gruppengrenze hinweg übernimmt er die Gruppe des Nachbarn. */
export function schritt(plan: Plan, tag: number, id: string, richtung: -1 | 1): Plan {
  const l = plan.tage[tag] ?? []
  const i = l.findIndex((e) => e.id === id)
  const nachbar = l[i + richtung]
  if (i < 0 || !nachbar) return plan
  return setzen(plan, [l[i]], { art: richtung < 0 ? 'vor' : 'nach', tag, eintragId: nachbar.id }, false)
}

export function neueGruppe(plan: Plan, titel: string, eintragIds: string[]): Plan {
  const p = kopie(plan)
  const gid = neueId()
  p.gruppen[gid] = { titel }
  const s = new Set(eintragIds)
  for (const k of Object.keys(p.tage)) p.tage[k] = p.tage[k].map((e) => (s.has(e.id) ? { ...e, gruppeId: gid } : e))
  return aufraeumen(p)
}

export function gruppeAufloesen(plan: Plan, gruppeId: string): Plan {
  const p = kopie(plan)
  for (const k of Object.keys(p.tage))
    p.tage[k] = p.tage[k].map((e) => (e.gruppeId === gruppeId ? { ...e, gruppeId: undefined } : e))
  return aufraeumen(p)
}

export function gruppeAendern(plan: Plan, gruppeId: string, teil: Partial<Plan['gruppen'][string]>): Plan {
  const p = kopie(plan)
  p.gruppen[gruppeId] = { ...p.gruppen[gruppeId], ...teil }
  return p
}

export function besuchEintraege(haushaltIds: string[], gruppeId?: string): PlanEintrag[] {
  return haushaltIds.map((haushaltId) => ({ id: neueId(), typ: 'besuch', haushaltId, gruppeId }))
}

// ---------------------------------------------------------------- Vorschlag aus Vorjahr

function codeMinuten(code: number): number {
  return (10 + (Math.floor(code / 10) % 10)) * 60 + (code % 10) * 10
}

/**
 * Plan aus den Besuchscodes eines früheren Jahres vorschlagen: gleiche Tage, gleiche Reihenfolge;
 * Lücken zwischen den Besuchen werden zu Puffern (ab 3 Slots zu Pausen), aufeinanderfolgende
 * Besuche im selben Bezirk zu Gruppen. Nur noch nicht eingeplante, nicht gestrichene, nicht
 * abgesagte Familien; Tage, die nicht aktiv sind, bleiben unberücksichtigt.
 */
export function vorschlagAusJahr(
  plan: Plan,
  aktion: Aktion,
  haushalte: Haushalt[],
  teilnahmen: Map<string, Teilnahme>,
  jahr: string,
  ortsName: (h: Haushalt) => string,
): { plan: Plan; anzahl: number; beginn: Record<number, string> } {
  const p = kopie(plan)
  const verplant = new Set<string>()
  for (const l of Object.values(p.tage)) for (const e of l) if (e.typ === 'besuch') verplant.add(e.haushaltId)
  let anzahl = 0
  const beginn: Record<number, string> = {}
  for (const d of aktion.tage.filter((x) => x.aktiv)) {
    const kandidaten = haushalte
      .filter((h) => !h.geloescht && !h.gestrichen && !verplant.has(h.id))
      .filter((h) => teilnahmen.get(h.id)?.status !== 'abgesagt')
      .filter((h) => {
        const c = h.historie[jahr]
        return istBesuch(c) && c >= 100 && Math.floor(c / 100) === d.tag
      })
      .sort((a, b) => a.historie[jahr] - b.historie[jahr])
    if (!kandidaten.length) continue
    const liste = (p.tage[d.tag] ??= [])
    // leerer Tag: Beginn wie im Vorjahr, damit die Zeiten übereinstimmen
    if (!liste.length) beginn[d.tag] = uhrzeit(codeMinuten(kandidaten[0].historie[jahr]))
    let vorher: number | null = null
    let gruppeId: string | undefined
    let gruppeBezirk: number | null | undefined
    for (const h of kandidaten) {
      const m = codeMinuten(h.historie[jahr])
      if (vorher !== null) {
        const luecke = (m - vorher) / SLOT_MIN - 1
        if (luecke > 0) {
          liste.push({ id: neueId(), typ: luecke >= 3 ? 'pause' : 'puffer', slots: luecke })
          gruppeBezirk = undefined
        }
      }
      if (h.bezirk !== gruppeBezirk) {
        gruppeId = neueId()
        gruppeBezirk = h.bezirk
        p.gruppen[gruppeId] = { titel: `${ortsName(h)} · Bezirk ${h.bezirk ?? '–'}` }
      }
      liste.push({ id: neueId(), typ: 'besuch', haushaltId: h.id, gruppeId })
      vorher = m
      anzahl++
    }
    // Gruppen mit nur einer Familie wieder auflösen
    const groesse = new Map<string, number>()
    for (const e of liste) if (e.gruppeId) groesse.set(e.gruppeId, (groesse.get(e.gruppeId) ?? 0) + 1)
    for (let i = 0; i < liste.length; i++) {
      const g = liste[i].gruppeId
      if (g && groesse.get(g) === 1) liste[i] = { ...liste[i], gruppeId: undefined }
    }
  }
  return { plan: aufraeumen(p), anzahl, beginn }
}

