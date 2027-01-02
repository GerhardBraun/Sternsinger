import type { StoreApi } from '../App'
import { anzahlBesuche, erfassteBesuche } from '../bezirksplan'
import { codeText, historienJahre, STATUS_REIHE, strassenAnzeige, TAG_LABEL } from '../logic'
import { STATUS_LABEL, type Haushalt, type Teilnahme, type Zeitangabe } from '../types'
import { Feld, Haken } from './Feld'
import ZeitFeld from './ZeitFeld'

/** Status der Familie für dieses Jahr (noch nicht angefragt … abgesagt) */
export function StatusWahl({ api, t }: { api: StoreApi; t: Teilnahme }) {
  return (
    <div className="segment" onClick={(e) => e.stopPropagation()}>
      {STATUS_REIHE.map((s) => (
        <button
          key={s}
          className={t.status === s ? `seg aktiv st-${s}` : 'seg'}
          onClick={() => api.setTeilnahme({ ...t, status: s, geaendert: Date.now() })}
        >
          {STATUS_LABEL[s]}
        </button>
      ))}
    </div>
  )
}

/** Besuche der vergangenen Jahre (Codes aus der Excel-Historie) */
export function Historie({ h }: { h: Haushalt }) {
  const jahre = historienJahre(h)
  if (!jahre.length) return null
  return (
    <div className="historie">
      {jahre.map((j) => (
        <span key={j} className="hist">
          <b>{j}</b> {codeText(h.historie[j])}
        </span>
      ))}
    </div>
  )
}

/** Wunsch- und Ausschlusszeiten je Aktionstag (egal → nicht → Wunsch, optional von–bis), dazu die Besuche der Vorjahre */
export function ZeitenEditor({ api, h, t }: { api: StoreApi; h: Haushalt; t: Teilnahme }) {
  const { aktion } = api.store
  const setT = (teil: Partial<Teilnahme>) => api.setTeilnahme({ ...t, ...teil, geaendert: Date.now() })
  const zeitFuer = (tag: number) => t.zeiten.find((z) => z.tag === tag)
  const zeitSetzen = (tag: number, z: Zeitangabe | null) => {
    const rest = t.zeiten.filter((x) => x.tag !== tag)
    setT({ zeiten: z ? [...rest, z].sort((a, b) => a.tag - b.tag) : rest })
  }
  const tagWeiter = (tag: number) => {
    const z = zeitFuer(tag)
    if (!z) zeitSetzen(tag, { tag, art: 'nein' })
    else if (z.art === 'nein') zeitSetzen(tag, { ...z, art: 'wunsch' })
    else zeitSetzen(tag, null)
  }
  return (
    <div className="editor" onClick={(e) => e.stopPropagation()}>
      <div className="tage">
        {aktion.tage
          .filter((d) => d.aktiv)
          .map((d) => {
            const z = zeitFuer(d.tag)
            return (
              <div key={d.tag} className={`tag-wahl ${z ? `art-${z.art}` : ''}`}>
                <button className="tag-knopf" onClick={() => tagWeiter(d.tag)} title="egal → nicht → Wunsch">
                  {TAG_LABEL(d.tag)} {!z ? 'egal' : z.art === 'nein' ? '✕ nicht' : '★ Wunsch'}
                </button>
                {z && (
                  <span className="von-bis">
                    <ZeitFeld
                      wert={z.von ?? ''}
                      platzhalter="von"
                      onSpeichern={(r) => zeitSetzen(d.tag, { ...z, von: r?.zeit || undefined })}
                    />
                    –
                    <ZeitFeld
                      wert={z.bis ?? ''}
                      platzhalter="bis"
                      onSpeichern={(r) => zeitSetzen(d.tag, { ...z, bis: r?.zeit || undefined })}
                    />
                  </span>
                )}
              </div>
            )
          })}
      </div>
      <p className="hinweis">
        Ohne Uhrzeit gilt der ganze Tag. Tippen wechselt: egal → nicht → Wunsch. Uhrzeit auch als Kürzel (42 = 14:20).
      </p>
      {h.vorjahrHinweis && <p className="hinweis">Letztes Mal: „{h.vorjahrHinweis}“</p>}
      <Historie h={h} />
      <Feld label={`Notiz ${aktion.jahr}`} wert={t.notiz} breit onSpeichern={(v) => setT({ notiz: v })} />
    </div>
  )
}

/** Adresse, Bezirk, Telefon/Mobil/E-Mail und Merkmale */
export function KontaktEditor({
  api,
  h,
  t,
  ortsKuerzel,
  strassenListeId,
}: {
  api: StoreApi
  h: Haushalt
  t: Teilnahme
  ortsKuerzel: Set<string>
  strassenListeId: string
}) {
  const { aktion, strassen } = api.store
  const setH = (teil: Partial<Haushalt>) => api.setHaushalt({ ...h, ...teil, geaendert: Date.now() })
  const setT = (teil: Partial<Teilnahme>) => api.setTeilnahme({ ...t, ...teil, geaendert: Date.now() })
  const bezirkEff = api.ergebnis.bezirkVon.get(h.id)

  const strasseSetzen = (eingabe: string) => {
    // Eingabe aus der Vorschlagsliste: „Poststraße (Obervorschütz)“ → Schlüssel suchen
    const treffer =
      strassen.find((s) => s.name === eingabe) ??
      strassen.find((s) => `${strassenAnzeige(s.name, ortsKuerzel)} (${s.ortName})` === eingabe) ??
      strassen.find((s) => strassenAnzeige(s.name, ortsKuerzel).toLocaleLowerCase('de') === eingabe.toLocaleLowerCase('de'))
    if (treffer) setH({ strasse: treffer.name, ort: treffer.ort, bezirk: treffer.bezirk })
    else setH({ strasse: eingabe })
  }

  return (
    <div className="editor" onClick={(e) => e.stopPropagation()}>
      <div className="felder">
        <Feld label="Name" wert={h.name} onSpeichern={(v) => setH({ name: v })} />
        <Feld label="Vorname(n)" wert={h.vorname} onSpeichern={(v) => setH({ vorname: v })} />
        <Feld label="Straße" wert={strassenAnzeige(h.strasse, ortsKuerzel)} liste={strassenListeId} onSpeichern={strasseSetzen} />
        <Feld label="Nr." wert={h.hnr} onSpeichern={(v) => setH({ hnr: v })} />
        <Feld label="PLZ" wert={h.plz} onSpeichern={(v) => setH({ plz: v })} />
        <Feld
          label={`Bezirk fest (alle Jahre)${h.bezirk !== null ? ` · Str.-Verz. ${h.bezirk}` : ''}`}
          wert={h.bezirkFest === undefined || h.bezirkFest === null ? '' : String(h.bezirkFest)}
          platzhalter={h.bezirk === null ? '' : String(h.bezirk)}
          onSpeichern={(v) => setH({ bezirkFest: v === '' ? null : Number(v) || null })}
        />
        <Feld
          label={`Bezirk nur ${aktion.jahr}${bezirkEff !== undefined ? ` · gilt: ${bezirkEff ?? '–'}` : ''}`}
          wert={t.bezirk === undefined || t.bezirk === null ? '' : String(t.bezirk)}
          onSpeichern={(v) => setT({ bezirk: v === '' ? null : Number(v) || null })}
        />
        <Feld
          label="Besuche an der Adresse (alle Jahre; 0 = kein Besuch)"
          wert={h.besucheFest !== undefined ? String(h.besucheFest) : ''}
          platzhalter="1"
          onSpeichern={(v) => {
            const n = Math.floor(Number(v))
            setH({ besucheFest: v.trim() === '' || !(n >= 0) || n === 1 ? undefined : n })
          }}
        />
        <Feld
          label={`Besuche nur ${aktion.jahr} · gilt: ${erfassteBesuche(h, t)}${t.besucht?.anzahl !== undefined ? ' (erfasst)' : ''}`}
          wert={t.besuche !== undefined ? String(t.besuche) : ''}
          platzhalter={String(h.besucheFest ?? 1)}
          onSpeichern={(v) => {
            const n = Math.floor(Number(v))
            const besuche = v.trim() === '' || !(n >= 0) ? undefined : n
            // eine Korrektur für dieses Jahr gilt auch für einen schon erfassten Besuch
            if (t.besucht) setT({ besuche, besucht: { ...t.besucht, anzahl: anzahlBesuche(h, { ...t, besuche }) }, tourGeaendert: Date.now() })
            else setT({ besuche })
          }}
        />
        <Feld label="Telefon" typ="tel" wert={h.telefon} onSpeichern={(v) => setH({ telefon: v })} />
        <Feld label="Mobil" typ="tel" wert={h.mobil ?? ''} onSpeichern={(v) => setH({ mobil: v })} />
        <Feld label="E-Mail" typ="email" wert={h.email ?? ''} onSpeichern={(v) => setH({ email: v })} />
      </div>
      <div className="haken-reihe">
        <Haken label="WhatsApp möglich" wert={h.whatsapp} onAendern={(v) => setH({ whatsapp: v })} />
        <Haken label="Pausenstation" wert={h.pausenstation} onAendern={(v) => setH({ pausenstation: v })} />
        <Haken label="Tagesabschluss" wert={h.tagesabschluss} onAendern={(v) => setH({ tagesabschluss: v })} />
        <Haken label="gestrichen (dauerhaft)" wert={h.gestrichen} onAendern={(v) => setH({ gestrichen: v })} />
      </div>
      {h.gestrichen && <Feld label="Grund" wert={h.gestrichenGrund} breit onSpeichern={(v) => setH({ gestrichenGrund: v })} />}
      <Feld label="Bemerkung (dauerhaft)" wert={h.bemerkung} breit onSpeichern={(v) => setH({ bemerkung: v })} />
    </div>
  )
}
