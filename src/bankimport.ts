import type * as XLSXTyp from 'xlsx'
import { strassenAnzeige, suchText } from './logic'
import type { Buchung, Haushalt } from './types'

/** Eine Gutschrift aus der Datei, noch nicht übernommen */
export interface RohBuchung {
  id: string
  datum: string
  betrag: number
  name: string
  zweck: string
  buchungstext?: string
  vorgemerkt?: boolean
}

export interface BankDatei {
  buchungen: RohBuchung[]
  /** Zeilen mit Belastung (negativ) – nicht übernommen */
  lastschriften: number
  /** Blatt bzw. Format */
  quelle: string
}

/** Stichwörter, die eine Gutschrift als Sternsinger-Spende kennzeichnen */
export const STICHWORT = /sternsing|dreik(o|ö)nig|kindermission|c\s*\+\s*m\s*\+\s*b|spende/i

type Zelle = string | number | Date | null | undefined

/* ---------- Spaltenerkennung (Sparkasse CSV-CAMT, CSV-MT940, neuere Exporte, Excel) ---------- */

const SPALTEN: Record<'datum' | 'valuta' | 'text' | 'zweck' | 'name' | 'betrag' | 'info', RegExp> = {
  datum: /^buchungs(tag|datum)$/i,
  valuta: /^valuta(datum)?$/i,
  text: /^(buchungstext|umsatzart)$/i,
  zweck: /^verwendungszweck$/i,
  name: /^(beguenstigter\/zahlungspflichtiger|begünstigter\/zahlungspflichtiger|name zahlungsbeteiligter|zahlungspflichtiger|auftraggeber|name)$/i,
  betrag: /^betrag( \(eur\))?$/i,
  info: /^info$/i,
}

function kopfFinden(zeilen: Zelle[][]): { zeile: number; idx: Record<keyof typeof SPALTEN, number> } | null {
  for (let z = 0; z < Math.min(zeilen.length, 30); z++) {
    const kopf = zeilen[z].map((c) => String(c ?? '').trim())
    const idx = Object.fromEntries(
      Object.entries(SPALTEN).map(([k, re]) => [k, kopf.findIndex((c) => re.test(c))]),
    ) as Record<keyof typeof SPALTEN, number>
    if (idx.datum >= 0 && idx.betrag >= 0 && (idx.zweck >= 0 || idx.name >= 0)) return { zeile: z, idx }
  }
  return null
}

const p2 = (n: number) => String(n).padStart(2, '0')

export function datumLesen(c: Zelle): string | null {
  if (c instanceof Date) return `${c.getFullYear()}-${p2(c.getMonth() + 1)}-${p2(c.getDate())}`
  if (typeof c === 'number' && c > 30000 && c < 80000) {
    // Excel-Seriennummer
    const d = new Date(Math.round((c - 25569) * 86400000))
    return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`
  }
  const s = String(c ?? '').trim()
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(s)
  if (m) {
    const j = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    return `${j}-${p2(Number(m[2]))}-${p2(Number(m[1]))}`
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return null
}

export function betragAusText(c: Zelle): number | null {
  if (typeof c === 'number') return Math.round(c * 100) / 100
  const s = String(c ?? '').trim().replace(/\s|€|EUR/gi, '')
  if (!s) return null
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s
  const n = Number(norm)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

function kurz(s: string) {
  return suchText(s).replace(/\s+/g, ' ').trim()
}

/** Zeilen (inkl. Kopf) → Gutschriften; gleiche Buchungen bekommen eine laufende Nummer */
export function buchungenAusZeilen(zeilen: Zelle[][], quelle: string): BankDatei | null {
  const k = kopfFinden(zeilen)
  if (!k) return null
  const { idx } = k
  const wert = (z: Zelle[], i: number) => (i >= 0 ? z[i] : null)
  const l: RohBuchung[] = []
  const zaehler = new Map<string, number>()
  let lastschriften = 0
  for (const z of zeilen.slice(k.zeile + 1)) {
    const datum = datumLesen(wert(z, idx.datum)) ?? datumLesen(wert(z, idx.valuta))
    const betrag = betragAusText(wert(z, idx.betrag))
    if (!datum || betrag === null) continue
    if (betrag <= 0) {
      lastschriften++
      continue
    }
    const name = String(wert(z, idx.name) ?? '').trim()
    const zweck = String(wert(z, idx.zweck) ?? '').replace(/\s+/g, ' ').trim()
    const info = String(wert(z, idx.info) ?? '')
    const basis = `${datum}|${betrag.toFixed(2)}|${kurz(name)}|${kurz(zweck)}`
    const n = (zaehler.get(basis) ?? 0) + 1
    zaehler.set(basis, n)
    l.push({
      id: `b:${hash(basis)}:${n}`,
      datum,
      betrag,
      name,
      zweck,
      buchungstext: String(wert(z, idx.text) ?? '').trim() || undefined,
      vorgemerkt: /vorgemerkt/i.test(info) || undefined,
    })
  }
  return { buchungen: l, lastschriften, quelle }
}

/** kurzer, stabiler Hash (FNV-1a) */
function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/* ---------- CSV ---------- */

export function csvZerlegen(text: string): string[][] {
  const erste = text.split(/\r?\n/, 1)[0] ?? ''
  const trenner = [';', '\t', ','].sort((a, b) => erste.split(b).length - erste.split(a).length)[0]
  const zeilen: string[][] = []
  let zeile: string[] = []
  let feld = ''
  let inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          feld += '"'
          i++
        } else inQ = false
      } else feld += c
    } else if (c === '"') inQ = true
    else if (c === trenner) {
      zeile.push(feld)
      feld = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      zeile.push(feld)
      zeilen.push(zeile)
      zeile = []
      feld = ''
    } else feld += c
  }
  if (feld || zeile.length) {
    zeile.push(feld)
    zeilen.push(zeile)
  }
  return zeilen
}

/** Sparkassen-CSV ist meist ISO-8859-1/Windows-1252, neuere Exporte UTF-8 */
export function textDekodieren(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(buf)
  }
}

let XLSX: typeof XLSXTyp | undefined

export async function bankDateiLesen(datei: File): Promise<BankDatei> {
  const buf = await datei.arrayBuffer()
  if (/\.(xlsx|xlsm|xls)$/i.test(datei.name)) {
    XLSX ??= await import('xlsx')
    const wb = XLSX.read(buf, { type: 'array', cellDates: true })
    // bevorzugt das Blatt „Bank&Barkasse“, sonst das erste Blatt mit passenden Spalten
    const namen = [...wb.SheetNames].sort((a, b) => Number(/bank/i.test(b)) - Number(/bank/i.test(a)))
    for (const n of namen) {
      const zeilen = XLSX.utils.sheet_to_json<Zelle[]>(wb.Sheets[n], { header: 1, defval: null, raw: true })
      const r = buchungenAusZeilen(zeilen, `Excel-Blatt „${n}“`)
      if (r) return r
    }
    throw new Error('In der Excel-Datei wurde kein Blatt mit Kontoumsätzen gefunden (Spalten Buchungstag, Betrag, Verwendungszweck).')
  }
  const r = buchungenAusZeilen(csvZerlegen(textDekodieren(buf)), 'CSV')
  if (!r) throw new Error('Die Datei hat nicht das erwartete Format (Spalten Buchungstag, Betrag, Verwendungszweck).')
  return r
}

/* ---------- Zuordnung zu Familien ---------- */

const ALLGEMEIN = new Set(['strasse', 'str', 'weg', 'platz', 'gasse', 'allee', 'ring', 'und', 'der', 'die', 'das', 'von', 'van', 'den', 'dem', 'familie', 'fam', 'herr', 'frau', 'eheleute', 'sternsinger', 'spende', 'sternsingeraktion'])

/** Wörter für den Vergleich: klein, ohne Akzente, ae/oe/ue wie ä/ö/ü */
export function woerter(s: string): string[] {
  return suchText(s)
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

export interface Kandidat {
  h: Haushalt
  punkte: number
  grund: string
}

/** Familien, die zum Zahler bzw. Verwendungszweck passen, beste zuerst. Ohne Treffer im Nachnamen keine Kandidaten. */
export function kandidaten(b: Pick<Buchung, 'name' | 'zweck'>, haushalte: Haushalt[], ortsKuerzel: Set<string>): Kandidat[] {
  const w = new Set(woerter(`${b.name} ${b.zweck}`))
  const l: Kandidat[] = []
  for (const h of haushalte) {
    if (h.geloescht) continue
    const nn = woerter(h.name).filter((x) => x.length >= 3 && !ALLGEMEIN.has(x))
    if (!nn.length || !nn.some((x) => w.has(x))) continue
    let punkte = 10
    const gruende = ['Name']
    if (woerter(h.vorname).some((x) => x.length >= 2 && !ALLGEMEIN.has(x) && w.has(x))) {
      punkte += 5
      gruende.push('Vorname')
    }
    const str = woerter(strassenAnzeige(h.strasse, ortsKuerzel)).filter((x) => x.length >= 4 && !ALLGEMEIN.has(x))
    const strTreffer = str.some((x) => w.has(x) || [...w].some((y) => y.length >= 5 && x.startsWith(y)))
    if (strTreffer) {
      punkte += 4
      gruende.push('Straße')
      if (h.hnr && w.has(suchText(h.hnr).replace(/\s/g, ''))) {
        punkte += 2
        gruende.push('Nr.')
      }
    }
    l.push({ h, punkte, grund: gruende.join(' + ') })
  }
  return l.sort((a, b) => b.punkte - a.punkte || a.h.name.localeCompare(b.h.name, 'de'))
}

/** Eindeutig genug für eine automatische Zuordnung (Name + Vorname oder Name + Straße + Nr., klarer Abstand) */
export function automatisch(k: Kandidat[]): Haushalt | undefined {
  if (!k.length || k[0].punkte < 15) return undefined
  if (k.length > 1 && k[1].punkte > k[0].punkte - 4) return undefined
  return k[0].h
}

/** Neue Gutschriften übernehmen; bereits bekannte (gleiche id) bleiben unverändert */
export function uebernehmen(
  roh: RohBuchung[],
  vorhanden: Buchung[],
  haushalte: Haushalt[],
  ortsKuerzel: Set<string>,
): { neu: Buchung[]; bekannt: number; zugeordnet: number } {
  const ids = new Set(vorhanden.map((b) => b.id))
  const neu: Buchung[] = []
  let zugeordnet = 0
  for (const r of roh) {
    if (ids.has(r.id)) continue
    const h = automatisch(kandidaten(r, haushalte, ortsKuerzel))
    if (h) zugeordnet++
    neu.push({
      ...r,
      haushaltId: h?.id,
      zuordnungAuto: h ? true : undefined,
      quittung: /quittung|bescheinigung|zuwendungsbest/i.test(r.zweck) || undefined,
      geaendert: Date.now(),
    })
  }
  return { neu, bekannt: roh.length - neu.length, zugeordnet }
}

/** Export der Buchungen mit Zuordnung (CSV für Excel) */
export function buchungenCsv(l: Buchung[], familie: (id: string | undefined) => string): string {
  const feld = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const z = [['Buchungstag', 'Zahler', 'Verwendungszweck', 'Betrag', 'Familie', 'Quittung', 'Sternsinger']]
  for (const b of [...l].sort((a, c) => a.datum.localeCompare(c.datum)))
    z.push([
      b.datum.split('-').reverse().join('.'),
      b.name,
      b.zweck,
      b.betrag.toLocaleString('de-DE', { minimumFractionDigits: 2 }),
      familie(b.haushaltId),
      b.quittung ? (b.ausgestellt ? 'ausgestellt' : 'noch nicht') : 'nicht erbeten',
      b.ausgeschlossen ? 'nein' : 'ja',
    ])
  return '\uFEFF' + z.map((r) => r.map((x) => feld(String(x ?? ''))).join(';')).join('\r\n')
}
