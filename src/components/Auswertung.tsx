import { Fragment, useMemo, useState } from 'react'
import type { StoreApi } from '../App'
import {
  datumKurz,
  ergebnis,
  euro,
  MUENZEN,
  muenzAnzahl,
  muenzAnzahlSetzen,
  muenzBetrag,
  muenzFehler,
  muenzLabel,
  muenzSumme,
  QUITTUNG_GRENZE,
  QUITTUNG_LABEL,
  quittungSetzen,
  quittungsCsv,
  quittungsListe,
  quittungsZeilen,
  quittungStand,
  SCHEINE,
  scheinSumme,
  spendeSetzen,
  spendenZeilen,
  ZAEHL_ART_LABEL,
  zaehlSumme,
  zaehlTitel,
  type QZeile,
  type SpendenZeile,
} from '../auswertung'
import { adresse, anzeigeName, leereTeilnahme, neueId, neuerHaushalt, ortsNamen, strassenAnzeige, suchText, wochentag } from '../logic'
import { KontaktEditor } from './Editoren'
import type { Buchung, ZaehlArt, Zaehlung } from '../types'
import { bankDateiLesen, buchungenCsv, kandidaten, STICHWORT, uebernehmen, type BankDatei } from '../bankimport'
import BetragFeld from './BetragFeld'
import { alsVorjahr, kennzahlenAktuell, kennzahlenVorjahr, vorjahreLesen, type Kennzahlen } from '../vergleich'

const r2 = (x: number) => Math.round(x * 100) / 100
import SpendeEditor from './SpendeEditor'

type Ansicht = 'zaehlung' | 'spenden' | 'bank' | 'quittungen' | 'ergebnis' | 'vergleich'
const ANSICHTEN: { id: Ansicht; label: string }[] = [
  { id: 'zaehlung', label: 'Zählhilfe' },
  { id: 'spenden', label: 'Spenden' },
  { id: 'bank', label: 'Bank' },
  { id: 'quittungen', label: 'Quittungsliste' },
  { id: 'ergebnis', label: 'Ergebnis' },
  { id: 'vergleich', label: 'Vorjahre' },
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
      {ansicht === 'bank' && <Bank api={api} />}
      {ansicht === 'quittungen' && <Quittungen api={api} />}
      {ansicht === 'ergebnis' && <ErgebnisAnsicht api={api} />}
      {ansicht === 'vergleich' && <Vergleich api={api} />}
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
                  <th>Anzahl</th>
                  <th className="gedimmt">Betrag</th>
                </tr>
              </thead>
              <tbody>
                {MUENZEN.map((c) => {
                  const n = muenzAnzahl(z, c)
                  const b = muenzBetrag(z, c)
                  // frühere Betragseingabe, die nicht zur Stückelung passt
                  const fehler = z.muenzStueck?.[c] === undefined && muenzFehler(c, z.muenzen[c])
                  return (
                    <tr key={c} className={fehler ? 'fehler' : ''}>
                      <td>{muenzLabel(c)}</td>
                      <td>
                        <BetragFeld
                          ganzzahl
                          wert={n}
                          titel={`Anzahl ${muenzLabel(c)}-Münzen`}
                          onSpeichern={(v) => set(muenzAnzahlSetzen(z, c, v))}
                        />
                      </td>
                      <td className="gedimmt" title={fehler ? 'früher als Betrag eingetragen – passt nicht zur Stückelung; bitte Anzahl eingeben' : undefined}>
                        {b ? `${fehler ? '⚠ ' : ''}${euro(b)}` : ''}
                      </td>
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
          Eine Zählung wählen oder neu anlegen. Münzen und Scheine werden als Anzahl eingetragen (z. B. 42 × 2 €, 42 × 5 €);
          den Betrag rechnet die App aus.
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
  const { aktion, haushalte, teilnahmen, strassen } = api.store
  const anschrift = useAnschrift(api)
  const [suche, setSuche] = useState('')
  // neu angelegte Familie: Kontaktdaten bleiben aufgeklappt, bis „fertig“
  const [neuId, setNeuId] = useState<string | null>(null)
  const strassenOptionen = useMemo(
    () => strassen.map((s) => `${strassenAnzeige(s.name, anschrift.kuerzel)} (${s.ortName})`).sort((a, b) => a.localeCompare(b, 'de')),
    [strassen, anschrift.kuerzel],
  )
  const neueFamilie = () => {
    // Suchtext „Name, Vorname“ oder „Name Vorname“ als Vorschlag
    const [name, ...rest] = suche.trim().split(/\s*,\s*|\s+/)
    const h = neuerHaushalt({ name: name ?? '', vorname: rest.join(' '), besucheFest: 0 })
    api.setHaushalt(h)
    spendeSetzen(api, leereTeilnahme(h.id), { art: 'ueberweisung', quittung: true })
    setSuche('')
    setNeuId(h.id)
  }
  const neuH = neuId ? haushalte.find((h) => h.id === neuId) : undefined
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
        <button className="mini" onClick={neueFamilie} title="Familie anlegen, die noch nicht im Bestand ist (z. B. nur Überweisung, kein Besuch)">
          ＋ neue Familie
        </button>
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
      <datalist id="strassen-liste-spenden">
        {strassenOptionen.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      {neuH && (
        <fieldset className="sp-neu">
          <legend>Neue Familie · Spende als Überweisung mit Quittungsbitte angelegt</legend>
          <KontaktEditor
            api={api}
            h={neuH}
            t={tMap.get(neuH.id) ?? leereTeilnahme(neuH.id)}
            ortsKuerzel={anschrift.kuerzel}
            strassenListeId="strassen-liste-spenden"
          />
          <div className="hinweis">
            „Besuche an der Adresse“ steht auf 0: die Familie erscheint nicht in der Planung. Für einen Besuch die Zahl ändern oder leeren.
          </div>
          <button className="mini" onClick={() => setNeuId(null)}>
            fertig
          </button>
        </fieldset>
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
  const { aktion, haushalte, teilnahmen, buchungen } = api.store
  const anschrift = useAnschrift(api)
  const gruppen = useMemo(
    () => quittungsListe(quittungsZeilen(spendenZeilen(haushalte, teilnahmen, aktion.jahr), buchungen, haushalte)),
    [haushalte, teilnahmen, buchungen, aktion.jahr],
  )
  const umschalten = (z: QZeile) => {
    const ausstellen = z.stand !== 'ausgestellt'
    if (z.t?.spende) spendeSetzen(api, z.t, quittungSetzen(z.t.spende, ausstellen ? 'ausgestellt' : 'offen'))
    else if (z.b) api.setBuchungen([{ ...z.b, ausgestellt: ausstellen ? Date.now() : undefined, geaendert: Date.now() }])
  }
  const zeile = (z: QZeile, klein: boolean) => (
    <tr key={z.key} className={klein ? 'klein' : ''}>
      <td>{z.name}</td>
      <td className="gedimmt">{z.h ? anschrift.zeile(z.h) : <span className="warn">Anschrift fehlt – Familie in „Bank“ zuordnen</span>}</td>
      <td className="betrag">{z.betrag !== undefined ? euro(z.betrag) : <span className="warn">Betrag fehlt</span>}</td>
      <td className="gedimmt">{z.art === 'ueberweisung' ? (z.quelle === 'bank' ? 'Überweisung (Konto)' : 'Überweisung') : 'bar'}</td>
      <td>
        <button
          className={`mini quittung-${z.stand}`}
          title={z.stand === 'ausgestellt' ? 'als „noch nicht ausgestellt“ markieren' : 'als ausgestellt markieren'}
          onClick={() => umschalten(z)}
        >
          {z.stand === 'ausgestellt' ? '✓ ausgestellt' : '○ noch nicht'}
        </button>
      </td>
    </tr>
  )
  const alle = gruppen.flatMap((g) => [...g.gross, ...g.klein])
  return (
    <div>
      <div className="filter">
        <span className="zaehlung">
          {alle.length} Quittungsbitten · davon ausgestellt {alle.filter((z) => z.stand === 'ausgestellt').length}
        </span>
        <button
          className="mini"
          disabled={!alle.length}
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
      {!alle.length && (
        <div className="hinweis">Noch keine Quittungsbitten. Spenden und Überweisungen mit „Quittung: noch nicht“ erscheinen hier.</div>
      )}
      <div className="hinweis">
        Die CSV-Datei enthält Namen, Anschriften und Beträge unverschlüsselt – bitte nur lokal speichern. Status je Spende:{' '}
        {Object.values(QUITTUNG_LABEL).join(' / ')}.
      </div>
    </div>
  )
}

/* ---------------- Bank (Kontoauszug) ---------------- */

function Bank({ api }: { api: StoreApi }) {
  const { aktion, haushalte, buchungen } = api.store
  const anschrift = useAnschrift(api)
  const [vorschau, setVorschau] = useState<{ datei: BankDatei; wahl: Set<string> } | null>(null)
  const [meldung, setMeldung] = useState<{ text: string; fehler?: boolean } | null>(null)
  const [von, setVon] = useState(`${aktion.jahr - 1}-12-01`)
  const [bis, setBis] = useState(`${aktion.jahr}-03-31`)
  const [filter, setFilter] = useState<'alle' | 'offen' | 'auto' | 'ausgeschlossen'>('alle')
  const hMap = useMemo(() => new Map(haushalte.map((h) => [h.id, h])), [haushalte])
  const familienListe = useMemo(
    () =>
      haushalte
        .filter((h) => !h.geloescht)
        .map((h) => ({ id: h.id, label: `${anzeigeName(h)} · ${anschrift.zeile(h)}` }))
        .sort((a, b) => a.label.localeCompare(b.label, 'de')),
    [haushalte, anschrift],
  )
  const labelVon = useMemo(() => new Map(familienListe.map((f) => [f.id, f.label])), [familienListe])
  const idVon = useMemo(() => new Map(familienListe.map((f) => [f.label, f.id])), [familienListe])
  const bekannt = useMemo(() => new Set(buchungen.map((b) => b.id)), [buchungen])

  const lesen = async (f: File | undefined) => {
    if (!f) return
    setMeldung(null)
    try {
      const datei = await bankDateiLesen(f)
      const wahl = new Set(
        datei.buchungen
          .filter((b) => !bekannt.has(b.id) && b.datum >= von && b.datum <= bis && STICHWORT.test(`${b.zweck} ${b.buchungstext ?? ''}`))
          .map((b) => b.id),
      )
      setVorschau({ datei, wahl })
    } catch (e) {
      setMeldung({ text: (e as Error).message, fehler: true })
    }
  }
  const imZeitraum = vorschau ? vorschau.datei.buchungen.filter((b) => b.datum >= von && b.datum <= bis) : []
  const uebernehmenKlick = () => {
    if (!vorschau) return
    const roh = vorschau.datei.buchungen.filter((b) => vorschau.wahl.has(b.id))
    const r = uebernehmen(roh, buchungen, haushalte, anschrift.kuerzel)
    api.setBuchungen(r.neu)
    for (const b of r.neu) if (b.haushaltId) protokollieren(b, b.haushaltId, true)
    setVorschau(null)
    setMeldung({ text: `Übernommen: ${r.neu.length} Gutschriften, davon ${r.zugeordnet} automatisch einer Familie zugeordnet (bitte prüfen).` })
  }
  const protokollieren = (b: Buchung, hid: string, auto = false) =>
    api.setProtokoll({
      id: neueId(),
      haushaltId: hid,
      art: 'spende',
      text: `Überweisung ${euro(b.betrag)} vom ${datumKurz(b.datum)} zugeordnet${auto ? ' (automatisch)' : ''}`,
      geaendert: Date.now(),
      auto: true,
    })
  const zuordnen = (b: Buchung, hid: string | undefined) => {
    api.setBuchungen([{ ...b, haushaltId: hid, zuordnungAuto: undefined, geaendert: Date.now() }])
    if (hid && hid !== b.haushaltId) protokollieren(b, hid)
  }
  const setB = (b: Buchung, teil: Partial<Buchung>) => api.setBuchungen([{ ...b, ...teil, geaendert: Date.now() }])

  const liste = [...buchungen]
    .sort((a, b) => a.datum.localeCompare(b.datum) || a.name.localeCompare(b.name, 'de'))
    .filter((b) =>
      filter === 'offen' ? !b.haushaltId && !b.ausgeschlossen : filter === 'auto' ? b.zuordnungAuto : filter === 'ausgeschlossen' ? b.ausgeschlossen : true,
    )
  const aktiv = buchungen.filter((b) => !b.ausgeschlossen)

  return (
    <div>
      <div className="filter">
        <label className="knopf mini">
          ⤒ Kontoauszug einlesen (CSV oder Excel)
          <input type="file" hidden accept=".csv,.txt,.xlsx,.xlsm,.xls" onChange={(e) => (lesen(e.target.files?.[0]), (e.target.value = ''))} />
        </label>
        <span className="gedimmt">Zeitraum</span>
        <input type="date" className="mini datum-feld" value={von} onChange={(e) => setVon(e.target.value)} />
        <span className="gedimmt">bis</span>
        <input type="date" className="mini datum-feld" value={bis} onChange={(e) => setBis(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="alle">alle Gutschriften</option>
          <option value="offen">ohne Familie</option>
          <option value="auto">automatisch zugeordnet (prüfen)</option>
          <option value="ausgeschlossen">ausgeschlossen</option>
        </select>
        <button
          className="mini"
          disabled={!buchungen.length}
          onClick={() => csvSpeichern(buchungenCsv(buchungen, (id) => (id ? labelVon.get(id) ?? '' : '')), `bank-${aktion.jahr}.csv`)}
        >
          ⤓ Export CSV
        </button>
      </div>
      {meldung && <div className={meldung.fehler ? 'meldung fehler' : 'meldung'}>{meldung.text}</div>}

      {vorschau && (
        <div className="karte bank-vorschau">
          <div className="karte-zeile">
            <b>
              {vorschau.datei.quelle}: {vorschau.datei.buchungen.length} Gutschriften, davon {imZeitraum.length} im Zeitraum
            </b>
            <span>
              <button className="mini" onClick={() => setVorschau({ ...vorschau, wahl: new Set(imZeitraum.filter((b) => !bekannt.has(b.id)).map((b) => b.id)) })}>
                alle im Zeitraum
              </button>{' '}
              <button className="mini" onClick={() => setVorschau({ ...vorschau, wahl: new Set() })}>
                keine
              </button>
            </span>
          </div>
          <div className="hinweis">
            Vorausgewählt sind neue Gutschriften im Zeitraum mit „Sternsinger“, „Dreikönig“, „C+M+B“ oder „Spende“ im Verwendungszweck. Bereits
            übernommene Gutschriften werden erkannt und nicht doppelt eingelesen.
          </div>
          <table className="sp-tabelle">
            <tbody>
              {imZeitraum.map((b) => {
                const alt = bekannt.has(b.id)
                return (
                  <tr key={b.id} className={alt ? 'klein' : ''}>
                    <td>
                      <input
                        type="checkbox"
                        disabled={alt}
                        checked={vorschau.wahl.has(b.id)}
                        onChange={(e) => {
                          const w = new Set(vorschau.wahl)
                          if (e.target.checked) w.add(b.id)
                          else w.delete(b.id)
                          setVorschau({ ...vorschau, wahl: w })
                        }}
                      />
                    </td>
                    <td>{datumKurz(b.datum)}</td>
                    <td>{b.name}</td>
                    <td className="gedimmt bank-zweck">{b.zweck}</td>
                    <td className="betrag">{euro(b.betrag)}</td>
                    <td className="gedimmt">{alt ? 'schon übernommen' : b.vorgemerkt ? 'vorgemerkt' : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="karte-zeile rechts">
            <button onClick={() => setVorschau(null)}>Abbrechen</button>
            <button className="st-zugesagt" disabled={!vorschau.wahl.size} onClick={uebernehmenKlick}>
              {vorschau.wahl.size} Gutschriften übernehmen
            </button>
          </div>
        </div>
      )}

      <div className="zaehlung">
        {aktiv.length} Gutschriften · {euro(aktiv.reduce((s, b) => s + b.betrag, 0))} · einer Familie zugeordnet{' '}
        {aktiv.filter((b) => b.haushaltId).length} · zur Prüfung {aktiv.filter((b) => b.zuordnungAuto).length}
        {buchungen.length > aktiv.length && ` · ausgeschlossen ${buchungen.length - aktiv.length}`}
      </div>
      <datalist id="bank-familien">
        {familienListe.map((f) => (
          <option key={f.id} value={f.label} />
        ))}
      </datalist>
      <table className="sp-tabelle bank-tabelle">
        <thead>
          <tr>
            <th>Buchung</th>
            <th>Zahler · Verwendungszweck</th>
            <th>Betrag</th>
            <th>Familie</th>
            <th>Quittung</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {liste.map((b) => {
            const h = b.haushaltId ? hMap.get(b.haushaltId) : undefined
            const vorschlaege = !h && !b.ausgeschlossen ? kandidaten(b, haushalte, anschrift.kuerzel).slice(0, 4) : []
            return (
              <tr key={b.id} className={b.ausgeschlossen ? 'ausgeschlossen' : ''}>
                <td>{datumKurz(b.datum)}</td>
                <td>
                  {b.name || <span className="gedimmt">(ohne Namen)</span>}
                  <div className="gedimmt bank-zweck">{b.zweck}</div>
                </td>
                <td className="betrag">{euro(b.betrag)}</td>
                <td>
                  <FamilieFeld
                    key={`${b.id}:${b.haushaltId ?? ''}`}
                    label={h ? labelVon.get(h.id) ?? '' : ''}
                    auto={!!b.zuordnungAuto}
                    idVon={idVon}
                    onWahl={(hid) => zuordnen(b, hid)}
                  />
                  {b.zuordnungAuto && (
                    <button className="mini" title="automatische Zuordnung bestätigen" onClick={() => setB(b, { zuordnungAuto: undefined })}>
                      ✓
                    </button>
                  )}
                  {vorschlaege.length > 0 && (
                    <div className="bank-vorschlaege">
                      {vorschlaege.map((k) => (
                        <button key={k.h.id} className="mini" title={`passt: ${k.grund}`} onClick={() => zuordnen(b, k.h.id)}>
                          {anzeigeName(k.h)} · {anschrift.zeile(k.h)}
                        </button>
                      ))}
                    </div>
                  )}
                </td>
                <td>
                  <select
                    className={`mini quittung-${!b.quittung ? 'nicht_erbeten' : b.ausgestellt ? 'ausgestellt' : 'offen'}`}
                    value={!b.quittung ? 'nicht_erbeten' : b.ausgestellt ? 'ausgestellt' : 'offen'}
                    onChange={(e) => {
                      const q = e.target.value
                      setB(b, {
                        quittung: q !== 'nicht_erbeten' || undefined,
                        ausgestellt: q === 'ausgestellt' ? b.ausgestellt ?? Date.now() : undefined,
                      })
                    }}
                  >
                    <option value="nicht_erbeten">nicht erbeten</option>
                    <option value="offen">noch nicht</option>
                    <option value="ausgestellt">ausgestellt</option>
                  </select>
                </td>
                <td>
                  <button
                    className="mini"
                    title={b.ausgeschlossen ? 'wieder zur Sternsingeraktion zählen' : 'gehört nicht zur Sternsingeraktion (z. B. andere Spende)'}
                    onClick={() => setB(b, { ausgeschlossen: !b.ausgeschlossen || undefined })}
                  >
                    {b.ausgeschlossen ? '↺' : '✕'}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!buchungen.length && (
        <div className="hinweis">
          Noch kein Kontoauszug eingelesen. Im Online-Banking der Sparkasse die Umsätze als „CSV-CAMT“ (oder CSV-MT940) exportieren und hier
          einlesen; ein Excel-Blatt mit denselben Spalten (z. B. „Bank&amp;Barkasse“) geht ebenso. Gespeichert werden Datum, Betrag, Zahler und
          Verwendungszweck – keine Kontonummern.
        </div>
      )}
    </div>
  )
}

/** Familie per Suchliste wählen (Name · Anschrift) */
function FamilieFeld({
  label,
  auto,
  idVon,
  onWahl,
}: {
  label: string
  auto: boolean
  idVon: Map<string, string>
  onWahl: (id: string | undefined) => void
}) {
  const [text, setText] = useState(label)
  const gueltig = !text || idVon.has(text)
  return (
    <input
      className={`familie-feld ${auto ? 'auto' : ''} ${gueltig ? '' : 'ungueltig'}`}
      list="bank-familien"
      placeholder="Familie zuordnen …"
      value={text}
      title={auto ? 'automatisch zugeordnet – bitte prüfen' : undefined}
      onChange={(e) => {
        setText(e.target.value)
        const id = idVon.get(e.target.value)
        if (id) onWahl(id)
      }}
      onBlur={() => {
        if (!text && label) onWahl(undefined)
        else if (!gueltig) setText(label)
      }}
    />
  )
}

/* ---------------- Ergebnis ---------------- */

function ErgebnisAnsicht({ api }: { api: StoreApi }) {
  const { aktion, zaehlungen, teilnahmen, buchungen, haushalte } = api.store
  const e = useMemo(
    () => ergebnis(zaehlungen, teilnahmen, aktion.tage.filter((d) => d.aktiv).map((d) => d.tag), buchungen, haushalte),
    [zaehlungen, teilnahmen, aktion.tage, buchungen, haushalte],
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
            <td colSpan={3}>
              Überweisungen ({e.ueberweisungenAnzahl}{e.ueberweisungenBank ? `, davon ${e.ueberweisungenBank} aus dem Kontoauszug` : ''})
            </td>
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
        aus dem Kontoauszug zählen alle übernommenen Gutschriften (ohne „✕ ausgeschlossen“), auch ohne Familie; von Hand erfasste
        Überweisungen einer Familie nur, solange ihr keine Gutschrift aus dem Kontoauszug zugeordnet ist.
      </div>
    </div>
  )
}

/* ---------------- Vorjahresvergleich ---------------- */

type Zeile = { label: string; wert: (k: Kennzahlen) => number | undefined; art?: 'summe' | 'gesamt' | 'gedimmt'; anzahl?: boolean }

function Vergleich({ api }: { api: StoreApi }) {
  const { aktion, zaehlungen, teilnahmen, buchungen, vorjahre, haushalte } = api.store
  const [meldung, setMeldung] = useState<{ text: string; fehler?: boolean } | null>(null)
  const [anzahl, setAnzahl] = useState(() => Number(localStorage.getItem('sternsinger.vergleichJahre') ?? 10))
  const aktuell = useMemo(
    () =>
      kennzahlenAktuell(
        aktion.jahr,
        ergebnis(zaehlungen, teilnahmen, aktion.tage.filter((d) => d.aktiv).map((d) => d.tag), buchungen, haushalte),
      ),
    [aktion, zaehlungen, teilnahmen, buchungen, haushalte],
  )
  const alle = useMemo(
    () => [...vorjahre.filter((v) => v.jahr !== aktion.jahr).map(kennzahlenVorjahr), aktuell].sort((a, b) => a.jahr - b.jahr),
    [vorjahre, aktuell, aktion.jahr],
  )
  const abgeschlossen = vorjahre.find((v) => v.jahr === aktion.jahr && v.quelle === 'app')
  const abschliessen = () => {
    const frage = abgeschlossen
      ? `${aktion.jahr} wurde am ${new Date(abgeschlossen.geaendert).toLocaleString('de-DE')} abgeschlossen. Mit den jetzigen Zahlen neu abschließen?`
      : `Die Zahlen von ${aktion.jahr} als festes Vorjahr ablegen?\n\nSammlung ${euro(aktuell.sammlung, false)} € · an das Hilfswerk ${euro(aktuell.hilfswerk, false)} € · ${aktuell.besucheGesamt} Besuche\n\nSpätere Änderungen in der App wirken dann nicht mehr auf dieses Jahr zurück; „neu abschließen“ ist möglich.`
    if (!window.confirm(frage)) return
    api.setVorjahre([alsVorjahr(aktuell)])
    setMeldung({ text: `${aktion.jahr} ist abgeschlossen und steht ab dem nächsten Jahr als Vorjahr in der Tabelle.` })
  }
  const spalten = anzahl > 0 ? alle.slice(-anzahl - 1) : alle
  const tage = [1, 2, 3, 4, 5, 6].filter((t) => alle.some((k) => k.tage[t] || k.besuche[t]))

  const lesen = async (f: File | undefined) => {
    if (!f) return
    try {
      const l = await vorjahreLesen(f)
      // mit „Jahr abschließen“ festgeschriebene Jahre behalten ihre Zahlen
      const fest = new Set(vorjahre.filter((v) => v.quelle === 'app').map((v) => v.jahr))
      const neu = l.filter((v) => v.jahr !== aktion.jahr && !fest.has(v.jahr))
      api.setVorjahre(neu)
      const uebersprungen = l.filter((v) => fest.has(v.jahr)).map((v) => v.jahr)
      setMeldung({
        text:
          `Übernommen: ${neu.length} Jahre (${l[0]?.jahr}–${l[l.length - 1]?.jahr}).` +
          (uebersprungen.length ? ` Nicht überschrieben (in der App abgeschlossen): ${uebersprungen.join(', ')}.` : ''),
      })
    } catch (e) {
      setMeldung({ text: (e as Error).message, fehler: true })
    }
  }

  const zeilen: (Zeile | string)[] = [
    'Sammlung',
    ...tage.map((t): Zeile => ({ label: `${t}.1.`, wert: (k) => k.tage[t] })),
    { label: 'Weiteres', wert: (k) => k.weiteres || undefined, art: 'gedimmt' },
    { label: 'Sammlung gesamt', wert: (k) => k.sammlung, art: 'summe' },
    { label: 'Überweisungen (Bank)', wert: (k) => k.bank || undefined },
    { label: 'Kollekte 6.1.', wert: (k) => k.kollekte6 || undefined },
    { label: 'an das Hilfswerk', wert: (k) => k.hilfswerk, art: 'summe' },
    { label: 'Kollekte Sa/So (Bistumskasse)', wert: (k) => k.kollekteSaSo || undefined, art: 'gedimmt' },
    { label: 'Gesamt (wie Excel)', wert: (k) => k.gesamt, art: 'gesamt' },
    'Besuche',
    ...tage.map((t): Zeile => ({ label: `${t}.1.`, wert: (k) => k.besuche[t], anzahl: true })),
    { label: 'Besuche gesamt', wert: (k) => k.besucheGesamt || undefined, art: 'summe', anzahl: true },
    { label: 'Ø je Besuch (Sammlung der Tage)', wert: (k) => k.jeBesuch },
  ]
  const zahlText = (z: Zeile, v: number | undefined) => (v === undefined ? '' : z.anzahl ? String(v) : euro(v, false))
  const gesamtZeile = zeilen.find((z): z is Zeile => typeof z !== 'string' && z.art === 'gesamt')!
  const maxGesamt = Math.max(...alle.filter((k) => !k.aktuell).map((k) => k.gesamt), 0)

  return (
    <div>
      <div className="filter">
        <label className="knopf mini">
          ⤒ Ergebnisse aus Excel einlesen
          <input type="file" hidden accept=".xlsx,.xlsm,.xls" onChange={(e) => (lesen(e.target.files?.[0]), (e.target.value = ''))} />
        </label>
        <select
          value={anzahl}
          onChange={(e) => {
            setAnzahl(Number(e.target.value))
            localStorage.setItem('sternsinger.vergleichJahre', e.target.value)
          }}
        >
          <option value={5}>letzte 5 Jahre</option>
          <option value={10}>letzte 10 Jahre</option>
          <option value={0}>alle Jahre</option>
        </select>
        <span className="gedimmt">
          {vorjahre.length ? `${vorjahre.filter((v) => v.jahr !== aktion.jahr).length} Vorjahre gespeichert` : 'noch keine Vorjahre eingelesen'} · Beträge in €
        </span>
        <button className="mini" onClick={abschliessen} title="Die Zahlen des laufenden Jahres als festes Vorjahr ablegen">
          {abgeschlossen ? `↻ ${aktion.jahr} neu abschließen` : `🔒 Jahr ${aktion.jahr} abschließen`}
        </button>
        {abgeschlossen && (
          <span className="gedimmt">abgeschlossen am {new Date(abgeschlossen.geaendert).toLocaleDateString('de-DE')}</span>
        )}
      </div>
      {meldung && <div className={meldung.fehler ? 'meldung fehler' : 'meldung'}>{meldung.text}</div>}
      <div className="vgl-rahmen">
        <table className="vgl-tabelle">
          <thead>
            <tr>
              <th />
              {spalten.map((k) => (
                <th key={k.jahr} className={k.aktuell ? 'aktuell' : ''}>
                  {k.jahr}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z, i) =>
              typeof z === 'string' ? (
                <tr key={i} className="vgl-bereich">
                  <td colSpan={spalten.length + 1}>{z}</td>
                </tr>
              ) : (
                <tr key={i} className={z.art ?? ''}>
                  <td>{z.label}</td>
                  {spalten.map((k) => (
                    <td key={k.jahr} className={k.aktuell ? 'aktuell' : ''}>
                      {zahlText(z, z.wert(k))}
                    </td>
                  ))}
                </tr>
              ),
            )}
            <tr className="gedimmt">
              <td>Diff. Vorjahr</td>
              {spalten.map((k) => {
                const i = alle.indexOf(k)
                const d = i > 0 ? r2(gesamtZeile.wert(k)! - gesamtZeile.wert(alle[i - 1])!) : undefined
                return (
                  <td key={k.jahr} className={`${k.aktuell ? 'aktuell' : ''} ${d !== undefined && d < 0 ? 'minus' : 'plus'}`}>
                    {d === undefined ? '' : `${d > 0 ? '+' : ''}${euro(d, false)}`}
                  </td>
                )
              })}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="hinweis">
        Das laufende Jahr {aktion.jahr} (golden) kommt aus der App: Zählungen je Tag, Überweisungen aus dem Bankimport, Kollekten aus der
        Zählhilfe, Besuche aus der Tour. „Gesamt (wie Excel)“ enthält wie die Excel-Tabelle auch die Kollekte Sa/So; „an das Hilfswerk“
        ohne sie. Bestes Vorjahr (Gesamt): {euro(maxGesamt)}. Das Blatt „Ergebnisse“ muss nur einmal eingelesen werden; ein erneutes
        Einlesen ersetzt die Vorjahre.
      </div>
    </div>
  )
}
