import type { StoreApi } from '../App'
import { TAG_LABEL, telefonAnzeige, telefonNummern, waNummer, whatsappLink } from '../logic'
import type { Haushalt, Teilnahme } from '../types'
import { uhrzeit } from '../plan'
import { KontaktEditor, StatusWahl, ZeitenEditor } from './Editoren'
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

  const tel = telefonAnzeige(h.telefon, vorwahl)
  const geplant = api.ergebnis.zuordnung.get(h.id)

  return (
    <div className="karte">
      <div className="karte-zeile">
        <StatusWahl api={api} t={t} />
        <button className="klein" onClick={onSchliessen}>
          schließen ▲
        </button>
      </div>

      <div className="karte-zeile">
        {telefonNummern(h.telefon, vorwahl).map((n) => (
          <a key={n.link} className="knopf" href={n.link} title="Telefon">
            ☎ {n.anzeige}
          </a>
        ))}
        {telefonNummern(h.mobil ?? '', vorwahl)
          .filter((n) => !telefonNummern(h.telefon, vorwahl).some((x) => x.link === n.link))
          .map((n) => (
            <a key={n.link} className="knopf" href={n.link} title="Mobil">
              📱 {n.anzeige}
            </a>
          ))}
        {(tel || h.mobil) && h.whatsapp && (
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
