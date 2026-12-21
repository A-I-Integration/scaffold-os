import { ABGABE_VORLAUF, abgabeStatus } from '@/lib/abgabetermine'

// Dashboard: Ausschreibungen in Bearbeitung, deren Angebotsfrist in den nächsten 14 Tagen liegt oder schon überschritten ist.

export interface AusschreibungKopf { id: string; titel: string; vergabenummer?: string | null; auftraggeber?: string | null; angebotsfrist?: string | null; status: string }
export interface AusschreibungFrist { id: string; titel: string; vergabenummer: string | null; auftraggeber: string | null; datum: string; uhrzeit: string | null; tage: number }

/** heute: Datum „JJJJ-MM-TT“. Sortiert nach Frist, die dringendste zuerst. */
export function faelligeAusschreibungen(liste: AusschreibungKopf[], heute: string): AusschreibungFrist[] {
  const aus: AusschreibungFrist[] = []
  for (const a of liste) {
    if (a.status !== 'in_bearbeitung' || !a.angebotsfrist) continue
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(a.angebotsfrist)
    if (!m) continue
    const uhr = m[2] && m[2] !== '00:00' ? m[2] : null
    const { tage } = abgabeStatus(m[1], heute)
    if (tage > ABGABE_VORLAUF) continue
    aus.push({ id: a.id, titel: a.titel, vergabenummer: a.vergabenummer ?? null, auftraggeber: a.auftraggeber ?? null, datum: m[1], uhrzeit: uhr, tage })
  }
  return aus.sort((x, y) => x.tage - y.tage || (x.uhrzeit || '').localeCompare(y.uhrzeit || ''))
}
