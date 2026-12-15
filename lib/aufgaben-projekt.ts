// ============================================================
// SCAFFOLD OS – Aufgaben direkt an der Anfrage/dem Projekt: Entwürfe beim Anlegen und Auswahl für das Projekt.
// Baut auf den bestehenden Aufgaben auf (lib/aufgaben.ts, /api/aufgaben); hier nur die Verbindung zum Projekt.
// ============================================================
import { pruefeAufgabe, type AufgabeEingabe } from '@/lib/aufgaben'

/** Schnellauswahl für häufige Aufgaben; der Titel bleibt frei änderbar */
export const AUFGABEN_VORSCHLAEGE = ['Genehmigung einholen', 'Aufmaß machen', 'Angebot erstellen', 'Material klären', 'Rückruf beim Kunden'] as const

export interface AufgabeEntwurf { titel: string; zugewiesen_an: string; faellig: string }
export const leererEntwurf = (): AufgabeEntwurf => ({ titel: '', zugewiesen_an: '', faellig: '' })

/** Entwürfe ohne Titel werden ignoriert, damit eine leere Zeile nichts auslöst */
export const gefuellteEntwuerfe = (liste: AufgabeEntwurf[]) => liste.filter((e) => e.titel.trim())

/** Wandelt einen Entwurf in die Eingabe der bestehenden Aufgaben-API (Bezug: das Projekt) */
export function entwurfZuAufgabe(e: AufgabeEntwurf, projektId: string, bezugLabel: string): { fehler: string } | { wert: AufgabeEingabe } {
  return pruefeAufgabe({ titel: e.titel, zugewiesen_an: e.zugewiesen_an || null, faellig: e.faellig || null, bezug_art: 'projekt', bezug_id: projektId, bezug_label: bezugLabel })
}

/** Name des Projekts für die Anzeige am Bezug (Name, sonst Adresse) */
export const projektBezugLabel = (b: { name?: string; adresse?: string }) => ([b.name, b.adresse].map((x) => (x || '').trim()).filter(Boolean).join(' · ') || 'Projekt').slice(0, 120)
