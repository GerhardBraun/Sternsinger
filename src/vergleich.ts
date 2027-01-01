import type * as XLSXTyp from 'xlsx'
import type { Ergebnis } from './auswertung'
import type { Vorjahr } from './types'

type Zelle = string | number | Date | null | undefined

const zahl = (c: Zelle): number | undefined =>
  typeof c === 'number' && Number.isFinite(c) ? Math.round(c * 100) / 100 : undefined

/** Tag im Januar aus der Zeilenbeschriftung („01.01.2016“ als Datum, Text oder Excel-Seriennummer) */
function tagAusBeschriftung(c: Zelle): number | undefined {
  if (c instanceof Date) return c.getMonth() === 0 ? c.getDate() : undefined
  if (typeof c === 'number' && c > 30000 && c < 80000) {
    const d = new Date(Math.round((c - 25569) * 86400000))
    return d.getUTCMonth() === 0 ? d.getUTCDate() : undefined
  }
  const m = /^(\d{1,2})\.0?1\./.exec(String(c ?? '').trim())
  return m ? Number(m[1]) : undefined
}

const text = (c: Zelle) => String(c ?? '').trim().toLowerCase()

/**
 * Blatt „Ergebnisse“: Zeile mit den Jahreszahlen, darunter je Tag (Beschriftung = Datum im Januar) die Sammlung,
 * „Weiteres“, „Bank&Barkasse“, „Kollekte Sa/So/6.1.“ und nach „Anzahl Besuche“ die Besuche je Tag.
 * Summen- und Differenzzeilen werden nicht übernommen, sondern neu berechnet.
 */
export function vorjahreAusZeilen(zeilen: Zelle[][]): Vorjahr[] {
  const kopf = zeilen.findIndex((z) => z.filter((c) => typeof c === 'number' && c >= 1990 && c <= 2100 && Number.isInteger(c)).length >= 3)
  if (kopf < 0) throw new Error('Im Blatt „Ergebnisse“ wurde keine Zeile mit Jahreszahlen gefunden.')
  const spalten = zeilen[kopf]
    .map((c, i) => [i, c] as const)
    .filter(([, c]) => typeof c === 'number' && c >= 1990 && c <= 2100)
    .map(([i, c]) => ({ i, jahr: c as number }))
  const jahre = new Map(spalten.map((s) => [s.jahr, { jahr: s.jahr, tage: {}, besuche: {}, geaendert: Date.now() } as Vorjahr]))
  let bereich: 'sammlung' | 'besuche' | 'ende' = 'sammlung'
  // nach „Diff Maximum“ folgt ohne Beschriftung die Summenzeile der Besuche (von Hand korrigiert, gilt vor der Summe der Tage)
  let summenzeileErwartet = false
  for (const z of zeilen.slice(kopf + 1)) {
    const a = text(z[0])
    if (/^diff maximum/.test(a)) {
      summenzeileErwartet = true
      continue
    }
    if (summenzeileErwartet && !a) {
      const werte = spalten.map(({ i }) => zahl(z[i]))
      if (werte.some((w) => w !== undefined)) {
        summenzeileErwartet = false
        if (werte.every((w) => w === undefined || Number.isInteger(w)))
          spalten.forEach(({ jahr }, k) => {
            if (werte[k] !== undefined) jahre.get(jahr)!.besucheGesamt = werte[k]
          })
        continue
      }
    }
    if (/^anzahl besuche/.test(a)) {
      bereich = 'besuche'
      continue
    }
    if (/^pausen/.test(a)) {
      bereich = 'ende'
      continue
    }
    if (bereich === 'ende') continue
    const tag = tagAusBeschriftung(z[0])
    for (const { i, jahr } of spalten) {
      const v = jahre.get(jahr)!
      const w = zahl(z[i])
      if (w === undefined) continue
      if (tag && tag >= 1 && tag <= 6) {
        if (bereich === 'sammlung') v.tage[tag] = w
        else v.besuche[tag] = w
      } else if (bereich === 'sammlung') {
        if (a === 'weiteres') v.weiteres = w
        else if (/^bank/.test(a)) v.bank = w
        else if (a === 'kollekte sa') v.kollekteSa = w
        else if (a === 'kollekte so') v.kollekteSo = w
        else if (/^kollekte 6/.test(a)) v.kollekte6 = w
      }
    }
  }
  return [...jahre.values()].filter(
    (v) => Object.keys(v.tage).length || Object.keys(v.besuche).length || v.weiteres || v.bank || v.kollekteSa || v.kollekteSo || v.kollekte6,
  )
}

let XLSX: typeof XLSXTyp | undefined

export async function vorjahreLesen(datei: File): Promise<Vorjahr[]> {
  XLSX ??= await import('xlsx')
  const wb = XLSX.read(await datei.arrayBuffer(), { type: 'array', cellDates: true })
  const name = wb.SheetNames.find((n) => /^ergebnisse$/i.test(n.trim())) ?? wb.SheetNames.find((n) => /ergebnis/i.test(n))
  if (!name) throw new Error('Die Excel-Datei hat kein Blatt „Ergebnisse“.')
  return vorjahreAusZeilen(XLSX.utils.sheet_to_json<Zelle[]>(wb.Sheets[name], { header: 1, defval: null, raw: true }))
}

/** Vergleichbare Kennzahlen eines Jahres */
export interface Kennzahlen {
  jahr: number
  tage: Record<number, number>
  sammlung: number
  weiteres: number
  bank: number
  kollekteSaSo: number
  kollekte6: number
  /** wie im Excel-Blatt: alles einschließlich Kollekte Sa/So */
  gesamt: number
  /** an das Hilfswerk (ohne Kollekte Sa/So) */
  hilfswerk: number
  besuche: Record<number, number>
  besucheGesamt: number
  /** Sammlung (Tage + Weiteres) je Besuch */
  jeBesuch?: number
  aktuell?: boolean
}

const r2 = (x: number) => Math.round(x * 100) / 100
const summe = (o: Record<number, number>) => Object.values(o).reduce((s, x) => s + x, 0)

export function kennzahlenVorjahr(v: Vorjahr): Kennzahlen {
  const sammlung = r2(summe(v.tage) + (v.weiteres ?? 0))
  const kollekteSaSo = r2((v.kollekteSa ?? 0) + (v.kollekteSo ?? 0))
  const hilfswerk = r2(sammlung + (v.bank ?? 0) + (v.kollekte6 ?? 0))
  const besucheGesamt = v.besucheGesamt ?? summe(v.besuche)
  return {
    jahr: v.jahr,
    tage: v.tage,
    sammlung,
    weiteres: v.weiteres ?? 0,
    bank: v.bank ?? 0,
    kollekteSaSo,
    kollekte6: v.kollekte6 ?? 0,
    gesamt: r2(hilfswerk + kollekteSaSo),
    hilfswerk,
    besuche: v.besuche,
    besucheGesamt,
    jeBesuch: besucheGesamt ? r2(summe(v.tage) / besucheGesamt) : undefined,
  }
}

/** „Jahr abschließen“: die laufenden Zahlen als festes Vorjahr */
export function alsVorjahr(k: Kennzahlen): Vorjahr {
  return {
    jahr: k.jahr,
    tage: { ...k.tage },
    weiteres: k.weiteres || undefined,
    bank: k.bank || undefined,
    kollekteSa: k.kollekteSaSo || undefined,
    kollekte6: k.kollekte6 || undefined,
    besuche: { ...k.besuche },
    besucheGesamt: k.besucheGesamt,
    quelle: 'app',
    geaendert: Date.now(),
  }
}

export function kennzahlenAktuell(jahr: number, e: Ergebnis): Kennzahlen {
  const tage = Object.fromEntries(e.tage.filter((t) => t.zaehlungen).map((t) => [t.tag, t.bar]))
  const besuche = Object.fromEntries(e.tage.filter((t) => t.besuche).map((t) => [t.tag, t.besuche]))
  const bar = summe(tage)
  const sammlung = r2(bar + e.sonstig)
  const besucheGesamt = summe(besuche)
  return {
    jahr,
    tage,
    sammlung,
    weiteres: e.sonstig,
    bank: e.ueberweisungen,
    kollekteSaSo: e.kollekteSaSo,
    kollekte6: e.kollekte6,
    gesamt: r2(e.sammelergebnis + e.kollekteSaSo),
    hilfswerk: e.sammelergebnis,
    besuche,
    besucheGesamt,
    // Ø nur über gezählte Tage
    jeBesuch: (() => {
      const n = e.tage.filter((t) => t.zaehlungen).reduce((s, t) => s + t.besuche, 0)
      return n ? r2(bar / n) : undefined
    })(),
    aktuell: true,
  }
}
