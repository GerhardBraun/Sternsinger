import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Daten from './components/Daten'
import Verzeichnis from './components/Verzeichnis'
import {
  loadAktion,
  loadHaushalte,
  loadStrassen,
  loadTeilnahmen,
  saveAktion,
  saveHaushalte,
  saveStrassen,
  saveTeilnahmen,
} from './storage'
import type { Aktion, Haushalt, Strasse, Teilnahme } from './types'

type Tab = 'verzeichnis' | 'daten'

const TABS: { id: Tab; label: string }[] = [
  { id: 'verzeichnis', label: 'Verzeichnis' },
  { id: 'daten', label: 'Daten' },
]

export interface Store {
  aktion: Aktion
  strassen: Strasse[]
  haushalte: Haushalt[]
  teilnahmen: Teilnahme[]
}

export interface StoreApi {
  store: Store
  setHaushalt: (h: Haushalt) => void
  setTeilnahme: (t: Teilnahme) => void
  setAktion: (a: Aktion) => void
  ersetzen: (s: Store) => Promise<void>
}

export default function App() {
  const [tab, setTab] = useState<Tab>('verzeichnis')
  const [store, setStore] = useState<Store | null>(null)
  // Spiegel des aktuellen Stands: schnelle Änderungen hintereinander dürfen sich nicht überschreiben
  const ref = useRef<Store | null>(null)

  useEffect(() => {
    ;(async () => {
      const aktion = await loadAktion()
      const [strassen, haushalte, teilnahmen] = await Promise.all([
        loadStrassen(),
        loadHaushalte(),
        loadTeilnahmen(aktion.jahr),
      ])
      const s = { aktion, strassen, haushalte, teilnahmen }
      ref.current = s
      setStore(s)
      if (haushalte.length === 0) setTab('daten')
    })()
  }, [])

  const aendern = useCallback((f: (s: Store) => Store) => {
    if (!ref.current) return
    const neu = f(ref.current)
    ref.current = neu
    setStore(neu)
    return neu
  }, [])

  const setHaushalt = useCallback(
    (h: Haushalt) => {
      const neu = aendern((s) => {
        const da = s.haushalte.some((x) => x.id === h.id)
        const haushalte = da ? s.haushalte.map((x) => (x.id === h.id ? h : x)) : [...s.haushalte, h]
        return { ...s, haushalte }
      })
      if (neu) void saveHaushalte(neu.haushalte)
    },
    [aendern],
  )

  const setTeilnahme = useCallback(
    (t: Teilnahme) => {
      const neu = aendern((s) => {
        const da = s.teilnahmen.some((x) => x.haushaltId === t.haushaltId)
        const teilnahmen = da ? s.teilnahmen.map((x) => (x.haushaltId === t.haushaltId ? t : x)) : [...s.teilnahmen, t]
        return { ...s, teilnahmen }
      })
      if (neu) void saveTeilnahmen(neu.aktion.jahr, neu.teilnahmen)
    },
    [aendern],
  )

  const setAktion = useCallback(
    async (a: Aktion) => {
      const jahrWechsel = ref.current && ref.current.aktion.jahr !== a.jahr
      const teilnahmen = jahrWechsel ? await loadTeilnahmen(a.jahr) : ref.current?.teilnahmen ?? []
      aendern((s) => ({ ...s, aktion: a, teilnahmen }))
      void saveAktion(a)
    },
    [aendern],
  )

  const ersetzen = useCallback(async (s: Store) => {
    await Promise.all([
      saveAktion(s.aktion),
      saveStrassen(s.strassen),
      saveHaushalte(s.haushalte),
      saveTeilnahmen(s.aktion.jahr, s.teilnahmen),
    ])
    ref.current = s
    setStore(s)
  }, [])

  const api = useMemo<StoreApi | null>(
    () => (store ? { store, setHaushalt, setTeilnahme, setAktion, ersetzen } : null),
    [store, setHaushalt, setTeilnahme, setAktion, ersetzen],
  )

  if (!api) return <div className="loading">Lade …</div>

  return (
    <div className="app">
      <header className="kopf">
        <span className="titel">★ Sternsinger {api.store.aktion.jahr}</span>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'tab aktiv' : 'tab'} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="inhalt">
        {tab === 'verzeichnis' && <Verzeichnis api={api} />}
        {tab === 'daten' && <Daten api={api} />}
      </main>
    </div>
  )
}
