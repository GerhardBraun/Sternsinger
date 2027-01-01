import { del, get, set } from 'idb-keyval'
import type { Aktion, BezirksPlan, Haushalt, Plan, ProtokollEintrag, Strasse, Teilnahme, Zaehlung, Buchung, Vorjahr } from './types'

const K_AKTION = 'aktion'
const K_STRASSEN = 'strassen'
const K_HAUSHALTE = 'haushalte'
const teilnahmenKey = (jahr: number) => `teilnahmen-${jahr}`
const planKey = (jahr: number) => `plan-${jahr}`
const protokollKey = (jahr: number) => `protokoll-${jahr}`
const bezirksplanKey = (jahr: number) => `bezirksplan-${jahr}`
const zaehlungenKey = (jahr: number) => `zaehlungen-${jahr}`
const buchungenKey = (jahr: number) => `buchungen-${jahr}`
const K_VORJAHRE = 'vorjahre'

export async function loadVorjahre(): Promise<Vorjahr[]> {
  return (await get<Vorjahr[]>(K_VORJAHRE)) ?? []
}

export async function saveVorjahre(v: Vorjahr[]): Promise<void> {
  await set(K_VORJAHRE, v)
}

export async function loadBuchungen(jahr: number): Promise<Buchung[]> {
  return (await get<Buchung[]>(buchungenKey(jahr))) ?? []
}

export async function saveBuchungen(jahr: number, b: Buchung[]): Promise<void> {
  await set(buchungenKey(jahr), b)
}

export async function loadZaehlungen(jahr: number): Promise<Zaehlung[]> {
  return (await get<Zaehlung[]>(zaehlungenKey(jahr))) ?? []
}

export async function saveZaehlungen(jahr: number, z: Zaehlung[]): Promise<void> {
  await set(zaehlungenKey(jahr), z)
}

export function standardAktion(): Aktion {
  // Aktion beginnt am Neujahrstag des kommenden Jahres (ab Oktober gerechnet)
  const jetzt = new Date()
  const jahr = jetzt.getMonth() >= 9 ? jetzt.getFullYear() + 1 : jetzt.getFullYear()
  return {
    jahr,
    tage: [1, 2, 3, 4, 5, 6].map((tag) => ({ tag, aktiv: tag <= 3, start: tag === 1 ? '13:00' : '10:00' })),
    vorwahl: '05662',
    geaendert: Date.now(),
  }
}

export async function loadAktion(): Promise<Aktion> {
  return (await get<Aktion>(K_AKTION)) ?? standardAktion()
}
export async function saveAktion(a: Aktion): Promise<void> {
  await set(K_AKTION, a)
}

export async function loadStrassen(): Promise<Strasse[]> {
  return (await get<Strasse[]>(K_STRASSEN)) ?? []
}
export async function saveStrassen(s: Strasse[]): Promise<void> {
  await set(K_STRASSEN, s)
}

export async function loadHaushalte(): Promise<Haushalt[]> {
  return (await get<Haushalt[]>(K_HAUSHALTE)) ?? []
}
export async function saveHaushalte(h: Haushalt[]): Promise<void> {
  await set(K_HAUSHALTE, h)
}

export async function loadTeilnahmen(jahr: number): Promise<Teilnahme[]> {
  return (await get<Teilnahme[]>(teilnahmenKey(jahr))) ?? []
}
export async function saveTeilnahmen(jahr: number, t: Teilnahme[]): Promise<void> {
  await set(teilnahmenKey(jahr), t)
}

export function leererPlan(jahr: number): Plan {
  return { jahr, tage: {}, gruppen: {}, geaendert: 0 }
}
export async function loadPlan(jahr: number): Promise<Plan> {
  return (await get<Plan>(planKey(jahr))) ?? leererPlan(jahr)
}
export async function savePlan(p: Plan): Promise<void> {
  await set(planKey(p.jahr), p)
}

export async function loadProtokoll(jahr: number): Promise<ProtokollEintrag[]> {
  return (await get<ProtokollEintrag[]>(protokollKey(jahr))) ?? []
}
export async function saveProtokoll(jahr: number, p: ProtokollEintrag[]): Promise<void> {
  await set(protokollKey(jahr), p)
}

export function leererBezirksPlan(jahr: number): BezirksPlan {
  return { jahr, bezirke: {}, reihenfolge: {}, geaendert: 0 }
}
export async function loadBezirksPlan(jahr: number): Promise<BezirksPlan> {
  return (await get<BezirksPlan>(bezirksplanKey(jahr))) ?? leererBezirksPlan(jahr)
}
export async function saveBezirksPlan(p: BezirksPlan): Promise<void> {
  await set(bezirksplanKey(p.jahr), p)
}

export async function allesLoeschen(jahr: number): Promise<void> {
  await Promise.all([del(K_AKTION), del(K_STRASSEN), del(K_HAUSHALTE), del(teilnahmenKey(jahr)), del(planKey(jahr)), del(protokollKey(jahr)), del(bezirksplanKey(jahr)), del(zaehlungenKey(jahr)), del(buchungenKey(jahr)), del(K_VORJAHRE)])
}

// ---------------------------------------------------------------- Simulation
const K_SIMULATION = 'simulation'
/** Sicherung des Datenstands vor einer Simulation (wird beim Beenden zurückgespielt) */
export interface SimulationsSicherung<S> {
  start: number
  stand: S
}
export async function loadSimulation<S>(): Promise<SimulationsSicherung<S> | undefined> {
  return get(K_SIMULATION)
}
export async function saveSimulation<S>(s: SimulationsSicherung<S>): Promise<void> {
  await set(K_SIMULATION, s)
}
export async function delSimulation(): Promise<void> {
  await del(K_SIMULATION)
}
