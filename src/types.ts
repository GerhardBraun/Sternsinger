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
  bezirk: number | null
  telefon: string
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

export type Status = 'offen' | 'nicht_erreicht' | 'zugesagt' | 'abgesagt'

export const STATUS_LABEL: Record<Status, string> = {
  offen: 'noch nicht angefragt',
  nicht_erreicht: 'nicht erreicht',
  zugesagt: 'zugesagt',
  abgesagt: 'abgesagt',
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
}
