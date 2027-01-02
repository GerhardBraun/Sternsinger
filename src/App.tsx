import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Auswertung from './components/Auswertung'
import Daten from './components/Daten'
import Planung from './components/Planung'
import ProtokollAnsicht from './components/Protokoll'
import { autoProtokoll } from './protokoll'
import { berechnePlan, type PlanErgebnis } from './bezirksplan'
import { strassenIndex } from './logic'
import Begleitung from './components/Begleitung'
import { useHoeheAlsVariable } from './hoehe'
import Bezirksplanung from './components/Bezirksplanung'
import Uebersicht from './components/Uebersicht'
import Verzeichnis from './components/Verzeichnis'
import {
  loadAktion,
  leererBezirksPlan,
  leererPlan,
  loadBezirksPlan,
  loadHaushalte,
  loadPlan,
  loadProtokoll,
  loadStrassen,
  loadTeilnahmen,
  saveAktion,
  saveBezirksPlan,
  saveHaushalte,
  savePlan,
  saveProtokoll,
  saveStrassen,
  saveTeilnahmen,
  loadZaehlungen,
  loadBuchungen,
  loadVorjahre,
  saveVorjahre,
  saveBuchungen,
  saveZaehlungen,
  delSimulation,
  loadSimulation,
  saveSimulation,
} from './storage'
import type { Aktion, BezirksPlan, Haushalt, Plan, ProtokollEintrag, Strasse, Teilnahme, Zaehlung, Buchung, Vorjahr } from './types'

type Tab = 'verzeichnis' | 'planung' | 'uebersicht' | 'handplanung' | 'tour' | 'protokoll' | 'auswertung' | 'daten'

const TABS: { id: Tab; label: string }[] = [
  { id: 'verzeichnis', label: 'Verzeichnis' },
  { id: 'planung', label: 'Planung' },
  { id: 'uebersicht', label: 'Übersicht' },
  { id: 'tour', label: 'Tour' },
  { id: 'protokoll', label: 'Protokoll' },
  { id: 'auswertung', label: 'Auswertung' },
  { id: 'daten', label: 'Daten' },
]

export interface Store {
  aktion: Aktion
  strassen: Strasse[]
  haushalte: Haushalt[]
  teilnahmen: Teilnahme[]
  plan: Plan
  protokoll: ProtokollEintrag[]
  bezirksplan: BezirksPlan
  zaehlungen: Zaehlung[]
  buchungen: Buchung[]
  /** Ergebnisse früherer Jahre (jahresunabhängig gespeichert) */
  vorjahre: Vorjahr[]
}

export interface StoreApi {
  store: Store
  /** berechnete Planung (Abschnitte, Zeiten) */
  ergebnis: PlanErgebnis
  setBezirksPlan: (p: BezirksPlan) => void
  setHaushalt: (h: Haushalt) => void
  setTeilnahme: (t: Teilnahme) => void
  setAktion: (a: Aktion) => void
  setPlan: (p: Plan) => void
  setProtokoll: (e: ProtokollEintrag) => void
  setZaehlung: (z: Zaehlung) => void
  /** Buchungen einfügen oder ersetzen (je id) */
  setBuchungen: (l: Buchung[]) => void
  /** Vorjahre einfügen oder ersetzen (je Jahr) */
  setVorjahre: (l: Vorjahr[]) => void
  ersetzen: (s: Store) => Promise<void>
  /** Beginn einer laufenden Simulation (ms) oder null */
  simulation: number | null
  simStarten: () => Promise<void>
  simBeenden: () => Promise<void>
}

export default function App() {
  // zuletzt gewählte Registerkarte merken (auf dem iPad öffnet die App so wieder mit „Tour“)
  const [tab, setTabState] = useState<Tab>(() => (localStorage.getItem('sternsinger.tab') as Tab | null) ?? 'verzeichnis')
  const setTab = useCallback((t: Tab) => {
    setTabState(t)
    localStorage.setItem('sternsinger.tab', t)
  }, [])
  const [store, setStore] = useState<Store | null>(null)
  const [simulation, setSimulation] = useState<number | null>(null)
  // Spiegel des aktuellen Stands: schnelle Änderungen hintereinander dürfen sich nicht überschreiben
  const ref = useRef<Store | null>(null)
  const kopfRef = useHoeheAlsVariable<HTMLElement>('--kopf-h')

  useEffect(() => {
    ;(async () => {
      const aktion = await loadAktion()
      const [strassen, haushalte, teilnahmen, plan, protokoll, bezirksplan, zaehlungen, buchungen, vorjahre] = await Promise.all([
        loadStrassen(),
        loadHaushalte(),
        loadTeilnahmen(aktion.jahr),
        loadPlan(aktion.jahr),
        loadProtokoll(aktion.jahr),
        loadBezirksPlan(aktion.jahr),
        loadZaehlungen(aktion.jahr),
        loadBuchungen(aktion.jahr),
        loadVorjahre(),
      ])
      const s = { aktion, strassen, haushalte, teilnahmen, plan, protokoll, bezirksplan, zaehlungen, buchungen, vorjahre }
      const sim = await loadSimulation<Store>()
      if (sim) setSimulation(sim.start)
      // Browser bitten, die Daten nicht bei Speicherknappheit zu löschen
      void navigator.storage?.persist?.()
      ref.current = s
      setStore(s)
      if (haushalte.length === 0) setTabState('daten')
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
      const bezirksplan = jahrWechsel ? await loadBezirksPlan(a.jahr) : ref.current?.bezirksplan ?? leererBezirksPlan(a.jahr)
      const zaehlungen = jahrWechsel ? await loadZaehlungen(a.jahr) : ref.current?.zaehlungen ?? []
      const buchungen = jahrWechsel ? await loadBuchungen(a.jahr) : ref.current?.buchungen ?? []
      aendern((s) => ({ ...s, aktion: a, teilnahmen, plan, protokoll, bezirksplan, zaehlungen, buchungen }))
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

  const setBezirksPlan = useCallback(
    (p: BezirksPlan) => {
      const neu = aendern((s) => ({ ...s, bezirksplan: { ...p, jahr: s.aktion.jahr, geaendert: Date.now() } }))
      if (neu) void saveBezirksPlan(neu.bezirksplan)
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

  const setZaehlung = useCallback(
    (z: Zaehlung) => {
      const neu = aendern((s) => {
        const da = s.zaehlungen.some((x) => x.id === z.id)
        return { ...s, zaehlungen: da ? s.zaehlungen.map((x) => (x.id === z.id ? z : x)) : [...s.zaehlungen, z] }
      })
      if (neu) void saveZaehlungen(neu.aktion.jahr, neu.zaehlungen)
    },
    [aendern],
  )

  const setBuchungen = useCallback(
    (l: Buchung[]) => {
      const neu = aendern((s) => {
        const m = new Map(s.buchungen.map((b) => [b.id, b]))
        for (const b of l) m.set(b.id, b)
        return { ...s, buchungen: [...m.values()] }
      })
      if (neu) void saveBuchungen(neu.aktion.jahr, neu.buchungen)
    },
    [aendern],
  )

  const setVorjahre = useCallback(
    (l: Vorjahr[]) => {
      const neu = aendern((s) => {
        const m = new Map(s.vorjahre.map((v) => [v.jahr, v]))
        for (const v of l) m.set(v.jahr, v)
        return { ...s, vorjahre: [...m.values()].sort((a, b) => a.jahr - b.jahr) }
      })
      if (neu) void saveVorjahre(neu.vorjahre)
    },
    [aendern],
  )

  const ersetzen = useCallback(async (roh: Store) => {
    // ältere Stände (z. B. Simulationssicherung) kennen noch keine Zählungen
    const s = { ...roh, zaehlungen: roh.zaehlungen ?? [], buchungen: roh.buchungen ?? [], vorjahre: roh.vorjahre ?? [] }
    await Promise.all([
      saveZaehlungen(s.aktion.jahr, s.zaehlungen),
      saveBuchungen(s.aktion.jahr, s.buchungen),
      saveVorjahre(s.vorjahre),
      saveAktion(s.aktion),
      saveStrassen(s.strassen),
      saveHaushalte(s.haushalte),
      saveTeilnahmen(s.aktion.jahr, s.teilnahmen),
      savePlan(s.plan),
      saveProtokoll(s.aktion.jahr, s.protokoll),
      saveBezirksPlan(s.bezirksplan),
    ])
    ref.current = s
    setStore(s)
  }, [])

  // Simulation: Datenstand sichern; beim Beenden wird er vollständig zurückgespielt
  const simStarten = useCallback(async () => {
    if (!ref.current) return
    const start = Date.now()
    await saveSimulation<Store>({ start, stand: structuredClone(ref.current) })
    setSimulation(start)
  }, [])
  const simBeenden = useCallback(async () => {
    const sim = await loadSimulation<Store>()
    if (sim) await ersetzen(sim.stand)
    await delSimulation()
    localStorage.removeItem('sternsinger.simzeit')
    setSimulation(null)
  }, [ersetzen])

  const ergebnis = useMemo(
    () =>
      store
        ? berechnePlan(
            store.aktion,
            store.bezirksplan,
            store.haushalte,
            new Map(store.teilnahmen.map((t) => [t.haushaltId, t])),
            strassenIndex(store.strassen),
          )
        : null,
    [store],
  )

  // Ankerzeiten halten ihren Tag fest (Benutzerentscheidung 30.12.): Ankerzeiten ohne feste Zuordnung
  // – aus älteren Ständen oder eingelesenen Dateien – werden in ihrem jetzigen Abschnitt fest eingeordnet
  useEffect(() => {
    if (!ergebnis) return
    const ohneTag = (t: Teilnahme) => !!t.anker && !t.fest && ergebnis.zuordnung.has(t.haushaltId)
    if (!ref.current?.teilnahmen.some(ohneTag)) return
    const jetzt = Date.now()
    const neu = aendern((s) => ({
      ...s,
      teilnahmen: s.teilnahmen.map((t) => {
        const z = ohneTag(t) ? ergebnis.zuordnung.get(t.haushaltId) : undefined
        if (!z) return t
        return { ...t, fest: z.num > 0 ? { tag: z.tag, num: z.num, teil: true } : { tag: z.tag, num: 0 }, geaendert: jetzt }
      }),
    }))
    if (neu) void saveTeilnahmen(neu.aktion.jahr, neu.teilnahmen)
  }, [ergebnis, aendern])

  // erfasste Besuche (Tour, auch aus älteren Ständen oder eingelesenen Dateien) tragen den Status „besucht“
  useEffect(() => {
    const vorStatus = new Set(['offen', 'nicht_erreicht', 'antwort_erwartet', 'zugesagt'])
    const nachholen = (t: Teilnahme) => !!t.besucht && t.besucht.art !== 'nicht_da' && vorStatus.has(t.status)
    if (!store?.teilnahmen.some(nachholen)) return
    const jetzt = Date.now()
    const neu = aendern((s) => ({
      ...s,
      teilnahmen: s.teilnahmen.map((t) => (nachholen(t) ? { ...t, status: 'besucht' as const, geaendert: jetzt } : t)),
    }))
    if (neu) void saveTeilnahmen(neu.aktion.jahr, neu.teilnahmen)
  }, [store, aendern])

  const api = useMemo<StoreApi | null>(
    () =>
      store && ergebnis
        ? {
            store,
            ergebnis,
            setHaushalt,
            setTeilnahme,
            setAktion,
            setPlan,
            setBezirksPlan,
            setProtokoll,
            setZaehlung,
            setBuchungen,
            setVorjahre,
            ersetzen,
            simulation,
            simStarten,
            simBeenden,
          }
        : null,
    [store, ergebnis, setHaushalt, setTeilnahme, setAktion, setPlan, setBezirksPlan, setProtokoll, setZaehlung, setBuchungen, setVorjahre, ersetzen, simulation, simStarten, simBeenden],
  )

  if (!api) return <div className="loading">Lade …</div>

  return (
    <div className="app">
      <header className="kopf" ref={kopfRef}>
        <span className="titel">★ Sternsinger {api.store.aktion.jahr}</span>
        {api.simulation && (
          <span className="sim-banner" title="Alle Änderungen seit Beginn der Simulation werden beim Beenden verworfen.">
            SIMULATION seit {new Date(api.simulation).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}{' '}
            <button
              className="mini"
              onClick={() =>
                window.confirm('Simulation beenden? Der Planungs- und Protokollstand von vor der Simulation wird wiederhergestellt.') &&
                void api.simBeenden()
              }
            >
              beenden
            </button>
          </span>
        )}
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
        {tab === 'planung' && <Bezirksplanung api={api} />}
        {tab === 'uebersicht' && <Uebersicht api={api} onHandplanung={() => setTab('handplanung')} />}
        {tab === 'handplanung' && <Planung api={api} />}
        {tab === 'tour' && <Begleitung api={api} onDaten={() => setTab('daten')} />}
        {tab === 'protokoll' && <ProtokollAnsicht api={api} />}
        {tab === 'auswertung' && <Auswertung api={api} />}
        {tab === 'daten' && <Daten api={api} />}
      </main>
    </div>
  )
}
