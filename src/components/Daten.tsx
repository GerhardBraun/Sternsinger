import { useState } from 'react'
import type { StoreApi } from '../App'
import { abgleichen as excelAbgleichen, excelLesen, type ImportErgebnis } from '../excelImport'
import { TAG_LABEL } from '../logic'
import { allesLoeschen, leererBezirksPlan, leererPlan, standardAktion } from '../storage'
import { abgleichen, dateiAusgeben, dateiname, entschluesseln, verschluesseln, type Abgleich } from '../uebertragung'
import type { Aktion, Datenstand } from '../types'

const WOCHENTAG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
const GERAET_KEY = 'sternsinger.geraet'

export default function Daten({ api }: { api: StoreApi }) {
  const { aktion, haushalte, strassen, teilnahmen, plan, protokoll, bezirksplan, zaehlungen, buchungen, vorjahre } = api.store
  const [gesichert, setGesichert] = useState(() => Number(localStorage.getItem('sternsinger.gesichert') ?? 0))
  const [meldung, setMeldung] = useState<{ text: string; fehler?: boolean } | null>(null)

  // ---- Excel ----
  const [aktJahr, setAktJahr] = useState(2024)
  const [excel, setExcel] = useState<ImportErgebnis | null>(null)
  const [laedt, setLaedt] = useState(false)

  const excelWaehlen = async (f: File | undefined) => {
    if (!f) return
    setLaedt(true)
    setMeldung(null)
    try {
      setExcel(await excelLesen(f, aktJahr))
    } catch (e) {
      setMeldung({ text: (e as Error).message, fehler: true })
    } finally {
      setLaedt(false)
    }
  }

  const excelUebernehmen = async () => {
    if (!excel) return
    const { haushalte: h, neu, aktualisiert } = excelAbgleichen(haushalte, excel.haushalte)
    await api.ersetzen({
      ...api.store,
      strassen: excel.strassen.length ? excel.strassen : strassen,
      haushalte: h,
    })
    setExcel(null)
    setMeldung({ text: `Übernommen: ${neu} neue, ${aktualisiert} bekannte Haushalte aktualisiert, ${excel.strassen.length} Straßen.` })
  }

  // ---- Aktion ----
  const aktionSetzen = (teil: Partial<Aktion>) => api.setAktion({ ...aktion, ...teil, geaendert: Date.now() })
  const wochentag = (tag: number) => WOCHENTAG[new Date(aktion.jahr, 0, tag).getDay()]

  // ---- Übertragung ----
  const [passwort, setPasswort] = useState('')
  const [geraet, setGeraet] = useState(() => localStorage.getItem(GERAET_KEY) ?? '')
  const [abgleich, setAbgleich] = useState<Abgleich | null>(null)

  const exportieren = async () => {
    if (passwort.length < 6) {
      setMeldung({ text: 'Bitte ein Passwort mit mindestens 6 Zeichen eingeben.', fehler: true })
      return
    }
    const stand: Datenstand = {
      format: 'sternsinger',
      version: 1,
      exportiert: Date.now(),
      aktion,
      strassen,
      haushalte,
      teilnahmen,
      plan,
      protokoll,
      bezirksplan,
      zaehlungen,
      buchungen,
      vorjahre,
    }
    try {
      const inhalt = await verschluesseln(stand, passwort)
      const wie = await dateiAusgeben(inhalt, dateiname(geraet || 'geraet'))
      localStorage.setItem('sternsinger.gesichert', String(Date.now()))
      setGesichert(Date.now())
      setMeldung({ text: wie === 'geteilt' ? 'Datei geteilt.' : 'Datei gespeichert (Download-Ordner).' })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMeldung({ text: (e as Error).message, fehler: true })
    }
  }

  const importieren = async (f: File | undefined) => {
    if (!f) return
    setMeldung(null)
    try {
      const fremd = await entschluesseln(await f.text(), passwort)
      setAbgleich(abgleichen(api.store, fremd))
    } catch (e) {
      setMeldung({ text: (e as Error).message, fehler: true })
    }
  }

  const abgleichUebernehmen = async () => {
    if (!abgleich) return
    await api.ersetzen(abgleich.stand)
    setMeldung({ text: `Abgleich übernommen: ${abgleich.neu} neu, ${abgleich.geaendert} aktualisiert.` })
    setAbgleich(null)
  }

  const aktiveHaushalte = haushalte.filter((h) => !h.geloescht)

  return (
    <div className="daten">
      {meldung && <div className={meldung.fehler ? 'meldung fehler' : 'meldung'}>{meldung.text}</div>}

      <section>
        <h2>Aktion {aktion.jahr}</h2>
        <div className="felder">
          <label className="feld">
            <span>Jahr</span>
            <input
              type="number"
              value={aktion.jahr}
              onChange={(e) => {
                const jahr = Number(e.target.value)
                if (jahr > 2000 && jahr < 2100) aktionSetzen({ jahr })
              }}
            />
          </label>
          <label className="feld">
            <span>Ortsvorwahl</span>
            <input value={aktion.vorwahl} onChange={(e) => aktionSetzen({ vorwahl: e.target.value.trim() })} />
          </label>
        </div>
        <table className="tage-tabelle">
          <tbody>
            {aktion.tage.map((d) => (
              <tr key={d.tag} className={d.aktiv ? '' : 'inaktiv'}>
                <td>
                  <label className="haken">
                    <input
                      type="checkbox"
                      checked={d.aktiv}
                      onChange={(e) =>
                        aktionSetzen({ tage: aktion.tage.map((x) => (x.tag === d.tag ? { ...x, aktiv: e.target.checked } : x)) })
                      }
                    />
                    {wochentag(d.tag)} {TAG_LABEL(d.tag)}
                  </label>
                </td>
                <td>
                  Beginn{' '}
                  <input
                    type="time"
                    step={600}
                    value={d.start}
                    onChange={(e) =>
                      aktionSetzen({ tage: aktion.tage.map((x) => (x.tag === d.tag ? { ...x, start: e.target.value } : x)) })
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {api.simulation ? (
        <section>
          <h2>Simulation läuft</h2>
          <p className="hinweis warn">
            Während der Simulation sind Übertragung, Excel-Import und Löschen gesperrt, damit kein simulierter Stand auf ein anderes Gerät gelangt.
            Beenden Sie die Simulation oben in der Kopfzeile; danach ist der Stand von vor der Simulation wiederhergestellt.
          </p>
        </section>
      ) : (
        <>
      <section>
        <h2>Übertragung Laptop ↔ iPad/Handy · Sicherung</h2>
        <p className={gesichert && Date.now() - gesichert < 3 * 3600e3 ? 'hinweis' : 'hinweis warn'}>
          Letzte Datei ausgegeben: {gesichert ? new Date(gesichert).toLocaleString('de-DE') : 'noch nie'} – die Datei
          ist zugleich die Sicherung (z. B. in OneDrive ablegen).
        </p>
        <p className="hinweis">
          Die Datei ist mit dem Passwort verschlüsselt. Beim Einlesen gewinnt je Familie die jüngere Änderung.
        </p>
        <div className="felder">
          <label className="feld">
            <span>Passwort</span>
            <input type="password" value={passwort} onChange={(e) => setPasswort(e.target.value)} autoComplete="off" />
          </label>
          <label className="feld">
            <span>Dieses Gerät</span>
            <input
              value={geraet}
              placeholder="z. B. Laptop, iPad"
              onChange={(e) => {
                setGeraet(e.target.value)
                localStorage.setItem(GERAET_KEY, e.target.value)
              }}
            />
          </label>
        </div>
        <div className="knoepfe">
          <button onClick={exportieren} disabled={!aktiveHaushalte.length}>
            Datenstand ausgeben
          </button>
          <label className="knopf">
            Datei einlesen …
            <input type="file" hidden onChange={(e) => (importieren(e.target.files?.[0]), (e.target.value = ''))} />
          </label>
        </div>
        {abgleich && (
          <div className="vorschau">
            <p>
              {abgleich.neu} neu · {abgleich.geaendert} jünger als hier · {abgleich.unveraendert} unverändert ·{' '}
              {abgleich.planNeuer ? 'Tagesplanung ist jünger und wird übernommen' : 'Tagesplanung bleibt'}
            </p>
            <button onClick={abgleichUebernehmen}>übernehmen</button>{' '}
            <button className="klein" onClick={() => setAbgleich(null)}>
              abbrechen
            </button>
          </div>
        )}
      </section>

      <section>
        <h2>Import aus Excel (Sternsinger.xlsx)</h2>
        <p className="hinweis">
          Gelesen werden die Blätter „Besuche“ und „Straßenverzeichnis“ (nicht „Straßenverzeichnis_alt“). Die Datei bleibt auf diesem Gerät. Bereits
          vorhandene Familien (gleicher Name, Straße, Hausnummer) behalten ihre Angaben aus der App.
        </p>
        <div className="felder">
          <label className="feld">
            <span>Spalte „akt“ gilt für Jahr</span>
            <input type="number" value={aktJahr} onChange={(e) => setAktJahr(Number(e.target.value))} />
          </label>
        </div>
        <label className="knopf">
          {laedt ? 'lese …' : 'Excel-Datei wählen …'}
          <input
            type="file"
            hidden
            accept=".xlsx,.xlsm"
            onChange={(e) => (excelWaehlen(e.target.files?.[0]), (e.target.value = ''))}
          />
        </label>
        {excel && (
          <div className="vorschau">
            <p>
              {excel.haushalte.length} Haushalte ({excel.haushalte.filter((h) => h.gestrichen).length} gestrichen),{' '}
              {excel.strassen.length} Straßen (Blatt „{excel.strassenBlatt}“), Jahre {excel.jahre.join(', ')}.
            </p>
            {excel.hinweise.map((h) => (
              <p key={h} className="hinweis">
                {h}
              </p>
            ))}
            <button onClick={excelUebernehmen}>übernehmen</button>{' '}
            <button className="klein" onClick={() => setExcel(null)}>
              abbrechen
            </button>
          </div>
        )}
      </section>

      <section>
        <h2>Bestand</h2>
        <p>
          {aktiveHaushalte.length} Haushalte, davon {aktiveHaushalte.filter((h) => h.gestrichen).length} gestrichen ·{' '}
          {strassen.length} Straßen
        </p>
        <button
          className="klein gefahr"
          onClick={async () => {
            if (!confirm('Alle Daten auf diesem Gerät löschen?')) return
            await allesLoeschen(aktion.jahr)
            const a = standardAktion()
            await api.ersetzen({ aktion: a, strassen: [], haushalte: [], teilnahmen: [], plan: leererPlan(a.jahr), protokoll: [], bezirksplan: leererBezirksPlan(a.jahr), zaehlungen: [], buchungen: [], vorjahre: [] })
            setMeldung({ text: 'Alle Daten gelöscht.' })
          }}
        >
          alle Daten auf diesem Gerät löschen
        </button>
      </section>
        </>
      )}
    </div>
  )
}
