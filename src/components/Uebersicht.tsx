import { Fragment, useMemo, useState } from 'react'
import type { StoreApi } from '../App'
import { adresse, anzeigeName, ortsNamen, TAG_LABEL, wochentag } from '../logic'
import { konflikte, uhrzeit } from '../plan'
import { besuchZahl } from '../bezirksplan'
import { Kontakt } from './Bezirksplanung'

/** Mehrspaltige Übersicht über alle Tage (aus der regelbasierten Planung berechnet, nur Anzeige) */
export default function Uebersicht({ api, onHandplanung }: { api: StoreApi; onHandplanung: () => void }) {
  const { aktion, haushalte, teilnahmen, strassen } = api.store
  const erg = api.ergebnis
  const [offen, setOffen] = useState<string | null>(null)
  const hMap = useMemo(() => new Map(haushalte.map((h) => [h.id, h])), [haushalte])
  const tMap = useMemo(() => new Map(teilnahmen.map((t) => [t.haushaltId, t])), [teilnahmen])
  const orte = useMemo(() => ortsNamen(strassen), [strassen])
  const ortsKuerzel = useMemo(() => new Set(orte.keys()), [orte])

  return (
    <div className="planung-rahmen">
      <div className="p-werkzeug">
        <span className="gedimmt">Übersicht aus der Planung (nur Anzeige; ändern in „Planung“).</span>
        <button className="mini" onClick={onHandplanung} title="frühere Planung mit Ziehen und Ablegen (unabhängiger Plan)">
          frühere Handplanung öffnen
        </button>
      </div>
      <div className="planung">
        {erg.tage.map((t) => {
          const anzahl = t.abschnitte.reduce((n, a) => n + besuchZahl(a), 0)
          const ende = t.abschnitte.length ? t.abschnitte[t.abschnitte.length - 1].ende : 0
          const start = t.abschnitte.length ? t.abschnitte[0].start : 0
          return (
            <section key={t.tag} className="spalte">
              <header className="sp-kopf">
                <b>
                  {wochentag(aktion.jahr, t.tag)} {TAG_LABEL(t.tag)}
                </b>
                <span className="g-info">
                  {uhrzeit(start)}–{uhrzeit(ende)} · {anzahl} Besuche
                </span>
              </header>
              <div className="sp-liste">
                {t.abschnitte.map((a) => (
                  <Fragment key={a.key}>
                    {a.uebergang ? (
                      <div className={a.uebergang > 0 ? 'bp-mark luecke' : 'bp-mark ueberlappung'}>
                        {a.uebergang > 0 ? `↕ Lücke ${a.uebergang} min` : `⚠ Überlappung ${-a.uebergang} min`}
                      </div>
                    ) : null}
                    <div className={`p-gruppe ${a.terminiert ? '' : 'lose'}`}>
                      <span className="g-titel">
                        {a.key} · {orte.get(hMap.get(a.besuche[0]?.haushaltId)?.ort ?? '') ?? ''}
                      </span>
                      <span className="g-info">
                        {uhrzeit(a.start)}–{uhrzeit(a.ende)} · {besuchZahl(a)}
                      </span>
                    </div>
                    {a.besuche.map((b) => {
                      const h = hMap.get(b.haushaltId)
                      if (!h) return null
                      const tn = tMap.get(h.id)
                      const k = konflikte(h, tn, a.tag, b.min, 1)
                      const key = `${a.key}-${h.id}`
                      return (
                        <Fragment key={key}>
                          {b.abweichung ? (
                            <div className={b.abweichung > 0 ? 'bp-mark luecke' : 'bp-mark ueberlappung'}>
                              {b.abweichung > 0 ? `↕ ${b.abweichung} min` : `⚠ −${-b.abweichung} min`}
                            </div>
                          ) : null}
                          <div
                            className={`p-zeile st-${tn?.status ?? 'offen'} ${k.length ? 'konflikt' : ''}`}
                            onClick={() => setOffen(offen === key ? null : key)}
                            style={{ cursor: 'pointer' }}
                          >
                            <span className={b.anker ? 'p-zeit anker' : 'p-zeit'}>{uhrzeit(b.min)}</span>
                            <span className="punkt" />
                            <span className="p-name">{anzeigeName(h)}</span>
                            <span className="p-adr">{adresse(h, ortsKuerzel)}</span>
                            <span className="p-icons">{k.length > 0 && <span className="warn" title={k.join('\n')}>⚠</span>}</span>
                          </div>
                          {offen === key && (
                            <div className="p-detail">
                              <Kontakt h={h} vorwahl={aktion.vorwahl} />
                              {k.length > 0 && <div className="warn">{k.join(' · ')}</div>}
                            </div>
                          )}
                        </Fragment>
                      )
                    })}
                  </Fragment>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
