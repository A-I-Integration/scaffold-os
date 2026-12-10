// ============================================================
// SCAFFOLD OS – Geburtstage: nächster Geburtstag und Erinnerung wenige Tage vorher
// Grundlage für die E-Mail-Erinnerung (Cron) und die Vorbelegung „sichtbar ab“ beim Geschenk.
// Wer am 29. Februar geboren ist, feiert in Nicht-Schaltjahren am 28. Februar.
// ============================================================

export const VORLAUF_TAGE = 3;

const istIso = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const schaltjahr = (j: number) => (j % 4 === 0 && j % 100 !== 0) || j % 400 === 0;
const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(bis + 'T00:00:00Z') - Date.parse(von + 'T00:00:00Z')) / 86400000);

/** Geburtstag im Jahr `jahr` als ISO-Datum (29.02. → 28.02. in Nicht-Schaltjahren). */
export function geburtstagImJahr(geburtsdatum: string, jahr: number): string | null {
  if (!istIso(geburtsdatum)) return null;
  const mm = geburtsdatum.slice(5, 7), dd = geburtsdatum.slice(8, 10);
  const tag = mm === '02' && dd === '29' && !schaltjahr(jahr) ? '28' : dd;
  return `${String(jahr).padStart(4, '0')}-${mm}-${tag}`;
}

/** Nächster Geburtstag ab `heute` (heute zählt mit), ISO-Datum; null bei ungültigem Datum. */
export function naechsterGeburtstag(geburtsdatum: string | null | undefined, heute: string): string | null {
  if (!geburtsdatum || !istIso(heute)) return null;
  const jahr = Number(heute.slice(0, 4));
  const dieses = geburtstagImJahr(geburtsdatum, jahr);
  if (!dieses) return null;
  return dieses >= heute ? dieses : geburtstagImJahr(geburtsdatum, jahr + 1);
}

export interface GeburtstagsErinnerung { schluessel: string; employee_id: string; mitarbeiter: string; datum: string; inTagen: number }
interface MaZeile { id: string; first_name: string; last_name: string; status?: string | null }
interface PersonalZeile { employee_id: string; geburtsdatum?: string | null }

/** Geburtstage aktiver Mitarbeiter in den nächsten `vorlauf` Tagen (heute eingeschlossen), die noch nicht gemeldet wurden. */
export function anstehendeGeburtstage(
  mitarbeiter: MaZeile[], personal: PersonalZeile[], bekannt: Set<string>, heute: string, vorlauf = VORLAUF_TAGE,
): GeburtstagsErinnerung[] {
  const geb = new Map(personal.map((p) => [p.employee_id, p.geburtsdatum]));
  const aus: GeburtstagsErinnerung[] = [];
  for (const m of mitarbeiter) {
    if (m.status && m.status !== 'active') continue;
    const datum = naechsterGeburtstag(geb.get(m.id), heute);
    if (!datum) continue;
    const inTagen = tageZwischen(heute, datum);
    if (inTagen < 0 || inTagen > vorlauf) continue;
    const schluessel = `geburtstag:${m.id}`;
    if (bekannt.has(`${schluessel}|${datum}`)) continue;
    aus.push({ schluessel, employee_id: m.id, mitarbeiter: `${m.first_name} ${m.last_name}`, datum, inTagen });
  }
  return aus.sort((a, b) => a.datum.localeCompare(b.datum) || a.mitarbeiter.localeCompare(b.mitarbeiter, 'de'));
}

/** Ist ein Geschenk (mit „sichtbar ab“) für den Mitarbeiter schon zu sehen? Ohne Datum: sofort. */
export function geschenkSichtbar(sichtbarAb: string | null | undefined, heute: string): boolean {
  return !sichtbarAb || sichtbarAb <= heute;
}
