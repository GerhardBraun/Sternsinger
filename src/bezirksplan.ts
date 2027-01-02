import { haushaltVergleich } from './logic'
import { minuten } from './plan'
import type { Aktion, BezirksPlan, Haushalt, Strasse, Teilnahme } from './types'

/*
 * Regelbasierte Planung (Projektplan, „Skizze des Planungssystems“):
 * - Bezirk je Familie: Bezirk(Jahr) → Bezirk(0) → Straßenverzeichnis
 * - Abschnitt BEZ.TAG.NUM; Zuordnung TAG.NUM: fest („hier einordnen“) oder kleinster erlaubter Wert
 * - Zeiten im Abschnitt von Ankerzeiten aus, Zeitrahmen, Sortierung der Abschnitte im Tag
 */

export const SLOT = 10

export const abschnittKey = (bez: number, tag: number, num: number) => `${bez}.${tag}.${num}`
export const tagNum = (tag: number, num: number) => `${tag}.${num}`

/** „1.2“, „1,2“, „1 2“ oder „2“ (= 2.0) → Tag und Nummer des Teilabschnitts */
export function abschnittLesen(s: string): { tag: number; num: number } | null {
  const m = s.trim().match(/^(\d)(?:\s*[.,\s]\s*(\d{1,2}))?$/)
  if (!m) return null
  const tag = Number(m[1])
  if (tag < 1 || tag > 6) return null
  return { tag, num: m[2] ? Number(m[2]) : 0 }
}

/** Besuche unter einer Adresse: dieses Jahr > alle Jahre > 1 */
export function anzahlBesuche(h: Pick<Haushalt, 'besucheFest'> | undefined, t: Pick<Teilnahme, 'besuche'> | undefined): number {
  // 0 = kein Besuch (z. B. nur Überweisung): Adresse bleibt im Bestand, wird aber nicht eingeplant
  const n = t?.besuche ?? h?.besucheFest ?? 1
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 1
}

/** Für die Zählung: die beim Erfassen festgehaltene Zahl, sonst die jetzt geltende */
export function erfassteBesuche(h: Haushalt | undefined, t: Teilnahme | undefined): number {
  const n = t?.besucht?.anzahl
  return n !== undefined && Number.isFinite(n) && n >= 0 ? Math.floor(n) : anzahlBesuche(h, t)
}

/** Summe der Besuche eines Abschnitts (mehrere Besuche unter einer Adresse zählen einzeln) */
export const besuchZahl = (a: { besuche: { anzahl?: number }[] }) => a.besuche.reduce((n, b) => n + (b.anzahl ?? 1), 0)

/** Bezirk nach der dreistufigen Fallback-Hierarchie */
export function effektiverBezirk(h: Haushalt, t: Teilnahme | undefined, strassen: Map<string, Strasse>): number | null {
  if (t?.bezirk !== undefined && t.bezirk !== null) return t.bezirk
  if (h.bezirkFest !== undefined && h.bezirkFest !== null) return h.bezirkFest
  const b = strassen.get(h.strasse)?.bezirk ?? h.bezirk
  return b ? b : null // 0 = ohne Bezirk
}

/** Tage, an denen der Bezirk besucht wird (Standard: alle aktiven Tage) */
export function besuchsTage(bp: BezirksPlan, aktion: Aktion, bez: number): number[] {
  const aktiv = aktion.tage.filter((d) => d.aktiv).map((d) => d.tag)
  const v = bp.bezirke[bez]?.visitDays
  return v ? aktiv.filter((t) => v.includes(t)) : aktiv
}

/** Schließen die Wunsch- und Ausschlusszeiten diesen Tag aus? */
export function tagAusgeschlossen(t: Teilnahme | undefined, tag: number): boolean {
  const zeiten = t?.zeiten ?? []
  if (zeiten.some((z) => z.art === 'nein' && z.tag === tag && !z.von && !z.bis)) return true
  const wunschTage = zeiten.filter((z) => z.art === 'wunsch').map((z) => z.tag)
  return wunschTage.length > 0 && !wunschTage.includes(tag)
}

/** Familie wird für die Planung berücksichtigt */
export function planbar(h: Haushalt, t: Teilnahme | undefined): boolean {
  return !h.geloescht && !h.gestrichen && t?.status !== 'abgesagt' && anzahlBesuche(h, t) > 0
}

export interface Zuordnung {
  bez: number
  tag: number
  num: number
}

/**
 * Bis auf Weiteres gibt es nur Abschnitte BEZ.TAG.0 (Benutzerentscheidung 30.12.).
 * Gesperrt ist ein Tag, wenn „TAG.0“ in der Sperrliste steht.
 */
export function gesperrteTage(t: Teilnahme | undefined): Set<number> {
  return new Set((t?.gesperrt ?? []).filter((s) => s.endsWith('.0')).map((s) => Number(s.split('.')[0])))
}

/** erlaubte Tage: Besuchstage des Bezirks, nicht durch Wunsch-/Ausschlusszeiten ausgeschlossen, nicht gesperrt */
export function erlaubteTage(t: Teilnahme | undefined, tage: number[]): number[] {
  const gesperrt = gesperrteTage(t)
  return [...tage].sort((a, b) => a - b).filter((tag) => !tagAusgeschlossen(t, tag) && !gesperrt.has(tag))
}

/**
 * Möglichst wenige Abschnitte je Bezirk (Benutzerprinzip 30.12.): zu den schon feststehenden Tagen
 * die kleinste Zahl weiterer Tage wählen, sodass jede Familie mindestens einen erlaubten Tag hat;
 * bei gleicher Zahl die früheren Tage. Familien ohne erlaubten Tag bleiben unberücksichtigt.
 */
export function wenigsteTage(vorhanden: Set<number>, erlaubt: number[][]): Set<number> {
  const offen = erlaubt.filter((e) => e.length && !e.some((t) => vorhanden.has(t)))
  const kandidaten = [...new Set(offen.flat())].sort((a, b) => a - b)
  let best: number[] | null = null
  for (let maske = 0; maske < 1 << kandidaten.length; maske++) {
    const wahl = kandidaten.filter((_, i) => maske & (1 << i))
    if (best && wahl.length > best.length) continue
    if (!offen.every((e) => e.some((t) => wahl.includes(t)))) continue
    if (!best || wahl.length < best.length || wahl.join(',') < best.join(',')) best = wahl
  }
  return new Set([...vorhanden, ...(best ?? [])])
}

/**
 * Zuordnung ohne Sperren: fest oder kleinster erlaubter Tag (in berechnePlan ergänzt um
 * „möglichst wenige Abschnitte je Bezirk“).
 * Familien mit Sperren werden in berechnePlan in einem zweiten Durchgang zugeordnet.
 */
export function zuordnen(t: Teilnahme | undefined, tage: number[], bez: number): Zuordnung | null {
  // Teilabschnitte (NUM > 0) nur, wenn ausdrücklich über eine Ankerzeit am selben Tag angelegt
  if (t?.fest) return { bez, tag: t.fest.tag, num: t.fest.teil ? t.fest.num : 0 }
  const tag = erlaubteTage(t, tage)[0]
  return tag === undefined ? null : { bez, tag, num: 0 }
}

export interface PlanBesuch {
  haushaltId: string
  /** geplante Zeit (Minuten, auch > 24 h) */
  min: number
  /** Slots, die dieser Besuch belegt (Anzahl Besuche + Puffer) */
  slots: number
  /** Besuche unter dieser Adresse (Standard 1) */
  anzahl: number
  anker: boolean
  /** Lücke (> 0) bzw. Überlappung (< 0) in Minuten vor dieser Ankerzeit */
  abweichung?: number
}

export interface Abschnitt {
  key: string
  bez: number
  tag: number
  num: number
  besuche: PlanBesuch[]
  /** true = Zeitrahmen aus Ankerzeiten; false = nur Dauer, angehängt */
  terminiert: boolean
  start: number
  ende: number
  /** Abstand zum vorhergehenden Abschnitt des Tages (> 0 Lücke, < 0 Überlappung) */
  uebergang?: number
}

export interface Tagesplan {
  tag: number
  abschnitte: Abschnitt[]
}

export interface PlanErgebnis {
  tage: Tagesplan[]
  zuordnung: Map<string, Zuordnung & { min: number }>
  bezirkVon: Map<string, number | null>
  /** Familien ohne erlaubten Tag bzw. ohne Bezirk */
  nichtEinplanbar: string[]
  /** alle planbaren Familien je Bezirk in Standardreihenfolge */
  mitglieder: Map<number, string[]>
}

/** Reihenfolge eines Abschnitts: gespeicherte Folge, fehlende in Standardreihenfolge angehängt */
export function ordnen(ids: string[], gespeichert: string[] | undefined): string[] {
  if (!gespeichert) return ids
  const da = new Set(ids)
  const vorne = [...new Set(gespeichert)].filter((id) => da.has(id))
  const gesehen = new Set(vorne)
  return [...vorne, ...ids.filter((id) => !gesehen.has(id))]
}

/** Zeiten innerhalb eines Abschnitts aus Ankerzeiten (relativ, wenn keine) */
export function abschnittsZeiten(
  ids: string[],
  tMap: Map<string, Teilnahme>,
  anzahl: (id: string) => number = () => 1,
): { besuche: PlanBesuch[]; terminiert: boolean } {
  // mehrere Besuche unter einer Adresse belegen je einen Slot
  const slots = ids.map((id) => Math.max(0, anzahl(id) + (tMap.get(id)?.puffer ?? 0)))
  // eine negative Pufferzeit darf den Besuch selbst nicht auslöschen, wirkt aber auf den Abstand
  const schritt = ids.map((id) => anzahl(id) + (tMap.get(id)?.puffer ?? 0))
  const offset: number[] = []
  let o = 0
  for (let i = 0; i < ids.length; i++) {
    offset.push(o)
    o += schritt[i] * SLOT
  }
  const ankerMin = ids.map((id) => {
    const a = tMap.get(id)?.anker
    return a ? minuten(a) : null
  })
  const ankerIdx = ankerMin.map((a, i) => (a !== null ? i : -1)).filter((i) => i >= 0)
  const besuche: PlanBesuch[] = ids.map((haushaltId, i) => ({ haushaltId, min: offset[i], slots: slots[i], anzahl: anzahl(haushaltId), anker: ankerMin[i] !== null }))
  if (!ankerIdx.length) return { besuche, terminiert: false }
  let vorher = -1
  for (let i = 0; i < ids.length; i++) {
    if (ankerMin[i] !== null) {
      if (vorher >= 0) besuche[i].abweichung = ankerMin[i]! - (ankerMin[vorher]! + offset[i] - offset[vorher])
      besuche[i].min = ankerMin[i]!
      vorher = i
    } else if (vorher >= 0) {
      besuche[i].min = ankerMin[vorher]! + offset[i] - offset[vorher]
    } else {
      const n = ankerIdx[0]
      besuche[i].min = ankerMin[n]! - (offset[n] - offset[i])
    }
  }
  return { besuche, terminiert: true }
}

export function berechnePlan(
  aktion: Aktion,
  bp: BezirksPlan,
  haushalte: Haushalt[],
  tMap: Map<string, Teilnahme>,
  strassen: Map<string, Strasse>,
): PlanErgebnis {
  const hById = new Map(haushalte.map((h) => [h.id, h]))
  const bezirkVon = new Map<string, number | null>()
  const mitglieder = new Map<number, string[]>()
  const nichtEinplanbar: string[] = []
  const gruppen = new Map<string, string[]>() // Abschnitt-Key → Familien (Standardreihenfolge)
  const zuordnung = new Map<string, Zuordnung & { min: number }>()

  const sortiert = haushalte
    .filter((h) => planbar(h, tMap.get(h.id)))
    .map((h) => ({ h, bez: effektiverBezirk(h, tMap.get(h.id), strassen) }))
    .sort((a, b) => (a.bez ?? 9999) - (b.bez ?? 9999) || haushaltVergleich(a.h, b.h))

  const rang = new Map(sortiert.map((x, i) => [x.h.id, i]))
  const setzen = (id: string, z: Zuordnung) => {
    const key = abschnittKey(z.bez, z.tag, z.num)
    gruppen.set(key, [...(gruppen.get(key) ?? []), id])
    zuordnung.set(id, { ...z, min: 0 })
  }
  const zweiterDurchgang: { id: string; bez: number }[] = []
  const frei = new Map<number, { id: string; erlaubt: number[] }[]>() // ohne fest/Sperre, je Bezirk

  // 1. Durchgang: feste Zuordnungen und Familien ohne Sperre (kleinster erlaubter Tag)
  for (const { h, bez } of sortiert) {
    bezirkVon.set(h.id, bez)
    if (bez === null) {
      nichtEinplanbar.push(h.id)
      continue
    }
    mitglieder.set(bez, [...(mitglieder.get(bez) ?? []), h.id])
    const t = tMap.get(h.id)
    if (!t?.fest && gesperrteTage(t).size) {
      zweiterDurchgang.push({ id: h.id, bez })
      continue
    }
    if (t?.fest) {
      setzen(h.id, zuordnen(t, [], bez)!)
      continue
    }
    const erlaubt = erlaubteTage(t, besuchsTage(bp, aktion, bez))
    if (!erlaubt.length) nichtEinplanbar.push(h.id)
    else frei.set(bez, [...(frei.get(bez) ?? []), { id: h.id, erlaubt }])
  }
  // freie Familien: möglichst wenige Abschnitte je Bezirk, dann jeweils der früheste gewählte Tag.
  // Nur ihre eigenen Wunsch-/Ausschlusszeiten zählen: von Hand festgelegte Besuche (Abschnittsfeld, ⊕,
  // Ankerzeit) ziehen freie Besuche nicht mit – diese bleiben im bisherigen Standardabschnitt (Benutzer 30.12.)
  for (const [bez, liste] of frei) {
    const tage = wenigsteTage(new Set(), liste.map((x) => x.erlaubt))
    for (const { id, erlaubt } of liste) setzen(id, { bez, tag: erlaubt.find((t) => tage.has(t))!, num: 0 })
  }

  // 2. Durchgang: herausgenommene Familien → bestehender Abschnitt des Bezirks mit der kleinsten
  // erlaubten Tageszahl; gibt es keinen, neuer Abschnitt mit der kleinsten erlaubten Tageszahl
  for (const { id, bez } of zweiterDurchgang) {
    const erlaubt = erlaubteTage(tMap.get(id), besuchsTage(bp, aktion, bez))
    const bestehend = erlaubt.find((tag) => gruppen.has(abschnittKey(bez, tag, 0)))
    const tag = bestehend ?? erlaubt[0]
    if (tag === undefined) nichtEinplanbar.push(id)
    else setzen(id, { bez, tag, num: 0 })
  }
  // Standardreihenfolge innerhalb jedes Abschnitts wiederherstellen
  for (const [key, ids] of gruppen) gruppen.set(key, [...ids].sort((a, b) => rang.get(a)! - rang.get(b)!))

  const tage: Tagesplan[] = []
  const tagNummern = new Set<number>(aktion.tage.filter((d) => d.aktiv).map((d) => d.tag))
  for (const k of gruppen.keys()) tagNummern.add(Number(k.split('.')[1]))
  for (const tag of [...tagNummern].sort((a, b) => a - b)) {
    const beginn = minuten(aktion.tage.find((d) => d.tag === tag)?.start ?? '10:00')
    const abschnitte: Abschnitt[] = []
    for (const [key, ids] of gruppen) {
      const [bez, t, num] = key.split('.').map(Number)
      if (t !== tag) continue
      const geordnet = ordnen(ids, bp.reihenfolge[key])
      const { besuche, terminiert } = abschnittsZeiten(geordnet, tMap, (id) => anzahlBesuche(hById.get(id), tMap.get(id)))
      const start = besuche.length ? besuche[0].min : 0
      const letzter = besuche[besuche.length - 1]
      const ende = letzter ? letzter.min + Math.max(1, letzter.slots) * SLOT : start
      abschnitte.push({ key, bez, tag, num, besuche, terminiert, start, ende })
    }
    // Reihenfolge: Sortierleiste, sonst Standard (Teilabschnitte nach Bezirk/Nummer, dann die .0 nach Bezirk).
    // Abschnitte ohne Ankerzeit schließen an den vorigen an; mit Ankerzeit behalten sie ihre Zeiten
    // (Lücke/Überlappung zum vorigen Abschnitt wird markiert).
    const nachKey = new Map(abschnitte.map((a) => [a.key, a]))
    const folge = abschnittsFolge(abschnitte.map((a) => a.key), bp.abschnittFolge?.[tag]).map((k) => nachKey.get(k)!)
    let cursor = beginn
    for (let i = 0; i < folge.length; i++) {
      const a = folge[i]
      if (!a.terminiert) {
        const dauer = a.ende - a.start
        for (const b of a.besuche) b.min += cursor - a.start
        a.start = cursor
        a.ende = cursor + dauer
      }
      if (i > 0) a.uebergang = a.start - folge[i - 1].ende
      cursor = a.ende
    }
    for (const a of folge) for (const b of a.besuche) zuordnung.set(b.haushaltId, { bez: a.bez, tag: a.tag, num: a.num, min: b.min })
    tage.push({ tag, abschnitte: folge })
  }
  return { tage, zuordnung, bezirkVon, nichtEinplanbar, mitglieder }
}

/** Standardfolge eines Tages: Teilabschnitte (NUM > 0) nach Bezirk und Nummer, dann die .0 nach Bezirk */
export function standardFolge(keys: string[]): string[] {
  const teil = (k: string) => k.split('.').map(Number)
  return [...keys].sort((x, y) => {
    const [bx, , nx] = teil(x)
    const [by, , ny] = teil(y)
    return (nx === 0 ? 1 : 0) - (ny === 0 ? 1 : 0) || bx - by || nx - ny
  })
}

/**
 * Folge nach der Sortierleiste: die dort genannten Abschnitte in deren Reihenfolge auf den Plätzen,
 * die sie in der Standardfolge einnehmen; nicht genannte (neue) bleiben an ihrem Standardplatz.
 */
export function abschnittsFolge(keys: string[], gespeichert: string[] | undefined): string[] {
  const std = standardFolge(keys)
  if (!gespeichert?.length) return std
  const rang = new Map(gespeichert.map((k, i) => [k, i]))
  const bekannt = std.filter((k) => rang.has(k)).sort((a, b) => rang.get(a)! - rang.get(b)!)
  let i = 0
  return std.map((k) => (rang.has(k) ? bekannt[i++] : k))
}

// ---------------------------------------------------------------- Kürzel

/**
 * Zeiteingabe als Kürzel wie in Excel: „42“ = 14:20 (Tag bleibt), „96“ = 20:00, „99“ = 20:30,
 * „352“ = 3.1. 15:20; außerdem „14:20“, „1420“, „14.20“.
 */
export function kuerzelLesen(eingabe: string): { tag?: number; min: number } | null {
  const s = eingabe.trim().replace('.', ':')
  let m: RegExpExecArray | null
  if ((m = /^(\d{1,2}):(\d{2})$/.exec(s))) return { min: Number(m[1]) * 60 + Number(m[2]) }
  if (/^\d{2}$/.test(s)) return { min: (10 + Number(s[0])) * 60 + Number(s[1]) * 10 }
  if (/^\d{3}$/.test(s)) {
    const tag = Number(s[0])
    if (tag < 1 || tag > 6) return null
    return { tag, min: (10 + Number(s[1])) * 60 + Number(s[2]) * 10 }
  }
  if (/^\d{4}$/.test(s)) return { min: Number(s.slice(0, 2)) * 60 + Number(s.slice(2)) }
  return null
}
