// ============================================================
// SCAFFOLD OS – Disposition: fehlende Einsätze einer Baustelle vorschlagen (rein)
// Aus Projektbeginn und -ende (Aufmaß Schritt 1, ggf. verlängert) ergeben sich Aufbau und Abbau.
// Vorgeschlagen wird nur, was noch kein aktiver Einsatz dieser Art hat. Abgeschlossene Baustellen bleiben still.
// ============================================================

import { wirksamesEnde, istBeendet } from './konflikte';

export interface BaustellenTermine {
  beginn?: string | null; ende?: string | null; verlaengert?: string | null;
  dispo_phase?: string | null; dispo_sonderzustand?: string | null;
  dispo_einsaetze?: { art: string; datum: string; status: string }[] | null;
}
export interface Vorschlag { art: 'aufbau' | 'abbau'; datum: string; ueberfaellig: boolean }

const iso = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

export function offeneEinsaetze(b: BaustellenTermine, heute: string): Vorschlag[] {
  if (b.dispo_phase === 'abgeschlossen' || b.dispo_phase === 'abgerechnet') return [];
  if (istBeendet(b, heute)) return [];
  const aktiv = (b.dispo_einsaetze ?? []).filter((e) => e.status !== 'abgesagt' && e.status !== 'verschoben');
  const out: Vorschlag[] = [];
  const beginn = iso(b.beginn), ende = wirksamesEnde(b.ende, b.verlaengert);
  if (beginn && !aktiv.some((e) => e.art === 'aufbau') && !['aufbau', 'standzeit', 'umbau', 'abbau'].includes(b.dispo_phase ?? ''))
    out.push({ art: 'aufbau', datum: beginn, ueberfaellig: beginn < heute });
  if (ende && !aktiv.some((e) => e.art === 'abbau')) out.push({ art: 'abbau', datum: ende, ueberfaellig: ende < heute });
  return out;
}
