// ============================================================
// SCAFFOLD OS – Disposition: Konflikt- und Warnungsprüfung (rein, ohne Datenbank)
// Konflikt = harte Regel (Doppelbelegung, Abwesenheit, Sperre, Fahrzeug passt nicht in die Zufahrt).
// Warnung  = weiche Regel (fehlende Angaben, Führerschein nicht prüfbar); darf mit protokollierter Begründung übergangen werden.
// Mehrere Einsätze eines Mitarbeiters am Tag sind erlaubt; nur zeitliche Überschneidung ist ein Konflikt.
// ============================================================

import { darfFahrzeugFahren } from '@/lib/touren/fuehrerschein';

export type Schwere = 'konflikt' | 'warnung';
export interface Befund { schwere: Schwere; regel: string; text: string; ressource?: string }

export interface EinsatzZeit { id: string; datum: string; start_zeit?: string | null; ende_zeit?: string | null }
export interface MitarbeiterKurz { id: string; name: string; fuehrerschein_klassen?: string[] | null }
export interface FahrzeugKurz {
  id: string; name: string;
  zulaessiges_gesamtgewicht_kg?: number | null;
  hoehe_m?: number | null; breite_m?: number | null; laenge_m?: number | null;
}
export interface Zufahrt {
  zufahrt_max_hoehe_m?: number | null; zufahrt_max_breite_m?: number | null;
  zufahrt_max_laenge_m?: number | null; zufahrt_max_gewicht_t?: number | null;
}
export interface RessourceZeile { typ: 'mitarbeiter' | 'fahrzeug' | 'geraet'; id: string; rolle?: string | null }
export interface Abwesenheit { employee_id: string; start_date: string; end_date: string; status?: string | null }
export interface Sperre { vehicle_id?: string | null; geraet?: string | null; employee_id?: string | null; von: string; bis: string; von_zeit?: string | null; bis_zeit?: string | null }
export interface AndererEinsatz extends EinsatzZeit { ressourcen: RessourceZeile[] }

const ganzerTag = { von: 0, bis: 24 * 60 };
function minuten(t?: string | null): number | null {
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function fenster(e: EinsatzZeit) {
  const von = minuten(e.start_zeit), bis = minuten(e.ende_zeit);
  if (von == null && bis == null) return ganzerTag;
  return { von: von ?? 0, bis: bis ?? ganzerTag.bis };
}
export function ueberschneiden(a: EinsatzZeit, b: EinsatzZeit): boolean {
  if (a.datum !== b.datum) return false;
  const x = fenster(a), y = fenster(b);
  return x.von < y.bis && y.von < x.bis;
}
const imZeitraum = (tag: string, von: string, bis: string) => tag >= von && tag <= bis;
/** Trifft die Sperre den Einsatz? Mit Uhrzeiten (nur an einem Tag, z. B. Fahrer wartet in der Werkstatt) zählt nur das Zeitfenster. */
export function sperreTrifft(s: Sperre, einsatz: EinsatzZeit): boolean {
  if (!imZeitraum(einsatz.datum, s.von, s.bis)) return false;
  if ((s.von_zeit || s.bis_zeit) && s.von === s.bis) return ueberschneiden({ id: '', datum: s.von, start_zeit: s.von_zeit, ende_zeit: s.bis_zeit }, einsatz);
  return true;
}

/** Passt das Fahrzeug durch die Zufahrt? Konflikt bei Überschreitung, Warnung bei fehlender Höhe. */
export function zufahrtBefunde(f: FahrzeugKurz, z: Zufahrt): Befund[] {
  const out: Befund[] = [];
  const pruef: [number | null | undefined, number | null | undefined, string][] = [
    [f.hoehe_m, z.zufahrt_max_hoehe_m, 'Höhe'],
    [f.breite_m, z.zufahrt_max_breite_m, 'Breite'],
    [f.laenge_m, z.zufahrt_max_laenge_m, 'Länge'],
  ];
  for (const [ist, max, label] of pruef)
    if (ist != null && max != null && Number(ist) > Number(max))
      out.push({ schwere: 'konflikt', regel: 'zufahrt', ressource: f.id, text: `${f.name}: ${label} ${ist} m ist größer als die Zufahrt erlaubt (${max} m).` });
  if (f.zulaessiges_gesamtgewicht_kg != null && z.zufahrt_max_gewicht_t != null && Number(f.zulaessiges_gesamtgewicht_kg) > Number(z.zufahrt_max_gewicht_t) * 1000)
    out.push({ schwere: 'konflikt', regel: 'zufahrt', ressource: f.id, text: `${f.name}: zulässiges Gesamtgewicht übersteigt die Zufahrtsgrenze von ${z.zufahrt_max_gewicht_t} t.` });
  if (f.hoehe_m == null && z.zufahrt_max_hoehe_m != null)
    out.push({ schwere: 'warnung', regel: 'masse_fehlen', ressource: f.id, text: `${f.name}: Fahrzeughöhe fehlt, die Zufahrt ist aber begrenzt.` });
  return out;
}

export interface Zeitraum { beginn?: string | null; ende?: string | null }

export interface PruefEingabe {
  einsatz: EinsatzZeit;
  /** Laufzeit der Baustelle (Aufmaß Schritt 1, ggf. verlängert). Fehlt sie, wird nicht geprüft. */
  zeitraum?: Zeitraum | null;
  zufahrt?: Zufahrt | null;
  ressourcen: RessourceZeile[];
  mitarbeiter: MitarbeiterKurz[];
  fahrzeuge: FahrzeugKurz[];
  abwesenheiten: Abwesenheit[];
  sperren: Sperre[];
  andere: AndererEinsatz[];
}

export function pruefeEinsatz(e: PruefEingabe): Befund[] {
  const out: Befund[] = [];
  const zr = e.zeitraum;
  if (zr && ((zr.beginn && e.einsatz.datum < zr.beginn) || (zr.ende && e.einsatz.datum > zr.ende)))
    out.push({ schwere: 'konflikt', regel: 'zeitraum', text: `Die Baustelle läuft nur von ${zr.beginn ?? '…'} bis ${zr.ende ?? '…'}; ${e.einsatz.datum} liegt außerhalb.` });
  const ma = new Map(e.mitarbeiter.map((m) => [m.id, m]));
  const fz = new Map(e.fahrzeuge.map((f) => [f.id, f]));
  const fahrer = e.ressourcen.filter((r) => r.typ === 'mitarbeiter' && r.rolle === 'fahrer');
  const fahrzeuge = e.ressourcen.filter((r) => r.typ === 'fahrzeug');

  for (const r of e.ressourcen) {
    const kollidiert = e.andere.some((a) => a.id !== e.einsatz.id && ueberschneiden(a, e.einsatz) && a.ressourcen.some((x) => x.typ === r.typ && x.id === r.id));
    const name = r.typ === 'mitarbeiter' ? ma.get(r.id)?.name : r.typ === 'fahrzeug' ? fz.get(r.id)?.name : r.id;
    if (kollidiert) out.push({ schwere: 'konflikt', regel: 'doppelbelegung', ressource: r.id, text: `${name ?? r.id} ist zur gleichen Zeit schon in einem anderen Einsatz eingeplant.` });
  }
  for (const r of e.ressourcen.filter((x) => x.typ === 'mitarbeiter')) {
    const treffer = e.abwesenheiten.filter((a) => a.employee_id === r.id && imZeitraum(e.einsatz.datum, a.start_date, a.end_date));
    if (treffer.some((a) => a.status !== 'pending'))
      out.push({ schwere: 'konflikt', regel: 'abwesenheit', ressource: r.id, text: `${ma.get(r.id)?.name ?? r.id} ist an diesem Tag abwesend.` });
    else if (treffer.length > 0)
      out.push({ schwere: 'warnung', regel: 'abwesenheit_offen', ressource: r.id, text: `${ma.get(r.id)?.name ?? r.id} hat für diesen Tag einen offenen Abwesenheitsantrag (noch nicht genehmigt).` });
  }
  for (const r of e.ressourcen.filter((x) => x.typ === 'mitarbeiter')) {
    if (e.sperren.some((s) => s.employee_id === r.id && sperreTrifft(s, e.einsatz)))
      out.push({ schwere: 'konflikt', regel: 'sperre', ressource: r.id, text: `${ma.get(r.id)?.name ?? r.id} ist zu dieser Zeit bei einem Werkstatt- bzw. Prüftermin.` });
  }
  for (const r of fahrzeuge) {
    if (e.sperren.some((s) => s.vehicle_id === r.id && sperreTrifft(s, e.einsatz)))
      out.push({ schwere: 'konflikt', regel: 'sperre', ressource: r.id, text: `${fz.get(r.id)?.name ?? r.id} ist an diesem Tag gesperrt (z. B. Werkstatt/TÜV).` });
  }
  for (const r of e.ressourcen.filter((x) => x.typ === 'geraet')) {
    if (e.sperren.some((s) => s.geraet === r.id && imZeitraum(e.einsatz.datum, s.von, s.bis)))
      out.push({ schwere: 'konflikt', regel: 'sperre', ressource: r.id, text: `${r.id} ist an diesem Tag gesperrt.` });
  }

  // Fahrzeug gegen Zufahrt der Baustelle
  if (e.zufahrt) for (const r of fahrzeuge) { const f = fz.get(r.id); if (f) out.push(...zufahrtBefunde(f, e.zufahrt)); }

  // Fahrer ↔ Fahrzeug (Führerschein)
  if (fahrzeuge.length > 0 && fahrer.length === 0)
    out.push({ schwere: 'warnung', regel: 'kein_fahrer', text: 'Ein Fahrzeug ist eingeplant, aber kein Fahrer.' });
  for (const fa of fahrer) for (const r of fahrzeuge) {
    const f = fz.get(r.id), m = ma.get(fa.id); if (!f || !m) continue;
    if (!darfFahrzeugFahren(m.fuehrerschein_klassen, f.zulaessiges_gesamtgewicht_kg))
      out.push({ schwere: 'warnung', regel: 'fuehrerschein', ressource: fa.id, text: `${m.name} darf ${f.name} nach hinterlegter Führerscheinklasse nicht fahren.` });
  }
  return out;
}

/** Wirksames Ende: das spätere von Projektende und Verlängerung. */
export function wirksamesEnde(ende?: string | null, verlaengert?: string | null): string | null {
  const a = ende && /^\d{4}-\d{2}-\d{2}/.test(ende) ? ende.slice(0, 10) : null;
  const b = verlaengert && /^\d{4}-\d{2}-\d{2}/.test(verlaengert) ? verlaengert.slice(0, 10) : null;
  if (a && b) return a > b ? a : b;
  return a ?? b;
}
/** Beendet: Das wirksame Ende (Projektende, ggf. verlängert) liegt vor heute. Ohne Verlängerung endet die Baustelle am eingetragenen Datum – auf allen Ebenen. */
export function istBeendet(b: { ende?: string | null; verlaengert?: string | null }, heute: string): boolean {
  const e = wirksamesEnde(b.ende, b.verlaengert);
  return !!e && e < heute;
}
/** Liegt der Tag im Zeitraum der Baustelle? Ohne Beginn oder ohne Ende: nein (Termin im Aufmaß fehlt). */
export function imBaustellenZeitraum(tag: string, beginn?: string | null, ende?: string | null, verlaengert?: string | null): boolean {
  const e = wirksamesEnde(ende, verlaengert);
  const b = beginn && /^\d{4}-\d{2}-\d{2}/.test(beginn) ? beginn.slice(0, 10) : null;
  return !!b && !!e && tag >= b && tag <= e;
}

export const hatKonflikt = (b: Befund[]) => b.some((x) => x.schwere === 'konflikt');
