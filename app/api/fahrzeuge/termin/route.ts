import { NextRequest, NextResponse } from 'next/server'
import { UUID_MUSTER } from '@/lib/ansicht-link'
import { importHeaders as headers, importPruefeRolle } from '@/lib/import-auth'
import { FRIST_ART_LABEL, type FristArt } from '@/lib/fahrzeug-fristen'
import { pruefeTermin, findeDispoFahrzeug, fahrerAufgabeTitel } from '@/lib/fahrzeug-termine'
import { terminAufraeumen } from '@/lib/fahrzeug-termine-server'

// ============================================================
// SCAFFOLD OS – Prüftermin zu einer Frist (nur Admin/Disposition)
// POST   { frist_id, termin_datum, termin_uhrzeit?, termin_ort, termin_fahrer_id? }
//        speichert den Termin, sperrt das Fahrzeug in der Disposition für diesen Tag (nur Kategorie Fahrzeug,
//        wenn in der Disposition genau ein Fahrzeug mit diesem Kennzeichen existiert), legt für den Fahrer
//        (Mitarbeiter mit Benutzerkonto) eine Aufgabe an und erledigt die offenen Aufgaben „Termin vereinbaren“.
// DELETE ?frist_id=…  entfernt den Termin samt Sperre und Fahrer-Aufgabe.
// Vorher: supabase/phase-188-pruefung-termine.sql ausführen.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const fehler = (m: string, status = 400) => NextResponse.json({ success: false, error: m }, { status })
const heuteIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
const SQL_HINWEIS = 'Die Datenbank ist noch nicht erweitert. Bitte supabase/phase-188-pruefung-termine.sql im Supabase-Projekt dieser Instanz ausführen.'

async function rest(pfad: string, init?: RequestInit) {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) } })
  if (!r.ok) throw new Error(await r.text())
  return r
}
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
    const frist = (await (await rest(`fahrzeug_fristen?id=eq.${b.frist_id}&select=*`)).json())[0]
    if (!frist) return fehler('Frist nicht gefunden.', 404)
    if (!('termin_datum' in frist)) return fehler(SQL_HINWEIS, 409)
    const obj = (await (await rest(`fahrzeuge?id=eq.${frist.fahrzeug_id}&select=id,kennzeichen,kategorie`)).json())[0]
    if (!obj) return fehler('Eintrag nicht gefunden.', 404)
    const art = (FRIST_ART_LABEL[frist.art as FristArt] || frist.art) as string
    const istFahrzeug = (obj.kategorie ?? 'fahrzeug') === 'fahrzeug'

    // alten Termin zuerst abbauen (Sperre, Fahrer-Aufgabe), damit nichts doppelt entsteht
    await terminAufraeumen(`id=eq.${frist.id}`)

    // 1) Sperre in der Disposition (nur Fahrzeuge)
    let sperre: 'angelegt' | 'kein_fahrzeug' | 'nicht_noetig' = 'nicht_noetig'
    let sperreId: string | null = null
    if (istFahrzeug) {
      const vehicles = await (await rest('vehicles?select=id,license_plate&limit=2000')).json()
      const v = findeDispoFahrzeug(vehicles as { id: string; license_plate: string | null }[], obj.kennzeichen)
      if (v) {
        const r = await rest('dispo_sperren', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({
          vehicle_id: v.id, von: t.termin_datum, bis: t.termin_datum, grund: `${art} bei ${t.termin_ort}`.slice(0, 200) }) })
        sperreId = (await r.json())[0]?.id ?? null
        sperre = 'angelegt'
      } else sperre = 'kein_fahrzeug'
    }

    // 2) Aufgabe für den Fahrer (Mitarbeiter mit Benutzerkonto)
    let fahrer: 'aufgabe' | 'kein_konto' | 'kein_fahrer' = 'kein_fahrer'
    let aufgabeId: string | null = null
    if (t.termin_fahrer_id) {
      const emp = (await (await rest(`employees?id=eq.${t.termin_fahrer_id}&select=id,user_id`)).json())[0]
      if (!emp) return fehler('Der gewählte Fahrer wurde nicht gefunden.')
      if (emp.user_id) {
        const r = await rest('aufgaben', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({
          titel: fahrerAufgabeTitel(obj.kennzeichen, art, t.termin_ort), faellig: t.termin_datum, zugewiesen_an: emp.user_id,
          beschreibung: `Termin am ${t.termin_datum.split('-').reverse().join('.')}${t.termin_uhrzeit ? ` um ${t.termin_uhrzeit} Uhr` : ''}: ${t.termin_ort}. Das Fahrzeug fällt an diesem Tag aus der Planung.`,
          bezug_art: 'allgemein', bezug_id: frist.id, bezug_label: `${obj.kennzeichen} · ${art}` }) })
        aufgabeId = (await r.json())[0]?.id ?? null
        fahrer = 'aufgabe'
      } else fahrer = 'kein_konto'
    }

    // 3) Termin an der Frist speichern
    await rest(`fahrzeug_fristen?id=eq.${frist.id}`, { method: 'PATCH', body: JSON.stringify({
      ...t, termin_sperre_id: sperreId, termin_fahrer_aufgabe_id: aufgabeId, updated_at: new Date().toISOString() }) })

    // 4) Offene Aufgaben „Termin vereinbaren“ zu dieser Frist sind damit erledigt
    await rest(`aufgaben?bezug_id=eq.${frist.id}&erledigt=eq.false&titel=like.${encodeURIComponent('Termin vereinbaren:*')}`, { method: 'PATCH', body: JSON.stringify({ erledigt: true, erledigt_am: new Date().toISOString() }) }).catch(() => undefined)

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

