'use client'
import { erinnerungsAufgabe } from '@/lib/angebot-haltefrist'
import { nachfassAufgabe } from '@/lib/angebot-frist-aktion'

// ============================================================
// SCAFFOLD OS – Erinnerungs-Aufgabe zur Angebotshaltefrist (Browser → /api/aufgaben)
// Je Angebot höchstens eine offene Aufgabe „Angebot nachfassen: …“ (bezug_art 'angebot', bezug_id = Projekt).
// Gibt es sie schon, wird nur die Fälligkeit angepasst; bei 0 Erinnerungstagen passiert nichts.
// Fehler werden gemeldet, blockieren aber nie das Angebot selbst.
// ============================================================

interface Aufgabe { id: string; titel: string; beschreibung: string | null; zugewiesen_an: string | null; faellig: string | null; bezug_art: string; bezug_id: string | null; bezug_label: string | null; erledigt: boolean }

export async function sichereAngebotErinnerung(projektId: string, projektName: string, gueltigBis: string, erinnerungTage: number): Promise<{ ok: true; stand: 'angelegt' | 'aktualisiert' | 'keine' } | { ok: false; fehler: string }> {
  const soll = erinnerungsAufgabe(gueltigBis, erinnerungTage, projektName)
  if (!soll) return { ok: true, stand: 'keine' }
  try {
    const r = await fetch(`/api/aufgaben?scope=alle&bezug_art=angebot&bezug_id=${encodeURIComponent(projektId)}`, { cache: 'no-store' })
    const j = await r.json().catch(() => null)
    const liste: Aufgabe[] = r.ok && j?.success && Array.isArray(j.aufgaben) ? j.aufgaben : []
    const offen = liste.find((a) => !a.erledigt && a.titel.startsWith('Angebot nachfassen:'))
    if (offen) {
      if (offen.faellig === soll.faellig) return { ok: true, stand: 'aktualisiert' }
      const p = await fetch('/api/aufgaben', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: offen.id, titel: offen.titel, beschreibung: soll.beschreibung, zugewiesen_an: offen.zugewiesen_an, faellig: soll.faellig, bezug_art: 'angebot', bezug_id: projektId, bezug_label: offen.bezug_label }) })
      const pj = await p.json().catch(() => null)
      if (!p.ok || !pj?.success) return { ok: false, fehler: pj?.error || 'Die Erinnerung konnte nicht angepasst werden.' }
      return { ok: true, stand: 'aktualisiert' }
    }
    const c = await fetch('/api/aufgaben', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ titel: soll.titel, beschreibung: soll.beschreibung, faellig: soll.faellig, bezug_art: 'angebot', bezug_id: projektId, bezug_label: projektName.slice(0, 120) }) })
    const cj = await c.json().catch(() => null)
    if (!c.ok || !cj?.success) return { ok: false, fehler: cj?.error || 'Die Erinnerung konnte nicht angelegt werden.' }
    return { ok: true, stand: 'angelegt' }
  } catch (e) { return { ok: false, fehler: e instanceof Error ? e.message : 'Die Erinnerung konnte nicht gespeichert werden.' } }
}

/**
 * Nachfassen nach Fristablauf: je Angebot höchstens eine offene Aufgabe „Angebot nachfassen: …“.
 * Gibt es sie schon, wird nur die Fälligkeit auf heute gesetzt; sonst wird sie angelegt.
 */
export async function legeNachfassAufgabeAn(projektId: string, projektName: string, gueltigBis: string, heuteIso: string): Promise<{ ok: true; stand: 'angelegt' | 'aktualisiert' } | { ok: false; fehler: string }> {
  const soll = nachfassAufgabe(projektName, gueltigBis, heuteIso)
  try {
    const r = await fetch(`/api/aufgaben?scope=alle&bezug_art=angebot&bezug_id=${encodeURIComponent(projektId)}`, { cache: 'no-store' })
    const j = await r.json().catch(() => null)
    const liste: Aufgabe[] = r.ok && j?.success && Array.isArray(j.aufgaben) ? j.aufgaben : []
    const offen = liste.find((a) => !a.erledigt && a.titel.startsWith('Angebot nachfassen:'))
    if (offen) {
      const p = await fetch('/api/aufgaben', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: offen.id, titel: offen.titel, beschreibung: soll.beschreibung, zugewiesen_an: offen.zugewiesen_an, faellig: soll.faellig, bezug_art: 'angebot', bezug_id: projektId, bezug_label: offen.bezug_label }) })
      const pj = await p.json().catch(() => null)
      if (!p.ok || !pj?.success) return { ok: false, fehler: pj?.error || 'Die Aufgabe konnte nicht angepasst werden.' }
      return { ok: true, stand: 'aktualisiert' }
    }
    const c = await fetch('/api/aufgaben', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ titel: soll.titel, beschreibung: soll.beschreibung, faellig: soll.faellig, bezug_art: 'angebot', bezug_id: projektId, bezug_label: projektName.slice(0, 120) }) })
    const cj = await c.json().catch(() => null)
    if (!c.ok || !cj?.success) return { ok: false, fehler: cj?.error || 'Die Aufgabe konnte nicht angelegt werden.' }
    return { ok: true, stand: 'angelegt' }
  } catch (e) { return { ok: false, fehler: e instanceof Error ? e.message : 'Die Aufgabe konnte nicht gespeichert werden.' } }
}
