import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { StoreApi } from '../App'
import { abschnittKey, besuchZahl, besuchsTage, effektiverBezirk, tagAusgeschlossen, tagNum, type Abschnitt, type PlanErgebnis } from '../bezirksplan'
import {
  adresse,
  anzeigeName,
  haushaltVergleich,
  letzterBesuchTeile,
  leereTeilnahme,
  ortsNamen,
  strassenAnzeige,
  strassenIndex,
  suchText,
  TAG_LABEL,
  telefonAnzeige,
  telefonNummern,
  telLink,
  waNummer,
  whatsappLink,
  wochentag,
  zeitenKurz,
} from '../logic'
import { konflikte, uhrzeit } from '../plan'
import { fenster, mitteilungText } from '../mitteilung'
import type { Haushalt, Teilnahme } from '../types'
import MitteilungEingabe from './MitteilungEingabe'
import { KontaktEditor, StatusWahl, ZeitenEditor } from './Editoren'
import SpendeEditor from './SpendeEditor'
import { spendeKurz } from '../auswertung'
import { FamilienProtokoll } from './Protokoll'
import ZeitFeld from './ZeitFeld'
import MitteKuerzen from './MitteKuerzen'
import { useHoeheAlsVariable } from '../hoehe'
import AbschnittFeld from './AbschnittFeld'

const dauer = (min: number) => (min % 60 === 0 ? `${min / 60} h` : min > 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`)

/** Kontaktangaben kompakt: Telefon, Mobil, E-Mail; WhatsApp (💬) mit waSpalte als eigene Spalte davor */
export function Kontakt({ h, vorwahl, waSpalte = false }: { h: Haushalt; vorwahl: string; waSpalte?: boolean }) {
  const wa = h.whatsapp && (h.mobil || telefonAnzeige(h.telefon, vorwahl))
  const waSymbol = wa ? (
    <a href={whatsappLink(waNummer(h), vorwahl)} target="_blank" rel="noreferrer" title="WhatsApp möglich – Chat öffnen">
      💬
    </a>
  ) : null
  const kontakt = (
    <span className="kontakt" onClick={(e) => e.stopPropagation()}>
      {!waSpalte && waSymbol}
      {telefonNummern(h.telefon, vorwahl).map((n) => (
        <a key={n.link} href={n.link}>
          {n.anzeige}
        </a>
      ))}
      {h.mobil && (
        <a href={telLink(h.mobil, vorwahl)} title="Mobil">
          📱{telefonAnzeige(h.mobil, vorwahl)}
        </a>
      )}
      {h.email && (
        <a href={`mailto:${h.email}`} title={h.email}>
          ✉
        </a>
      )}
    </span>
  )
  if (!waSpalte) return kontakt
  return (
    <>
      <span className="bp-wa" onClick={(e) => e.stopPropagation()}>
        {waSymbol}
      </span>
      {kontakt}
    </>
  )
}

/**
 * Planungszeile: WhatsApp/E-Mail · Festnetz · Mobil · mitgeteilt · letztes Mal – je eine Spalte fester Breite
 * (in .bp-info mit display: contents, auf schmalen Bildschirmen als eine Zeile zusammengefasst)
 */
export function ZeilenInfo({ h, t, vorwahl, tag }: { h: Haushalt; t: Teilnahme; vorwahl: string; tag?: number }) {
  const fest = telefonNummern(h.telefon, vorwahl)
  const m = t.mitgeteilt
  const lb = letzterBesuchTeile(h)
  const mitText = m ? `✉ ${uhrzeit(fenster(m)[0])}–${uhrzeit(fenster(m)[1])}${tag !== undefined && m.tag !== tag ? ` (${TAG_LABEL(m.tag)})` : ''}` : ''
  return (
    <span className="bp-info" onClick={(e) => e.stopPropagation()}>
      <span className="bp-wa">
        {h.whatsapp && (h.mobil || h.telefon) && (
          <a href={whatsappLink(waNummer(h), vorwahl)} target="_blank" rel="noreferrer" title="WhatsApp möglich – Chat öffnen">
            💬
          </a>
        )}
        {h.email && (
          <a href={`mailto:${h.email}`} title={h.email}>
            @
          </a>
        )}
      </span>
      <span className="bp-fest" title={fest.map((n) => n.anzeige).join(' · ')}>
{fest.map((n, i) => (
          <a key={n.link} href={n.link} className={i > 0 ? 'weitere-nr' : undefined} title={i > 0 ? n.anzeige : undefined}>
            {i > 0 ? `+${i}` : n.anzeige}
          </a>
        ))}
      </span>
      <span className="bp-mobil" title={h.mobil ? `Mobil ${telefonAnzeige(h.mobil, vorwahl)}` : undefined}>
        {h.mobil && <a href={telLink(h.mobil, vorwahl)}>📱{telefonAnzeige(h.mobil, vorwahl)}</a>}
      </span>
      <span className={m ? 'bp-mit' : 'bp-mit leer'} title={m ? `mitgeteilt: ${mitteilungText(m)}` : 'noch keine Zeit mitgeteilt'}>
        {mitText}
      </span>
      <span className="bp-letzt" title={lb ? `zuletzt besucht ${lb[0]}: ${lb[1]}` : 'kein Besuch in den Vorjahren'}>
        {lb ? lb[1] : ''}
      </span>
    </span>
  )
}

export default function Bezirksplanung({ api }: { api: StoreApi }) {
  const { aktion, haushalte, teilnahmen, strassen, bezirksplan: bp } = api.store
  // Standard beim Öffnen: ab heute (vor der Aktion also alle Tage); nach dem letzten Aktionstag: alle Tage
  const heuteTag = useMemo(() => {
    const d = new Date()
    if (d.getFullYear() === aktion.jahr && d.getMonth() === 0) return d.getDate()
    return d.getFullYear() < aktion.jahr ? 0 : 99
  }, [aktion.jahr])
  const [tagFilter, setTagFilter] = useState<number | 'alle' | 'ab_heute'>(() =>
    heuteTag > Math.max(0, ...aktion.tage.filter((d) => d.aktiv).map((d) => d.tag)) ? 'alle' : 'ab_heute',
  )
  const [suche, setSuche] = useState('')
  const [offen, setOffenRoh] = useState<string | null>(null)

  // Verzögerte Neuberechnung: Wird im geöffneten Eintrag der eingeplante Tag ausgeschlossen oder „abgesagt“ gewählt,
  // bleibt die bisherige Planung stehen, bis „geplante Zeit neu berechnen“ gedrückt wird (Benutzerwunsch 1.1.2027).
  const [eingefroren, setEingefroren] = useState<PlanErgebnis | null>(null)
  const [vorher, setVorher] = useState<{ erg: PlanErgebnis; t?: string }>({ erg: api.ergebnis })
  // (Familien ohne gespeicherte Teilnahme gelten als „offen“ ohne Zeiten)
  const offenT = offen ? teilnahmen.find((x) => x.haushaltId === offen) ?? leereTeilnahme(offen) : undefined
  const offenStand = offenT ? JSON.stringify([offenT.status, offenT.zeiten]) : undefined
  const platz = (e: PlanErgebnis, id: string) => {
    const z = e.zuordnung.get(id)
    return z ? abschnittKey(z.bez, z.tag, z.num) : ''
  }
  if (vorher.erg !== api.ergebnis || vorher.t !== offenStand) {
    if (offen) {
      if (eingefroren && platz(eingefroren, offen) === platz(api.ergebnis, offen)) setEingefroren(null)
      else if (!eingefroren && vorher.t !== undefined && vorher.t !== offenStand && platz(vorher.erg, offen) && platz(vorher.erg, offen) !== platz(api.ergebnis, offen))
        setEingefroren(vorher.erg)
    }
    setVorher({ erg: api.ergebnis, t: offenStand })
  }
  const erg = eingefroren ?? api.ergebnis
  const neuBerechnen = () => setEingefroren(null)
  const setOffen = (id: string | null) => {
    if (eingefroren) {
      if (!window.confirm('Geplante Zeit neu berechnen?')) return
      setEingefroren(null)
    }
    setOffenRoh(id)
  }
  const [weitereOffen, setWeitereOffen] = useState<Set<string>>(new Set())
  const [zu, setZu] = useState<Set<string>>(new Set())
  const [rueckfrage, setRueckfrage] = useState<{
    hid: string
    a: Abschnitt
    tag: number
    zeit: string
    mitnehmbar: string[]
    gleicherTag: boolean
  } | null>(null)
  const [feldStand, setFeldStand] = useState(0)
  const werkzeugRef = useHoeheAlsVariable<HTMLDivElement>('--werkzeug-h')

  const hMap = useMemo(() => new Map(haushalte.map((h) => [h.id, h])), [haushalte])
  const tMap = useMemo(() => new Map(teilnahmen.map((t) => [t.haushaltId, t])), [teilnahmen])
  const orte = useMemo(() => ortsNamen(strassen), [strassen])
  const ortsKuerzel = useMemo(() => new Set(orte.keys()), [orte])
  const bezirkOrt = useMemo(() => {
    const m = new Map<number, string>()
    for (const s of strassen) if (s.bezirk !== null && !m.has(s.bezirk)) m.set(s.bezirk, s.ortName)
    return m
  }, [strassen])


  const strassenOptionen = useMemo(
    () => strassen.map((s) => `${strassenAnzeige(s.name, ortsKuerzel)} (${s.ortName})`).sort((x, y) => x.localeCompare(y, 'de')),
    [strassen, ortsKuerzel],
  )
  const aktiveTage = aktion.tage.filter((d) => d.aktiv).map((d) => d.tag)
  const teilnahme = (id: string): Teilnahme => tMap.get(id) ?? leereTeilnahme(id)
  const setT = (t: Teilnahme, teil: Partial<Teilnahme>) => api.setTeilnahme({ ...t, ...teil, geaendert: Date.now() })

  const q = suchText(suche)
  const passt = (h: Haushalt | undefined) =>
    !!h && (!q || suchText(`${h.name} ${h.vorname} ${adresse(h, ortsKuerzel)} ${h.telefon} ${h.mobil ?? ''}`).includes(q))
  const strassenMap = useMemo(() => strassenIndex(strassen), [strassen])
  // Filter nach Bezirk (zum Steuern der Aufteilung in Abschnitte)
  const [bezFilter, setBezFilter] = useState<number | 'alle'>('alle')
  const bezPasst = (bez: number | null | undefined) => bezFilter === 'alle' || bez === bezFilter
  const bezirkListe = [...erg.mitglieder.keys()].sort((x, y) => x - y)
  const abgesagt = haushalte
    .filter((h) => !h.geloescht && !h.gestrichen && tMap.get(h.id)?.status === 'abgesagt' && passt(h))
    .filter((h) => bezPasst(effektiverBezirk(h, tMap.get(h.id), strassenMap)))
    .sort(haushaltVergleich)

  // ---------------------------------------------------------------- Aktionen
  const herausnehmen = (hid: string, a: Abschnitt) => {
    const t = teilnahme(hid)
    // aus einem Teilabschnitt zurück in den Hauptabschnitt des Tages
    if (a.num > 0) return setT(t, { fest: { tag: a.tag, num: 0 } })
    const tn = tagNum(a.tag, a.num)
    const gesperrt = [...new Set([...(t.gesperrt ?? []), tn])]
    const istFestHier = t.fest && t.fest.tag === a.tag && t.fest.num === a.num
    setT(t, { gesperrt, fest: istFestHier ? undefined : t.fest })
  }
  const einordnen = (hid: string, a: Abschnitt) => {
    const t = teilnahme(hid)
    setT(t, { fest: a.num > 0 ? { tag: a.tag, num: a.num, teil: true } : { tag: a.tag, num: 0 } })
  }
  const sperreAufheben = (hid: string, a: Abschnitt) => {
    const t = teilnahme(hid)
    setT(t, { gesperrt: (t.gesperrt ?? []).filter((x) => x !== tagNum(a.tag, a.num)) })
  }
  // ↑/↓: der verschobene Besuch bleibt am Bildschirm stehen, die Liste bewegt sich darum herum
  const halten = useRef<{ knopf: string; top: number } | null>(null)
  useLayoutEffect(() => {
    const h = halten.current
    if (!h) return
    halten.current = null
    const el = document.querySelector<HTMLElement>(`[data-sortknopf="${h.knopf}"]`)
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - h.top)
  })
  // Sortierleiste: ↑/↓ lassen den Abschnitt am Bildschirm stehen; die Liste bewegt sich
  // (Scrollen der Leiste, wo das nicht reicht: Leerraum oben bzw. unten)
  const slRef = useRef<HTMLElement>(null)
  const slHalten = useRef<{ knopf: string; top: number; runden: number } | null>(null)
  const [slLuft, setSlLuft] = useState({ oben: 0, unten: 0 })
  useLayoutEffect(() => {
    const h = slHalten.current
    const box = slRef.current
    if (!h || !box) return
    const el = box.querySelector<HTMLElement>(`[data-slknopf="${h.knopf}"]`)
    const d = el ? el.getBoundingClientRect().top - h.top : 0
    if (!el || Math.abs(d) < 0.5 || h.runden > 4) {
      slHalten.current = null
      return
    }
    h.runden++
    if (d < 0) {
      // nach oben gerückt: Liste nach unten – erst zurückscrollen, Rest als Leerraum oben
      const s0 = box.scrollTop
      box.scrollTop = Math.max(0, s0 + d)
      const rest = -d - (s0 - box.scrollTop)
      if (rest > 0.5) setSlLuft((l) => ({ ...l, oben: l.oben + rest }))
      else slHalten.current = null
    } else {
      // nach unten gerückt: Liste nach oben – erst Leerraum oben abbauen, dann scrollen, sonst Leerraum unten
      const weg = Math.min(slLuft.oben, d)
      const rest = d - weg
      const s0 = box.scrollTop
      if (rest > 0) box.scrollTop = s0 + rest
      const fehlt = rest - (box.scrollTop - s0)
      if (weg > 0 || fehlt > 0.5) setSlLuft((l) => ({ oben: l.oben - weg, unten: l.unten + Math.max(0, fehlt) }))
      else slHalten.current = null
    }
  }, [bp, slLuft])
  const slPfeil = (tag: number, key: string, ziel: number, el: HTMLElement) => {
    if (el.dataset.slknopf) slHalten.current = { knopf: el.dataset.slknopf, top: el.getBoundingClientRect().top, runden: 0 }
    folgeVerschieben(tag, key, ziel)
  }
  const verschieben = (a: Abschnitt, i: number, r: -1 | 1, el?: HTMLElement) => {
    const ids = a.besuche.map((b) => b.haushaltId)
    const j = i + r
    if (j < 0 || j >= ids.length) return
    if (el?.dataset.sortknopf) halten.current = { knopf: el.dataset.sortknopf, top: el.getBoundingClientRect().top }
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    api.setBezirksPlan({ ...bp, reihenfolge: { ...bp.reihenfolge, [a.key]: ids } })
  }
  const ankerSetzen = (hid: string, a: Abschnitt, r: { tag?: number; zeit: string } | null) => {
    const t = teilnahme(hid)
    if (!r) return setT(t, { anker: undefined })
    if (r.tag && r.tag !== a.tag) {
      // dreistelliges Kürzel mit anderem Tag: Besuch in den Abschnitt BEZ.<Tag>.0 (bestehend oder neu).
      // Hat der bisherige Abschnitt sonst keine Ankerzeit, ziehen alle seine Besuche mit um
      // (außer denen, die den neuen Tag durch Wunsch-/Ausschlusszeiten ausschließen).
      const neuerTag = r.tag
      const andere = a.besuche.filter((b) => b.haushaltId !== hid)
      const andereAnker = andere.some((b) => b.anker)
      const mitnehmbar = andere.filter((b) => !tagAusgeschlossen(teilnahme(b.haushaltId), neuerTag)).map((b) => b.haushaltId)
      // Mitnahme des ganzen Abschnitts nur nach Rückfrage
      if (!andereAnker && mitnehmbar.length)
        return setRueckfrage({ hid, a, tag: neuerTag, zeit: r.zeit, mitnehmbar, gleicherTag: false })
      setT(t, { anker: r.zeit, fest: { tag: neuerTag, num: 0 } })
      return
    }
    // selber Tag, sonst keine Ankerzeit im Abschnitt: ganzer Abschnitt nach dieser Ankerzeit
    // oder nur dieser Besuch in einen neuen Teilabschnitt BEZ.TAG.n
    const andere = a.besuche.filter((b) => b.haushaltId !== hid)
    if (!t.anker && andere.length && !andere.some((b) => b.anker))
      return setRueckfrage({ hid, a, tag: a.tag, zeit: r.zeit, mitnehmbar: andere.map((b) => b.haushaltId), gleicherTag: true })
    // die Ankerzeit hält ihren Tag fest: Besuch fest in diesen Abschnitt
    setT(t, { anker: r.zeit, fest: festIn(a) })
  }
  const festIn = (a: Abschnitt): { tag: number; num: number; teil?: boolean } =>
    a.num > 0 ? { tag: a.tag, num: a.num, teil: true } : { tag: a.tag, num: 0 }
  /** bestehende Abschnitte eines Bezirks als „TAG.NUM“, nach Tag und Nummer */
  const abschnitteVon = (bez: number) =>
    erg.tage.flatMap((d) => d.abschnitte.filter((x) => x.bez === bez).map((x) => [x.tag, x.num])).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(([t, n]) => tagNum(t, n))
  // Sortierleiste: Reihenfolge der Abschnitte eines Tages
  const [gezogen, setGezogen] = useState<{ tag: number; key: string } | null>(null)
  const folgeSetzen = (tag: number, keys: string[] | null) => {
    const neu = { ...(bp.abschnittFolge ?? {}) }
    if (keys) neu[tag] = keys
    else delete neu[tag]
    api.setBezirksPlan({ ...bp, abschnittFolge: neu })
  }
  const folgeVerschieben = (tag: number, key: string, ziel: number) => {
    const keys = (erg.tage.find((d) => d.tag === tag)?.abschnitte ?? []).map((a) => a.key)
    const i = keys.indexOf(key)
    if (i < 0 || ziel < 0 || ziel >= keys.length || ziel === i) return
    keys.splice(i, 1)
    keys.splice(ziel, 0, key)
    folgeSetzen(tag, keys)
  }
  const zuAbschnitt = (key: string) => {
    setZu((z) => {
      const n = new Set(z)
      n.delete(key)
      return n
    })
    setTimeout(() => document.getElementById(`abschnitt-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  /** ganzen Abschnitt verlegen (Kopf-Auswahl): alle Besuche fest in TAG.NUM, Reihenfolge und Platz bleiben */
  const abschnittVerlegen = (a: Abschnitt, r: { tag: number; num: number }) => {
    const ziel = abschnittKey(a.bez, r.tag, r.num)
    if (ziel === a.key) return
    const ids = a.besuche.map((b) => b.haushaltId)
    const bleiben = r.tag === a.tag ? [] : ids.filter((id) => tagAusgeschlossen(teilnahme(id), r.tag))
    const gehen = ids.filter((id) => !bleiben.includes(id))
    const fest = r.num > 0 ? { tag: r.tag, num: r.num, teil: true } : { tag: r.tag, num: 0 }
    for (const id of gehen) setT(teilnahme(id), { fest })
    const besteht = erg.tage.some((d) => d.abschnitte.some((x) => x.key === ziel))
    const reihenfolge = { ...bp.reihenfolge, [ziel]: [...new Set([...(besteht ? (bp.reihenfolge[ziel] ?? []).filter((id) => !gehen.includes(id)) : []), ...gehen])] }
    const abschnittFolge = { ...(bp.abschnittFolge ?? {}) }
    // neuer Abschnitt am selben Tag übernimmt den Platz in der Sortierleiste
    if (!besteht && r.tag === a.tag && !bleiben.length && abschnittFolge[a.tag])
      abschnittFolge[a.tag] = abschnittFolge[a.tag].map((k) => (k === a.key ? ziel : k))
    api.setBezirksPlan({ ...bp, reihenfolge, abschnittFolge })
    if (bleiben.length)
      window.alert(
        `${bleiben.length} Besuch(e) bleiben in ${a.key}, weil dort der ${TAG_LABEL(r.tag)} ausgeschlossen ist:\n` +
          bleiben.map((id) => anzeigeName(hMap.get(id)!)).join('\n'),
      )
  }
  const naechsteNum = (bez: number, tag: number) =>
    Math.max(0, ...(erg.tage.find((d) => d.tag === tag)?.abschnitte ?? []).filter((x) => x.bez === bez).map((x) => x.num)) + 1
  const verlegen = (ganz: boolean) => {
    if (!rueckfrage) return
    const { hid, a, tag, zeit, mitnehmbar, gleicherTag } = rueckfrage
    setRueckfrage(null)
    if (gleicherTag) {
      if (ganz) setT(teilnahme(hid), { anker: zeit, fest: festIn(a) })
      else setT(teilnahme(hid), { anker: zeit, fest: { tag, num: naechsteNum(a.bez, tag), teil: true } })
      return
    }
    setT(teilnahme(hid), { anker: zeit, fest: { tag, num: 0 } })
    if (ganz) for (const id of mitnehmbar) setT(teilnahme(id), { fest: { tag, num: 0 } })
    setRueckfrage(null)
  }
  const abbrechen = () => {
    setRueckfrage(null)
    setFeldStand((n) => n + 1) // Ankerfeld zeigt wieder den gespeicherten Wert
  }
  const tageUmschalten = (bez: number, tag: number) => {
    const aktuell = besuchsTage(bp, aktion, bez)
    const neu = aktuell.includes(tag) ? aktuell.filter((x) => x !== tag) : [...aktuell, tag].sort()
    const alle = neu.length === aktiveTage.length
    const bezirke = { ...bp.bezirke, [bez]: { ...bp.bezirke[bez], visitDays: alle ? undefined : neu } }
    api.setBezirksPlan({ ...bp, bezirke })
  }
  const umschalten = (set: Set<string>, setSet: (s: Set<string>) => void, key: string) => {
    const n = new Set(set)
    if (n.has(key)) n.delete(key)
    else n.add(key)
    setSet(n)
  }

  // ---------------------------------------------------------------- Darstellung
  const markierung = (min: number | undefined) =>
    min === undefined || min === 0 ? null : (
      <div className={min > 0 ? 'bp-mark luecke' : 'bp-mark ueberlappung'}>
        {min > 0 ? `↕ Lücke ${dauer(min)}` : `⚠ Überlappung ${dauer(-min)}`}
      </div>
    )

  const besuchZeile = (a: Abschnitt, i: number) => {
    const b = a.besuche[i]
    const h = hMap.get(b.haushaltId)
    if (!h || !passt(h)) return null
    const t = teilnahme(h.id)
    const k = konflikte(h, t, a.tag, b.min, 1)
    const istOffen = offen === h.id
    const fest = t.fest && t.fest.tag === a.tag && t.fest.num === a.num
    const mehrfach = (b.anzahl ?? 1) > 1
    return (
      <Fragment key={h.id}>
        {markierung(b.abweichung)}
        <div
          className={`bp-zeile st-${t.status} ${k.length ? 'konflikt' : ''} ${istOffen ? 'offen' : ''}`}
          onClick={() => setOffen(istOffen ? null : h.id)}
        >
          <span className={b.anker ? 'bp-zeit anker' : 'bp-zeit'} title={b.anker ? 'Ankerzeit' : 'errechnet'}>
            {uhrzeit(b.min)}
          </span>
          <span className="punkt" />
          <span className="bp-name" title={mehrfach ? `${anzeigeName(h)} – ${b.anzahl} Besuche unter dieser Adresse` : anzeigeName(h)}>
            {mehrfach && <span className="mehrfach">{b.anzahl}×</span>}
            {anzeigeName(h)}
          </span>
          <span className="bp-adr"><MitteKuerzen text={adresse(h, ortsKuerzel)} /></span>
          <ZeilenInfo h={h} t={t} vorwahl={aktion.vorwahl} tag={a.tag} />
          <ZeitFeld
            key={`anker-${feldStand}`}
            wert={t.anker ?? ''}
            platzhalter="Anker"
            klasse="anker-feld"
            onSpeichern={(r) => ankerSetzen(h.id, a, r)}
          />
          <AbschnittFeld
            wert={tagNum(a.tag, a.num)}
            optionen={abschnitteVon(a.bez)}
            vorschlag={tagNum(a.tag, naechsteNum(a.bez, a.tag))}
            bezirk={a.bez}
            onSpeichern={(r) => setT(t, { fest: r.num > 0 ? { tag: r.tag, num: r.num, teil: true } : { tag: r.tag, num: 0 } })}
          />
          <span className="bp-waz" title="Wunsch- und Ausschlusszeiten">
            {zeitenKurz(t)}
            {(t.puffer ?? 0) !== 0 && <span className="gedimmt"> {t.puffer! > 0 ? '+' : ''}{t.puffer! * 10}′</span>}
          </span>
          <span className="bp-knoepfe" onClick={(e) => e.stopPropagation()}>
            {/* ⚠ behält seinen Platz; 📌 ist ein Ein/Aus-Knopf (farbig = fest, grau = frei) */}
            <span className={k.length ? 'warn' : 'warn unsichtbar'} title={k.join('\n')}>
              ⚠
            </span>
            <button
              className={fest ? 'mini pin an' : 'mini pin aus'}
              aria-pressed={!!fest}
              title={
                fest
                  ? `fest in ${abschnittKey(a.bez, a.tag, a.num)} eingeordnet – Klick löst die Festlegung`
                  : `in ${abschnittKey(a.bez, a.tag, a.num)} festlegen – wird dann nicht mehr nach den Regeln verlegt`
              }
              onClick={() => setT(t, { fest: fest ? undefined : a.num > 0 ? { tag: a.tag, num: a.num, teil: true } : { tag: a.tag, num: 0 } })}
            >
              📌
            </button>
            <button className="mini" title="nach oben" data-sortknopf={`${h.id}-hoch`} onClick={(e) => verschieben(a, i, -1, e.currentTarget)}>
              ↑
            </button>
            <button className="mini" title="nach unten" data-sortknopf={`${h.id}-runter`} onClick={(e) => verschieben(a, i, 1, e.currentTarget)}>
              ↓
            </button>
            <button className="mini gefahr" title="hier herausnehmen (für diesen Abschnitt sperren)" onClick={() => herausnehmen(h.id, a)}>
              ⊖
            </button>
          </span>
        </div>
        {istOffen && (
          <div className="bp-detail" onClick={(e) => e.stopPropagation()}>
            {k.length > 0 && <div className="p-konflikte">⚠ {k.join(' · ')}</div>}
            {eingefroren && (
              <div className="p-reihe neu-berechnen">
                <span>
                  {t.status === 'abgesagt'
                    ? 'Abgesagt – der Besuch steht noch an der bisherigen Stelle.'
                    : 'Der eingeplante Tag ist jetzt ausgeschlossen – der Besuch steht noch an der bisherigen Stelle.'}
                </span>
                <button className="st-zugesagt" onClick={neuBerechnen}>
                  geplante Zeit neu berechnen
                </button>
              </div>
            )}
            <div className="p-reihe">
              <StatusWahl api={api} t={t} />
            </div>
            <div className="p-reihe">
              Puffer nach diesem Besuch:
              <button className="mini" onClick={() => setT(t, { puffer: (t.puffer ?? 0) - 1 })}>
                −
              </button>
              <b>{(t.puffer ?? 0) * 10} min</b>
              <button className="mini" onClick={() => setT(t, { puffer: (t.puffer ?? 0) + 1 })}>
                +
              </button>
              {(t.gesperrt?.length ?? 0) > 0 && (
                <span className="gedimmt">
                  gesperrt für {t.gesperrt!.join(', ')}{' '}
                  <button className="mini" onClick={() => setT(t, { gesperrt: [] })}>
                    Sperren aufheben
                  </button>
                </span>
              )}
            </div>
            {h.vorjahrHinweis && <div className="p-reihe gedimmt">letztes Mal: „{h.vorjahrHinweis}“</div>}
            {t.notiz && <div className="p-reihe">Notiz: {t.notiz}</div>}
            {h.bemerkung && <div className="p-reihe">Bem.: {h.bemerkung}</div>}
            <MitteilungEingabe api={api} h={h} geplant={{ tag: a.tag, min: b.min }} />
            <details className="p-reihe-details">
              <summary>Kommunikationsprotokoll ({api.store.protokoll.filter((x) => x.haushaltId === h.id && !x.geloescht).length})</summary>
              <FamilienProtokoll api={api} haushaltId={h.id} />
            </details>
            <details className="p-reihe-details">
              <summary>Wunsch- und Ausschlusszeiten{zeitenKurz(t) ? ` (${zeitenKurz(t)})` : ''}</summary>
              <ZeitenEditor api={api} h={h} t={t} />
            </details>
            <details className="p-reihe-details">
              <summary>Kontaktdaten</summary>
              <KontaktEditor api={api} h={h} t={t} ortsKuerzel={ortsKuerzel} strassenListeId="strassen-liste-plan" />
            </details>
            <details className="p-reihe-details">
              <summary>
                Spende{t.spende ? ` (${spendeKurz(t.spende)})` : ''}
              </summary>
              <SpendeEditor api={api} t={t} />
            </details>
          </div>
        )}
      </Fragment>
    )
  }

  const weitere = (a: Abschnitt) => {
    const hier = new Set(a.besuche.map((b) => b.haushaltId))
    const andere = (erg.mitglieder.get(a.bez) ?? []).filter((id) => !hier.has(id) && passt(hMap.get(id)))
    if (!andere.length) return null
    const istOffen = weitereOffen.has(a.key)
    return (
      <div className="bp-weitere">
        <button className="mini klapp-text" onClick={() => umschalten(weitereOffen, setWeitereOffen, a.key)}>
          {istOffen ? '▾' : '▸'} weitere Mitglieder von Bezirk {a.bez} ({andere.length})
        </button>
        {istOffen &&
          andere.map((id) => {
            const h = hMap.get(id)!
            const t = teilnahme(id)
            const z = erg.zuordnung.get(id)
            const gesperrtHier = (t.gesperrt ?? []).includes(tagNum(a.tag, a.num))
            return (
              <div key={id} className={`bp-zeile anders st-${t.status}`}>
                <span className="bp-zeit gedimmt" title="geplant in einem anderen Abschnitt">
                  {z ? uhrzeit(z.min) : '–'}
                </span>
                <span className="punkt" />
                <span className="bp-name" title={anzeigeName(h)}>{anzeigeName(h)}</span>
                <span className="bp-adr"><MitteKuerzen text={adresse(h, ortsKuerzel)} /></span>
                <ZeilenInfo h={h} t={t} vorwahl={aktion.vorwahl} />
                <span className="gedimmt bp-ueber2">{z ? `→ ${abschnittKey(z.bez, z.tag, z.num)}` : 'nicht einplanbar'}</span>
                <span className="bp-waz">
                  {zeitenKurz(t)}
                  {gesperrtHier && <span className="warn"> gesperrt</span>}
                </span>
                <span className="bp-knoepfe">
                  {gesperrtHier && (
                    <button className="mini" title="Sperre für diesen Abschnitt aufheben" onClick={() => sperreAufheben(id, a)}>
                      ⊘
                    </button>
                  )}
                  <button className="mini aktion" title="hier einordnen (fest diesem Abschnitt zuordnen)" onClick={() => einordnen(id, a)}>
                    ⊕
                  </button>
                </span>
              </div>
            )
          })}
      </div>
    )
  }

  const abschnittKopf = (a: Abschnitt) => {
    const tage = besuchsTage(bp, aktion, a.bez)
    const istZu = zu.has(a.key)
    return (
      <div className={`bp-kopf ${a.terminiert ? 'terminiert' : ''}`}>
        <button className="mini klapp" onClick={() => umschalten(zu, setZu, a.key)}>
          {istZu ? '▸' : '▾'}
        </button>
        <span className="bp-key">{a.key}</span>
        <AbschnittFeld
          wert={tagNum(a.tag, a.num)}
          optionen={abschnitteVon(a.bez)}
          vorschlag={tagNum(a.tag, naechsteNum(a.bez, a.tag))}
          bezirk={a.bez}
          titel="ganzen Abschnitt verlegen: in einen bestehenden Abschnitt des Bezirks oder „neu …“"
          onSpeichern={(r) => abschnittVerlegen(a, r)}
        />
        <span className="bp-titel">
          {bezirkOrt.get(a.bez) ?? '?'} · Bezirk {a.bez}
        </span>
        <span className="g-info" title={a.terminiert ? 'Zeitrahmen aus Ankerzeiten' : 'ohne Ankerzeit: nur Dauer, angehängt'}>
          {uhrzeit(a.start)}–{uhrzeit(a.ende)} · {besuchZahl(a)} Besuche · {dauer(a.ende - a.start)}
          {!a.terminiert && ' (angehängt)'}
        </span>
        <span className="vd" title="Besuchstage des Bezirks (visitDays)">
          {aktiveTage.map((tag) => (
            <button
              key={tag}
              className={tage.includes(tag) ? 'slot aktiv' : 'slot'}
              title={`${TAG_LABEL(tag)} ${tage.includes(tag) ? 'wird besucht – klicken zum Ausschließen' : 'ausgeschlossen – klicken zum Zulassen'}`}
              onClick={() => tageUmschalten(a.bez, tag)}
            >
              {tag}
            </button>
          ))}
        </span>
      </div>
    )
  }

  const tageSichtbar = erg.tage.filter((t) => tagFilter === 'alle' || (tagFilter === 'ab_heute' ? t.tag >= heuteTag : t.tag === tagFilter))
  const gesamt = erg.tage.reduce((n, t) => n + t.abschnitte.reduce((m, a) => m + besuchZahl(a), 0), 0)

  return (
    <div className="bezirksplanung">
      {rueckfrage && (
        <div className="dialog-hintergrund" onClick={abbrechen}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <p>
              <b>{anzeigeName(hMap.get(rueckfrage.hid)!)}</b>: Ankerzeit {TAG_LABEL(rueckfrage.tag)} {rueckfrage.zeit}
              {rueckfrage.gleicherTag ? ` im Abschnitt ${rueckfrage.a.key}.` : ` – das ist ein anderer Tag als ${rueckfrage.a.key}.`}
            </p>
            <p>
              Im Abschnitt {rueckfrage.a.key} gibt es sonst keine Ankerzeit.{' '}
              {rueckfrage.gleicherTag
                ? `Soll sich der ganze Abschnitt nach dieser Ankerzeit richten, oder kommt nur dieser Besuch in einen neuen Teilabschnitt ${rueckfrage.a.bez}.${rueckfrage.tag}.${naechsteNum(rueckfrage.a.bez, rueckfrage.tag)}?`
                : `Soll der ganze Abschnitt auf den ${TAG_LABEL(rueckfrage.tag)} verlegt werden?`}
            </p>
            <div className="knoepfe">
              <button onClick={() => verlegen(true)} autoFocus>
                {rueckfrage.gleicherTag ? 'Ganzer Abschnitt' : 'Ganzen Abschnitt verlegen'} ({rueckfrage.mitnehmbar.length + 1} Besuche)
              </button>
              <button className="klein" onClick={() => verlegen(false)}>
                {rueckfrage.gleicherTag
                  ? `Nur dieser Besuch → ${rueckfrage.a.bez}.${rueckfrage.tag}.${naechsteNum(rueckfrage.a.bez, rueckfrage.tag)}`
                  : 'Nur diesen Besuch'}
              </button>
              <button className="klein" onClick={abbrechen}>
                Abbrechen
              </button>
            </div>
            {rueckfrage.mitnehmbar.length < rueckfrage.a.besuche.length - 1 && (
              <p className="hinweis">
                {rueckfrage.a.besuche.length - 1 - rueckfrage.mitnehmbar.length} Besuch(e) bleiben in jedem Fall, weil der{' '}
                {TAG_LABEL(rueckfrage.tag)} dort ausgeschlossen ist.
              </p>
            )}
          </div>
        </div>
      )}
      <datalist id="strassen-liste-plan">
        {strassenOptionen.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <div className="p-werkzeug klebt" ref={werkzeugRef}>
        <div className="segment">
          <button className={tagFilter === 'ab_heute' ? 'seg aktiv st-zugesagt' : 'seg'} onClick={() => setTagFilter('ab_heute')}>
            ab heute
          </button>
          {erg.tage.map((t) => (
            <button key={t.tag} className={tagFilter === t.tag ? 'seg aktiv st-zugesagt' : 'seg'} onClick={() => setTagFilter(t.tag)}>
              {TAG_LABEL(t.tag)} ({t.abschnitte.reduce((n, a) => n + besuchZahl(a), 0)})
            </button>
          ))}
          <button className={tagFilter === 'alle' ? 'seg aktiv st-zugesagt' : 'seg'} onClick={() => setTagFilter('alle')}>
            alle Tage
          </button>
        </div>
        <input type="search" placeholder="Suche …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <select
          className={bezFilter === 'alle' ? '' : 'filter-aktiv'}
          value={String(bezFilter)}
          title="nur die Abschnitte eines Bezirks zeigen"
          onChange={(e) => setBezFilter(e.target.value === 'alle' ? 'alle' : Number(e.target.value))}
        >
          <option value="alle">alle Bezirke</option>
          {bezirkListe.map((b) => (
            <option key={b} value={b}>
              Bezirk {b} · {bezirkOrt.get(b) ?? '?'} ({erg.mitglieder.get(b)?.length ?? 0})
            </option>
          ))}
        </select>
        {bezFilter !== 'alle' && (
          <span className="gedimmt bez-info" title="Abschnitte dieses Bezirks (Besuche)">
            {erg.tage.flatMap((d) => d.abschnitte.filter((a) => a.bez === bezFilter)).map((a) => `${a.key} (${besuchZahl(a)})`).join(' · ') || 'keine Abschnitte'}
          </span>
        )}
        <span className="gedimmt">
          {gesamt} eingeplant · {erg.nichtEinplanbar.length} nicht einplanbar
        </span>
        <button className="mini" onClick={() => setZu(new Set(erg.tage.flatMap((t) => t.abschnitte.map((a) => a.key))))}>
          alle zu
        </button>
        <button className="mini" onClick={() => setZu(new Set())}>
          alle auf
        </button>
      </div>

      <div className="bp-layout">
      <aside
        className="bp-sortierleiste"
        ref={slRef}
        style={{ paddingTop: `calc(0.3rem + ${slLuft.oben}px)`, paddingBottom: `calc(0.3rem + ${slLuft.unten}px)` }}
        onMouseLeave={() => (slLuft.oben || slLuft.unten) && setSlLuft({ oben: 0, unten: 0 })}
      >
        {tageSichtbar.map((t) => (
          <div key={t.tag} className="sl-tag">
            <div className="sl-kopf">
              <b>{TAG_LABEL(t.tag)}</b>
              {bp.abschnittFolge?.[t.tag] && (
                <button className="mini" title="Standardreihenfolge (Teilabschnitte, dann .0 nach Bezirk)" onClick={() => folgeSetzen(t.tag, null)}>
                  Standard
                </button>
              )}
            </div>
            {t.abschnitte.map((a, i) => (
              <div
                key={a.key}
                className={`sl-eintrag ${a.terminiert ? 'terminiert' : ''} ${gezogen?.key === a.key ? 'gezogen' : ''} ${bezFilter === 'alle' ? '' : a.bez === bezFilter ? 'treffer' : 'ausgeblendet'}`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  setGezogen({ tag: t.tag, key: a.key })
                }}
                onDragEnd={() => setGezogen(null)}
                onDragOver={(e) => gezogen?.tag === t.tag && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  if (gezogen?.tag === t.tag) folgeVerschieben(t.tag, gezogen.key, i)
                  setGezogen(null)
                }}
              >
                <span className="sl-key" title="zum Abschnitt springen" onClick={() => zuAbschnitt(a.key)}>
                  {a.key}
                </span>
                <span className="sl-zeit">{uhrzeit(a.start)}</span>
                <span className="sl-pfeile">
                  <button
                    className="mini"
                    title="früher"
                    disabled={i === 0}
                    data-slknopf={`${a.key}-hoch`}
                    onClick={(e) => slPfeil(t.tag, a.key, i - 1, e.currentTarget)}
                  >
                    ↑
                  </button>
                  <button
                    className="mini"
                    title="später"
                    disabled={i === t.abschnitte.length - 1}
                    data-slknopf={`${a.key}-runter`}
                    onClick={(e) => slPfeil(t.tag, a.key, i + 1, e.currentTarget)}
                  >
                    ↓
                  </button>
                </span>
              </div>
            ))}
          </div>
        ))}
      </aside>
      <div className="bp-haupt">
      {tageSichtbar.map((t) => {
        const d = aktion.tage.find((x) => x.tag === t.tag)
        const gefiltert = t.abschnitte.filter((a) => bezPasst(a.bez))
        if (bezFilter !== 'alle' && !gefiltert.length) return null
        const anzahl = t.abschnitte.reduce((n, a) => n + besuchZahl(a), 0)
        const ende = t.abschnitte.length ? t.abschnitte[t.abschnitte.length - 1].ende : 0
        return (
          <section key={t.tag} className="bp-tag">
            <header className="bp-tagkopf">
              <b>
                {wochentag(aktion.jahr, t.tag)} {TAG_LABEL(t.tag)}
              </b>
              {d && !d.aktiv && <span className="warn">(nicht aktiv)</span>}
              <span>
                Beginn{' '}
                <ZeitFeld
                  wert={d?.start ?? ''}
                  onSpeichern={(r) =>
                    r &&
                    api.setAktion({
                      ...aktion,
                      tage: aktion.tage.map((x) => (x.tag === t.tag ? { ...x, start: r.zeit } : x)),
                      geaendert: Date.now(),
                    })
                  }
                />
              </span>
              <span className="g-info">
                bis {uhrzeit(ende)} · {anzahl} Besuche · {t.abschnitte.length} Abschnitte
              </span>
            </header>
            {gefiltert.map((a) => (
              <div key={a.key} id={`abschnitt-${a.key}`} className="bp-abschnitt">
                {markierung(a.uebergang)}
                {abschnittKopf(a)}
                {!zu.has(a.key) && (
                  <>
                    {a.besuche.map((_, i) => besuchZeile(a, i))}
                    {weitere(a)}
                  </>
                )}
              </div>
            ))}
          </section>
        )
      })}

      </div>
      </div>
      {erg.nichtEinplanbar.length > 0 && (
        <section className="bp-tag">
          <header className="bp-tagkopf">
            <b>Nicht einplanbar</b>
            <span className="g-info">kein Bezirk oder kein erlaubter Tag (Wunsch-/Ausschlusszeiten, Besuchstage des Bezirks)</span>
          </header>
          {erg.nichtEinplanbar
            .filter((id) => bezPasst(erg.bezirkVon.get(id)))
            .map((id) => hMap.get(id)!)
            .filter(passt)
            .map((h) => {
              const t = teilnahme(h.id)
              return (
                <div key={h.id} className={`bp-zeile anders st-${t.status}`}>
                  <span className="bp-zeit">–</span>
                  <span className="punkt" />
                  <span className="bp-name" title={anzeigeName(h)}>{anzeigeName(h)}</span>
                  <span className="bp-adr"><MitteKuerzen text={adresse(h, ortsKuerzel)} /></span>
                  <ZeilenInfo h={h} t={t} vorwahl={aktion.vorwahl} />
                  <span className="gedimmt bp-ueber2">Bezirk {erg.bezirkVon.get(h.id) ?? '–'}</span>
                  <span className="bp-waz">{zeitenKurz(t)}</span>
                  <span />
                </div>
              )
            })}
        </section>
      )}
      {abgesagt.length > 0 && (
        <details className="bp-tag bp-abgesagt">
          <summary className="bp-tagkopf">
            <b>Abgesagt ({abgesagt.length})</b>
            <span className="g-info">werden nicht eingeplant · ↺ nimmt die Absage zurück</span>
          </summary>
          {abgesagt.map((h) => {
            const t = teilnahme(h.id)
            return (
              <div key={h.id} className={`bp-zeile anders st-${t.status}`}>
                <span className="bp-zeit">–</span>
                <span className="punkt" />
                <span className="bp-name" title={anzeigeName(h)}>{anzeigeName(h)}</span>
                <span className="bp-adr"><MitteKuerzen text={adresse(h, ortsKuerzel)} /></span>
                <ZeilenInfo h={h} t={t} vorwahl={aktion.vorwahl} />
                <span className="gedimmt bp-ueber2">Bezirk {effektiverBezirk(h, t, strassenMap) ?? '–'}</span>
                <span className="bp-waz">{zeitenKurz(t)}</span>
                <span className="bp-knoepfe">
                  <button className="mini aktion" title="Absage zurücknehmen (Status wieder „offen“)" onClick={() => setT(t, { status: 'offen' })}>
                    ↺
                  </button>
                </span>
              </div>
            )
          })}
        </details>
      )}
      <p className="hinweis">
        Ankerzeit als Kürzel: 42 = 14:20 · 96 = 20:00 · 352 = 3.1. 15:20 (dreistellig = in den Abschnitt dieses Tages; jede Ankerzeit hält ihren Tag fest; ohne weitere Ankerzeit wird gefragt: ganzer Abschnitt oder nur dieser Besuch – am selben Tag dann in einen Teilabschnitt .1, .2 …; ⊖ führt von dort in den Hauptabschnitt zurück).
        Auswahl neben der Ankerzeit = Abschnitt TAG.NUM (bestehende Abschnitte des Bezirks oder „neu …“) · Sortierleiste links: Reihenfolge der Abschnitte je Tag (↑/↓ oder ziehen; Abschnitte ohne Ankerzeit schließen an den vorigen an) · ⊖ hier herausnehmen · ⊕ hier einordnen · 📌 Ein/Aus: farbig = fest in diesem Abschnitt, grau = frei nach den Regeln · Kopfknöpfe 1 2 3 … = Besuchstage des Bezirks.
      </p>
    </div>
  )
}
