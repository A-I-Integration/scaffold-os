import { SKR03_DATEN } from './skr03-daten';
import type { Konto, KontoArt } from './journal';

// ============================================================
// SCAFFOLD OS – SKR 03 als wählbarer Vorschlag für den Kontenplan (Baustein Buchhaltung)
// Wird NIE automatisch angelegt: Die Firma (bzw. ihre Steuerberatung) wählt, welche Kontenklassen übernommen werden.
// Die Kontoart ist eine Zuordnung nach Kontenklasse und keine Steuerberatung:
//   0, 1, 7, 9 → Bestandskonto · 3, 4 → Aufwand · 8 → Ertrag
//   2 (neutrale Konten, Zinsen, Steuern, Rücklagen) ist gemischt: 2500–2899 Ertrag, sonst Aufwand → bitte mit der Steuerberatung prüfen.
// ============================================================

export const SKR03_STAND = 'DATEV SKR 03, gültig für 2026';
export const NAME_MAX = 120;

export interface Skr03Klasse { klasse: string; titel: string; vorgewaehlt: boolean; hinweis?: string }
export const SKR03_KLASSEN: Skr03Klasse[] = [
  { klasse: '0', titel: 'Anlage- und Kapitalkonten', vorgewaehlt: true },
  { klasse: '1', titel: 'Finanz- und Privatkonten, Forderungen, Verbindlichkeiten, Steuern', vorgewaehlt: true },
  { klasse: '2', titel: 'Neutrale Aufwendungen und Erträge, Zinsen, Steuern', vorgewaehlt: false, hinweis: 'Gemischt aus Aufwand, Ertrag und Rücklagen: Kontoart bitte mit der Steuerberatung prüfen.' },
  { klasse: '3', titel: 'Wareneingang und Bestandsveränderungen', vorgewaehlt: true },
  { klasse: '4', titel: 'Betriebliche Aufwendungen', vorgewaehlt: true },
  { klasse: '7', titel: 'Bestände an Erzeugnissen', vorgewaehlt: true },
  { klasse: '8', titel: 'Erlöse', vorgewaehlt: true },
  { klasse: '9', titel: 'Vortrags-, Kapital- und statistische Konten', vorgewaehlt: false, hinweis: 'Meist nur für Abschluss und Statistik nötig.' },
];

/** Kontoname höchstens NAME_MAX Zeichen (Grenze der Buchhaltungs-API), am Wortende gekürzt. */
export function kontoName(name: string): string {
  const n = name.trim();
  if (n.length <= NAME_MAX) return n;
  const kurz = n.slice(0, NAME_MAX - 1);
  return kurz.slice(0, kurz.lastIndexOf(' ') > 60 ? kurz.lastIndexOf(' ') : kurz.length).trimEnd() + '…';
}

export function skr03Art(nummer: string): KontoArt {
  const k = nummer[0];
  if (k === '8') return 'ertrag';
  if (k === '3' || k === '4') return 'aufwand';
  if (k === '2') return nummer >= '2500' && nummer <= '2899' ? 'ertrag' : 'aufwand';
  return 'bestand';
}

export function skr03Konten(klassen: readonly string[]): Konto[] {
  const wahl = new Set(klassen);
  return SKR03_DATEN.filter(([nr]) => wahl.has(nr[0])).map(([nummer, name]) => ({ nummer, name: kontoName(name), art: skr03Art(nummer) }));
}

export function skr03Anzahl(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [nr] of SKR03_DATEN) out[nr[0]] = (out[nr[0]] ?? 0) + 1;
  return out;
}

export const SKR03_GUELTIGE_KLASSEN = SKR03_KLASSEN.map((k) => k.klasse);
