/** Ein Eintrag des Straßenverzeichnisses (Blatt „Straßenverzeichnis (2)“). */
export interface Strasse {
  /** Schlüssel wie in Excel, bei Doppelungen mit Ortspräfix, z. B. „Obv-Poststraße“ */
  name: string
  /** Kürzel des Stadtteils, z. B. „Gen“ */
  ort: string
  /** ausgeschriebener Stadtteil, z. B. „Gensungen“ */
  ortName: string
  bezirk: number | null
  planquadrat: string
}

/** Familie / Haushalt – jahresübergreifend */
export interface Haushalt {
  id: string
  name: string
  vorname: string
  strasse: string
  hnr: string
  plz: string
  /** Stadtteil-Kürzel */
  ort: string
  /** Bezirk laut Straßenverzeichnis bzw. Excel (Stufe 3) */
  bezirk: number | null
  /** feste Zuordnung zu einem Bezirk für alle Jahre (Stufe 2, „Bezirk(0)“) */
  bezirkFest?: number | null
  /** Anzahl Besuche unter dieser Adresse (alle Jahre; Standard 1) */
  besucheFest?: number
  telefon: string
  /** Mobilnummer (für WhatsApp, falls vorhanden) */
  mobil?: string
  email?: string
  whatsapp: boolean
  /** dauerhaft gestrichen (Wegzug, Tod …) – gilt auch für künftige Jahre */
  gestrichen: boolean
  gestrichenGrund: string
  pausenstation: boolean
  tagesabschluss: boolean
  /** dauerhafte Bemerkung (Excel-Spalte „Notizen“) */
  bemerkung: string
  /** Hinweis aus dem letzten Aktionsjahr (Excel-Spalte „Bemerkungen“, z. B. „1.1. 13-15h“) */
  vorjahrHinweis: string
  /** Besuchscodes je Jahr, z. B. { "2024": 124, "2023": 123 } */
  historie: Record<string, number>
  /** Zeitstempel der letzten Änderung (ms) – für den Abgleich zwischen Geräten */
  geaendert: number
  /** gelöscht (bleibt als Markierung erhalten, damit der Abgleich ihn nicht zurückholt) */
  geloescht?: boolean
}

export type Status = 'offen' | 'nicht_erreicht' | 'antwort_erwartet' | 'abgesagt' | 'zugesagt' | 'besucht'

export const STATUS_LABEL: Record<Status, string> = {
  offen: 'noch nicht angefragt',
  nicht_erreicht: 'nicht erreicht',
  antwort_erwartet: 'Antwort erwartet',
  abgesagt: 'abgesagt',
  zugesagt: 'zugesagt',
  besucht: 'besucht',
}

export type TagArt = 'nein' | 'wunsch'

/** Ausschluss- oder Wunschzeit an einem Tag (Tag = 1…6 für 1.1.–6.1.) */
export interface Zeitangabe {
  tag: number
  art: TagArt
  /** „HH:MM“; fehlt = ganzer Tag */
  von?: string
  bis?: string
}

/** Teilnahme eines Haushalts an der aktuellen Aktion */
export interface Teilnahme {
  haushaltId: string
  status: Status
  zeiten: Zeitangabe[]
  notiz: string
  /** zuletzt mitgeteilte Besuchszeit, z. B. 1.1. 14:40 ± 2 Viertelstunden (Verlauf im Protokoll) */
  mitgeteilt?: Mitteilung
  /** feste Zuordnung zu einem Bezirk nur für dieses Jahr (Stufe 1, „Bezirk(Jahr)“) */
  bezirk?: number | null
  /** „hier einordnen“: fester Abschnitt TAG.NUM; NUM > 0 (Teilabschnitt) gilt nur mit teil = true */
  fest?: { tag: number; num: number; teil?: boolean }
  /** „hier herausnehmen“: gesperrte Abschnitte als „TAG.NUM“ */
  gesperrt?: string[]
  /** Ankerzeit „HH:MM“ (auch über 24:00 hinaus möglich) */
  anker?: string
  /** zusätzliche Slots nach diesem Besuch (negativ = schneller) */
  puffer?: number
  /** protokollierte Besuchszeit (tatsächlich erfolgt) */
  besucht?: {
    tag: number
    zeit: string
    erfasst: number
    art?: 'besucht' | 'nicht_da'
    /** Zahl der Besuche, die beim Erfassen galt – spätere Änderungen an besucheFest wirken nicht zurück */
    anzahl?: number
  }
  /** Anzahl Besuche unter dieser Adresse nur in diesem Jahr (vor besucheFest) */
  besuche?: number
  /** persönlich zugeordnete Spende (Quittungsbitte oder Überweisung) */
  spende?: Spende
  /** letzte Änderung an besucht/spende (auch Zurücknehmen) – beim Abgleich gewinnen die jüngeren Tourdaten */
  tourGeaendert?: number
  geaendert: number
}

/** Spende einer Familie. quittung = erbeten; ausgestellt = Zeitpunkt der Ausstellung */
export interface Spende {
  betrag?: number
  quittung?: boolean
  ausgestellt?: number
  /** Standard: bar */
  art?: 'bar' | 'ueberweisung'
  /** Eingangsdatum „YYYY-MM-DD“ (Überweisungstag; bei bar Standard = Besuchstag) */
  datum?: string
}

export type ZaehlArt = 'tag' | 'kollekte_saso' | 'kollekte_6' | 'sonstig'

/** Eine Zählung mit dem Zählbrett: Münzen als Betrag (€) je Stückelung, Scheine als Anzahl */
export interface Zaehlung {
  id: string
  art: ZaehlArt
  /** Aktionstag (bei art 'tag') */
  tag?: number
  bezeichnung?: string
  /** Stückelung in Cent → Betrag in € (frühere Eingabe; gilt nur, wo muenzStueck fehlt) */
  muenzen: Record<string, number>
  /** Stückelung in Cent → Anzahl Münzen (Eingabe seit 01.01.2027) */
  muenzStueck?: Record<string, number>
  /** Schein in € → Anzahl */
  scheine: Record<string, number>
  /** Betrag ohne Stückelung (z. B. Scheck, bereits gezählt) */
  pauschal?: number
  notiz?: string
  geloescht?: boolean
  geaendert: number
}

/** Gutschrift aus dem Kontoauszug (Bankimport). IBAN wird bewusst nicht gespeichert. */
export interface Buchung {
  /** aus Buchungstag, Betrag, Zahler, Zweck (+ laufende Nummer bei gleichen Buchungen) – erneuter Import erkennt sie wieder */
  id: string
  /** Buchungstag „YYYY-MM-DD“ */
  datum: string
  betrag: number
  /** Zahlungspflichtiger laut Kontoauszug */
  name: string
  zweck: string
  buchungstext?: string
  vorgemerkt?: boolean
  haushaltId?: string
  /** automatisch zugeordnet – zur Prüfung markiert */
  zuordnungAuto?: boolean
  quittung?: boolean
  ausgestellt?: number
  /** nicht zur Sternsingeraktion gehörig */
  ausgeschlossen?: boolean
  geaendert: number
}

/** Ergebnis eines früheren Jahres (einmaliger Import aus dem Excel-Blatt „Ergebnisse“) */
export interface Vorjahr {
  jahr: number
  /** Sammlung bar je Tag (1–6) */
  tage: Record<number, number>
  weiteres?: number
  /** Überweisungen („Bank&Barkasse“) */
  bank?: number
  kollekteSa?: number
  kollekteSo?: number
  kollekte6?: number
  /** Anzahl Besuche je Tag */
  besuche: Record<number, number>
  /** Besuche gesamt laut Excel-Summenzeile (mit Korrekturen von Hand) – gilt vor der Summe der Tage */
  besucheGesamt?: number
  /** 'app' = mit „Jahr abschließen“ aus der App festgeschrieben; sonst aus dem Excel-Blatt */
  quelle?: 'app'
  geaendert: number
}

export interface Mitteilung {
  tag: number
  /** „HH:MM“ */
  zeit: string
  /** Viertelstunden-Slots vor bzw. nach der (auf die Viertelstunde gerundeten) Zeit */
  vor: number
  nach: number
  /** Zeitpunkt der Mitteilung (ms) */
  erfasst: number
  /** veraltet: Toleranz in Minuten (Stand E2) */
  toleranz?: number
}

export type ProtokollArt = 'mitteilung' | 'zeiten' | 'status' | 'notiz' | 'allgemein' | 'besuch' | 'spende'

/** Kommunikationsprotokoll: je Familie (haushaltId) oder allgemein (ohne haushaltId) */
export interface ProtokollEintrag {
  id: string
  haushaltId?: string
  art: ProtokollArt
  text: string
  /** Zeitpunkt (ms); bei automatischen Einträgen = letzte Aktualisierung */
  geaendert: number
  /** automatisch erzeugt (Status, Zeiten, Mitteilung) */
  auto?: boolean
  geloescht?: boolean
}

/** Eintrag einer Tagesliste. Einträge mit gleicher gruppeId stehen zusammen und werden gemeinsam verschoben. */
export type PlanEintrag =
  | { id: string; typ: 'besuch'; haushaltId: string; gruppeId?: string }
  | { id: string; typ: 'puffer'; slots: number; text?: string; gruppeId?: string }
  | { id: string; typ: 'pause'; slots: number; text?: string; gruppeId?: string }

export interface Gruppe {
  titel: string
  zu?: boolean
}

/** Regelbasierte Planung nach Bezirken und Abschnitten (BEZ.TAG.NUM) */
export interface BezirksPlan {
  jahr: number
  /** Metadaten je Bezirk (Schlüssel = Bezirksnummer) */
  bezirke: Record<string, { visitDays?: number[] }>
  /** Reihenfolge je Abschnitt (Schlüssel „BEZ.TAG.NUM“) – Familien, die fehlen, folgen in Standardreihenfolge */
  reihenfolge: Record<string, string[]>
  /** Reihenfolge der Abschnitte je Tag (Schlüssel = Tag) aus der Sortierleiste; fehlende stehen an ihrem Standardplatz */
  abschnittFolge?: Record<string, string[]>
  /** isNeighbour: Schlüssel „31-32“ → 0 (angrenzend), 1 (ein Slot Fahrt), false (nicht benachbart) */
  nachbarn?: Record<string, 0 | 1 | false>
  geaendert: number
}

export interface Plan {
  jahr: number
  /** Schlüssel = Tag („1“…„6“) */
  tage: Record<string, PlanEintrag[]>
  gruppen: Record<string, Gruppe>
  geaendert: number
}

export interface AktionsTag {
  tag: number
  aktiv: boolean
  /** „HH:MM“ */
  start: string
}

export interface Aktion {
  jahr: number
  tage: AktionsTag[]
  /** Ortsvorwahl für Telefonnummern ohne führende 0 */
  vorwahl: string
  geaendert: number
}

/** Gesamter Datenstand (für Sicherung und Übertragung) */
export interface Datenstand {
  format: 'sternsinger'
  version: 1
  exportiert: number
  aktion: Aktion
  strassen: Strasse[]
  haushalte: Haushalt[]
  teilnahmen: Teilnahme[]
  plan?: Plan
  protokoll?: ProtokollEintrag[]
  bezirksplan?: BezirksPlan
  zaehlungen?: Zaehlung[]
  buchungen?: Buchung[]
  vorjahre?: Vorjahr[]
}
