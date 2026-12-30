import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Daten from './components/Daten'
import Planung from './components/Planung'
import ProtokollAnsicht from './components/Protokoll'
import { autoProtokoll } from './protokoll'
import Verzeichnis from './components/Verzeichnis'
import {
  loadAktion,
  leererPlan,
  loadHaushalte,
  loadPlan,
  loadProtokoll,
  loadStrassen,
  loadTeilnahmen,
  saveAktion,
  saveHaushalte,
  savePlan,
  saveProtokoll,
  saveStrassen,
  saveTeilnahmen,
} from './storage'
import type { Aktion, Haushalt, Plan, ProtokollEintrag, Strasse, Teilnahme } from './types'

type Tab = 'verzeichnis' | 'planung' | 'protokoll' | 'daten'

const TABS: { id: Tab; label: string }[] = [
  { id: 'verzeichnis', label: 'Verzeichnis' },
  { id: 'planung', label: 'Planung' },
  { id: 'protokoll', label: 'Protokoll' },
  { id: 'daten', label: 'Daten' },
]

export interface Store {
  aktion: Aktion
  strassen: Strasse[]
  haushalte: Haushalt[]
  teilnahmen: Teilnahme[]
  plan: Plan
  protokoll: ProtokollEintrag[]
}

export interface StoreApi {
  store: Store
  setHaushalt: (h: Haushalt) => void
  setTeilnahme: (t: Teilnahme) => void
  setAktion: (a: Aktion) => void
  setPlan: (p: Plan) => void
  setProtokoll: (e: ProtokollEintrag) => void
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
      const [strassen, haushalte, teilnahmen, plan, protokoll] = await Promise.all([
        loadStrassen(),
        loadHaushalte(),
        loadTeilnahmen(aktion.jahr),
        loadPlan(aktion.jahr),
        loadProtokoll(aktion.jahr),
      ])
      const s = { aktion, strassen, haushalte, teilnahmen, plan, protokoll }
      // Browser bitten, die Daten nicht bei Speicherknappheit zu löschen
      void navigator.storage?.persist?.()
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
      let protokollGeaendert = false
      const neu = aendern((s) => {
        const alt = s.teilnahmen.find((x) => x.haushaltId === t.haushaltId)
        const teilnahmen = alt ? s.teilnahmen.map((x) => (x.haushaltId === t.haushaltId ? t : x)) : [...s.teilnahmen, t]
        const protokoll = autoProtokoll(s.protokoll, alt, t)
        protokollGeaendert = protokoll !== s.protokoll
        return { ...s, teilnahmen, protokoll }
      })
      if (neu) {
        void saveTeilnahmen(neu.aktion.jahr, neu.teilnahmen)
        if (protokollGeaendert) void saveProtokoll(neu.aktion.jahr, neu.protokoll)
      }
    },
    [aendern],
  )

  const setAktion = useCallback(
    async (a: Aktion) => {
      const jahrWechsel = ref.current && ref.current.aktion.jahr !== a.jahr
      const teilnahmen = jahrWechsel ? await loadTeilnahmen(a.jahr) : ref.current?.teilnahmen ?? []
      const plan = jahrWechsel ? await loadPlan(a.jahr) : ref.current?.plan ?? leererPlan(a.jahr)
      const protokoll = jahrWechsel ? await loadProtokoll(a.jahr) : ref.current?.protokoll ?? []
      aendern((s) => ({ ...s, aktion: a, teilnahmen, plan, protokoll }))
      void saveAktion(a)
    },
    [aendern],
  )

  const setPlan = useCallback(
    (p: Plan) => {
      const neu = aendern((s) => ({ ...s, plan: { ...p, jahr: s.aktion.jahr } }))
      if (neu) void savePlan(neu.plan)
    },
    [aendern],
  )

  const setProtokoll = useCallback(
    (e: ProtokollEintrag) => {
      const neu = aendern((s) => {
        const da = s.protokoll.some((x) => x.id === e.id)
        return { ...s, protokoll: da ? s.protokoll.map((x) => (x.id === e.id ? e : x)) : [...s.protokoll, e] }
      })
      if (neu) void saveProtokoll(neu.aktion.jahr, neu.protokoll)
    },
    [aendern],
  )

  const ersetzen = useCallback(async (s: Store) => {
    await Promise.all([
      saveAktion(s.aktion),
      saveStrassen(s.strassen),
      saveHaushalte(s.haushalte),
      saveTeilnahmen(s.aktion.jahr, s.teilnahmen),
      savePlan(s.plan),
      saveProtokoll(s.aktion.jahr, s.protokoll),
    ])
    ref.current = s
    setStore(s)
  }, [])

  const api = useMemo<StoreApi | null>(
    () => (store ? { store, setHaushalt, setTeilnahme, setAktion, setPlan, setProtokoll, ersetzen } : null),
    [store, setHaushalt, setTeilnahme, setAktion, setPlan, setProtokoll, ersetzen],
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
        {tab === 'planung' && <Planung api={api} />}
        {tab === 'protokoll' && <ProtokollAnsicht api={api} />}
        {tab === 'daten' && <Daten api={api} />}
      </main>
    </div>
  )
}
