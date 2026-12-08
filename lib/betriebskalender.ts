import { istIsoDatum } from './personalstamm';

// ============================================================
// SCAFFOLD OS – Betriebskalender: zusätzliche freie Tage und Betriebsferien
//  • Freier Tag / Feiertag: zählt nicht als Urlaubstag (zusätzlich zu den gesetzlichen Feiertagen in NRW, die automatisch gelten).
//  • Betriebsferien: Arbeitstage darin werden bei allen Mitarbeitern fest vom Urlaub abgezogen.
// ============================================================

export const KALENDER_ARTEN = [
  { value: 'betriebsferien', label: 'Betriebsferien (vom Urlaub abgezogen)' },
  { value: 'feiertag', label: 'Freier Tag / Feiertag (kein Urlaubsabzug)' },
] as const;
export const KALENDER_LABEL: Record<string, string> = { betriebsferien: 'Betriebsferien', feiertag: 'Freier Tag' };

export const MAX_TAGE = 120;

export type KalenderErgebnis =
  | { ok: true; art: string; bezeichnung: string; von: string; bis: string }
  | { ok: false; fehler: string };

export function pruefeKalenderEintrag(e: { art?: unknown; bezeichnung?: unknown; von?: unknown; bis?: unknown }): KalenderErgebnis {
  const art = String(e.art ?? '');
  if (!KALENDER_ARTEN.some(a => a.value === art)) return { ok: false, fehler: 'Bitte die Art wählen (Betriebsferien oder freier Tag).' };
  const bezeichnung = String(e.bezeichnung ?? '').trim().slice(0, 80);
  if (!bezeichnung) return { ok: false, fehler: 'Bitte eine Bezeichnung angeben (z. B. „Betriebsferien Sommer“ oder „Heiligabend“).' };
  const von = String(e.von ?? ''), bis = String(e.bis ?? e.von ?? '');
  if (!istIsoDatum(von) || !istIsoDatum(bis)) return { ok: false, fehler: 'Bitte Von und Bis als Datum angeben.' };
  if (bis < von) return { ok: false, fehler: '„Bis“ darf nicht vor „Von“ liegen.' };
  const tage = Math.round((Date.parse(bis + 'T00:00:00Z') - Date.parse(von + 'T00:00:00Z')) / 86400000) + 1;
  if (tage > MAX_TAGE) return { ok: false, fehler: `Der Zeitraum darf höchstens ${MAX_TAGE} Tage umfassen.` };
  return { ok: true, art, bezeichnung, von, bis };
}

// ---------- Lohnausgleich im Gerüstbau: 24.12. und 31.12. ----------
// Für den 24. und den 31. Dezember erhalten gewerbliche Arbeitnehmer im Gerüstbauer-Handwerk Lohnausgleich über die
// Sozialkasse (Tarifvertrag Lohnausgleich, Ausgleichszeitraum 24.–26.12. sowie 31.12. und 1.1.). Liegen diese Tage in
// den Betriebsferien, dürfen sie deshalb nicht als Urlaubstag abgezogen werden. Der 25./26.12. und der 1.1. sind
// ohnehin gesetzliche Feiertage. Es wird nichts stillschweigend geändert: der Chef bekommt einen Vorschlag und trägt
// die beiden Tage mit einem Klick als „Freier Tag“ ein.
export interface LohnausgleichTag { tag: string; bezeichnung: string }
const WOCHENTAG = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))).getUTCDay()
/** 24.12. und 31.12., die als Arbeitstag in Betriebsferien liegen und noch nicht als freier Tag eingetragen sind. */
export function lohnausgleichVorschlag(kalender: { art: string; von: string; bis: string }[]): LohnausgleichTag[] {
  const ferien = kalender.filter((e) => e.art === 'betriebsferien' && istIsoDatum(e.von) && istIsoDatum(e.bis) && e.bis >= e.von)
  const frei = kalender.filter((e) => e.art === 'feiertag')
  const aus = new Map<string, LohnausgleichTag>()
  for (const e of ferien) {
    for (let jahr = Number(e.von.slice(0, 4)); jahr <= Number(e.bis.slice(0, 4)); jahr++) {
      for (const [mmtt, name] of [['12-24', 'Heiligabend'], ['12-31', 'Silvester']] as const) {
        const tag = `${jahr}-${mmtt}`
        if (tag < e.von || tag > e.bis) continue
        const wt = WOCHENTAG(tag)
        if (wt === 0 || wt === 6) continue
        if (frei.some((f) => f.von <= tag && f.bis >= tag)) continue
        aus.set(tag, { tag, bezeichnung: `${name} (Lohnausgleich)` })
      }
    }
  }
  return [...aus.values()].sort((a, b) => a.tag.localeCompare(b.tag))
}
