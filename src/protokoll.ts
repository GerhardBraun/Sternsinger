import { neueId, TAG_LABEL } from './logic'
import { mitteilungText } from './mitteilung'
import { STATUS_LABEL, type ProtokollArt, type ProtokollEintrag, type Teilnahme } from './types'

/** Automatische Einträge derselben Art und Familie innerhalb dieser Frist werden zusammengefasst */
const ZUSAMMENFASSEN_MS = 5 * 60 * 1000

export function zeitenText(t: Teilnahme): string {
  if (!t.zeiten.length) return 'keine Einschränkung'
  return t.zeiten
    .map(
      (z) =>
        `${z.art === 'nein' ? 'nicht' : 'Wunsch'} ${TAG_LABEL(z.tag)}${z.von || z.bis ? ` ${z.von ?? ''}–${z.bis ?? ''}` : ''}`,
    )
    .join(', ')
}

function eintragen(
  liste: ProtokollEintrag[],
  haushaltId: string,
  art: ProtokollArt,
  text: string,
  zusammenfassen: boolean,
): ProtokollEintrag[] {
  const jetzt = Date.now()
  if (zusammenfassen) {
    const letzter = [...liste]
      .reverse()
      .find((e) => e.haushaltId === haushaltId && e.auto && !e.geloescht && e.art === art)
    if (letzter && jetzt - letzter.geaendert < ZUSAMMENFASSEN_MS) {
      return liste.map((e) => (e.id === letzter.id ? { ...e, text, geaendert: jetzt } : e))
    }
  }
  return [...liste, { id: neueId(), haushaltId, art, text, geaendert: jetzt, auto: true }]
}

/** Änderungen an Status, Zeiten und Mitteilung automatisch protokollieren */
export function autoProtokoll(
  liste: ProtokollEintrag[],
  alt: Teilnahme | undefined,
  neu: Teilnahme,
): ProtokollEintrag[] {
  let l = liste
  const id = neu.haushaltId
  if ((alt?.status ?? 'offen') !== neu.status) l = eintragen(l, id, 'status', `Status: ${STATUS_LABEL[neu.status]}`, true)
  if (JSON.stringify(alt?.zeiten ?? []) !== JSON.stringify(neu.zeiten))
    l = eintragen(l, id, 'zeiten', `Zeiten: ${zeitenText(neu)}`, true)
  const am = alt?.mitgeteilt
  const nm = neu.mitgeteilt
  if (nm && (!am || am.erfasst !== nm.erfasst)) l = eintragen(l, id, 'mitteilung', `mitgeteilt: ${mitteilungText(nm)}`, false)
  else if (!nm && am) l = eintragen(l, id, 'mitteilung', 'Mitteilung zurückgenommen', false)
  if (neu.besucht && neu.besucht.erfasst !== alt?.besucht?.erfasst)
    l = eintragen(
      l,
      id,
      'besuch',
      `${neu.besucht.art === 'nicht_da' ? 'niemand angetroffen' : 'besucht'} ${TAG_LABEL(neu.besucht.tag)} ${neu.besucht.zeit}`,
      true,
    )
  else if (!neu.besucht && alt?.besucht) l = eintragen(l, id, 'besuch', 'Besuch zurückgenommen', true)
  if (JSON.stringify(alt?.spende ?? null) !== JSON.stringify(neu.spende ?? null) && neu.spende)
    l = eintragen(
      l,
      id,
      'spende',
      `Spende ${neu.spende.betrag !== undefined ? neu.spende.betrag.toLocaleString('de-DE', { minimumFractionDigits: 2 }) : '?'} €` +
        `${neu.spende.art === 'ueberweisung' ? ' (Überweisung)' : ''}` +
        `${neu.spende.ausgestellt ? ' – Quittung ausgestellt' : neu.spende.quittung ? ' – Quittung erbeten' : ''}`,
      true,
    )
  else if (alt?.spende && !neu.spende) l = eintragen(l, id, 'spende', 'Spende entfernt', true)
  return l
}

export const ART_LABEL: Record<ProtokollArt, string> = {
  mitteilung: 'Mitteilung',
  zeiten: 'Zeiten',
  status: 'Status',
  notiz: 'Notiz',
  allgemein: 'allgemein',
  besuch: 'Besuch',
  spende: 'Spende',
}


