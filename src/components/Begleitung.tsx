import { useEffect, useMemo, useState } from 'react'
import type { StoreApi } from '../App'
import type { Abschnitt, PlanBesuch } from '../bezirksplan'
import {
  adresse,
  anzeigeName,
  leereTeilnahme,
  ortsNamen,
  TAG_LABEL,
  telefonNummern,
  waNummer,
  whatsappLink,
  wochentag,
  zeitenKurz,
} from '../logic'
import { fenster, liegtImFenster, mitteilungText, viertel } from '../mitteilung'
import { minuten, uhrzeit } from '../plan'
import type { Haushalt, Teilnahme } from '../types'
import { FamilienProtokoll } from './Protokoll'
import ZeitFeld from './ZeitFeld'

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
  const heuteTag = jetzt.getMonth() === 0 ? jetzt.getDate() : null
  const [tag, setTag] = useState<number>(() => erg.tage.find((d) => d.tag === heuteTag)?.tag ?? erg.tage[0]?.tag ?? 1)
  const [offen, setOffen] = useState<string | null>(null)

  const hMap = useMemo(() => new Map(haushalte.map((h) => [h.id, h])), [haushalte])
  const tMap = useMemo(() => new Map(teilnahmen.map((t) => [t.haushaltId, t])), [teilnahmen])
  const ortsKuerzel = useMemo(() => new Set(ortsNamen(strassen).keys()), [strassen])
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
  const nun = jetztMinuten(jetzt)
  if (istHeute && naechste >= 0) verzug = Math.max(verzug, nun - stationen[naechste].b.min)
  const prognose = (i: number) => {
    const p = stationen[i].b.min + verzug
    return istHeute && i === naechste ? Math.max(p, nun) : p
  }
  const anzahlBesucht = stationen.filter((s) => erledigt(s) && s.t.besucht!.art !== 'nicht_da').length
  const anzahlNichtDa = stationen.filter((s) => erledigt(s) && s.t.besucht!.art === 'nicht_da').length

  const erfassen = (s: Station, art: 'besucht' | 'nicht_da') =>
    setT(s.t, { besucht: { tag, zeit: uhrzeit(jetztMinuten(new Date())), erfasst: Date.now(), art } })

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
          <div>
            <div className="tk-name">{anzeigeName(h)}</div>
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
                  onSpeichern={(r) => r && setT(t, { besucht: { ...bs, zeit: r.zeit, erfasst: Date.now() } })}
                />
              </span>
              <button className="klein" onClick={() => window.confirm(`Erfassung bei ${anzeigeName(h)} zurücknehmen?`) && setT(t, { besucht: undefined })}>
                zurücknehmen
              </button>
            </>
          ) : (
            <>
              <button className="tk-besucht" onClick={() => erfassen(s, 'besucht')}>
                ✓ besucht {uhrzeit(nun)}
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
        {(gross || offen === h.id) && (
          <div className="tk-spende">
            <label>
              <input
                type="checkbox"
                checked={!!t.spende?.quittung}
                onChange={(e) => setT(t, { spende: { ...t.spende, quittung: e.target.checked } })}
              />{' '}
              Quittung erbeten
            </label>
            <label>
              Betrag{' '}
              <input
                className="tk-betrag"
                inputMode="decimal"
                defaultValue={t.spende?.betrag ?? ''}
                key={`${h.id}-${t.spende?.betrag ?? ''}`}
                placeholder="€"
                onBlur={(e) => {
                  const v = e.target.value.trim().replace(',', '.')
                  const betrag = v ? Number(v) : undefined
                  if (v && !Number.isFinite(betrag)) return
                  if (betrag !== t.spende?.betrag) setT(t, { spende: { ...t.spende, betrag } })
                }}
              />{' '}
              €
            </label>
          </div>
        )}
        {offen === h.id && (
          <details className="tk-protokoll">
            <summary>Notiz / Protokoll</summary>
            <FamilienProtokoll api={api} haushaltId={h.id} />
          </details>
        )}
        {m && offen === h.id && <div className="hinweis">zuletzt mitgeteilt: {mitteilungText(m)}</div>}
      </div>
    )
  }

  let letzterAbschnitt = ''
  return (
    <div className="begleitung">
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
          {anzahlBesucht} besucht{anzahlNichtDa > 0 && ` · ${anzahlNichtDa} niemand da`} · {stationen.length - anzahlBesucht - anzahlNichtDa} offen
          {naechste >= 0 && (
            <>
              {' '}
              · Verzug <b className={verzug > 10 ? 'warn' : ''}>{vorzeichen(verzug)} min</b>
            </>
          )}
          {istHeute && <span className="gedimmt"> · jetzt {uhrzeit(nun)}</span>}
        </span>
        <button className="mini" onClick={onDaten} title="Datenstand verschlüsselt übertragen (Registerkarte Daten)">
          ⇄ Übertragung
        </button>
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
                onClick={() => setOffen(offen === s.h.id ? null : s.h.id)}
              >
                <span className="tl-zeit">
                  {bs ? (
                    <b>{bs.zeit}</b>
                  ) : verzug !== 0 ? (
                    <>
                      <b>{uhrzeit(p)}</b>
                      <span className="gedimmt"> ({uhrzeit(s.b.min)})</span>
                    </>
                  ) : (
                    <b>{uhrzeit(s.b.min)}</b>
                  )}
                </span>
                <span className="tl-name">{anzeigeName(s.h)}</span>
                <span className="tl-adr">{adresse(s.h, ortsKuerzel)}</span>
                <span className="tl-status">
                  {bs ? (bs.art === 'nicht_da' ? '✕' : `✓ ${vorzeichen(minuten(bs.zeit) - s.b.min)}`) : ausserhalb ? '⚠ ✉' : ''}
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
        die Zeiten der offenen Stationen werden entsprechend verschoben. ⚠ ✉ = voraussichtlich außerhalb der mitgeteilten Zeit – der WhatsApp-Knopf
        bietet eine Nachricht mit der neuen Zeit an. Am Ende der Tour: ⇄ Übertragung → „Datenstand ausgeben“, am Laptop einlesen.
      </p>
    </div>
  )
}
