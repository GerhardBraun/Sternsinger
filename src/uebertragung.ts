import type { BezirksPlan, Datenstand, Haushalt, Plan, ProtokollEintrag, Teilnahme, Zaehlung, Buchung, Vorjahr } from './types'

/**
 * Verschlüsselte Übertragungsdatei: PBKDF2 (SHA-256) → AES-GCM 256.
 * Die Datei enthält Namen, Adressen, Telefonnummern – sie darf nie unverschlüsselt herumliegen.
 */
interface Huelle {
  format: 'sternsinger-verschluesselt'
  version: 1
  erstellt: string
  salt: string
  iv: string
  daten: string
}

const ITERATIONEN = 250_000

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function schluessel(passwort: string, salt: Uint8Array): Promise<CryptoKey> {
  const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(passwort), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONEN, hash: 'SHA-256' },
    basis,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function verschluesseln(stand: Datenstand, passwort: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await schluessel(passwort, salt)
  const klartext = new TextEncoder().encode(JSON.stringify(stand))
  const geheim = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, klartext)
  const huelle: Huelle = {
    format: 'sternsinger-verschluesselt',
    version: 1,
    erstellt: new Date().toISOString(),
    salt: b64(salt),
    iv: b64(iv),
    daten: b64(geheim),
  }
  return JSON.stringify(huelle)
}

export async function entschluesseln(inhalt: string, passwort: string): Promise<Datenstand> {
  let huelle: Huelle
  try {
    huelle = JSON.parse(inhalt)
  } catch {
    throw new Error('Die Datei ist keine Sternsinger-Datei.')
  }
  if (huelle.format !== 'sternsinger-verschluesselt') throw new Error('Die Datei ist keine Sternsinger-Datei.')
  const key = await schluessel(passwort, unb64(huelle.salt))
  let klartext: ArrayBuffer
  try {
    klartext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(huelle.iv) }, key, unb64(huelle.daten))
  } catch {
    throw new Error('Falsches Passwort (oder Datei beschädigt).')
  }
  const stand = JSON.parse(new TextDecoder().decode(klartext)) as Datenstand
  if (stand.format !== 'sternsinger') throw new Error('Unbekanntes Datenformat.')
  return stand
}

export interface Abgleich {
  stand: Omit<Datenstand, 'format' | 'version' | 'exportiert' | 'plan' | 'protokoll' | 'bezirksplan' | 'zaehlungen' | 'buchungen' | 'vorjahre'> & {
    plan: Plan
    protokoll: ProtokollEintrag[]
    bezirksplan: BezirksPlan
    zaehlungen: Zaehlung[]
    buchungen: Buchung[]
    vorjahre: Vorjahr[]
  }
  neu: number
  geaendert: number
  unveraendert: number
  planNeuer: boolean
}

function mischen<T extends { geaendert: number }>(
  lokal: T[],
  fremd: T[],
  id: (t: T) => string,
  verbinden: (sieger: T, verlierer: T) => T = (s) => s,
) {
  const m = new Map(lokal.map((t) => [id(t), t]))
  let neu = 0
  let geaendert = 0
  let unveraendert = 0
  for (const f of fremd) {
    const l = m.get(id(f))
    if (!l) {
      m.set(id(f), f)
      neu++
    } else if (f.geaendert > l.geaendert) {
      m.set(id(f), verbinden(f, l))
      geaendert++
    } else {
      const v = verbinden(l, f)
      if (v !== l) {
        m.set(id(f), v)
        geaendert++
      } else unveraendert++
    }
  }
  return { liste: [...m.values()], neu, geaendert, unveraendert }
}

/** Tourdaten (besucht, Spende) kommen vom Gerät mit der jüngeren Toureingabe, auch wenn der übrige Datensatz älter ist */
export function tourdatenVerbinden(sieger: Teilnahme, verlierer: Teilnahme): Teilnahme {
  if ((verlierer.tourGeaendert ?? 0) <= (sieger.tourGeaendert ?? 0)) return sieger
  return { ...sieger, besucht: verlierer.besucht, spende: verlierer.spende, tourGeaendert: verlierer.tourGeaendert }
}

/** Je Datensatz gewinnt der jüngere Änderungszeitstempel (Tourdaten: siehe tourdatenVerbinden). */
export function abgleichen(lokal: Abgleich['stand'], fremd: Datenstand): Abgleich {
  const h = mischen<Haushalt>(lokal.haushalte, fremd.haushalte, (x) => x.id)
  const t = mischen<Teilnahme>(
    fremd.aktion.jahr === lokal.aktion.jahr ? lokal.teilnahmen : [],
    fremd.teilnahmen,
    (x) => x.haushaltId,
    tourdatenVerbinden,
  )
  return {
    stand: {
      aktion: fremd.aktion.geaendert > lokal.aktion.geaendert ? fremd.aktion : lokal.aktion,
      strassen: fremd.strassen.length ? fremd.strassen : lokal.strassen,
      haushalte: h.liste,
      teilnahmen: t.liste,
      plan:
        fremd.plan && fremd.plan.jahr === lokal.aktion.jahr && fremd.plan.geaendert > lokal.plan.geaendert
          ? fremd.plan
          : lokal.plan,
      protokoll:
        fremd.aktion.jahr === lokal.aktion.jahr
          ? mischen<ProtokollEintrag>(lokal.protokoll, fremd.protokoll ?? [], (x) => x.id).liste
          : lokal.protokoll,
      bezirksplan:
        fremd.bezirksplan && fremd.bezirksplan.jahr === lokal.aktion.jahr && fremd.bezirksplan.geaendert > lokal.bezirksplan.geaendert
          ? fremd.bezirksplan
          : lokal.bezirksplan,
      zaehlungen:
        fremd.aktion.jahr === lokal.aktion.jahr
          ? mischen<Zaehlung>(lokal.zaehlungen ?? [], fremd.zaehlungen ?? [], (x) => x.id).liste
          : lokal.zaehlungen ?? [],
      buchungen:
        fremd.aktion.jahr === lokal.aktion.jahr
          ? mischen<Buchung>(lokal.buchungen ?? [], fremd.buchungen ?? [], (x) => x.id).liste
          : lokal.buchungen ?? [],
      vorjahre: mischen<Vorjahr>(lokal.vorjahre ?? [], fremd.vorjahre ?? [], (x) => String(x.jahr)).liste.sort((a, b) => a.jahr - b.jahr),
    },
    neu: h.neu + t.neu,
    geaendert: h.geaendert + t.geaendert,
    planNeuer: !!fremd.plan && fremd.plan.jahr === lokal.aktion.jahr && fremd.plan.geaendert > lokal.plan.geaendert,
    unveraendert: h.unveraendert + t.unveraendert,
  }
}

/** Datei teilen (iPad/Android) oder herunterladen (PC). */
export async function dateiAusgeben(inhalt: string, dateiname: string): Promise<'geteilt' | 'heruntergeladen'> {
  const datei = new File([inhalt], dateiname, { type: 'application/json' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  const istMobil = /Android|iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0
  if (istMobil && nav.canShare?.({ files: [datei] })) {
    try {
      await navigator.share({ files: [datei], title: dateiname })
      return 'geteilt'
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
    }
  }
  const url = URL.createObjectURL(datei)
  const a = document.createElement('a')
  a.href = url
  a.download = dateiname
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'heruntergeladen'
}

export function dateiname(geraet: string): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `sternsinger-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}-${geraet}.sternsinger.json`
}
