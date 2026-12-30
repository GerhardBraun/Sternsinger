import type * as XLSXTyp from 'xlsx'
import { neueId, strassenIndex } from './logic'
import type { Haushalt, Strasse } from './types'

type Zelle = string | number | boolean | Date | null
type Zeile = Zelle[]

/** Stadtteile, deren Name im Straßenverzeichnis leer ist */
const ORT_FALLBACK: Record<string, string> = { Fbg: 'Felsberg' }

function text(v: Zelle | undefined): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toLocaleDateString('de-DE')
  return String(v).trim()
}

function zahl(v: Zelle | undefined): number | null {
  if (typeof v === 'number' && isFinite(v)) return v
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim())
  return null
}

let XLSX: typeof XLSXTyp

function blattZeilen(wb: XLSXTyp.WorkBook, name: string): Zeile[] | null {
  const ws = wb.Sheets[name]
  if (!ws) return null
  return XLSX.utils.sheet_to_json<Zeile>(ws, { header: 1, defval: null, raw: true })
}

export interface ImportErgebnis {
  strassen: Strasse[]
  /** Name des gelesenen Straßenverzeichnis-Blatts */
  strassenBlatt: string
  haushalte: Haushalt[]
  /** Jahre der Besuchshistorie, die gefunden wurden */
  jahre: string[]
  uebersprungen: number
  hinweise: string[]
}

export async function excelLesen(datei: File, aktJahr: number): Promise<ImportErgebnis> {
  // SheetJS erst bei Bedarf laden (großes Paket)
  XLSX ??= await import('xlsx')
  const wb = XLSX.read(await datei.arrayBuffer(), { type: 'array', cellDates: true })
  const hinweise: string[] = []

  // ---- Straßenverzeichnis ----
  const svName =
    wb.SheetNames.find((n) => n === 'Straßenverzeichnis') ??
    wb.SheetNames.find((n) => n === 'Straßenverzeichnis (2)') ??
    wb.SheetNames.find((n) => {
      if (/_alt$/i.test(n)) return false
      const kopf = (blattZeilen(wb, n)?.[0] ?? []).map(text)
      return kopf.includes('Bezirk') && kopf.includes('Abk')
    })
  const strassen: Strasse[] = []
  if (!svName) {
    hinweise.push('Kein Straßenverzeichnis gefunden (Blatt mit Spalten „Straße“, „Abk“, „Bezirk“).')
  } else {
    const zeilen = blattZeilen(wb, svName)!
    const kopf = zeilen[0].map(text)
    const iS = kopf.indexOf('Straße')
    const iO = kopf.indexOf('Stadtteil')
    const iA = kopf.indexOf('Abk')
    const iB = kopf.indexOf('Bezirk')
    const iQ = kopf.indexOf('Planquadrat')
    for (const z of zeilen.slice(1)) {
      const name = text(z[iS])
      if (!name) continue
      const ort = text(z[iA])
      strassen.push({
        name,
        ort,
        ortName: text(z[iO]) || ORT_FALLBACK[ort] || ort,
        bezirk: zahl(z[iB]),
        planquadrat: iQ >= 0 ? text(z[iQ]) : '',
      })
    }
  }
  const sIndex = strassenIndex(strassen)

  // ---- Besuche ----
  const bz = blattZeilen(wb, 'Besuche')
  if (!bz) throw new Error('Das Blatt „Besuche“ wurde nicht gefunden.')
  const kopf = bz[0].map(text)
  const idx = (h: string, ab = 0) => kopf.indexOf(h, ab)
  const iName = idx('Name')
  const iVorname = idx('Vorname')
  const iPlz = idx('PLZ')
  const iBez = idx('B', iPlz) // Bezirk (Formel) steht hinter PLZ
  const iStr = idx('Straße')
  const iHnr = idx('HNr')
  const iOrt = idx('Ort')
  const iTel = idx('Telefon')
  const iBem = idx('Bemerkungen')
  const iNot = idx('Notizen')
  if (iName < 0 || iStr < 0) throw new Error('Im Blatt „Besuche“ fehlen die Spalten „Name“ oder „Straße“.')

  // Jahresspalten: „akt“ und alle Zahlen-Überschriften vor „Besuch“/„Name“
  const jahrSpalten: { i: number; jahr: string }[] = []
  for (let i = 0; i < iName; i++) {
    const k = kopf[i]
    if (k === 'akt') jahrSpalten.push({ i, jahr: String(aktJahr) })
    else if (/^\d{4}$/.test(k)) jahrSpalten.push({ i, jahr: k })
  }

  const haushalte: Haushalt[] = []
  let uebersprungen = 0
  const jetzt = Date.now()
  for (const z of bz.slice(1)) {
    const name = text(z[iName])
    if (!name || name.startsWith('*')) {
      uebersprungen++
      continue
    }
    const historie: Record<string, number> = {}
    for (const { i, jahr } of jahrSpalten) {
      const c = zahl(z[i])
      if (c !== null && c !== 0) historie[jahr] = c
    }
    const strasse = text(z[iStr])
    const sv = sIndex.get(strasse)
    const tel = text(z[iTel])
    haushalte.push({
      id: neueId(),
      name,
      vorname: text(z[iVorname]),
      strasse,
      hnr: text(z[iHnr]),
      plz: text(z[iPlz]),
      ort: sv?.ort ?? text(z[iOrt]),
      // Bezirk 0 = Straße nicht im Verzeichnis (Excel-Formel ohne Treffer) → ohne Bezirk
      bezirk: sv?.bezirk ?? (zahl(z[iBez]) || null),
      telefon: tel === '0' ? '' : tel,
      whatsapp: false,
      gestrichen: historie[String(aktJahr)] === 999,
      gestrichenGrund: '',
      pausenstation: false,
      tagesabschluss: false,
      bemerkung: iNot >= 0 ? text(z[iNot]) : '',
      vorjahrHinweis: iBem >= 0 ? text(z[iBem]) : '',
      historie,
      geaendert: jetzt,
    })
  }
  const ohneBezirk = haushalte.filter((h) => h.bezirk === null).length
  if (ohneBezirk) hinweise.push(`${ohneBezirk} Haushalte ohne Bezirk (Straße nicht im Verzeichnis).`)

  return { strassen, strassenBlatt: svName ?? '', haushalte, jahre: jahrSpalten.map((j) => j.jahr), uebersprungen, hinweise }
}

const schluessel = (h: Haushalt) =>
  [h.name, h.vorname, h.strasse, h.hnr].map((s) => s.toLocaleLowerCase('de').trim()).join('|')

/**
 * Importierte Haushalte mit dem Bestand abgleichen: bekannte Haushalte (gleicher Name, Vorname,
 * Straße, Hausnummer) behalten ihre ID und alle in der App gepflegten Angaben; aus Excel werden
 * nur Historie und Vorjahreshinweis übernommen sowie leere Felder ergänzt.
 */
export function abgleichen(bestand: Haushalt[], neu: Haushalt[]): { haushalte: Haushalt[]; neu: number; aktualisiert: number } {
  const map = new Map(bestand.map((h) => [schluessel(h), h]))
  let anzahlNeu = 0
  let aktualisiert = 0
  const ergebnis = [...bestand]
  for (const n of neu) {
    const alt = map.get(schluessel(n))
    if (!alt) {
      ergebnis.push(n)
      anzahlNeu++
      continue
    }
    const i = ergebnis.indexOf(alt)
    ergebnis[i] = {
      ...alt,
      historie: { ...alt.historie, ...n.historie },
      vorjahrHinweis: n.vorjahrHinweis || alt.vorjahrHinweis,
      telefon: alt.telefon || n.telefon,
      bemerkung: alt.bemerkung || n.bemerkung,
      // Bezirk und Stadtteil laut Straßenverzeichnis immer aktualisieren;
      // abweichende Zuordnungen von Hand stehen in „Bezirk fest“ bzw. „Bezirk nur <Jahr>“
      bezirk: n.bezirk,
      ort: n.ort || alt.ort,
      gestrichen: alt.gestrichen || n.gestrichen,
      geaendert: Date.now(),
    }
    aktualisiert++
  }
  return { haushalte: ergebnis, neu: anzahlNeu, aktualisiert }
}
