import { Fragment, useCallback, useMemo, useState } from 'react'
import type { StoreApi } from '../App'
import {
  adresse,
  anzeigeName,
  haushaltVergleich,
  leereTeilnahme,
  zeitenKurz,
  STATUS_REIHE,
  letzterBesuch,
  neuerHaushalt,
  ortsNamen,
  strassenAnzeige,
  suchText,
  telefonAnzeige,
  strassenIndex,
} from '../logic'
import { anzahlBesuche, effektiverBezirk } from '../bezirksplan'
import { STATUS_LABEL, type Haushalt, type Status } from '../types'
import { geplantText, minuten, type Verplanung } from '../plan'
import { mitteilungText, slotText } from '../mitteilung'
import HaushaltKarte from './HaushaltKarte'

type StatusFilter = 'alle' | Status
type SortSpalte = 'name' | 'vorname' | 'strasse' | 'bezirk' | 'telefon' | 'whatsapp' | 'status' | 'geplant' | 'mitgeteilt'


export default function Verzeichnis({ api }: { api: StoreApi }) {
  const { haushalte, teilnahmen, strassen } = api.store
  // geplante Zeit; bei Besuchten die Zeit des erfolgten Besuchs (ist = true)
  const verplant = useMemo(() => {
    const m = new Map<string, Verplanung[]>(
      [...api.ergebnis.zuordnung].map(([id, z]) => [id, [{ tag: z.tag, min: z.min, eintragId: id }]]),
    )
    for (const t of teilnahmen)
      if (t.besucht && t.besucht.art !== 'nicht_da')
        m.set(t.haushaltId, [{ tag: t.besucht.tag, min: minuten(t.besucht.zeit), eintragId: t.haushaltId, ist: true }])
    return m
  }, [api.ergebnis, teilnahmen])
  const [suche, setSuche] = useState('')
  const [ort, setOrt] = useState('alle')
  const [status, setStatus] = useState<StatusFilter>('alle')
  const [gestrichene, setGestrichene] = useState(false)
  const [besuchte, setBesuchte] = useState(false)
  const [ohneBesuch, setOhneBesuch] = useState(false)
  const [offen, setOffen] = useState<string | null>(null)
  const [neuId, setNeuId] = useState<string | null>(null)
  const [ansicht, setAnsichtRoh] = useState<'bezirke' | 'tabelle'>(
    () => (localStorage.getItem('sternsinger.ansicht') as 'bezirke' | 'tabelle') ?? 'bezirke',
  )
  const setAnsicht = (a: 'bezirke' | 'tabelle') => {
    setAnsichtRoh(a)
    localStorage.setItem('sternsinger.ansicht', a)
  }
  const [sortierung, setSortierung] = useState<{ nach: SortSpalte; ab: boolean }>({ nach: 'bezirk', ab: false })

  const orte = useMemo(() => ortsNamen(strassen), [strassen])
  const ortsKuerzel = useMemo(() => new Set(orte.keys()), [orte])
  const tMap = useMemo(() => new Map(teilnahmen.map((t) => [t.haushaltId, t])), [teilnahmen])
  const teilnahme = (id: string) => tMap.get(id) ?? leereTeilnahme(id)

  const strassenOptionen = useMemo(
    () =>
      strassen
        .map((s) => `${strassenAnzeige(s.name, ortsKuerzel)} (${s.ortName})`)
        .sort((a, b) => a.localeCompare(b, 'de')),
    [strassen, ortsKuerzel],
  )

  // Bezirk nach Hierarchie (2027 > fest > Straßenverzeichnis), damit von Hand zugeordnete Familien bei ihrem Bezirk stehen
  const sIndex = useMemo(() => strassenIndex(strassen), [strassen])
  const bezVon = useCallback((h: Haushalt) => effektiverBezirk(h, tMap.get(h.id), sIndex), [tMap, sIndex])
  // Ortsname je Bezirk aus dem Straßenverzeichnis (für die Gruppenüberschrift)
  const bezirkOrt = useMemo(() => {
    const m = new Map<number, string>()
    for (const st of strassen) if (st.bezirk && !m.has(st.bezirk)) m.set(st.bezirk, st.ortName)
    return m
  }, [strassen])

  const aktive = useMemo(() => haushalte.filter((h) => !h.geloescht), [haushalte])

  const liste = useMemo(() => {
    const q = suchText(suche)
    return aktive
      .filter((h) => gestrichene || !h.gestrichen || h.id === neuId)
      // Besuchte standardmäßig ausblenden (außer beim Filter „besucht“)
      .filter((h) => besuchte || status === 'besucht' || tMap.get(h.id)?.status !== 'besucht')
      // Familien ohne Besuch (0 Besuche, z. B. nur Überweisung) standardmäßig ausblenden
      .filter((h) => ohneBesuch || h.id === neuId || anzahlBesuche(h, tMap.get(h.id)) > 0)
      .filter((h) => ort === 'alle' || h.ort === ort)
      .filter((h) => status === 'alle' || (tMap.get(h.id)?.status ?? 'offen') === status)
      .filter(
        (h) =>
          !q ||
          suchText(`${h.name} ${h.vorname} ${strassenAnzeige(h.strasse, ortsKuerzel)} ${h.telefon}`).includes(q),
      )
      .sort((a, b) => (bezVon(a) ?? 999) - (bezVon(b) ?? 999) || haushaltVergleich(a, b))
  }, [aktive, suche, ort, status, gestrichene, besuchte, ohneBesuch, tMap, ortsKuerzel, neuId, bezVon])

  const tabelle = useMemo(() => {
    const wert = (h: Haushalt): string | number => {
      const t = tMap.get(h.id)
      switch (sortierung.nach) {
        case 'name':
          return suchText(`${h.name} ${h.vorname}`)
        case 'vorname':
          return suchText(`${h.vorname} ${h.name}`)
        case 'strasse':
          return suchText(`${strassenAnzeige(h.strasse, ortsKuerzel)} ${h.hnr.padStart(4, '0')}`)
        case 'telefon':
          return h.telefon
        case 'whatsapp':
          return h.whatsapp ? 0 : 1
        case 'status':
          return STATUS_REIHE.indexOf(t?.status ?? 'offen')
        case 'geplant': {
          const v = verplant.get(h.id)?.[0]
          return v ? v.tag * 10000 + v.min : 999999
        }
        case 'mitgeteilt':
          return t?.mitgeteilt ? t.mitgeteilt.tag * 10000 + Number(t.mitgeteilt.zeit.replace(':', '')) : 999999
        default:
          return 0
      }
    }
    const l = [...liste]
    if (sortierung.nach !== 'bezirk')
      l.sort((a, b) => {
        const x = wert(a)
        const y = wert(b)
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de')
        return c || haushaltVergleich(a, b)
      })
    if (sortierung.ab) l.reverse()
    return l
  }, [liste, sortierung, tMap, verplant, ortsKuerzel])

  const kopfZelle = (nach: SortSpalte, text: string) => (
    <th
      className={sortierung.nach === nach ? 'sortiert' : ''}
      onClick={() => setSortierung((s) => ({ nach, ab: s.nach === nach ? !s.ab : false }))}
    >
      {text}
      {sortierung.nach === nach ? (sortierung.ab ? ' ▲' : ' ▼') : ''}
    </th>
  )

  const zaehlung = useMemo(() => {
    const z = Object.fromEntries(STATUS_REIHE.map((s) => [s, 0])) as Record<Status, number>
    for (const h of aktive) if (!h.gestrichen) z[tMap.get(h.id)?.status ?? 'offen']++
    return z
  }, [aktive, tMap])

  const neu = () => {
    const h: Haushalt = neuerHaushalt({ ort: ort === 'alle' ? '' : ort })
    api.setHaushalt(h)
    setSuche('')
    setStatus('alle')
    setNeuId(h.id)
    setOffen(h.id)
  }

  const neuer = neuId ? aktive.find((h) => h.id === neuId) : undefined

  const karte = (h: Haushalt) => (
    <HaushaltKarte
      api={api}
      h={h}
      t={teilnahme(h.id)}
      strassenListeId="strassen-liste"
      ortsKuerzel={ortsKuerzel}
      onSchliessen={() => {
        setOffen(null)
        if (h.id === neuId) setNeuId(null)
      }}
    />
  )

  let letzteGruppe = ''

  return (
    <div className="verzeichnis">
      <datalist id="strassen-liste">
        {strassenOptionen.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>

      <div className="klebt">
      <div className="filter">
        <input
          className="suche"
          type="search"
          placeholder="Suche: Name, Straße, Telefon …"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
        />
        <select value={ort} onChange={(e) => setOrt(e.target.value)}>
          <option value="alle">alle Stadtteile</option>
          {[...orte.entries()]
            .sort((a, b) => a[1].localeCompare(b[1], 'de'))
            .map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
          <option value="alle">alle Status</option>
          {STATUS_REIHE.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]} ({zaehlung[s]})
            </option>
          ))}
        </select>
        <label className="haken">
          <input type="checkbox" checked={gestrichene} onChange={(e) => setGestrichene(e.target.checked)} />
          gestrichene
        </label>
        <label className="haken">
          <input type="checkbox" checked={besuchte} onChange={(e) => setBesuchte(e.target.checked)} />
          besuchte
        </label>
        <label className="haken" title="Familien mit 0 Besuchen an der Adresse (z. B. nur Überweisung)">
          <input type="checkbox" checked={ohneBesuch} onChange={(e) => setOhneBesuch(e.target.checked)} />
          ohne Besuch
        </label>
        <div className="segment">
          <button className={ansicht === 'bezirke' ? 'seg aktiv st-zugesagt' : 'seg'} onClick={() => setAnsicht('bezirke')}>
            nach Bezirken
          </button>
          <button className={ansicht === 'tabelle' ? 'seg aktiv st-zugesagt' : 'seg'} onClick={() => setAnsicht('tabelle')}>
            Tabelle
          </button>
        </div>
        <button onClick={neu}>+ neue Familie</button>
      </div>

      <p className="zaehlung">
        {liste.length} angezeigt · {zaehlung.zugesagt} zugesagt · {zaehlung.offen} offen · {zaehlung.nicht_erreicht}{' '}
        nicht erreicht · {zaehlung.abgesagt} abgesagt
      </p>
      </div>

      {neuer && (
        <div className="liste">
          <div className="gruppe">Neue Familie</div>
          {karte(neuer)}
        </div>
      )}

      {ansicht === 'tabelle' && (
        <table className="v-tabelle">
          <thead>
            <tr>
              {kopfZelle('name', 'Name')}
              {kopfZelle('vorname', 'Vorname')}
              {kopfZelle('strasse', 'Adresse')}
              {kopfZelle('bezirk', 'Ort · Bez.')}
              {kopfZelle('telefon', 'Telefon')}
              {kopfZelle('whatsapp', 'WA')}
              {kopfZelle('status', 'Status')}
              <th>Zeiten</th>
              {kopfZelle('geplant', 'geplant')}
              {kopfZelle('mitgeteilt', 'mitgeteilt')}
            </tr>
          </thead>
          <tbody>
            {tabelle
              .filter((h) => h.id !== neuId)
              .map((h) => {
                const t = teilnahme(h.id)
                const istOffen = offen === h.id
                const umschalten = () => setOffen(istOffen ? null : h.id)
                return (
                  <Fragment key={h.id}>
                    <tr className={`st-${t.status} ${h.gestrichen ? 'gestrichen' : ''} ${istOffen ? 'offen' : ''}`}>
                      <td className="name" onClick={umschalten}>
                        <span className="punkt" /> {h.name || '(ohne Namen)'}
                      </td>
                      <td onClick={umschalten}>{h.vorname}</td>
                      <td onClick={umschalten}>{adresse(h, ortsKuerzel)}</td>
                      <td onClick={umschalten} className="gedimmt">
                        {h.ort} {bezVon(h) ?? '–'}
                      </td>
                      <td>{telefonAnzeige(h.telefon, api.store.aktion.vorwahl)}</td>
                      <td>
                        <input
                          type="checkbox"
                          checked={h.whatsapp}
                          onChange={(e) => api.setHaushalt({ ...h, whatsapp: e.target.checked, geaendert: Date.now() })}
                        />
                      </td>
                      <td>
                        <select
                          className={`mini st-sel-${t.status}`}
                          value={t.status}
                          onChange={(e) => api.setTeilnahme({ ...t, status: e.target.value as Status, geaendert: Date.now() })}
                        >
                          {STATUS_REIHE.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABEL[s]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="zeiten" onClick={umschalten}>
                        {zeitenKurz(t)}
                      </td>
                      <td className="geplant" onClick={umschalten}>
                        {(verplant.get(h.id) ?? []).map((v: Verplanung) => `${v.ist ? '✓ ' : ''}${geplantText(v)}`).join(', ')}
                      </td>
                      <td onClick={umschalten} title={t.mitgeteilt ? mitteilungText(t.mitgeteilt) : ''}>
                        {t.mitgeteilt ? `${t.mitgeteilt.tag}.1. ${slotText(t.mitgeteilt)}` : ''}
                      </td>
                    </tr>
                    {istOffen && (
                      <tr>
                        <td colSpan={10}>{karte(h)}</td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
          </tbody>
        </table>
      )}

      {ansicht === 'bezirke' && (
      <div className="liste">
        {liste
          .filter((h) => h.id !== neuId)
          .map((h) => {
            const t = teilnahme(h.id)
            const bz = bezVon(h)
            const gruppe = `${(bz && bezirkOrt.get(bz)) ?? orte.get(h.ort) ?? h.ort ?? '?'} · Bezirk ${bz ?? '–'}`
            const kopf = gruppe !== letzteGruppe
            letzteGruppe = gruppe
            const istOffen = offen === h.id
            return (
              <Fragment key={h.id}>
                {kopf && <div className="gruppe">{gruppe}</div>}
                <div
                  className={`zeile st-${t.status} ${h.gestrichen ? 'gestrichen' : ''} ${istOffen ? 'offen' : ''}`}
                  onClick={() => setOffen(istOffen ? null : h.id)}
                >
                  <span className="punkt" title={STATUS_LABEL[t.status]} />
                  <span className="name">{anzeigeName(h) || '(ohne Namen)'}</span>
                  <span className="adr">{adresse(h, ortsKuerzel)}</span>
                  <span className="info">
                    {h.pausenstation && <span title="Pausenstation">☕</span>}
                    {h.tagesabschluss && <span title="Tagesabschluss">🍽</span>}
                    {h.whatsapp && <span title="WhatsApp">💬</span>}
                    {anzahlBesuche(h, t) === 0 && <span className="gedimmt" title="Besuche an der Adresse = 0: wird nicht eingeplant">kein Besuch</span>}
                    <span className="zeiten">{zeitenKurz(t)}</span>
                    {verplant.get(h.id)?.map((v) => (
                      <span key={v.eintragId} className={v.ist ? 'geplant ist' : 'geplant'} title={v.ist ? 'besucht' : 'geplant'}>
                        {v.ist ? '✓' : '📅'} {geplantText(v)}
                      </span>
                    ))}
                    <span className="vorjahr">{letzterBesuch(h)}</span>
                  </span>
                </div>
                {istOffen && karte(h)}
              </Fragment>
            )
          })}
      </div>
      )}
    </div>
  )
}
