import { NextRequest, NextResponse } from 'next/server'
import { UUID_MUSTER } from '@/lib/ansicht-link'
import { importPruefeRolle } from '@/lib/import-auth'
import { pruefeTermin } from '@/lib/fahrzeug-termine'
import { terminAufraeumen, speichereTermin } from '@/lib/fahrzeug-termine-server'

// ============================================================
// SCAFFOLD OS – Prüftermin zu einer Frist (nur Admin/Disposition)
// POST   { frist_id, termin_datum, termin_uhrzeit?, termin_ort, termin_fahrer_id? }
//        speichert den Termin, sperrt das Fahrzeug in der Disposition für diesen Tag (nur Kategorie Fahrzeug,
//        wenn in der Disposition genau ein Fahrzeug mit diesem Kennzeichen existiert), legt für den Fahrer
//        (Mitarbeiter mit Benutzerkonto) eine Aufgabe an und erledigt die offenen Aufgaben „Termin vereinbaren“.
// DELETE ?frist_id=…  entfernt den Termin samt Sperre und Fahrer-Aufgabe.
// Vorher: supabase/phase-188-pruefung-termine.sql ausführen.
// ============================================================

const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const SQL_HINWEIS = 'Die Datenbank ist noch nicht erweitert. Bitte supabase/phase-188-pruefung-termine.sql im Supabase-Projekt dieser Instanz ausführen.'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export async function POST(req: NextRequest) {
  const denied = await importPruefeRolle(); if (denied) return denied
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  if (!UUID_MUSTER.test(String(b.frist_id || ''))) return fehler('Frist fehlt.')
  const heute = heuteIso()
  const p = pruefeTermin(b, heute)
  if ('fehler' in p) return fehler(p.fehler)
  const t = p.wert
  try {
    const erg = await speichereTermin(String(b.frist_id), t)
    if (!erg.ok) return fehler(erg.fehler, erg.status)
    const { sperre, fahrer } = erg
    return NextResponse.json({ success: true, sperre, fahrer })
  } catch (e) {
    console.error('fahrzeuge/termin POST:', e)
    return /termin_|column|schema cache/i.test(msg(e)) ? fehler(SQL_HINWEIS, 409) : fehler('Speichern fehlgeschlagen', 500)
  }
}

export async function DELETE(req: NextRequest) {
  const denied = await importPruefeRolle(); if (denied) return denied
  const id = req.nextUrl.searchParams.get('frist_id') || ''
  if (!UUID_MUSTER.test(id)) return fehler('Ungültige ID.')
  try {
    await terminAufraeumen(`id=eq.${id}`, { felderLeeren: true })
    return NextResponse.json({ success: true })
  } catch (e) { console.error('fahrzeuge/termin DELETE:', e); return fehler('Entfernen fehlgeschlagen', 500) }
}

