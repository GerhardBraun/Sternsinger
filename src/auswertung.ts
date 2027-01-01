import type { StoreApi } from './App'
import { erfassteBesuche } from './bezirksplan'
import type { Buchung, Haushalt, Spende, Teilnahme, ZaehlArt, Zaehlung } from './types'

/** Münzen in Cent, Scheine in € – absteigend wie auf dem Zählbrett */
export const MUENZEN = [200, 100, 50, 20, 10, 5, 2, 1]
export const SCHEINE = [500, 200, 100, 50, 20, 10, 5]

export const ZAEHL_ART_LABEL: Record<ZaehlArt, string> = {
  tag: 'Sammlung',
  kollekte_saso: 'Kollekte Sa/So',
  kollekte_6: 'Kollekte 6.1.',
  sonstig: 'Sonstiges',
}

/** Quittungsliste: Spenden unter diesem Betrag stehen am Ende des Tages (Abwägung) */
export const QUITTUNG_GRENZE = 50

const runden = (x: number) => Math.round(x * 100) / 100

/** „84“, „84,50“, „84.5“, „1.234,50“ → Zahl; leer → undefined; ungültig → NaN */
export function betragLesen(text: string): number | undefined {
  const t = text.trim().replace(/\s|€/g, '')
  if (!t) return undefined
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  if (!/^\d+(\.\d{0,2})?$/.test(norm)) return NaN
  return runden(Number(norm))
}

export function euro(x: number | undefined, mitZeichen = true): string {
  if (x === undefined || Number.isNaN(x)) return ''
  const s = x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return mitZeichen ? `${s} €` : s
}

export function muenzLabel(cent: number): string {
  return cent >= 100 ? `${cent / 100} €` : `${cent} ct`
}

/** Betrag einer Münzsorte: aus der Stückzahl, sonst (frühere Eingabe) der eingetragene Betrag */
export function muenzBetrag(z: Zaehlung, cent: number): number {
  const n = z.muenzStueck?.[cent]
  return n !== undefined ? runden((n * cent) / 100) : (z.muenzen[cent] ?? 0)
}

/** Stückzahl einer Münzsorte; bei früherer Betragseingabe umgerechnet (undefined, wenn sie nicht aufgeht) */
export function muenzAnzahl(z: Zaehlung, cent: number): number | undefined {
  const n = z.muenzStueck?.[cent]
  if (n !== undefined) return n || undefined
  const b = z.muenzen[cent]
  if (!b || muenzFehler(cent, b)) return undefined
  return Math.round((b * 100) / cent)
}

/** Stückzahl eintragen: ersetzt eine frühere Betragseingabe dieser Sorte */
export function muenzAnzahlSetzen(z: Zaehlung, cent: number, n: number | undefined): Pick<Zaehlung, 'muenzen' | 'muenzStueck'> {
  const muenzen = { ...z.muenzen }
  delete muenzen[cent]
  return { muenzen, muenzStueck: { ...z.muenzStueck, [cent]: n ?? 0 } }
}

export function muenzSumme(z: Zaehlung): number {
  return runden(MUENZEN.reduce((s, c) => s + muenzBetrag(z, c), 0))
}

export function scheinSumme(z: Zaehlung): number {
  return SCHEINE.reduce((s, w) => s + (z.scheine[w] ?? 0) * w, 0)
}

export function zaehlSumme(z: Zaehlung): number {
  return runden(muenzSumme(z) + scheinSumme(z) + (z.pauschal ?? 0))
}

/** Münzbetrag passt nicht zur Stückelung (z. B. 3 € in 2-€-Münzen) */
export function muenzFehler(cent: number, betrag: number | undefined): boolean {
  if (!betrag) return false
  return Math.round(betrag * 100) % cent !== 0
}

export function zaehlTitel(z: Zaehlung): string {
  if (z.art === 'tag') return `${ZAEHL_ART_LABEL.tag} ${z.tag ?? '?'}.1.${z.bezeichnung ? ` · ${z.bezeichnung}` : ''}`
  return `${ZAEHL_ART_LABEL[z.art]}${z.bezeichnung ? ` · ${z.bezeichnung}` : ''}`
}

const p2 = (n: number) => String(n).padStart(2, '0')
export const isoDatum = (jahr: number, monat: number, tag: number) => `${jahr}-${p2(monat)}-${p2(tag)}`
export function datumKurz(iso: string | undefined): string {
  if (!iso) return '–'
  const [j, m, t] = iso.split('-').map(Number)
  return `${t}.${m}.${String(j).slice(2)}`
}

/** Eingangsdatum: Überweisungstag bzw. bei bar der Besuchstag (Datum überschreibbar) */
export function eingangsDatum(t: Teilnahme, jahr: number): string | undefined {
  const s = t.spende
  if (!s) return undefined
  if (s.datum) return s.datum
  if ((s.art ?? 'bar') === 'bar' && t.besucht?.art !== 'nicht_da' && t.besucht) return isoDatum(jahr, 1, t.besucht.tag)
  return undefined
}

export type QuittungStand = 'nicht_erbeten' | 'offen' | 'ausgestellt'
export function quittungStand(s: Spende | undefined): QuittungStand {
  if (!s?.quittung) return 'nicht_erbeten'
  return s.ausgestellt ? 'ausgestellt' : 'offen'
}
export const QUITTUNG_LABEL: Record<QuittungStand, string> = {
  nicht_erbeten: 'nicht erbeten',
  offen: 'noch nicht',
  ausgestellt: 'ausgestellt',
}
export function quittungSetzen(s: Spende, q: QuittungStand): Spende {
  if (q === 'nicht_erbeten') return { ...s, quittung: false, ausgestellt: undefined }
  if (q === 'offen') return { ...s, quittung: true, ausgestellt: undefined }
  return { ...s, quittung: true, ausgestellt: s.ausgestellt ?? Date.now() }
}

export interface SpendenZeile {
  h: Haushalt
  t: Teilnahme
  datum?: string
  betrag?: number
}

export function spendenZeilen(haushalte: Haushalt[], teilnahmen: Teilnahme[], jahr: number): SpendenZeile[] {
  const hMap = new Map(haushalte.map((h) => [h.id, h]))
  const l: SpendenZeile[] = []
  for (const t of teilnahmen) {
    const h = hMap.get(t.haushaltId)
    if (!h || !t.spende) continue
    l.push({ h, t, datum: eingangsDatum(t, jahr), betrag: t.spende.betrag })
  }
  return l.sort(
    (a, b) =>
      (a.datum ?? '9999').localeCompare(b.datum ?? '9999') ||
      a.h.name.localeCompare(b.h.name, 'de') ||
      a.h.vorname.localeCompare(b.h.vorname, 'de'),
  )
}

/** Eine Zeile der Quittungsliste: Spende einer Familie (bar/Überweisung von Hand) oder Gutschrift aus dem Kontoauszug */
export interface QZeile {
  key: string
  quelle: 'familie' | 'bank'
  h?: Haushalt
  /** Zahler laut Kontoauszug (bei Bankbuchungen ohne Familie) */
  name: string
  datum?: string
  betrag?: number
  art: 'bar' | 'ueberweisung'
  stand: QuittungStand
  t?: Teilnahme
  b?: Buchung
}

export function quittungsZeilen(spenden: SpendenZeile[], buchungen: Buchung[], haushalte: Haushalt[]): QZeile[] {
  const hMap = new Map(haushalte.map((h) => [h.id, h]))
  const l: QZeile[] = []
  for (const z of spenden)
    l.push({
      key: `f:${z.h.id}`,
      quelle: 'familie',
      h: z.h,
      name: z.h.vorname ? `${z.h.name}, ${z.h.vorname}` : z.h.name,
      datum: z.datum,
      betrag: z.betrag,
      art: z.t.spende?.art ?? 'bar',
      stand: quittungStand(z.t.spende),
      t: z.t,
    })
  for (const b of buchungen) {
    if (b.ausgeschlossen) continue
    const h = b.haushaltId ? hMap.get(b.haushaltId) : undefined
    l.push({
      key: b.id,
      quelle: 'bank',
      h,
      name: h ? (h.vorname ? `${h.name}, ${h.vorname}` : h.name) : b.name,
      datum: b.datum,
      betrag: b.betrag,
      art: 'ueberweisung',
      stand: !b.quittung ? 'nicht_erbeten' : b.ausgestellt ? 'ausgestellt' : 'offen',
      b,
    })
  }
  return l
}

/** Quittungsliste: nach Eingangsdatum; je Tag zuerst ab 50 €, dann die kleineren Beträge (Abwägung) */
export function quittungsListe(zeilen: QZeile[]): { datum?: string; gross: QZeile[]; klein: QZeile[] }[] {
  const tage = new Map<string, QZeile[]>()
  for (const z of zeilen) {
    if (z.stand === 'nicht_erbeten') continue
    const k = z.datum ?? ''
    tage.set(k, [...(tage.get(k) ?? []), z])
  }
  return [...tage.entries()]
    .sort(([a], [b]) => (a || '9999').localeCompare(b || '9999'))
    .map(([datum, l]) => {
      l.sort((x, y) => x.name.localeCompare(y.name, 'de'))
      return {
        datum: datum || undefined,
        gross: l.filter((z) => (z.betrag ?? 0) >= QUITTUNG_GRENZE),
        klein: l.filter((z) => (z.betrag ?? 0) < QUITTUNG_GRENZE),
      }
    })
}

/** CSV für Excel (Semikolon, deutsche Dezimalzahlen, UTF-8 mit BOM) */
export function quittungsCsv(
  gruppen: ReturnType<typeof quittungsListe>,
  anschrift: (h: Haushalt) => { strasse: string; ort: string },
): string {
  const feld = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const zeilen = [['Eingang', 'Name', 'Vorname', 'Straße', 'Nr.', 'PLZ', 'Ort', 'Betrag', 'Art', 'Quittung', 'Hinweis']]
  for (const g of gruppen)
    for (const [z, klein] of [...g.gross.map((z) => [z, false] as const), ...g.klein.map((z) => [z, true] as const)]) {
      const a = z.h ? anschrift(z.h) : { strasse: '', ort: '' }
      zeilen.push([
        datumKurz(z.datum),
        z.h ? z.h.name : z.name,
        z.h?.vorname ?? '',
        a.strasse,
        z.h?.hnr ?? '',
        z.h?.plz ?? '',
        a.ort,
        euro(z.betrag, false),
        z.art === 'ueberweisung' ? 'Überweisung' : 'bar',
        QUITTUNG_LABEL[z.stand],
        [klein ? `unter ${QUITTUNG_GRENZE} €` : '', z.quelle === 'bank' && !z.h ? 'Anschrift fehlt (Kontoauszug)' : '']
          .filter(Boolean)
          .join(', '),
      ])
    }
  return '\uFEFF' + zeilen.map((r) => r.map((x) => feld(String(x ?? ''))).join(';')).join('\r\n')
}

export interface Ergebnis {
  tage: { tag: number; bar: number; zaehlungen: number; besuche: number; nichtDa: number }[]
  sonstig: number
  kollekte6: number
  kollekteSaSo: number
  ueberweisungen: number
  ueberweisungenAnzahl: number
  ueberweisungenBank: number
  /** an das Hilfswerk: Sammlung bar + Sonstiges + Kollekte 6.1. + Überweisungen */
  sammelergebnis: number
}

export function ergebnis(
  zaehlungen: Zaehlung[],
  teilnahmen: Teilnahme[],
  tage: number[],
  buchungen: Buchung[] = [],
  haushalte: Haushalt[] = [],
): Ergebnis {
  // mehrere Besuche unter einer Adresse zählen einzeln
  const hMap = new Map(haushalte.map((h) => [h.id, h]))
  const zahl = (l: Teilnahme[]) => l.reduce((n, t) => n + erfassteBesuche(hMap.get(t.haushaltId), t), 0)
  const aktiv = zaehlungen.filter((z) => !z.geloescht)
  const summe = (f: (z: Zaehlung) => boolean) => runden(aktiv.filter(f).reduce((s, z) => s + zaehlSumme(z), 0))
  const alleTage = [...new Set([...tage, ...aktiv.filter((z) => z.art === 'tag' && z.tag).map((z) => z.tag!)])].sort((a, b) => a - b)
  const tz = alleTage.map((tag) => ({
    tag,
    bar: summe((z) => z.art === 'tag' && z.tag === tag),
    zaehlungen: aktiv.filter((z) => z.art === 'tag' && z.tag === tag).length,
    besuche: zahl(teilnahmen.filter((t) => t.besucht?.tag === tag && t.besucht.art !== 'nicht_da')),
    nichtDa: zahl(teilnahmen.filter((t) => t.besucht?.tag === tag && t.besucht.art === 'nicht_da')),
  }))
  // Überweisungen: Gutschriften aus dem Kontoauszug, dazu von Hand erfasste Überweisungen von Familien ohne zugeordnete Gutschrift
  const bank = buchungen.filter((b) => !b.ausgeschlossen)
  const mitBuchung = new Set(bank.map((b) => b.haushaltId).filter(Boolean))
  const hand = teilnahmen.filter((t) => t.spende?.art === 'ueberweisung' && t.spende.betrag && !mitBuchung.has(t.haushaltId))
  const ueberweisungen = runden(bank.reduce((s, b) => s + b.betrag, 0) + hand.reduce((s, t) => s + (t.spende!.betrag ?? 0), 0))
  const sonstig = summe((z) => z.art === 'sonstig')
  const kollekte6 = summe((z) => z.art === 'kollekte_6')
  return {
    tage: tz,
    sonstig,
    kollekte6,
    kollekteSaSo: summe((z) => z.art === 'kollekte_saso'),
    ueberweisungen,
    ueberweisungenAnzahl: bank.length + hand.length,
    ueberweisungenBank: bank.length,
    sammelergebnis: runden(tz.reduce((s, t) => s + t.bar, 0) + sonstig + kollekte6 + ueberweisungen),
  }
}

/** Spende ändern; Tourdaten-Zeitstempel setzen, damit der Abgleich die jüngere Spendeneingabe übernimmt */
export function spendeSetzen(api: StoreApi, t: Teilnahme, s: Spende | undefined) {
  const jetzt = Date.now()
  api.setTeilnahme({ ...t, spende: s, tourGeaendert: jetzt, geaendert: jetzt })
}


/** Kurzfassung für Überschriften: „50,00 €, Überweisung, Quittung erbeten“ */
export function spendeKurz(s: Spende | undefined): string {
  if (!s) return ''
  return [
    s.betrag !== undefined ? euro(s.betrag) : 'Betrag offen',
    s.art === 'ueberweisung' ? 'Überweisung' : '',
    s.quittung ? (s.ausgestellt ? 'Quittung ausgestellt' : 'Quittung erbeten') : '',
  ]
    .filter(Boolean)
    .join(', ')
}
