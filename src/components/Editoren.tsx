import type { StoreApi } from '../App'
import { strassenAnzeige, TAG_LABEL } from '../logic'
import type { Haushalt, Teilnahme, Zeitangabe } from '../types'
import { Feld, Haken } from './Feld'
import ZeitFeld from './ZeitFeld'

/** Wunsch- und Ausschlusszeiten je Aktionstag (egal → nicht → Wunsch, optional von–bis) */
export function ZeitenEditor({ api, h, t, mitAbsage = false }: { api: StoreApi; h: Haushalt; t: Teilnahme; mitAbsage?: boolean }) {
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
        {mitAbsage && (
          <button
            className={t.status === 'abgesagt' ? 'tag-knopf absage aktiv' : 'tag-knopf absage'}
            title={t.status === 'abgesagt' ? 'Absage zurücknehmen (Status wieder „offen“)' : 'Familie hat für dieses Jahr abgesagt – nicht einplanen'}
            onClick={() => setT({ status: t.status === 'abgesagt' ? 'offen' : 'abgesagt' })}
          >
            {t.status === 'abgesagt' ? '✕ abgesagt' : 'abgesagt'}
          </button>
        )}
      </div>
      <p className="hinweis">
        Ohne Uhrzeit gilt der ganze Tag. Tippen wechselt: egal → nicht → Wunsch. Uhrzeit auch als Kürzel (42 = 14:20).
      </p>
      {h.vorjahrHinweis && <p className="hinweis">Letztes Mal: „{h.vorjahrHinweis}“</p>}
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
