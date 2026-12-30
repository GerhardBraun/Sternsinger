import type { StoreApi } from '../App'
import { codeText, STATUS_REIHE, historienJahre, strassenAnzeige, TAG_LABEL, telefonVoll, telLink, waNummer, whatsappLink } from '../logic'
import { STATUS_LABEL, type Haushalt, type Teilnahme, type Zeitangabe } from '../types'
import { uhrzeit } from '../plan'
import { Feld, Haken } from './Feld'
import MitteilungEingabe from './MitteilungEingabe'
import { FamilienProtokoll } from './Protokoll'

export default function HaushaltKarte({
  api,
  h,
  t,
  strassenListeId,
  ortsKuerzel,
  onSchliessen,
}: {
  api: StoreApi
  h: Haushalt
  t: Teilnahme
  strassenListeId: string
  ortsKuerzel: Set<string>
  onSchliessen: () => void
}) {
  const { aktion, strassen } = api.store
  const vorwahl = aktion.vorwahl

  const setH = (teil: Partial<Haushalt>) => api.setHaushalt({ ...h, ...teil, geaendert: Date.now() })
  const setT = (teil: Partial<Teilnahme>) => api.setTeilnahme({ ...t, ...teil, geaendert: Date.now() })

  const strasseSetzen = (eingabe: string) => {
    // Eingabe aus der Vorschlagsliste: „Poststraße (Obervorschütz)“ → Schlüssel suchen
    const treffer =
      strassen.find((s) => s.name === eingabe) ??
      strassen.find((s) => `${strassenAnzeige(s.name, ortsKuerzel)} (${s.ortName})` === eingabe) ??
      strassen.find((s) => strassenAnzeige(s.name, ortsKuerzel).toLocaleLowerCase('de') === eingabe.toLocaleLowerCase('de'))
    if (treffer) setH({ strasse: treffer.name, ort: treffer.ort, bezirk: treffer.bezirk })
    else setH({ strasse: eingabe })
  }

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

  const tel = telefonVoll(h.telefon, vorwahl)
  const jahre = historienJahre(h)
  const geplant = api.ergebnis.zuordnung.get(h.id)
  const bezirkEff = api.ergebnis.bezirkVon.get(h.id)

  return (
    <div className="karte">
      <div className="karte-zeile">
        <div className="segment">
          {STATUS_REIHE.map((s) => (
            <button key={s} className={t.status === s ? `seg aktiv st-${s}` : 'seg'} onClick={() => setT({ status: s })}>
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <button className="klein" onClick={onSchliessen}>
          schließen ▲
        </button>
      </div>

      <div className="karte-zeile">
        {tel && (
          <a className="knopf" href={telLink(h.telefon, vorwahl)}>
            ☎ {tel}
          </a>
        )}
        {tel && h.whatsapp && (
          <a className="knopf wa" href={whatsappLink(waNummer(h), vorwahl)} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
        )}
      </div>

      <fieldset>
        <legend>Zeiten {aktion.jahr} – bevorzugt Ausschlusszeiten eintragen</legend>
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
                      <input
                        type="time"
                        step={600}
                        value={z.von ?? ''}
                        onChange={(e) => zeitSetzen(d.tag, { ...z, von: e.target.value || undefined })}
                      />
                      –
                      <input
                        type="time"
                        step={600}
                        value={z.bis ?? ''}
                        onChange={(e) => zeitSetzen(d.tag, { ...z, bis: e.target.value || undefined })}
                      />
                    </span>
                  )}
                </div>
              )
            })}
        </div>
        <p className="hinweis">Ohne Uhrzeit gilt der ganze Tag. Tippen wechselt: egal → nicht → Wunsch.</p>
        {h.vorjahrHinweis && <p className="hinweis">Letztes Mal: „{h.vorjahrHinweis}“</p>}
        <Feld label={`Notiz ${aktion.jahr}`} wert={t.notiz} breit onSpeichern={(v) => setT({ notiz: v })} />
      </fieldset>

      <fieldset>
        <legend>Besuchszeit {geplant ? `– geplant ${TAG_LABEL(geplant.tag)} ${uhrzeit(geplant.min)} (Abschnitt ${geplant.bez}.${geplant.tag}.${geplant.num})` : '– noch nicht eingeplant'}</legend>
        <MitteilungEingabe api={api} h={h} geplant={geplant ? { tag: geplant.tag, min: geplant.min } : undefined} />
      </fieldset>

      <fieldset>
        <legend>Kommunikationsprotokoll</legend>
        <FamilienProtokoll api={api} haushaltId={h.id} />
      </fieldset>

      <fieldset>
        <legend>Adresse und Kontakt</legend>
        <div className="felder">
          <Feld label="Name" wert={h.name} onSpeichern={(v) => setH({ name: v })} />
          <Feld label="Vorname(n)" wert={h.vorname} onSpeichern={(v) => setH({ vorname: v })} />
          <Feld
            label="Straße"
            wert={strassenAnzeige(h.strasse, ortsKuerzel)}
            liste={strassenListeId}
            onSpeichern={strasseSetzen}
          />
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
        {h.gestrichen && (
          <Feld label="Grund" wert={h.gestrichenGrund} breit onSpeichern={(v) => setH({ gestrichenGrund: v })} />
        )}
        <Feld label="Bemerkung (dauerhaft)" wert={h.bemerkung} breit onSpeichern={(v) => setH({ bemerkung: v })} />
      </fieldset>

      {jahre.length > 0 && (
        <div className="historie">
          {jahre.map((j) => (
            <span key={j} className="hist">
              <b>{j}</b> {codeText(h.historie[j])}
            </span>
          ))}
        </div>
      )}

      <div className="karte-zeile rechts">
        <button
          className="klein gefahr"
          onClick={() => {
            if (confirm(`„${h.name}“ wirklich löschen? (Für Wegzug/Tod besser „gestrichen“ verwenden.)`)) {
              setH({ geloescht: true })
              onSchliessen()
            }
          }}
        >
          löschen
        </button>
      </div>
    </div>
  )
}
