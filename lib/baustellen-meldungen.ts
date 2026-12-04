// ============================================================
// SCAFFOLD OS – Meldungen zum Gerüststand an der Baustelle (QR-Seite der Baustellenmappe)
// Feste Arten mit festem Wortlaut. Datum und kurzer Zusatz kommen vom Betrieb; nichts wird automatisch gemeldet.
// ============================================================

export type MeldungsArt = 'freigemeldet' | 'freigegeben' | 'aufbau' | 'umbau' | 'abbau' | 'gesperrt' | 'hinweis'
export type Ton = 'gruen' | 'orange' | 'rot' | 'blau'

export const MELDUNGS_ARTEN: { art: MeldungsArt; label: string; ton: Ton; mitDatum: boolean }[] = [
  { art: 'freigemeldet', label: 'Gerüst freigemeldet (am … zum …)', ton: 'blau', mitDatum: true },
  { art: 'freigegeben', label: 'Gerüst freigegeben (zur Nutzung)', ton: 'gruen', mitDatum: true },
  { art: 'aufbau', label: 'Gerüst im Aufbau (noch nicht freigegeben)', ton: 'orange', mitDatum: false },
  { art: 'umbau', label: 'Gerüst im Umbau', ton: 'orange', mitDatum: false },
  { art: 'abbau', label: 'Gerüst im Abbau', ton: 'rot', mitDatum: false },
  { art: 'gesperrt', label: 'Gerüst gesperrt', ton: 'rot', mitDatum: false },
  { art: 'hinweis', label: 'Eigener Hinweis', ton: 'blau', mitDatum: false },
]

export const istMeldungsArt = (a: unknown): a is MeldungsArt => MELDUNGS_ARTEN.some((x) => x.art === a)
export const tonVon = (a: MeldungsArt): Ton => MELDUNGS_ARTEN.find((x) => x.art === a)?.ton ?? 'blau'

const de = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('.') : '')

/** Wortlaut der Meldung. Bei „Eigener Hinweis“ ist der Zusatz der ganze Text. */
export function meldungsText(art: MeldungsArt, am?: string | null, zum?: string | null, zusatz?: string | null): string {
  const a = de(am), z = de(zum)
  const z2 = zusatz?.trim() ? ` ${zusatz.trim()}` : ''
  switch (art) {
    case 'freigemeldet': return `Gerüst freigemeldet${a ? ` am ${a}` : ''}${z ? ` zum ${z}` : ''}.${z2}`
    case 'freigegeben': return `Gerüst freigegeben${a ? ` am ${a}` : ''}.${z2}`
    case 'aufbau': return `Gerüst befindet sich im Aufbau und ist noch nicht freigegeben. Arbeiten und Betreten verboten.${z2}`
    case 'umbau': return `Gerüst wird umgebaut. Arbeiten und Betreten verboten.${z2}`
    case 'abbau': return `Gerüst befindet sich im Abbau. Arbeiten und Betreten verboten.${z2}`
    case 'gesperrt': return `Gerüst gesperrt. Arbeiten und Betreten verboten.${z2}`
    case 'hinweis': return (zusatz ?? '').trim()
  }
}
