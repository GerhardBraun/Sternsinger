import type { Haushalt, Status, Strasse, Teilnahme } from './types'

export const STATUS_REIHE: Status[] = ['offen', 'nicht_erreicht', 'zugesagt', 'abgesagt']

export function leereTeilnahme(haushaltId: string): Teilnahme {
  return { haushaltId, status: 'offen', zeiten: [], notiz: '', geaendert: 0 }
}

export const TAG_LABEL = (tag: number) => `${tag}.1.`

/** Wunsch- und Ausschlusszeiten kurz: „✕1.1. ★2.1. 14:00–15:00“ */
export function zeitenKurz(t: Teilnahme | undefined): string {
  return (t?.zeiten ?? [])
    .map((z) => `${z.art === 'nein' ? '✕' : '★'}${TAG_LABEL(z.tag)}${z.von || z.bis ? ` ${z.von ?? ''}–${z.bis ?? ''}` : ''}`)
    .join(' ')
}

/** Nummer für WhatsApp: Mobil, sonst Telefon */
export const waNummer = (h: Haushalt) => h.mobil || h.telefon

const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const WOCHENTAGE_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']
export const wochentag = (jahr: number, tag: number) => WOCHENTAGE[new Date(jahr, 0, tag).getDay()]
export const wochentagLang = (jahr: number, tag: number) => WOCHENTAGE_LANG[new Date(jahr, 0, tag).getDay()]

/**
 * Besuchscode aus der Excel-Datei entschlüsseln.
 * TSM = Tag T.1., Uhrzeit 1S:M0 (124 → 1.1. 12:40).
 * 999 = gestrichen, 990 = abgesagt, 910 = nicht erreicht, volle Hunderter = Kopfzeilen.
 */
export function codeText(code: number | undefined): string {
  if (code === undefined || code === null) return ''
  if (code === 999) return 'gestrichen'
  if (code === 990 || code === 991) return 'abgesagt'
  if (code === 910) return 'nicht erreicht'
  if (code >= 101 && code <= 699 && code % 100 !== 0) {
    const tag = Math.floor(code / 100)
    const s = Math.floor(code / 10) % 10
    const m = code % 10
    return `${tag}.1. 1${s}:${m}0`
  }
  if (code > 0 && code < 100) return 'besucht'
  return `Code ${code}`
}

/** true, wenn der Code einen tatsächlichen Besuch bezeichnet */
export function istBesuch(code: number | undefined): boolean {
  return code !== undefined && ((code >= 101 && code <= 699 && code % 100 !== 0) || (code > 0 && code < 100))
}

/** Jahre der Historie, neueste zuerst */
export function historienJahre(h: Haushalt): string[] {
  return Object.keys(h.historie).sort((a, b) => Number(b) - Number(a))
}

/** letzter Eintrag der Historie, z. B. „2024: 1.1. 12:40“ */
export function letzterBesuch(h: Haushalt): string {
  for (const j of historienJahre(h)) {
    const c = h.historie[j]
    if (istBesuch(c)) return `${j}: ${codeText(c)}`
  }
  return ''
}

/** Straßenname ohne Ortspräfix („Obv-Poststraße“ → „Poststraße“) */
export function strassenAnzeige(name: string, ortsKuerzel: Set<string>): string {
  const m = /^([^-\s]{1,4})-(.+)$/.exec(name)
  if (m && ortsKuerzel.has(m[1])) return m[2]
  return name
}

export function adresse(h: Haushalt, ortsKuerzel: Set<string>): string {
  return `${strassenAnzeige(h.strasse, ortsKuerzel)} ${h.hnr}`.trim()
}

export function anzeigeName(h: Haushalt): string {
  return h.vorname ? `${h.name}, ${h.vorname}` : h.name
}

/** Telefonnummer mit Vorwahl (Nummern ohne führende 0 sind Ortsnetz-Nummern) */
export function telefonVoll(telefon: string, vorwahl: string): string {
  const t = telefon.replace(/[^\d+]/g, '')
  if (!t) return ''
  if (t.startsWith('+') || t.startsWith('0')) return t
  return vorwahl + t
}

export function telLink(telefon: string, vorwahl: string): string {
  return `tel:${telefonVoll(telefon, vorwahl)}`
}

export function whatsappLink(telefon: string, vorwahl: string, text?: string): string {
  let t = telefonVoll(telefon, vorwahl).replace(/^\+/, '')
  if (t.startsWith('00')) t = t.slice(2)
  else if (t.startsWith('0')) t = '49' + t.slice(1)
  return `https://wa.me/${t}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export function neueId(): string {
  return crypto.randomUUID()
}

/** Hausnummern natürlich sortieren („2“ < „10“ < „10a“) */
function hnrVergleich(a: string, b: string): number {
  const na = parseInt(a, 10)
  const nb = parseInt(b, 10)
  if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb
  return a.localeCompare(b, 'de')
}

/** Reihenfolge: Bezirk, Straße, Hausnummer, Name */
export function haushaltVergleich(a: Haushalt, b: Haushalt): number {
  const ba = a.bezirk ?? 999
  const bb = b.bezirk ?? 999
  if (ba !== bb) return ba - bb
  const s = a.strasse.localeCompare(b.strasse, 'de')
  if (s !== 0) return s
  const n = hnrVergleich(a.hnr, b.hnr)
  if (n !== 0) return n
  return a.name.localeCompare(b.name, 'de')
}

export function strassenIndex(strassen: Strasse[]): Map<string, Strasse> {
  return new Map(strassen.map((s) => [s.name, s]))
}

export function ortsNamen(strassen: Strasse[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const s of strassen) if (!m.has(s.ort) || !m.get(s.ort)) m.set(s.ort, s.ortName)
  return m
}

/** Text für die Suche (klein, ohne Akzente) */
export function suchText(s: string): string {
  return s.toLocaleLowerCase('de').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}
