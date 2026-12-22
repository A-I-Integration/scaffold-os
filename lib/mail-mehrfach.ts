// ============================================================
// SCAFFOLD OS – Mail an mehreren Aufträgen ablegen
//
// Eine Mail kann zu mehreren Projekten gehören. Pro Projekt entsteht ein
// eigener Eintrag im Mailverlauf; je Projekt wird eine Mail nur einmal
// abgelegt (das prüft die Schnittstelle). Hier: Auswahlliste und Ergebnistext.
// ============================================================

export interface AblageProjekt { id: string; name: string | null; adresse: string | null; customer_id?: string | null }
export interface AblageOption { id: string; text: string; customerId: string | null; gleicherKunde: boolean }
export type AblageErgebnis = 'abgelegt' | 'schon' | 'fehler'

/** Andere Aufträge zur Auswahl: die des gleichen Kunden zuerst, dann nach Name; der aktuelle fehlt. */
export function weitereProjekte(projekte: AblageProjekt[], aktuellId: string, kundeId?: string | null, max = 200): AblageOption[] {
  return projekte
    .filter((p) => p.id && p.id !== aktuellId)
    .map((p) => ({
      id: p.id,
      text: [p.name || 'Unbenannte Baustelle', p.adresse].filter(Boolean).join(' · '),
      customerId: p.customer_id ?? null,
      gleicherKunde: !!kundeId && p.customer_id === kundeId,
    }))
    .sort((a, b) => Number(b.gleicherKunde) - Number(a.gleicherKunde) || a.text.localeCompare(b.text, 'de'))
    .slice(0, max)
}

export function ablageErgebnisText(erg: AblageErgebnis[]): string {
  const n = (a: AblageErgebnis) => erg.filter((e) => e === a).length
  const teile = [
    n('abgelegt') ? `bei ${n('abgelegt')} Auftrag/Aufträgen abgelegt` : '',
    n('schon') ? `${n('schon')}× war sie schon abgelegt` : '',
    n('fehler') ? `${n('fehler')}× fehlgeschlagen` : '',
  ].filter(Boolean)
  return teile.length ? `Mail ${teile.join(', ')}.` : 'Nichts ausgewählt.'
}
