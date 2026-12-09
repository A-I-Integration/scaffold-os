// ============================================================
// SCAFFOLD OS – Freimeldung über den QR-Code am Gerüst (reine Logik)
//
// Der Auftraggeber meldet, ab wann das Gerüst (oder ein Bereich) frei ist. Der Betrieb bestätigt oder lehnt ab.
// Beim Bestätigen kann das Datum als „Abmeldung durch den Kunden“ in die Vorhaltevereinbarung übernommen werden –
// nur für das gesamte Gerüst und nur, wenn eine Vereinbarung besteht. Ob die Abmeldung die Abrechnung beendet,
// regelt weiter die Vereinbarung (stichtagModus in lib/vorhaltung.ts). Nichts wird automatisch abgerechnet.
// ============================================================
import { istIso, normalisiereVereinbarung, type Vorhaltevereinbarung } from './vorhaltung'

export type FreimeldungStatus = 'neu' | 'bestaetigt' | 'abgelehnt'
export const FREIMELDUNG_STATUS: Record<FreimeldungStatus, string> = { neu: 'Neu', bestaetigt: 'Bestätigt', abgelehnt: 'Abgelehnt' }
export const istFreimeldungStatus = (s: unknown): s is FreimeldungStatus => s === 'neu' || s === 'bestaetigt' || s === 'abgelehnt'
export const MIGRATION_FREIMELDUNG = 'Die Datenbank-Erweiterung für Freimeldungen fehlt noch (supabase/phase-163-freimeldungen.sql im Supabase SQL-Editor ausführen).'
/** Höchstens so viele unbearbeitete Freimeldungen je Baustelle (Schutz der öffentlichen Seite) */
export const MAX_OFFEN = 10

export interface Freimeldung { id: string; project_id: string; name: string; bereich: string | null; frei_ab: string; bemerkung: string | null; status: FreimeldungStatus; created_at: string; bearbeitet_at?: string | null }
export interface FreimeldungEingabe { name: string; bereich: string | null; frei_ab: string; bemerkung: string | null }

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '')

/** Prüft die Eingabe der öffentlichen Seite. `heute` als YYYY-MM-DD. */
export function pruefeFreimeldung(roh: unknown, heute: string): { ok: true; wert: FreimeldungEingabe } | { ok: false; fehler: string } {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const name = text(r.name, 80)
  if (name.length < 2) return { ok: false, fehler: 'Bitte Ihren Namen eintragen.' }
  if (!istIso(r.frei_ab)) return { ok: false, fehler: 'Bitte das Datum eintragen, ab dem das Gerüst frei ist.' }
  if (r.frei_ab < heute) return { ok: false, fehler: 'Das Datum liegt in der Vergangenheit.' }
  const grenze = new Date(heute + 'T12:00:00Z'); grenze.setUTCFullYear(grenze.getUTCFullYear() + 2)
  if (r.frei_ab > grenze.toISOString().slice(0, 10)) return { ok: false, fehler: 'Das Datum liegt zu weit in der Zukunft.' }
  return { ok: true, wert: { name, bereich: text(r.bereich, 80) || null, frei_ab: r.frei_ab, bemerkung: text(r.bemerkung, 500) || null } }
}

/** Darf der Status so geändert werden? Nur neue Freimeldungen werden bestätigt oder abgelehnt. */
export function statusWechsel(von: unknown, nach: unknown): { ok: true } | { ok: false; fehler: string } {
  if (nach !== 'bestaetigt' && nach !== 'abgelehnt') return { ok: false, fehler: 'Unbekannte Aktion.' }
  if (von !== 'neu') return { ok: false, fehler: 'Diese Freimeldung ist schon bearbeitet.' }
  return { ok: true }
}

/**
 * Vorhaltevereinbarung mit eingetragener Abmeldung – oder der Grund, warum nichts eingetragen wird.
 * Eine vorhandene Abmeldung wird nicht überschrieben.
 */
export function mitAbmeldung(data: unknown, f: Pick<Freimeldung, 'bereich' | 'frei_ab'>): { vorhaltung: Vorhaltevereinbarung } | { hinweis: string } {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  if (f.bereich) return { hinweis: 'Die Freimeldung betrifft einen Bereich. Den Teilabbau bitte in der Vorhaltung beim Kunden eintragen.' }
  const v = normalisiereVereinbarung(d.vorhaltung)
  if (!v) return { hinweis: 'Für diese Baustelle ist keine Vorhaltung vereinbart.' }
  if (v.abbauAbmeldung) return { hinweis: 'In der Vorhaltung steht schon eine Abmeldung.' }
  if (!istIso(f.frei_ab)) return { hinweis: 'Das Datum der Freimeldung fehlt.' }
  return { vorhaltung: { ...v, abbauAbmeldung: f.frei_ab } }
}

const deDatum = (iso: string) => (istIso(iso) ? iso.split('-').reverse().join('.') : iso)
/** Text der Aufgabe für die Disposition, sobald eine Freimeldung bestätigt ist (der Abbau-Einsatz wird dort geplant). */
export function abbauAufgabeText(f: Pick<Freimeldung, 'name' | 'bereich' | 'frei_ab' | 'bemerkung'>): string {
  const was = f.bereich ? `Bereich „${f.bereich}“` : 'gesamtes Gerüst'
  return `Abbau planen: ${was} frei ab ${deDatum(f.frei_ab)} (Freimeldung von ${f.name}).${f.bemerkung ? ` Bemerkung: ${f.bemerkung}` : ''}`.slice(0, 1000)
}
