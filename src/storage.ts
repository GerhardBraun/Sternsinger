import { del, get, set } from 'idb-keyval'
import type { Aktion, Haushalt, Strasse, Teilnahme } from './types'

const K_AKTION = 'aktion'
const K_STRASSEN = 'strassen'
const K_HAUSHALTE = 'haushalte'
const teilnahmenKey = (jahr: number) => `teilnahmen-${jahr}`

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

export async function allesLoeschen(jahr: number): Promise<void> {
  await Promise.all([del(K_AKTION), del(K_STRASSEN), del(K_HAUSHALTE), del(teilnahmenKey(jahr))])
}
