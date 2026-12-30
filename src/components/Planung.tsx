import { Fragment, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { StoreApi } from '../App'
import {
  adresse,
  anzeigeName,
  haushaltVergleich,
  historienJahre,
  leereTeilnahme,
  neueId,
  ortsNamen,
  strassenAnzeige,
  suchText,
  TAG_LABEL,
  telefonAnzeige,
  telLink,
  whatsappLink,
  wochentag,
} from '../logic'
import {
  besuchEintraege,
  blockIds,
  eintragAendern,
  entfernen,
  geplanteZeiten,
  gruppeAendern,
  gruppeAufloesen,
  konflikte,
  neueGruppe,
  schritt,
  setzen,
  SLOT_MIN,
  slots,
  tagesZeiten,
  uhrzeit,
  vorschlagAusJahr,
  type Ziel,
} from '../plan'
import { gruppenMitteilung, mitteilungText } from '../mitteilung'
import MitteilungEingabe from './MitteilungEingabe'
import { FamilienProtokoll } from './Protokoll'
import { STATUS_LABEL, type Haushalt, type Plan, type PlanEintrag, type Teilnahme } from '../types'

type Quelle =
  | { art: 'eintrag'; tag: number; id: string; gruppe: boolean }
  | { art: 'haushalte'; ids: string[]; titel?: string }

type Marke = { key: string; pos: 'vor' | 'nach' } | null

function zeitenKurz(t: Teilnahme | undefined): string {
  return (t?.zeiten ?? [])
    .map((z) => `${z.art === 'nein' ? '✕' : '★'}${TAG_LABEL(z.tag)}${z.von || z.bis ? ` ${z.von ?? ''}–${z.bis ?? ''}` : ''}`)
    .join(' ')
}

export default function Planung({ api }: { api: StoreApi }) {
  const { aktion, haushalte, teilnahmen, plan, strassen } = api.store
  const [offen, setOffen] = useState<string | null>(null)
  const [suche, setSuche] = useState('')
  const [nurZugesagt, setNurZugesagt] = useState(false)
  const [vorschlagJahr, setVorschlagJahr] = useState('')
  const [marke, setMarke] = useState<Marke>(null)
  const quelle = useRef<Quelle | null>(null)

  const orte = useMemo(() => ortsNamen(strassen), [strassen])
  const ortsKuerzel = useMemo(() => new Set(orte.keys()), [orte])
  const hMap = useMemo(() => new Map(haushalte.map((h) => [h.id, h])), [haushalte])
  const tMap = useMemo(() => new Map(teilnahmen.map((t) => [t.haushaltId, t])), [teilnahmen])
  const verplant = useMemo(() => geplanteZeiten(plan, aktion), [plan, aktion])

  const jahre = useMemo(() => {
    const s = new Set<string>()
    for (const h of haushalte) for (const j of historienJahre(h)) s.add(j)
    return [...s].sort((a, b) => Number(b) - Number(a))
  }, [haushalte])
  const vjahr = vorschlagJahr || jahre[0] || ''

  // Tage: aktive und solche, auf denen (noch) etwas eingeplant ist
  const tage = aktion.tage.filter((d) => d.aktiv || (plan.tage[d.tag]?.length ?? 0) > 0)

  const setP = (p: Plan) => api.setPlan(p)

  // ---------------------------------------------------------------- Drag & Drop
  const ziehen = (q: Quelle) => (e: DragEvent) => {
    quelle.current = q
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', 'sternsinger')
    e.stopPropagation()
  }
  const ueber = (key: string) => (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const pos = e.clientY < r.top + r.height / 2 ? 'vor' : 'nach'
    if (marke?.key !== key || marke.pos !== pos) setMarke({ key, pos })
  }
  const ende = () => {
    quelle.current = null
    setMarke(null)
  }

  const ablegen = (zielFn: (pos: 'vor' | 'nach') => Ziel) => (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const pos = e.clientY < r.top + r.height / 2 ? 'vor' : 'nach'
    const q = quelle.current
    ende()
    if (!q) return
    const ziel = zielFn(pos)
    if (q.art === 'eintrag') {
      const liste = plan.tage[q.tag] ?? []
      const ids = blockIds(liste, q.id, q.gruppe)
      if ('eintragId' in ziel && ids.includes(ziel.eintragId)) return
      const quellG = liste.find((x) => x.id === q.id)?.gruppeId
      if (q.gruppe && 'gruppeId' in ziel && ziel.gruppeId === quellG) return
      setP(setzen(plan, liste.filter((x) => ids.includes(x.id)), ziel, q.gruppe))
    } else if (q.titel) {
      const gid = neueId()
      const p = { ...plan, gruppen: { ...plan.gruppen, [gid]: { titel: q.titel } } }
      setP(setzen(p, besuchEintraege(q.ids, gid), ziel, true))
    } else {
      setP(setzen(plan, besuchEintraege(q.ids), ziel, false))
    }
  }

  const insVerzeichnis = (e: DragEvent) => {
    e.preventDefault()
    const q = quelle.current
    ende()
    if (q?.art !== 'eintrag') return
    setP(entfernen(plan, blockIds(plan.tage[q.tag] ?? [], q.id, q.gruppe)))
  }

  // ---------------------------------------------------------------- Mitteilen
  const gruppeMitteilen = (tag: number, liste: PlanEintrag[], zeit: Map<string, number>) => {
    const besuche = liste.filter((e) => e.typ === 'besuch')
    if (!besuche.length) return
    const m = gruppenMitteilung(tag, zeit.get(besuche[0].id)!, zeit.get(besuche[besuche.length - 1].id)!)
    if (!confirm(`Allen ${besuche.length} Familien der Gruppe als mitgeteilt eintragen: ${mitteilungText({ ...m, erfasst: 0 })}?`)) return
    const jetzt = Date.now()
    for (const e of besuche) {
      if (e.typ !== 'besuch') continue
      const t = tMap.get(e.haushaltId) ?? leereTeilnahme(e.haushaltId)
      api.setTeilnahme({ ...t, mitgeteilt: { ...m, erfasst: jetzt }, geaendert: jetzt })
    }
  }

  // ---------------------------------------------------------------- Nicht eingeplant
  const unverplant = useMemo(() => {
    const q = suchText(suche)
    return haushalte
      .filter((h) => !h.geloescht && !h.gestrichen && !verplant.has(h.id))
      .filter((h) => {
        const st = tMap.get(h.id)?.status ?? 'offen'
        return st !== 'abgesagt' && (!nurZugesagt || st === 'zugesagt')
      })
      .filter((h) => !q || suchText(`${h.name} ${h.vorname} ${strassenAnzeige(h.strasse, ortsKuerzel)}`).includes(q))
      .sort(haushaltVergleich)
  }, [haushalte, verplant, tMap, nurZugesagt, suche, ortsKuerzel])

  const bezirksGruppen = useMemo(() => {
    const g: { titel: string; liste: Haushalt[] }[] = []
    for (const h of unverplant) {
      const titel = `${orte.get(h.ort) ?? h.ort ?? '?'} · Bezirk ${h.bezirk ?? '–'}`
      if (g.length && g[g.length - 1].titel === titel) g[g.length - 1].liste.push(h)
      else g.push({ titel, liste: [h] })
    }
    return g
  }, [unverplant, orte])

  const gesamt = tage.reduce((n, d) => n + (plan.tage[d.tag] ?? []).filter((e) => e.typ === 'besuch').length, 0)

  // ---------------------------------------------------------------- Darstellung
  const markKlasse = (key: string) => (marke?.key === key ? `drop-${marke.pos}` : '')

  const detail = (h: Haushalt, tag?: number, min?: number, e?: PlanEintrag) => {
    const t = tMap.get(h.id)
    const tel = telefonAnzeige(h.telefon, aktion.vorwahl)
    return (
      <div className="p-detail" onClick={(ev) => ev.stopPropagation()}>
        <div className="p-reihe">
          {tel ? <a href={telLink(h.telefon, aktion.vorwahl)}>☎ {tel}</a> : <span className="gedimmt">kein Telefon</span>}
          {tel && h.whatsapp && (
            <a href={whatsappLink(h.telefon, aktion.vorwahl)} target="_blank" rel="noreferrer">
              💬 WhatsApp
            </a>
          )}
          <span className="gedimmt">{STATUS_LABEL[t?.status ?? 'offen']}</span>
        </div>
        {(t?.zeiten.length ?? 0) > 0 && <div className="p-reihe zeiten">{zeitenKurz(t)}</div>}
        {h.vorjahrHinweis && <div className="p-reihe gedimmt">letztes Mal: „{h.vorjahrHinweis}“</div>}
        {t?.notiz && <div className="p-reihe">Notiz: {t.notiz}</div>}
        {h.bemerkung && <div className="p-reihe">Bem.: {h.bemerkung}</div>}
        <details className="p-reihe-details">
          <summary>Protokoll ({api.store.protokoll.filter((x) => x.haushaltId === h.id && !x.geloescht).length})</summary>
          <FamilienProtokoll api={api} haushaltId={h.id} />
        </details>
        {e && tag !== undefined && min !== undefined && (
          <>
            <MitteilungEingabe api={api} h={h} geplant={{ tag, min }} />
            <div className="p-reihe">
              <button className="mini" onClick={() => setP(schritt(plan, tag, e.id, -1))}>
                ↑
              </button>
              <button className="mini" onClick={() => setP(schritt(plan, tag, e.id, 1))}>
                ↓
              </button>
              <button
                className="mini"
                onClick={() => setP(setzen(plan, [{ id: neueId(), typ: 'puffer', slots: 1 }], { art: 'vor', tag, eintragId: e.id }, false))}
              >
                + Puffer davor
              </button>
              {e.gruppeId ? (
                <button className="mini" onClick={() => setP(eintragAendern(plan, e.id, { gruppeId: undefined }))}>
                  aus Gruppe lösen
                </button>
              ) : (
                <button className="mini" onClick={() => setP(neueGruppe(plan, `${orte.get(h.ort) ?? h.ort} · Bezirk ${h.bezirk ?? '–'}`, [e.id]))}>
                  Gruppe beginnen
                </button>
              )}
              <select
                className="mini"
                value=""
                onChange={(ev) => {
                  const ziel = Number(ev.target.value)
                  if (ziel) setP(setzen(plan, [e], { art: 'ende', tag: ziel }, false))
                }}
              >
                <option value="">→ Tag …</option>
                {tage
                  .filter((d) => d.tag !== tag)
                  .map((d) => (
                    <option key={d.tag} value={d.tag}>
                      {TAG_LABEL(d.tag)}
                    </option>
                  ))}
              </select>
              <button className="mini gefahr" onClick={() => setP(entfernen(plan, [e.id]))}>
                aus Plan
              </button>
            </div>
          </>
        )}
      </div>
    )
  }

  const tagesSpalte = (d: (typeof aktion.tage)[number]) => {
    const liste = plan.tage[d.tag] ?? []
    const { zeit, ende: tagEnde, besuche } = tagesZeiten(liste, d.start)
    const zeilen: ReactNode[] = []
    let gruppeVorher: string | undefined
    let pausen = 0
    for (let i = 0; i < liste.length; i++) {
      const e = liste[i]
      const min = zeit.get(e.id)!
      if (e.typ === 'pause') pausen += slots(e)
      // Gruppenkopf
      if (e.gruppeId && e.gruppeId !== gruppeVorher) {
        const gid = e.gruppeId
        const g = plan.gruppen[gid] ?? { titel: 'Gruppe' }
        const mitglieder = liste.filter((x) => x.gruppeId === gid)
        const gBes = mitglieder.filter((x) => x.typ === 'besuch').length
        const gEnde = zeit.get(mitglieder[mitglieder.length - 1].id)! + slots(mitglieder[mitglieder.length - 1]) * SLOT_MIN
        const key = `g-${gid}`
        zeilen.push(
          <div
            key={key}
            className={`p-gruppe ${markKlasse(key)}`}
            onDragOver={ueber(key)}
            onDragLeave={() => setMarke(null)}
            onDrop={ablegen((pos) => ({ art: pos === 'vor' ? 'gruppe-vor' : 'gruppe-anfang', tag: d.tag, gruppeId: gid }))}
          >
            <span className="griff" draggable onDragStart={ziehen({ art: 'eintrag', tag: d.tag, id: e.id, gruppe: true })} onDragEnd={ende} title="Gruppe verschieben">
              ⠿
            </span>
            <button className="mini klapp" onClick={() => setP(gruppeAendern(plan, gid, { zu: !g.zu }))}>
              {g.zu ? '▸' : '▾'}
            </button>
            <input
              className="g-titel"
              value={g.titel}
              onChange={(ev) => setP(gruppeAendern(plan, gid, { titel: ev.target.value }))}
            />
            <span className="g-info">
              {uhrzeit(min)}–{uhrzeit(gEnde)} · {gBes}
            </span>
            <button className="mini" title="allen Familien der Gruppe das Zeitfenster mitteilen" onClick={() => gruppeMitteilen(d.tag, mitglieder, zeit)}>
              mitteilen
            </button>
            <button className="mini" title="Gruppe auflösen" onClick={() => setP(gruppeAufloesen(plan, gid))}>
              ⊘
            </button>
          </div>,
        )
      }
      gruppeVorher = e.gruppeId
      if (e.gruppeId && plan.gruppen[e.gruppeId]?.zu) continue

      const key = e.id
      const gemeinsam = {
        onDragOver: ueber(key),
        onDragLeave: () => setMarke(null),
        onDrop: ablegen((pos) => ({ art: pos, tag: d.tag, eintragId: e.id })),
      }
      const inGruppe = e.gruppeId ? 'in-gruppe' : ''

      if (e.typ === 'besuch') {
        const h = hMap.get(e.haushaltId)
        const t = tMap.get(e.haushaltId)
        const k = konflikte(h, t, d.tag, min, verplant.get(e.haushaltId)?.length ?? 1)
        const istOffen = offen === e.id
        zeilen.push(
          <Fragment key={key}>
            <div
              className={`p-zeile st-${t?.status ?? 'offen'} ${inGruppe} ${k.length ? 'konflikt' : ''} ${markKlasse(key)}`}
              draggable
              onDragStart={ziehen({ art: 'eintrag', tag: d.tag, id: e.id, gruppe: false })}
              onDragEnd={ende}
              onClick={() => setOffen(istOffen ? null : e.id)}
              {...gemeinsam}
            >
              <span className="p-zeit">{uhrzeit(min)}</span>
              <span className="punkt" />
              <span className="p-name">{h ? anzeigeName(h) : '?'}</span>
              <span className="p-adr">{h ? adresse(h, ortsKuerzel) : ''}</span>
              <span className="p-icons">
                {h?.pausenstation && '☕'}
                {h?.tagesabschluss && '🍽'}
                {t?.mitgeteilt && <span title={`mitgeteilt ${mitteilungText(t.mitgeteilt)}`}>✉</span>}
                {k.length > 0 && <span className="warn" title={k.join('\n')}>⚠</span>}
              </span>
            </div>
            {istOffen && h && (
              <div className={inGruppe}>
                {k.length > 0 && <div className="p-konflikte">⚠ {k.join(' · ')}</div>}
                {detail(h, d.tag, min, e)}
              </div>
            )}
          </Fragment>,
        )
      } else {
        const istPause = e.typ === 'pause'
        zeilen.push(
          <div key={key} className={`p-zeile p-${e.typ} ${inGruppe} ${markKlasse(key)}`} {...gemeinsam}>
            <span className="p-zeit">{uhrzeit(min)}</span>
            <span className="griff" draggable onDragStart={ziehen({ art: 'eintrag', tag: d.tag, id: e.id, gruppe: false })} onDragEnd={ende}>
              ⠿
            </span>
            <span className="p-name">
              {istPause ? 'Pause' : e.slots < 0 ? 'schneller' : 'Puffer'}{' '}
              <button className="mini" onClick={() => setP(eintragAendern(plan, e.id, { slots: e.slots - 1 }))}>
                −
              </button>
              <b>
                {e.slots > 0 ? '+' : ''}
                {e.slots * SLOT_MIN} min
              </b>
              <button className="mini" onClick={() => setP(eintragAendern(plan, e.id, { slots: e.slots + 1 }))}>
                +
              </button>
            </span>
            <input
              className="p-text"
              placeholder={istPause ? 'Ort / Pausenstation' : 'Grund'}
              value={e.text ?? ''}
              list={istPause ? 'pausenstationen' : undefined}
              onChange={(ev) => setP(eintragAendern(plan, e.id, { text: ev.target.value }))}
            />
            <button className="mini" onClick={() => setP(entfernen(plan, [e.id]))}>
              ×
            </button>
          </div>,
        )
      }
    }

    const endKey = `ende-${d.tag}`
    return (
      <section key={d.tag} className="spalte">
        <header className="sp-kopf">
          <b>
            {wochentag(aktion.jahr, d.tag)} {TAG_LABEL(d.tag)}
          </b>
          {!d.aktiv && <span className="warn"> (nicht aktiv)</span>}
          <input
            type="time"
            step={600}
            value={d.start}
            title="Beginn"
            onChange={(ev) =>
              api.setAktion({
                ...aktion,
                tage: aktion.tage.map((x) => (x.tag === d.tag ? { ...x, start: ev.target.value } : x)),
                geaendert: Date.now(),
              })
            }
          />
          <span className="g-info">
            – {uhrzeit(tagEnde)} · {besuche} Besuche{pausen ? ` · Pause ${pausen * SLOT_MIN} min` : ''}
          </span>
        </header>
        <div className="sp-liste">{zeilen}</div>
        <div
          className={`sp-ende ${markKlasse(endKey)}`}
          onDragOver={ueber(endKey)}
          onDragLeave={() => setMarke(null)}
          onDrop={ablegen(() => ({ art: 'ende', tag: d.tag }))}
        >
          <button className="mini" onClick={() => setP(setzen(plan, [{ id: neueId(), typ: 'puffer', slots: 1 }], { art: 'ende', tag: d.tag }, false))}>
            + Puffer
          </button>
          <button className="mini" onClick={() => setP(setzen(plan, [{ id: neueId(), typ: 'pause', slots: 3 }], { art: 'ende', tag: d.tag }, false))}>
            + Pause
          </button>
          <span className="gedimmt">hierher ziehen = ans Ende</span>
        </div>
      </section>
    )
  }

  return (
    <div className="planung-rahmen">
      <datalist id="pausenstationen">
        {haushalte
          .filter((h) => h.pausenstation && !h.geloescht)
          .map((h) => (
            <option key={h.id} value={`${anzeigeName(h)}, ${adresse(h, ortsKuerzel)}`} />
          ))}
      </datalist>
      <div className="p-werkzeug">
        <span>
          {gesamt} Besuche eingeplant · {unverplant.length} offen
        </span>
        <span>
          Vorschlag aus{' '}
          <select value={vjahr} onChange={(e) => setVorschlagJahr(e.target.value)}>
            {jahre.map((j) => (
              <option key={j}>{j}</option>
            ))}
          </select>{' '}
          <button
            className="mini"
            disabled={!vjahr}
            onClick={() => {
              const r = vorschlagAusJahr(plan, aktion, haushalte, tMap, vjahr, (h) => orte.get(h.ort) ?? h.ort)
              setP(r.plan)
              if (Object.keys(r.beginn).length)
                api.setAktion({
                  ...aktion,
                  tage: aktion.tage.map((x) => (r.beginn[x.tag] ? { ...x, start: r.beginn[x.tag] } : x)),
                  geaendert: Date.now(),
                })
              alert(`${r.anzahl} Besuche aus ${vjahr} übernommen (nur noch nicht eingeplante, aktive Tage).`)
            }}
          >
            übernehmen
          </button>
        </span>
        <button className="mini" onClick={() => setP({ ...plan, gruppen: Object.fromEntries(Object.entries(plan.gruppen).map(([k, g]) => [k, { ...g, zu: true }])), geaendert: Date.now() })}>
          Gruppen zu
        </button>
        <button className="mini" onClick={() => setP({ ...plan, gruppen: Object.fromEntries(Object.entries(plan.gruppen).map(([k, g]) => [k, { ...g, zu: false }])), geaendert: Date.now() })}>
          Gruppen auf
        </button>
        <button
          className="mini gefahr"
          onClick={() => confirm('Gesamte Tagesplanung leeren? (Mitgeteilte Zeiten bleiben erhalten.)') && setP({ ...plan, tage: {}, gruppen: {}, geaendert: Date.now() })}
        >
          Plan leeren
        </button>
      </div>

      <div className="planung">
        <section className="spalte unverplant" onDragOver={(e) => e.preventDefault()} onDrop={insVerzeichnis}>
          <header className="sp-kopf">
            <b>Nicht eingeplant</b>
            <span className="g-info">{unverplant.length}</span>
          </header>
          <div className="sp-filter">
            <input type="search" placeholder="Suche …" value={suche} onChange={(e) => setSuche(e.target.value)} />
            <label className="haken">
              <input type="checkbox" checked={nurZugesagt} onChange={(e) => setNurZugesagt(e.target.checked)} />
              nur zugesagte
            </label>
          </div>
          <div className="sp-liste">
            {bezirksGruppen.map((g) => (
              <Fragment key={g.titel}>
                <div
                  className="p-gruppe quelle"
                  draggable
                  onDragStart={ziehen({ art: 'haushalte', ids: g.liste.map((h) => h.id), titel: g.titel })}
                  onDragEnd={ende}
                  title="ziehen = ganzen Bezirk als Gruppe einplanen"
                >
                  <span className="griff">⠿</span>
                  <span className="g-titel">{g.titel}</span>
                  <span className="g-info">{g.liste.length}</span>
                </div>
                {g.liste.map((h) => {
                  const t = tMap.get(h.id)
                  const key = `u-${h.id}`
                  return (
                    <Fragment key={key}>
                      <div
                        className={`p-zeile st-${t?.status ?? 'offen'}`}
                        draggable
                        onDragStart={ziehen({ art: 'haushalte', ids: [h.id] })}
                        onDragEnd={ende}
                        onClick={() => setOffen(offen === key ? null : key)}
                      >
                        <span className="punkt" />
                        <span className="p-name">{anzeigeName(h)}</span>
                        <span className="p-adr">{adresse(h, ortsKuerzel)}</span>
                        <span className="p-icons zeiten">{zeitenKurz(t)}</span>
                      </div>
                      {offen === key && detail(h)}
                    </Fragment>
                  )
                })}
              </Fragment>
            ))}
          </div>
        </section>
        {tage.map(tagesSpalte)}
      </div>
      <p className="hinweis">
        Ziehen: Zeile oder ⠿-Griff. Auf die obere/untere Hälfte einer Zeile ablegen = davor/danach (übernimmt deren
        Gruppe). Bezirkskopf links = ganzen Bezirk als Gruppe einplanen. Zurück nach links ziehen = aus dem Plan nehmen.
        Jeder Besuch 10 min; Puffer ± 10 min (negativ = schneller); Pause ab 30 min. Tagesbeginn im Spaltenkopf.
      </p>
    </div>
  )
}
