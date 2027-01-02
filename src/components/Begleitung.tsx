import { useEffect, useMemo, useState } from 'react'
import type { StoreApi } from '../App'
import type { Abschnitt, PlanBesuch } from '../bezirksplan'
import {
  adresse,
  anzeigeName,
  leereTeilnahme,
  ortsNamen,
  strassenAnzeige,
  TAG_LABEL,
  telefonAnzeige,
  telefonNummern,
  telLink,
  waNummer,
  whatsappLink,
  wochentag,
  zeitenKurz,
} from '../logic'
import { fenster, liegtImFenster, viertel } from '../mitteilung'
import { minuten, uhrzeit } from '../plan'
import type { Haushalt, Teilnahme } from '../types'
import { KontaktEditor, ZeitenEditor } from './Editoren'
import SpendeEditor from './SpendeEditor'
import { spendeKurz } from '../auswertung'
import MitteilungEingabe from './MitteilungEingabe'
import { FamilienProtokoll } from './Protokoll'
import ZeitFeld from './ZeitFeld'
import MitteKuerzen from './MitteKuerzen'

interface Station {
  a: Abschnitt
  b: PlanBesuch
  h: Haushalt
  t: Teilnahme
}

const jetztMinuten = (d: Date) => d.getHours() * 60 + d.getMinutes()
const vorzeichen = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0')

/** Kartenlink zur Adresse (Apple Karten auf dem iPad, sonst Browser/Google Maps) */
function kartenLink(h: Haushalt): string {
  const q = encodeURIComponent(`${h.strasse} ${h.hnr}, ${h.plz} ${h.ort}`.trim())
  return /iPad|iPhone|Macintosh/.test(navigator.userAgent) ? `https://maps.apple.com/?q=${q}` : `https://www.google.com/maps/search/?api=1&query=${q}`
}

/**
 * Begleitmodus (iPad/Handy): Tour des Tages einspaltig, nächste Station groß,
 * „besucht“ / „niemand da“ mit der Uhrzeit, Verzug gegenüber dem Plan, Anruf und WhatsApp.
 */
export default function Begleitung({ api, onDaten }: { api: StoreApi; onDaten: () => void }) {
  const { aktion, haushalte, teilnahmen, strassen } = api.store
  const erg = api.ergebnis
  const [jetzt, setJetzt] = useState(() => new Date())
  useEffect(() => {
    const iv = window.setInterval(() => setJetzt(new Date()), 30_000)
    return () => window.clearInterval(iv)
  }, [])
  const echterTag = jetzt.getMonth() === 0 ? jetzt.getDate() : null
  const [tag, setTag] = useState<number>(() => erg.tage.find((d) => d.tag === echterTag)?.tag ?? erg.tage[0]?.tag ?? 1)
  // Simulation: der gewählte Tag gilt als „heute“, die Uhrzeit wird von Hand vorgegeben (Minuten)
  const sim = api.simulation !== null
  const tagesbeginn = minuten(aktion.tage.find((d) => d.tag === tag)?.start ?? '10:00')
  const [simZeit, setSimZeitState] = useState<number>(() => Number(localStorage.getItem('sternsinger.simzeit')) || tagesbeginn)
  const setSimZeit = (m: number) => {
    const v = Math.max(0, m)
    setSimZeitState(v)
    localStorage.setItem('sternsinger.simzeit', String(v))
  }
  const heuteTag = sim ? tag : echterTag
  const [offen, setOffen] = useState<string | null>(null)
  // voraussichtliche Zeit beim Öffnen einer Karte: Vorschlag für die neue Mitteilung (springt nicht mit der Uhr)
  const [offenPrognose, setOffenPrognose] = useState<number | null>(null)

  const hMap = useMemo(() => new Map(haushalte.map((h) => [h.id, h])), [haushalte])
  const tMap = useMemo(() => new Map(teilnahmen.map((t) => [t.haushaltId, t])), [teilnahmen])
  const ortsKuerzel = useMemo(() => new Set(ortsNamen(strassen).keys()), [strassen])
  const strassenOptionen = useMemo(
    () => strassen.map((s) => `${strassenAnzeige(s.name, ortsKuerzel)} (${s.ortName})`).sort((a, b) => a.localeCompare(b, 'de')),
    [strassen, ortsKuerzel],
  )
  const bezirkOrt = useMemo(() => {
    const m = new Map<number, string>()
    for (const s of strassen) if (s.bezirk && !m.has(s.bezirk)) m.set(s.bezirk, s.ortName || s.ort)
    return m
  }, [strassen])

  // alle Änderungen hier betreffen Tourdaten (besucht/spende): eigener Zeitstempel für den Abgleich
  const setT = (t: Teilnahme, teil: Partial<Teilnahme>) => {
    const jetzt = Date.now()
    api.setTeilnahme({ ...t, ...teil, geaendert: jetzt, tourGeaendert: jetzt })
  }

  const tagPlan = erg.tage.find((d) => d.tag === tag)
  const stationen: Station[] = (tagPlan?.abschnitte ?? []).flatMap((a) =>
    a.besuche
      .map((b) => ({ a, b, h: hMap.get(b.haushaltId)!, t: tMap.get(b.haushaltId) ?? leereTeilnahme(b.haushaltId) }))
      .filter((s) => s.h),
  )
  const erledigt = (s: Station) => !!s.t.besucht && s.t.besucht.tag === tag
  const naechste = stationen.findIndex((s) => !erledigt(s))

  // Verzug: letzte tatsächliche Besuchszeit gegenüber dem Plan; heute zusätzlich: die nächste Station ist überfällig
  let verzug = 0
  for (let i = stationen.length - 1; i >= 0; i--) {
    const bs = stationen[i].t.besucht
    if (bs && bs.tag === tag && bs.art !== 'nicht_da') {
      verzug = minuten(bs.zeit) - stationen[i].b.min
      break
    }
  }
  const istHeute = heuteTag === tag
  const nun = sim ? simZeit : jetztMinuten(jetzt)
  if (istHeute && naechste >= 0) verzug = Math.max(verzug, nun - stationen[naechste].b.min)
  const prognose = (i: number) => {
    const p = stationen[i].b.min + verzug
    return istHeute && i === naechste ? Math.max(p, nun) : p
  }
  // ---------------------------------------------------------------- Umstellen
  const { bezirksplan: bp } = api.store
  const reihenfolgeSetzen = (key: string, ids: string[]) =>
    api.setBezirksPlan({ ...bp, reihenfolge: { ...bp.reihenfolge, [key]: ids } })
  const idsVon = (a: Abschnitt) => a.besuche.map((x) => x.haushaltId)
  const schieben = (i: number, r: -1 | 1) => {
    const { a, h } = stationen[i]
    const ids = idsVon(a)
    const j = ids.indexOf(h.id)
    const k = j + r
    if (k < 0 || k >= ids.length) return
    ;[ids[j], ids[k]] = [ids[k], ids[j]]
    reihenfolgeSetzen(a.key, ids)
  }
  const ansEnde = (i: number) => {
    const { a, h } = stationen[i]
    reihenfolgeSetzen(a.key, [...idsVon(a).filter((x) => x !== h.id), h.id])
  }
  const vorziehenTitel = (i: number) =>
    stationen[i].a.bez === stationen[naechste].a.bez
      ? 'direkt vor die nächste Station setzen'
      : `anderer Bezirk: den ganzen Abschnitt ${stationen[i].a.key} hinter den laufenden Abschnitt ${stationen[naechste].a.key} setzen`
  const alsNaechstes = (i: number) => {
    const s = stationen[i]
    const n = stationen[naechste]
    if (s.a.bez === n.a.bez) {
      // gleicher Bezirk: in den Abschnitt der nächsten Station, direkt davor
      const ids = idsVon(n.a).filter((x) => x !== s.h.id)
      ids.splice(ids.indexOf(n.h.id), 0, s.h.id)
      if (s.a.key !== n.a.key) {
        const t = s.t
        api.setTeilnahme({ ...t, fest: n.a.num > 0 ? { tag: n.a.tag, num: n.a.num, teil: true } : { tag: n.a.tag, num: 0 }, geaendert: Date.now() })
      }
      reihenfolgeSetzen(n.a.key, ids)
    } else {
      // anderer Bezirk: ganzen Abschnitt hinter den laufenden Abschnitt setzen
      const keys = (tagPlan?.abschnitte ?? []).map((x) => x.key).filter((k) => k !== s.a.key)
      keys.splice(keys.indexOf(n.a.key) + 1, 0, s.a.key)
      api.setBezirksPlan({ ...bp, abschnittFolge: { ...(bp.abschnittFolge ?? {}), [tag]: keys } })
    }
  }

  // gezählt werden Besuche (mehrere Besuche unter einer Adresse einzeln)
  // erledigte Besuche mit der beim Erfassen festgehaltenen Zahl
  const zahl = (l: Station[]) => l.reduce((n, s) => n + ((erledigt(s) ? s.t.besucht!.anzahl : undefined) ?? s.b.anzahl ?? 1), 0)
  const anzahlBesucht = zahl(stationen.filter((s) => erledigt(s) && s.t.besucht!.art !== 'nicht_da'))
  const anzahlNichtDa = zahl(stationen.filter((s) => erledigt(s) && s.t.besucht!.art === 'nicht_da'))

  // Besuchszeit im 5-Minuten-Raster (genügt und ist übersichtlicher)
  const fuenf = (m: number) => Math.round(m / 5) * 5
  const erfassen = (s: Station, art: 'besucht' | 'nicht_da') =>
    setT(s.t, { besucht: { tag, zeit: uhrzeit(fuenf(sim ? simZeit : jetztMinuten(new Date()))), erfasst: Date.now(), art, anzahl: s.b.anzahl ?? 1 }, ...(art === 'besucht' ? { status: 'besucht' as const } : {}) })

  const karte = (i: number, gross: boolean) => {
    const s = stationen[i]
    const { h, t, b } = s
    const bs = erledigt(s) ? t.besucht! : null
    const p = prognose(i)
    const m = t.mitgeteilt
    const ausserhalb = !bs && m && !liegtImFenster(m, tag, p)
    const wa = h.whatsapp || h.mobil ? waNummer(h) : ''
    const waText = `Hallo, hier sind die Sternsinger: Wir kommen heute voraussichtlich gegen ${uhrzeit(viertel(p))} Uhr zu Ihnen.`
    return (
      <div className={`tour-karte ${gross ? 'gross' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="tk-kopf">
          <div className="tk-nameadr">
            <span className="tk-name">{anzeigeName(h)}</span>
            <a className="tk-adr" href={kartenLink(h)} target="_blank" rel="noreferrer" title="in der Karten-App öffnen">
              📍 {adresse(h, ortsKuerzel)}
            </a>
          </div>
          <div className="tk-zeiten">
            <div>
              Plan <b>{uhrzeit(b.min)}</b>
              {!bs && verzug !== 0 && (
                <>
                  {' '}
                  → <b className={verzug > 0 ? 'warn' : ''}>{uhrzeit(p)}</b>
                </>
              )}
            </div>
            {m && (
              <div className={ausserhalb ? 'warn' : 'gedimmt'} title="mitgeteilt">
                ✉ {uhrzeit(fenster(m)[0])}–{uhrzeit(fenster(m)[1])}
                {m.tag !== tag && ` (${TAG_LABEL(m.tag)})`}
                {ausserhalb && ' ⚠'}
              </div>
            )}
          </div>
        </div>
        <div className="tk-merkmale">
          {h.pausenstation && <span className="marke">☕ Pausenstation</span>}
          {h.tagesabschluss && <span className="marke">🍽 Tagesabschluss</span>}
          {zeitenKurz(t) && <span className="bp-waz">{zeitenKurz(t)}</span>}
          {t.notiz && <span className="gedimmt">„{t.notiz}“</span>}
          {h.bemerkung && <span className="gedimmt">{h.bemerkung}</span>}
        </div>
        <div className="tk-knoepfe">
          {bs ? (
            <>
              <span className={bs.art === 'nicht_da' ? 'tk-erledigt nicht-da' : 'tk-erledigt'}>
                {bs.art === 'nicht_da' ? '✕ niemand da' : '✓ besucht'}{' '}
                <ZeitFeld
                  wert={bs.zeit}
                  titel="Uhrzeit korrigieren (Kürzel: 42 = 14:20)"
                  onSpeichern={(r) => r && setT(t, { besucht: { ...bs, zeit: uhrzeit(fuenf(minuten(r.zeit))), erfasst: Date.now() } })}
                />
              </span>
              <button className="klein" onClick={() => window.confirm(`Erfassung bei ${anzeigeName(h)} zurücknehmen?`) && setT(t, { besucht: undefined, ...(t.status === 'besucht' ? { status: 'zugesagt' as const } : {}) })}>
                zurücknehmen
              </button>
            </>
          ) : (
            <>
              <button className="tk-besucht" onClick={() => erfassen(s, 'besucht')}>
                ✓ besucht {uhrzeit(fuenf(nun))}
              </button>
              <button className="tk-nichtda" onClick={() => erfassen(s, 'nicht_da')}>
                ✕ niemand da
              </button>
            </>
          )}
          {telefonNummern(h.mobil || '', aktion.vorwahl)
            .concat(telefonNummern(h.telefon, aktion.vorwahl))
            .map((n) => (
              <a key={n.link} className="knopf" href={n.link}>
                ☎ {n.anzeige}
              </a>
            ))}
          {wa && (
            <a className="knopf wa" href={whatsappLink(wa, aktion.vorwahl, bs ? undefined : waText)} target="_blank" rel="noreferrer" title={bs ? 'WhatsApp' : waText}>
              💬 {bs ? 'WhatsApp' : `„gegen ${uhrzeit(viertel(p))}“`}
            </a>
          )}
        </div>
        {offen === h.id && !bs && (
          <div className="tk-umstellen">
            <span className="gedimmt">Reihenfolge:</span>
            {naechste >= 0 && i !== naechste && (
              <button className="klein" onClick={() => alsNaechstes(i)} title={vorziehenTitel(i)}>
                ⏫ als Nächstes
              </button>
            )}
            <button className="klein" onClick={() => schieben(i, -1)} title="einen Platz früher (im Abschnitt)">
              ↑ früher
            </button>
            <button className="klein" onClick={() => schieben(i, 1)} title="einen Platz später (im Abschnitt)">
              ↓ später
            </button>
            <button className="klein" onClick={() => ansEnde(i)} title="ans Ende des Abschnitts">
              ⏬ ans Ende
            </button>
          </div>
        )}
        {offen === h.id && !bs && (
          <div className="tk-mitteilung">
            <MitteilungEingabe api={api} h={h} geplant={{ tag, min: offenPrognose ?? p }} />
          </div>
        )}
        {offen === h.id && (
          <>
            <details className="tk-protokoll">
              <summary>
                Kommunikationsprotokoll ({api.store.protokoll.filter((x) => x.haushaltId === h.id && !x.geloescht).length})
              </summary>
              <FamilienProtokoll api={api} haushaltId={h.id} />
            </details>
            <details className="tk-protokoll">
              <summary>Wunsch- und Ausschlusszeiten{zeitenKurz(t) ? ` (${zeitenKurz(t)})` : ''}</summary>
              <ZeitenEditor api={api} h={h} t={t} />
            </details>
            <details className="tk-protokoll">
              <summary>Kontaktdaten</summary>
              <KontaktEditor api={api} h={h} t={t} ortsKuerzel={ortsKuerzel} strassenListeId="strassen-liste-tour" />
            </details>
            <details className="tk-protokoll">
              <summary>Spende{t.spende ? ` (${spendeKurz(t.spende)})` : ''}</summary>
              <SpendeEditor api={api} t={t} />
            </details>
          </>
        )}
      </div>
    )
  }

  let letzterAbschnitt = ''
  return (
    <div className="begleitung">
      <datalist id="strassen-liste-tour">
        {strassenOptionen.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <div className="klebt tour-oben">
      <div className="tour-leiste">
        <div className="segment">
          {erg.tage.map((d) => (
            <button key={d.tag} className={d.tag === tag ? 'seg aktiv st-zugesagt' : 'seg'} onClick={() => setTag(d.tag)}>
              {wochentag(aktion.jahr, d.tag)} {TAG_LABEL(d.tag)}
              {d.tag === heuteTag && ' •'}
            </button>
          ))}
        </div>
        <span className="tour-stand">
          {anzahlBesucht} besucht{anzahlNichtDa > 0 && ` · ${anzahlNichtDa} niemand da`} · {zahl(stationen) - anzahlBesucht - anzahlNichtDa} offen
          {naechste >= 0 && (
            <>
              {' '}
              · Verzug <b className={verzug > 10 ? 'warn' : ''}>{vorzeichen(verzug)} min</b>
            </>
          )}
          {istHeute && !sim && <span className="gedimmt"> · jetzt {uhrzeit(nun)}</span>}
        </span>
        {sim ? (
          <span className="sim-uhr" title="simulierte Uhrzeit (Kürzel: 42 = 14:20)">
            Sim-Zeit{' '}
            <button className="mini" onClick={() => setSimZeit(simZeit - 5)}>
              −5
            </button>
            <ZeitFeld key={simZeit} wert={uhrzeit(simZeit)} onSpeichern={(r) => {
                if (!r) return
                if (r.tag && erg.tage.some((d) => d.tag === r.tag)) setTag(r.tag)
                setSimZeit(minuten(r.zeit))
              }}
            />
            <button className="mini" onClick={() => setSimZeit(simZeit + 5)}>
              +5
            </button>
            <button className="mini" title="Tagesbeginn" onClick={() => setSimZeit(tagesbeginn)}>
              ⟲
            </button>
          </span>
        ) : (
          <button
            className="mini"
            title="Simulation: Planungs- und Protokollstand sichern, Tour mit simulierter Uhrzeit durchspielen, beim Beenden alles zurücksetzen"
            onClick={() => {
              if (!window.confirm('Simulation starten? Der jetzige Planungs- und Protokollstand wird gesichert und beim Beenden wiederhergestellt.')) return
              setSimZeit(tagesbeginn)
              void api.simStarten()
            }}
          >
            ▶ Simulation
          </button>
        )}
        {!sim && (
          <button className="mini" onClick={onDaten} title="Datenstand verschlüsselt übertragen (Registerkarte Daten)">
            ⇄ Übertragung
          </button>
        )}
      </div>

      {naechste >= 0 ? (
        <section className="tour-naechste">
          <div className="tn-titel">
            Nächste Station · {stationen[naechste].a.key} {bezirkOrt.get(stationen[naechste].a.bez) ?? ''}
          </div>
          {karte(naechste, true)}
        </section>
      ) : (
        stationen.length > 0 && <p className="tour-fertig">Alle Stationen des Tages erfasst. Bitte den Datenstand zum Laptop übertragen (⇄ Übertragung).</p>
      )}

      <div className="tl-zeile tl-kopfzeile">
          <span>Plan</span>
          <span>vorauss.</span>
          <span>Name</span>
          <span>Anschrift</span>
          <span>Festnetz</span>
          <span>Mobil</span>
          <span>mitgeteilt</span>
          <span />
        </div>
      </div>
      <div className="tour-liste">
        {stationen.map((s, i) => {
          const kopf = s.a.key !== letzterAbschnitt
          letzterAbschnitt = s.a.key
          const bs = erledigt(s) ? s.t.besucht! : null
          const p = prognose(i)
          const ausserhalb = !bs && s.t.mitgeteilt && !liegtImFenster(s.t.mitgeteilt, tag, p)
          return (
            <div key={s.h.id}>
              {kopf && (
                <div className="tl-abschnitt">
                  {s.a.key} · {bezirkOrt.get(s.a.bez) ?? ''} · Bezirk {s.a.bez}
                </div>
              )}
              <div
                className={`tl-zeile ${i === naechste ? 'naechste' : ''} ${bs ? (bs.art === 'nicht_da' ? 'nicht-da' : 'erledigt') : ''}`}
                onClick={() => {
                  setOffen(offen === s.h.id ? null : s.h.id)
                  setOffenPrognose(p)
                }}
              >
                <span className="tl-plan" title="geplant">
                  <b>{uhrzeit(s.b.min)}</b>
                </span>
                <span className="tl-zeit" title={bs ? 'tatsächlich' : 'voraussichtlich'}>
                  {bs ? <span className="tl-ist">{bs.zeit}</span> : uhrzeit(p)}
                  <span className="tl-warn warn">{ausserhalb ? `⚠ ${p < fenster(s.t.mitgeteilt!)[0] ? 'früh' : 'spät'}` : ''}</span>
                </span>
                <span className="tl-name" title={anzeigeName(s.h)}>
                  {(s.b.anzahl ?? 1) > 1 && <span className="mehrfach" title={`${s.b.anzahl} Besuche unter dieser Adresse`}>{s.b.anzahl}×</span>}
                  {anzeigeName(s.h)}
                </span>
                <span className="tl-adr"><MitteKuerzen text={adresse(s.h, ortsKuerzel)} /></span>
                <span className="tl-fest" onClick={(e) => e.stopPropagation()} title={telefonNummern(s.h.telefon, aktion.vorwahl).map((n) => n.anzeige).join(' · ')}>
                  {telefonNummern(s.h.telefon, aktion.vorwahl).map((n, i) => (
                    <a key={n.link} href={n.link} className={i > 0 ? 'weitere-nr' : undefined} title={i > 0 ? n.anzeige : undefined}>
                      {i > 0 ? `+${i}` : n.anzeige}
                    </a>
                  ))}
                </span>
                <span className="tl-mobil" onClick={(e) => e.stopPropagation()}>
                  {s.h.mobil && <a href={telLink(s.h.mobil, aktion.vorwahl)} title="Mobil">{telefonAnzeige(s.h.mobil, aktion.vorwahl)}</a>}
                </span>
                <span className={`tl-mit ${ausserhalb ? 'warn' : 'gedimmt'}`} title="mitgeteilt">
                  {s.t.mitgeteilt
                    ? `✉ ${uhrzeit(fenster(s.t.mitgeteilt)[0])}–${uhrzeit(fenster(s.t.mitgeteilt)[1])}${s.t.mitgeteilt.tag !== tag ? ` (${TAG_LABEL(s.t.mitgeteilt.tag)})` : ''}`
                    : ''}
                </span>
                <span className="tl-status">
                  {bs ? (bs.art === 'nicht_da' ? '✕' : `✓ ${vorzeichen(minuten(bs.zeit) - s.b.min)}`) : ''}
                  {s.h.pausenstation && ' ☕'}
                  {s.h.tagesabschluss && ' 🍽'}
                </span>
              </div>
              {offen === s.h.id && i !== naechste && karte(i, false)}
            </div>
          )
        })}
        {stationen.length === 0 && <p className="hinweis">Für diesen Tag ist nichts geplant.</p>}
      </div>
      <p className="hinweis">
        „besucht“ und „niemand da“ speichern die jetzige Uhrzeit (korrigierbar). Verzug = letzte tatsächliche Besuchszeit gegenüber dem Plan;
        die Zeiten der offenen Stationen werden entsprechend verschoben. ⚠ früh / ⚠ spät = voraussichtlich außerhalb der mitgeteilten Zeit. In der
        geöffneten Karte: neue Zeit mitteilen ([3][2][1] Zeit [1][2][3], vorbelegt mit der voraussichtlichen Zeit) oder umstellen (⏫ als Nächstes, ↑/↓,
        ⏬ ans Ende – bei einem anderen Bezirk wird der ganze Abschnitt verschoben); die Zeiten werden sofort neu berechnet. Am Ende der Tour: ⇄ Übertragung → „Datenstand ausgeben“, am Laptop einlesen.
      </p>
    </div>
  )
}
