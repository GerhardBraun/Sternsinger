import { Fragment, useMemo, useState } from 'react'
import type { StoreApi } from '../App'
import {
  datumKurz,
  ergebnis,
  euro,
  MUENZEN,
  muenzFehler,
  muenzLabel,
  muenzSumme,
  QUITTUNG_GRENZE,
  QUITTUNG_LABEL,
  quittungSetzen,
  quittungsCsv,
  quittungsListe,
  quittungStand,
  SCHEINE,
  scheinSumme,
  spendeSetzen,
  spendenZeilen,
  ZAEHL_ART_LABEL,
  zaehlSumme,
  zaehlTitel,
  type SpendenZeile,
} from '../auswertung'
import { adresse, anzeigeName, leereTeilnahme, neueId, ortsNamen, strassenAnzeige, suchText, wochentag } from '../logic'
import type { ZaehlArt, Zaehlung } from '../types'
import BetragFeld from './BetragFeld'
import SpendeEditor from './SpendeEditor'

type Ansicht = 'zaehlung' | 'spenden' | 'quittungen' | 'ergebnis'
const ANSICHTEN: { id: Ansicht; label: string }[] = [
  { id: 'zaehlung', label: 'Zählhilfe' },
  { id: 'spenden', label: 'Spenden' },
  { id: 'quittungen', label: 'Quittungsliste' },
  { id: 'ergebnis', label: 'Ergebnis' },
]

function csvSpeichern(inhalt: string, name: string) {
  const url = URL.createObjectURL(new Blob([inhalt], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Auswertung({ api }: { api: StoreApi }) {
  const [ansicht, setAnsichtRoh] = useState<Ansicht>(
    () => (localStorage.getItem('sternsinger.auswertung') as Ansicht | null) ?? 'zaehlung',
  )
  const setAnsicht = (a: Ansicht) => {
    setAnsichtRoh(a)
    localStorage.setItem('sternsinger.auswertung', a)
  }
  return (
    <div className="auswertung">
      <div className="klebt">
        <div className="filter">
          <div className="segment">
            {ANSICHTEN.map((a) => (
              <button key={a.id} className={ansicht === a.id ? 'seg aktiv st-zugesagt' : 'seg'} onClick={() => setAnsicht(a.id)}>
                {a.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {ansicht === 'zaehlung' && <Zaehlhilfe api={api} />}
      {ansicht === 'spenden' && <Spenden api={api} />}
      {ansicht === 'quittungen' && <Quittungen api={api} />}
      {ansicht === 'ergebnis' && <ErgebnisAnsicht api={api} />}
    </div>
  )
}

/* ---------------- Zählhilfe ---------------- */

function Zaehlhilfe({ api }: { api: StoreApi }) {
  const { aktion, zaehlungen } = api.store
  const aktiveTage = aktion.tage.filter((d) => d.aktiv).map((d) => d.tag)
  const liste = useMemo(
    () =>
      zaehlungen
        .filter((z) => !z.geloescht)
        .sort((a, b) => {
          const r = (z: Zaehlung) => (z.art === 'tag' ? (z.tag ?? 0) : { sonstig: 50, kollekte_6: 60, kollekte_saso: 70 }[z.art])
          return r(a) - r(b) || a.geaendert - b.geaendert
        }),
    [zaehlungen],
  )
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const z = liste.find((x) => x.id === gewaehlt) ?? null

  const neu = (art: ZaehlArt) => {
    const heute = new Date()
    const tagHeute = heute.getFullYear() === aktion.jahr && heute.getMonth() === 0 ? heute.getDate() : undefined
    const tag = art === 'tag' ? (tagHeute && tagHeute <= 6 ? tagHeute : aktiveTage[0] ?? 1) : undefined
    const nz: Zaehlung = { id: neueId(), art, tag, muenzen: {}, scheine: {}, geaendert: Date.now() }
    api.setZaehlung(nz)
    setGewaehlt(nz.id)
  }
  const set = (teil: Partial<Zaehlung>) => z && api.setZaehlung({ ...z, ...teil, geaendert: Date.now() })

  return (
    <div className="zaehlhilfe">
      <div className="zh-liste">
        {liste.map((x) => (
          <button key={x.id} className={`zh-eintrag ${x.id === z?.id ? 'aktiv' : ''}`} onClick={() => setGewaehlt(x.id)}>
            <span>{zaehlTitel(x)}</span>
            <b>{euro(zaehlSumme(x))}</b>
          </button>
        ))}
        {!liste.length && <div className="hinweis">Noch keine Zählung angelegt.</div>}
        <div className="zh-neu">
          <button className="mini" onClick={() => neu('tag')}>＋ Sammlung (Tag)</button>
          <button className="mini" onClick={() => neu('kollekte_6')}>＋ Kollekte 6.1.</button>
          <button className="mini" onClick={() => neu('kollekte_saso')}>＋ Kollekte Sa/So</button>
          <button className="mini" onClick={() => neu('sonstig')}>＋ Sonstiges</button>
        </div>
      </div>

      {z ? (
        <div className="zh-editor karte">
          <div className="karte-zeile">
            <span className="zh-kopf">
              <select value={z.art} onChange={(e) => set({ art: e.target.value as ZaehlArt, tag: e.target.value === 'tag' ? z.tag ?? aktiveTage[0] : undefined })}>
                {(Object.keys(ZAEHL_ART_LABEL) as ZaehlArt[]).map((a) => (
                  <option key={a} value={a}>
                    {ZAEHL_ART_LABEL[a]}
                  </option>
                ))}
              </select>
              {z.art === 'tag' && (
                <select value={z.tag ?? ''} onChange={(e) => set({ tag: Number(e.target.value) })}>
                  {aktion.tage.map((d) => (
                    <option key={d.tag} value={d.tag}>
                      {wochentag(aktion.jahr, d.tag)} {d.tag}.1.
                    </option>
                  ))}
                </select>
              )}
              <input
                className="zh-bez"
                placeholder="Bezeichnung (optional)"
                value={z.bezeichnung ?? ''}
                onChange={(e) => set({ bezeichnung: e.target.value || undefined })}
              />
            </span>
            <span className="zh-gesamt">
              Gesamt <b>{euro(zaehlSumme(z))}</b>
            </span>
          </div>
          {z.art === 'kollekte_saso' && <div className="hinweis">Kollekte Sa/So wird an die Bistumskasse weitergeleitet und zählt nicht zum Sammelergebnis.</div>}

          <div className="zh-spalten">
            <table className="zh-tabelle">
              <thead>
                <tr>
                  <th>Münzen</th>
                  <th>Betrag €</th>
                  <th className="gedimmt">Stück</th>
                </tr>
              </thead>
              <tbody>
                {MUENZEN.map((c) => {
                  const b = z.muenzen[c]
                  const fehler = muenzFehler(c, b)
                  return (
                    <tr key={c} className={fehler ? 'fehler' : ''}>
                      <td>{muenzLabel(c)}</td>
                      <td>
                        <BetragFeld
                          wert={b}
                          titel={`Betrag in ${muenzLabel(c)}-Münzen`}
                          onSpeichern={(v) => set({ muenzen: { ...z.muenzen, [c]: v ?? 0 } })}
                        />
                      </td>
                      <td className="gedimmt">{b ? (fehler ? '⚠ passt nicht' : Math.round((b * 100) / c)) : ''}</td>
                    </tr>
                  )
                })}
                <tr className="summe">
                  <td>Münzen</td>
                  <td colSpan={2}>{euro(muenzSumme(z))}</td>
                </tr>
              </tbody>
            </table>

            <table className="zh-tabelle">
              <thead>
                <tr>
                  <th>Scheine</th>
                  <th>Anzahl</th>
                  <th className="gedimmt">Betrag</th>
                </tr>
              </thead>
              <tbody>
                {SCHEINE.map((w) => {
                  const n = z.scheine[w]
                  return (
                    <tr key={w}>
                      <td>{w} €</td>
                      <td>
                        <BetragFeld
                          ganzzahl
                          wert={n}
                          titel={`Anzahl ${w}-€-Scheine`}
                          onSpeichern={(v) => set({ scheine: { ...z.scheine, [w]: v ?? 0 } })}
                        />
                      </td>
                      <td className="gedimmt">{n ? euro(n * w) : ''}</td>
                    </tr>
                  )
                })}
                <tr className="summe">
                  <td>Scheine</td>
                  <td colSpan={2}>{euro(scheinSumme(z))}</td>
                </tr>
                <tr>
                  <td title="z. B. Scheck oder bereits gezählter Betrag">ohne Stückelung</td>
                  <td>
                    <BetragFeld wert={z.pauschal} onSpeichern={(v) => set({ pauschal: v })} titel="Betrag ohne Stückelung" />
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>

          <div className="karte-zeile rechts">
            <input
              className="zh-notiz"
              placeholder="Notiz"
              value={z.notiz ?? ''}
              onChange={(e) => set({ notiz: e.target.value || undefined })}
            />
            <button
              className="mini gefahr"
              onClick={() => {
                if (window.confirm(`Zählung „${zaehlTitel(z)}“ (${euro(zaehlSumme(z))}) löschen?`)) {
                  set({ geloescht: true })
                  setGewaehlt(null)
                }
              }}
            >
              Zählung löschen
            </button>
          </div>
        </div>
      ) : (
        <div className="hinweis zh-leer">
          Eine Zählung wählen oder neu anlegen. Münzen werden als Betrag eingetragen (z. B. 84 € in 2-€-Münzen), Scheine als Anzahl
          (z. B. 42 × 5 €).
        </div>
      )}
    </div>
  )
}

/* ---------------- Spenden ---------------- */

function useAnschrift(api: StoreApi) {
  const { strassen } = api.store
  return useMemo(() => {
    const orte = ortsNamen(strassen)
    const kuerzel = new Set(orte.keys())
    return {
      kuerzel,
      zeile: (h: SpendenZeile['h']) => adresse(h, kuerzel),
      csv: (h: SpendenZeile['h']) => ({ strasse: strassenAnzeige(h.strasse, kuerzel), ort: orte.get(h.ort) ?? h.ort }),
    }
  }, [strassen])
}

function Spenden({ api }: { api: StoreApi }) {
  const { aktion, haushalte, teilnahmen } = api.store
  const anschrift = useAnschrift(api)
  const [suche, setSuche] = useState('')
  const [filter, setFilter] = useState<'alle' | 'offen' | 'bar' | 'ueberweisung'>('alle')
  const zeilen = useMemo(() => spendenZeilen(haushalte, teilnahmen, aktion.jahr), [haushalte, teilnahmen, aktion.jahr])
  const tMap = useMemo(() => new Map(teilnahmen.map((t) => [t.haushaltId, t])), [teilnahmen])

  const treffer = useMemo(() => {
    const q = suchText(suche.trim())
    if (q.length < 2) return []
    return haushalte
      .filter((h) => !h.geloescht && !tMap.get(h.id)?.spende)
      .filter((h) => suchText(`${h.name} ${h.vorname} ${strassenAnzeige(h.strasse, anschrift.kuerzel)} ${h.hnr}`).includes(q))
      .slice(0, 8)
  }, [suche, haushalte, tMap, anschrift.kuerzel])

  const sichtbar = zeilen.filter((z) => {
    const s = z.t.spende!
    if (filter === 'offen') return quittungStand(s) === 'offen'
    if (filter === 'bar') return (s.art ?? 'bar') === 'bar'
    if (filter === 'ueberweisung') return s.art === 'ueberweisung'
    return true
  })
  const summe = (l: SpendenZeile[]) => l.reduce((s, z) => s + (z.betrag ?? 0), 0)
  const bar = zeilen.filter((z) => (z.t.spende!.art ?? 'bar') === 'bar')
  const ueb = zeilen.filter((z) => z.t.spende!.art === 'ueberweisung')

  return (
    <div>
      <div className="filter">
        <input
          className="suche"
          type="search"
          placeholder="Familie suchen, um eine Spende zu erfassen …"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
        />
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="alle">alle Spenden</option>
          <option value="offen">Quittung noch nicht ausgestellt</option>
          <option value="bar">nur bar</option>
          <option value="ueberweisung">nur Überweisungen</option>
        </select>
      </div>
      {treffer.length > 0 && (
        <div className="sp-treffer">
          {treffer.map((h) => (
            <button
              key={h.id}
              className="mini"
              onClick={() => {
                spendeSetzen(api, tMap.get(h.id) ?? leereTeilnahme(h.id), { art: 'bar', quittung: true })
                setSuche('')
              }}
            >
              ＋ {anzeigeName(h)} · {anschrift.zeile(h)}
            </button>
          ))}
        </div>
      )}
      <div className="zaehlung">
        {zeilen.length} Spenden · bar {euro(summe(bar))} ({bar.length}) · Überweisung {euro(summe(ueb))} ({ueb.length}) · Quittung
        noch nicht ausgestellt: {zeilen.filter((z) => quittungStand(z.t.spende) === 'offen').length}
      </div>
      <table className="sp-tabelle">
        <thead>
          <tr>
            <th>Eingang</th>
            <th>Name</th>
            <th>Anschrift</th>
            <th>Spende</th>
          </tr>
        </thead>
        <tbody>
          {sichtbar.map((z) => (
            <tr key={z.h.id}>
              <td>{datumKurz(z.datum)}</td>
              <td>{anzeigeName(z.h)}</td>
              <td className="gedimmt">{anschrift.zeile(z.h)}</td>
              <td>
                <SpendeEditor api={api} t={z.t} kompakt />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!zeilen.length && (
        <div className="hinweis">
          Noch keine Spenden erfasst. Oben eine Familie suchen; Spenden lassen sich auch in der Familienkarte im Verzeichnis eintragen.
        </div>
      )}
    </div>
  )
}

/* ---------------- Quittungsliste ---------------- */

function Quittungen({ api }: { api: StoreApi }) {
  const { aktion, haushalte, teilnahmen } = api.store
  const anschrift = useAnschrift(api)
  const gruppen = useMemo(
    () => quittungsListe(spendenZeilen(haushalte, teilnahmen, aktion.jahr)),
    [haushalte, teilnahmen, aktion.jahr],
  )
  const zeile = (z: SpendenZeile, klein: boolean) => {
    const s = z.t.spende!
    const q = quittungStand(s)
    return (
      <tr key={z.h.id} className={klein ? 'klein' : ''}>
        <td>{anzeigeName(z.h)}</td>
        <td className="gedimmt">{anschrift.zeile(z.h)}</td>
        <td className="betrag">{z.betrag !== undefined ? euro(z.betrag) : <span className="warn">Betrag fehlt</span>}</td>
        <td className="gedimmt">{s.art === 'ueberweisung' ? 'Überweisung' : 'bar'}</td>
        <td>
          <button
            className={`mini quittung-${q}`}
            title={q === 'ausgestellt' ? 'als „noch nicht ausgestellt“ markieren' : 'als ausgestellt markieren'}
            onClick={() => spendeSetzen(api, z.t, quittungSetzen(s, q === 'ausgestellt' ? 'offen' : 'ausgestellt'))}
          >
            {q === 'ausgestellt' ? '✓ ausgestellt' : '○ noch nicht'}
          </button>
        </td>
      </tr>
    )
  }
  const anzahl = gruppen.reduce((s, g) => s + g.gross.length + g.klein.length, 0)
  return (
    <div>
      <div className="filter">
        <span className="zaehlung">
          {anzahl} Quittungsbitten · davon ausgestellt{' '}
          {gruppen.reduce((s, g) => s + [...g.gross, ...g.klein].filter((z) => z.t.spende?.ausgestellt).length, 0)}
        </span>
        <button
          className="mini"
          disabled={!anzahl}
          onClick={() => csvSpeichern(quittungsCsv(gruppen, anschrift.csv), `quittungen-${aktion.jahr}.csv`)}
        >
          ⤓ Liste als CSV (Excel)
        </button>
      </div>
      <table className="sp-tabelle">
        <tbody>
          {gruppen.map((g) => (
            <Fragment key={g.datum ?? 'ohne'}>
              <tr className="sp-tag">
                <td colSpan={5}>
                  Eingang {g.datum ? datumKurz(g.datum) : 'ohne Datum'} · {euro([...g.gross, ...g.klein].reduce((s, z) => s + (z.betrag ?? 0), 0))}
                </td>
              </tr>
              {g.gross.map((z) => zeile(z, false))}
              {g.klein.length > 0 && (
                <tr className="sp-unter">
                  <td colSpan={5}>unter {QUITTUNG_GRENZE} € – abwägen, ob eine Bescheinigung ausgestellt wird</td>
                </tr>
              )}
              {g.klein.map((z) => zeile(z, true))}
            </Fragment>
          ))}
        </tbody>
      </table>
      {!anzahl && <div className="hinweis">Noch keine Quittungsbitten. Spenden mit „Quittung: noch nicht“ erscheinen hier.</div>}
      <div className="hinweis">
        Die CSV-Datei enthält Namen, Anschriften und Beträge unverschlüsselt – bitte nur lokal speichern. Status je Spende:{' '}
        {Object.values(QUITTUNG_LABEL).join(' / ')}.
      </div>
    </div>
  )
}

/* ---------------- Ergebnis ---------------- */

function ErgebnisAnsicht({ api }: { api: StoreApi }) {
  const { aktion, zaehlungen, teilnahmen } = api.store
  const e = useMemo(
    () => ergebnis(zaehlungen, teilnahmen, aktion.tage.filter((d) => d.aktiv).map((d) => d.tag)),
    [zaehlungen, teilnahmen, aktion.tage],
  )
  const barSumme = e.tage.reduce((s, t) => s + t.bar, 0)
  const besuche = e.tage.reduce((s, t) => s + t.besuche, 0)
  const zugeordnetBar = teilnahmen.filter((t) => t.spende && (t.spende.art ?? 'bar') === 'bar' && t.spende.betrag)
  return (
    <div>
      <table className="erg-tabelle">
        <thead>
          <tr>
            <th>Tag</th>
            <th>Besuche</th>
            <th className="gedimmt">niemand da</th>
            <th>gezählt (bar)</th>
            <th className="gedimmt">Ø je Besuch</th>
          </tr>
        </thead>
        <tbody>
          {e.tage.map((t) => (
            <tr key={t.tag}>
              <td>
                {wochentag(aktion.jahr, t.tag)} {t.tag}.1.
              </td>
              <td>{t.besuche || ''}</td>
              <td className="gedimmt">{t.nichtDa || ''}</td>
              <td className="betrag">
                {t.zaehlungen ? euro(t.bar) : <span className="gedimmt">nicht gezählt</span>}
                {t.zaehlungen > 1 && <span className="gedimmt"> ({t.zaehlungen} Zählungen)</span>}
              </td>
              <td className="gedimmt betrag">{t.besuche && t.zaehlungen ? euro(t.bar / t.besuche) : ''}</td>
            </tr>
          ))}
          <tr className="summe">
            <td>Sammlung</td>
            <td>{besuche}</td>
            <td />
            <td className="betrag">{euro(barSumme)}</td>
            <td className="gedimmt betrag">{besuche ? euro(barSumme / besuche) : ''}</td>
          </tr>
          {e.sonstig > 0 && (
            <tr>
              <td colSpan={3}>Sonstiges</td>
              <td className="betrag">{euro(e.sonstig)}</td>
              <td />
            </tr>
          )}
          <tr>
            <td colSpan={3}>Kollekte 6.1.</td>
            <td className="betrag">{euro(e.kollekte6)}</td>
            <td />
          </tr>
          <tr>
            <td colSpan={3}>Überweisungen (persönlich zugeordnet, {e.ueberweisungenAnzahl})</td>
            <td className="betrag">{euro(e.ueberweisungen)}</td>
            <td />
          </tr>
          <tr className="gesamt">
            <td colSpan={3}>Sammelergebnis → Sternsinger-Hilfswerk</td>
            <td className="betrag">{euro(e.sammelergebnis)}</td>
            <td />
          </tr>
          <tr className="getrennt">
            <td colSpan={3}>Kollekte Sa/So → Bistumskasse (nicht im Sammelergebnis)</td>
            <td className="betrag">{euro(e.kollekteSaSo)}</td>
            <td />
          </tr>
        </tbody>
      </table>
      <div className="hinweis">
        Die gezählten Beträge enthalten auch die Barspenden mit Quittungsbitte ({zugeordnetBar.length} Spenden,{' '}
        {euro(zugeordnetBar.reduce((s, t) => s + (t.spende!.betrag ?? 0), 0))}); sie werden nicht doppelt gerechnet. Überweisungen
        ohne Familienzuordnung kommen mit dem Bankimport hinzu.
      </div>
    </div>
  )
}
