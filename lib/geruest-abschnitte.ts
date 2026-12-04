// ============================================================
// SCAFFOLD OS – Gerüstabschnitte: Status, erlaubte Übergänge, Warnungen
// Jeder Abschnitt einer Baustelle hat einen eigenen Status. „Freigegeben“ setzt die befähigte Person (Name wird festgehalten).
// Nichts hier ersetzt die Prüfung vor Ort; es hält nur fest, was der Betrieb meldet.
// ============================================================

export type AbschnittStatus = 'in_aufbau' | 'freigegeben' | 'gesperrt' | 'in_umbau' | 'im_abbau' | 'abgebaut'
export type Ton = 'gruen' | 'orange' | 'rot' | 'grau'

export const STATUS: Record<AbschnittStatus, { label: string; ton: Ton }> = {
  in_aufbau: { label: 'Im Aufbau', ton: 'orange' },
  freigegeben: { label: 'Freigegeben', ton: 'gruen' },
  gesperrt: { label: 'Gesperrt', ton: 'rot' },
  in_umbau: { label: 'Im Umbau', ton: 'orange' },
  im_abbau: { label: 'Im Abbau', ton: 'rot' },
  abgebaut: { label: 'Abgebaut', ton: 'grau' },
}

export const UEBERGAENGE: Record<AbschnittStatus, AbschnittStatus[]> = {
  in_aufbau: ['freigegeben', 'gesperrt', 'im_abbau'],
  freigegeben: ['gesperrt', 'in_umbau', 'im_abbau'],
  gesperrt: ['freigegeben', 'in_umbau', 'im_abbau'],
  in_umbau: ['freigegeben', 'gesperrt', 'im_abbau'],
  im_abbau: ['abgebaut', 'gesperrt'],
  abgebaut: [],
}

export const istStatus = (s: unknown): s is AbschnittStatus => typeof s === 'string' && s in STATUS
export const uebergangErlaubt = (von: AbschnittStatus, nach: AbschnittStatus) => UEBERGAENGE[von]?.includes(nach) ?? false

/** Wortlaut an der Baustelle: Wer nicht freigegeben ist, darf nicht betreten/benutzt werden. */
export function statusHinweis(s: AbschnittStatus): string {
  switch (s) {
    case 'in_aufbau': return 'Noch nicht freigegeben. Arbeiten und Betreten verboten.'
    case 'freigegeben': return 'Freigegeben zur Nutzung.'
    case 'gesperrt': return 'Gesperrt. Arbeiten und Betreten verboten.'
    case 'in_umbau': return 'Wird umgebaut. Arbeiten und Betreten verboten.'
    case 'im_abbau': return 'Befindet sich im Abbau. Arbeiten und Betreten verboten.'
    case 'abgebaut': return 'Abgebaut.'
  }
}

/** Name der befähigten Person: Pflicht bei der Freigabe */
export function bereinigeName(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
  return t.length >= 3 && t.length <= 80 ? t : null
}

export interface AbschnittKurz { id: string; project_id: string; bezeichnung: string; status: AbschnittStatus; updated_at?: string | null }
export interface ProjektKurz { id: string; name: string; ende?: string | null }
export interface Warnung { art: 'gesperrt' | 'ende_erreicht'; project_id: string; baustelle: string; abschnitt: string; text: string; seit?: string | null }

/** Warnungen aus unseren eigenen Daten: gesperrte Abschnitte und Gerüst, das nach dem Baustellenende noch nicht abgebaut ist. */
export function warnungen(abschnitte: AbschnittKurz[], projekte: ProjektKurz[], heute: string): Warnung[] {
  const p = new Map(projekte.map((x) => [x.id, x]))
  const out: Warnung[] = []
  for (const a of abschnitte) {
    const pr = p.get(a.project_id)
    if (!pr || a.status === 'abgebaut') continue
    if (a.status === 'gesperrt') out.push({ art: 'gesperrt', project_id: a.project_id, baustelle: pr.name, abschnitt: a.bezeichnung, text: 'Abschnitt ist gesperrt.', seit: a.updated_at ?? null })
    const ende = pr.ende && /^\d{4}-\d{2}-\d{2}/.test(pr.ende) ? pr.ende.slice(0, 10) : null
    if (ende && ende < heute && a.status !== 'im_abbau') out.push({ art: 'ende_erreicht', project_id: a.project_id, baustelle: pr.name, abschnitt: a.bezeichnung, text: `Baustellenende war am ${ende.split('-').reverse().join('.')}, Gerüst noch nicht im Abbau.`, seit: ende })
  }
  return out
}
