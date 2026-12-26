import { Fragment, useMemo, useState } from 'react'
import type { StoreApi } from '../App'
import {
  adresse,
  anzeigeName,
  haushaltVergleich,
  leereTeilnahme,
  letzterBesuch,
  neueId,
  ortsNamen,
  strassenAnzeige,
  suchText,
  TAG_LABEL,
} from '../logic'
import { STATUS_LABEL, type Haushalt, type Status, type Teilnahme } from '../types'
import HaushaltKarte from './HaushaltKarte'

type StatusFilter = 'alle' | Status

function zeitenKurz(t: Teilnahme): string {
  return t.zeiten
    .map((z) => {
      const zeit = z.von || z.bis ? ` ${z.von ?? ''}–${z.bis ?? ''}` : ''
      return `${z.art === 'nein' ? '✕' : '★'}${TAG_LABEL(z.tag)}${zeit}`
    })
    .join(' ')
}

export default function Verzeichnis({ api }: { api: StoreApi }) {
  const { haushalte, teilnahmen, strassen } = api.store
  const [suche, setSuche] = useState('')
  const [ort, setOrt] = useState('alle')
  const [status, setStatus] = useState<StatusFilter>('alle')
  const [gestrichene, setGestrichene] = useState(false)
  const [offen, setOffen] = useState<string | null>(null)
  const [neuId, setNeuId] = useState<string | null>(null)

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

  const aktive = useMemo(() => haushalte.filter((h) => !h.geloescht), [haushalte])

  const liste = useMemo(() => {
    const q = suchText(suche)
    return aktive
      .filter((h) => gestrichene || !h.gestrichen || h.id === neuId)
      .filter((h) => ort === 'alle' || h.ort === ort)
      .filter((h) => status === 'alle' || (tMap.get(h.id)?.status ?? 'offen') === status)
      .filter(
        (h) =>
          !q ||
          suchText(`${h.name} ${h.vorname} ${strassenAnzeige(h.strasse, ortsKuerzel)} ${h.telefon}`).includes(q),
      )
      .sort(haushaltVergleich)
  }, [aktive, suche, ort, status, gestrichene, tMap, ortsKuerzel, neuId])

  const zaehlung = useMemo(() => {
    const z: Record<Status, number> = { offen: 0, nicht_erreicht: 0, zugesagt: 0, abgesagt: 0 }
    for (const h of aktive) if (!h.gestrichen) z[tMap.get(h.id)?.status ?? 'offen']++
    return z
  }, [aktive, tMap])

  const neu = () => {
    const h: Haushalt = {
      id: neueId(),
      name: '',
      vorname: '',
      strasse: '',
      hnr: '',
      plz: '34587',
      ort: ort === 'alle' ? '' : ort,
      bezirk: null,
      telefon: '',
      whatsapp: false,
      gestrichen: false,
      gestrichenGrund: '',
      pausenstation: false,
      tagesabschluss: false,
      bemerkung: '',
      vorjahrHinweis: '',
      historie: {},
      geaendert: Date.now(),
    }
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
          {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]} ({zaehlung[s]})
            </option>
          ))}
        </select>
        <label className="haken">
          <input type="checkbox" checked={gestrichene} onChange={(e) => setGestrichene(e.target.checked)} />
          gestrichene
        </label>
        <button onClick={neu}>+ neue Familie</button>
      </div>

      <p className="zaehlung">
        {liste.length} angezeigt · {zaehlung.zugesagt} zugesagt · {zaehlung.offen} offen · {zaehlung.nicht_erreicht}{' '}
        nicht erreicht · {zaehlung.abgesagt} abgesagt
      </p>

      {neuer && (
        <div className="liste">
          <div className="gruppe">Neue Familie</div>
          {karte(neuer)}
        </div>
      )}

      <div className="liste">
        {liste
          .filter((h) => h.id !== neuId)
          .map((h) => {
            const t = teilnahme(h.id)
            const gruppe = `${orte.get(h.ort) ?? h.ort ?? '?'} · Bezirk ${h.bezirk ?? '–'}`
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
                    <span className="zeiten">{zeitenKurz(t)}</span>
                    <span className="vorjahr">{letzterBesuch(h)}</span>
                  </span>
                </div>
                {istOffen && karte(h)}
              </Fragment>
            )
          })}
      </div>
    </div>
  )
}
