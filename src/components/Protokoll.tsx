import { useMemo, useState } from 'react'
import type { StoreApi } from '../App'
import { anzeigeName, neueId, suchText } from '../logic'
import { zeitstempel } from '../mitteilung'
import { ART_LABEL } from '../protokoll'
import type { ProtokollArt, ProtokollEintrag } from '../types'

/** Eingabezeile für einen freien Protokolleintrag */
export function ProtokollNeu({ api, haushaltId }: { api: StoreApi; haushaltId?: string }) {
  const [text, setText] = useState('')
  const speichern = () => {
    const t = text.trim()
    if (!t) return
    api.setProtokoll({ id: neueId(), haushaltId, art: haushaltId ? 'notiz' : 'allgemein', text: t, geaendert: Date.now() })
    setText('')
  }
  return (
    <div className="pr-neu" onClick={(e) => e.stopPropagation()}>
      <input
        value={text}
        placeholder={haushaltId ? 'Absprache, Anruf, Nachricht …' : 'z. B. WhatsApp-Broadcast an …'}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && speichern()}
      />
      <button className="mini aktion" onClick={speichern} disabled={!text.trim()}>
        + eintragen
      </button>
    </div>
  )
}

export function ProtokollZeilen({
  api,
  eintraege,
  mitName,
}: {
  api: StoreApi
  eintraege: ProtokollEintrag[]
  mitName?: boolean
}) {
  const hMap = useMemo(() => new Map(api.store.haushalte.map((h) => [h.id, h])), [api.store.haushalte])
  if (!eintraege.length) return <p className="hinweis">noch keine Einträge</p>
  return (
    <table className="protokoll">
      <tbody>
        {eintraege.map((e) => {
          const h = e.haushaltId ? hMap.get(e.haushaltId) : undefined
          return (
            <tr key={e.id} className={`pr-${e.art}`}>
              <td className="pr-zeit">{zeitstempel(e.geaendert)}</td>
              {mitName && <td className="pr-name">{h ? anzeigeName(h) : '— allgemein —'}</td>}
              <td className="pr-art">{ART_LABEL[e.art]}</td>
              <td>{e.text}</td>
              <td>
                {!e.auto && (
                  <button
                    className="mini"
                    title="Eintrag löschen"
                    onClick={() => confirm('Eintrag löschen?') && api.setProtokoll({ ...e, geloescht: true, geaendert: Date.now() })}
                  >
                    ×
                  </button>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** Protokoll einer Familie (neueste zuerst) */
export function FamilienProtokoll({ api, haushaltId }: { api: StoreApi; haushaltId: string }) {
  const eintraege = api.store.protokoll
    .filter((e) => e.haushaltId === haushaltId && !e.geloescht)
    .sort((a, b) => b.geaendert - a.geaendert)
  return (
    <div className="fam-protokoll">
      <ProtokollNeu api={api} haushaltId={haushaltId} />
      <ProtokollZeilen api={api} eintraege={eintraege} />
    </div>
  )
}

type Filter = 'alle' | ProtokollArt

/** Registerkarte „Protokoll“: alle Einträge, allgemeine Einträge erfassen */
export default function ProtokollAnsicht({ api }: { api: StoreApi }) {
  const [filter, setFilter] = useState<Filter>('alle')
  const [suche, setSuche] = useState('')
  const hMap = useMemo(() => new Map(api.store.haushalte.map((h) => [h.id, h])), [api.store.haushalte])
  const liste = useMemo(() => {
    const q = suchText(suche)
    return api.store.protokoll
      .filter((e) => !e.geloescht && (filter === 'alle' || e.art === filter))
      .filter((e) => {
        if (!q) return true
        const h = e.haushaltId ? hMap.get(e.haushaltId) : undefined
        return suchText(`${e.text} ${h ? anzeigeName(h) : ''}`).includes(q)
      })
      .sort((a, b) => b.geaendert - a.geaendert)
  }, [api.store.protokoll, filter, suche, hMap])

  return (
    <div className="protokoll-ansicht">
      <h2>Allgemeiner Eintrag</h2>
      <ProtokollNeu api={api} />
      <div className="filter">
        <input type="search" placeholder="Suche …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
          <option value="alle">alle Arten</option>
          {(Object.keys(ART_LABEL) as ProtokollArt[]).map((a) => (
            <option key={a} value={a}>
              {ART_LABEL[a]}
            </option>
          ))}
        </select>
        <span className="gedimmt">{liste.length} Einträge</span>
      </div>
      <ProtokollZeilen api={api} eintraege={liste} mitName />
    </div>
  )
}
