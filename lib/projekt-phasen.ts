// ============================================================
// SCAFFOLD OS – Projektgruppen für das Dashboard
// Eine Regel für alle: aus der Dispo-Phase (projects.dispo_phase) wird eine
// von vier Gruppen. Anfragen zählen nicht als Projekte; erst ein Auftrag
// ist ein Projekt. Bei Projekten wird unterschieden, ob schon ein Gerüst steht.
// ============================================================

import { PHASEN_LABEL } from '@/lib/disposition/konstanten';

export type ProjektGruppe = 'anfrage' | 'vorlauf' | 'geruest_steht' | 'beendet';

/** Phasen vor dem Auftrag: noch kein Projekt. */
export const ANFRAGE_PHASEN = ['anfrage', 'angebot'] as const;
/** Beauftragt, aber noch kein Gerüst auf der Baustelle. */
export const VORLAUF_PHASEN = ['beauftragt', 'aufmass', 'planung'] as const;
/** Gerüst steht oder wird gerade auf-/um-/abgebaut. */
export const GERUEST_PHASEN = ['aufbau', 'standzeit', 'umbau', 'abbau'] as const;
/** Abgebaut: abgeschlossen oder bereits abgerechnet. */
export const BEENDET_PHASEN = ['abgeschlossen', 'abgerechnet'] as const;

export const GRUPPE_LABEL: Record<ProjektGruppe, string> = {
  anfrage: 'Anfrage',
  vorlauf: 'Im Vorlauf',
  geruest_steht: 'Gerüst steht',
  beendet: 'Beendet',
};

export interface GruppenEingabe {
  /** projects.dispo_phase */
  phase: string | null | undefined;
  /** projects.status ('active' | 'completed' | 'entwurf' …) */
  status?: string | null;
  /** Auftrag auch ohne weitergestellte Phase (Angebot angenommen, Rechnung vorhanden). */
  istAuftrag?: boolean;
}

/**
 * Ordnet ein Projekt einer Gruppe zu.
 * - status 'completed' gewinnt immer: beendet.
 * - Phase Anfrage/Angebot: anfrage – außer das Projekt ist nachweislich ein Auftrag,
 *   dann zählt es als Vorlauf (die Phase wurde nur nicht weitergestellt).
 * - Unbekannte oder leere Phase: wie Anfrage (so steht sie auch in der Datenbank als Standard).
 */
export function projektGruppe(e: GruppenEingabe): ProjektGruppe {
  if (e.status === 'completed') return 'beendet';
  const phase = String(e.phase ?? '').trim();
  if ((BEENDET_PHASEN as readonly string[]).includes(phase)) return 'beendet';
  if ((GERUEST_PHASEN as readonly string[]).includes(phase)) return 'geruest_steht';
  if ((VORLAUF_PHASEN as readonly string[]).includes(phase)) return 'vorlauf';
  return e.istAuftrag ? 'vorlauf' : 'anfrage';
}

/** Lesbarer Phasenname für die Oberfläche; unbekannte Phase wird unverändert gezeigt. */
export function phaseLabel(phase: string | null | undefined): string {
  const p = String(phase ?? '').trim();
  if (!p) return 'Anfrage';
  return PHASEN_LABEL[p] ?? p;
}
