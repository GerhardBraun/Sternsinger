import type { StoreApi } from '../App'
import { codeText, STATUS_REIHE, historienJahre, TAG_LABEL, telefonAnzeige, telefonNummern, waNummer, whatsappLink } from '../logic'
import { STATUS_LABEL, type Haushalt, type Teilnahme } from '../types'
import { uhrzeit } from '../plan'
import { KontaktEditor, ZeitenEditor } from './Editoren'
import MitteilungEingabe from './MitteilungEingabe'
import { FamilienProtokoll } from './Protokoll'
import SpendeEditor from './SpendeEditor'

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
  const { aktion } = api.store
  const vorwahl = aktion.vorwahl

  const setH = (teil: Partial<Haushalt>) => api.setHaushalt({ ...h, ...teil, geaendert: Date.now() })
  const setT = (teil: Partial<Teilnahme>) => api.setTeilnahme({ ...t, ...teil, geaendert: Date.now() })

  const tel = telefonAnzeige(h.telefon, vorwahl)
  const jahre = historienJahre(h)
  const geplant = api.ergebnis.zuordnung.get(h.id)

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
        {telefonNummern(h.telefon, vorwahl).map((n) => (
          <a key={n.link} className="knopf" href={n.link}>
            ☎ {n.anzeige}
          </a>
        ))}
        {tel && h.whatsapp && (
          <a className="knopf wa" href={whatsappLink(waNummer(h), vorwahl)} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
        )}
      </div>

      <fieldset>
        <legend>Zeiten {aktion.jahr} – bevorzugt Ausschlusszeiten eintragen</legend>
        <ZeitenEditor api={api} h={h} t={t} />
      </fieldset>

      <fieldset>
        <legend>Besuchszeit {geplant ? `– geplant ${TAG_LABEL(geplant.tag)} ${uhrzeit(geplant.min)} (Abschnitt ${geplant.bez}.${geplant.tag}.${geplant.num})` : '– noch nicht eingeplant'}</legend>
        <MitteilungEingabe api={api} h={h} geplant={geplant ? { tag: geplant.tag, min: geplant.min } : undefined} />
      </fieldset>

      <fieldset>
        <legend>Spende {aktion.jahr} (bei Quittungsbitte oder Überweisung)</legend>
        <SpendeEditor api={api} t={t} />
      </fieldset>

      <fieldset>
        <legend>Kommunikationsprotokoll</legend>
        <FamilienProtokoll api={api} haushaltId={h.id} />
      </fieldset>

      <fieldset>
        <legend>Adresse und Kontakt</legend>
        <KontaktEditor api={api} h={h} t={t} ortsKuerzel={ortsKuerzel} strassenListeId={strassenListeId} />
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
