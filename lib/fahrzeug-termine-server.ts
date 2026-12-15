import { importUrl as url, importHeaders as headers } from '@/lib/import-auth'
import { FRIST_ART_LABEL, type FristArt } from '@/lib/fahrzeug-fristen'
import { findeDispoFahrzeug, fahrerAufgabeTitel, TERMIN_AUFGABE_PRAEFIX, type TerminEingabe } from '@/lib/fahrzeug-termine'

// Serverseitige Helfer für Prüftermine: aufräumen (Sperre in der Disposition und Fahrer-Aufgabe), ohne Seiteneffekte beim Import.

async function rest(pfad: string, init?: RequestInit) {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) } })
  if (!r.ok) throw new Error(await r.text())
  return r
}

export const TERMIN_FELDER_LEER = {
  termin_datum: null, termin_uhrzeit: null, termin_ort: null, termin_fahrer_id: null, termin_sperre_id: null, termin_fahrer_aufgabe_id: null,
}

interface TerminStand { id: string; termin_datum: string | null; termin_sperre_id: string | null; termin_fahrer_aufgabe_id: string | null }

/**
 * Entfernt Sperre und Fahrer-Aufgabe zu den Fristen (filter z. B. `id=eq.…` oder `fahrzeug_id=eq.…`).
 * Liegt der Termin schon in der Vergangenheit (`nurZukunft`), bleibt die Sperre als Historie stehen.
 * Fehlen die neuen Spalten (SQL phase-188 noch nicht eingespielt), passiert nichts.
 */
export async function terminAufraeumen(filter: string, opt: { heute?: string; felderLeeren?: boolean } = {}): Promise<void> {
  let zeilen: TerminStand[] = []
  try { zeilen = await (await rest(`fahrzeug_fristen?${filter}&select=id,termin_datum,termin_sperre_id,termin_fahrer_aufgabe_id`)).json() } catch { return }
  for (const z of zeilen) {
    if (!z.termin_datum && !z.termin_sperre_id && !z.termin_fahrer_aufgabe_id) continue
    const vergangen = !!(opt.heute && z.termin_datum && z.termin_datum < opt.heute)
    if (!vergangen) {
      if (z.termin_sperre_id) await rest(`dispo_sperren?id=eq.${z.termin_sperre_id}`, { method: 'DELETE' }).catch(() => undefined)
      if (z.termin_fahrer_aufgabe_id) await rest(`aufgaben?id=eq.${z.termin_fahrer_aufgabe_id}&erledigt=eq.false`, { method: 'DELETE' }).catch(() => undefined)
    }
    if (opt.felderLeeren) await rest(`fahrzeug_fristen?id=eq.${z.id}`, { method: 'PATCH', body: JSON.stringify(TERMIN_FELDER_LEER) }).catch(() => undefined)
  }
}

export type TerminSpeichernErgebnis =
  | { ok: true; sperre: 'angelegt' | 'kein_fahrzeug' | 'nicht_noetig'; fahrer: 'aufgabe' | 'kein_konto' | 'kein_fahrer' }
  | { ok: false; fehler: string; status: number; sqlFehlt?: boolean }

/**
 * Speichert den Prüftermin an der Frist (Datum, Uhrzeit, Werkstatt/Prüfstelle, Fahrer): sperrt das Fahrzeug in der Disposition
 * (nur Kategorie Fahrzeug mit genau einem Treffer), legt die Aufgabe für den Fahrer an und erledigt die offenen Aufgaben
 * „Termin vereinbaren“ zu dieser Frist. Ein früherer Termin wird zuerst abgebaut. Wird von der Termin-Route und vom
 * Erledigen der Aufgabe „Termin vereinbaren“ benutzt.
 */
export async function speichereTermin(fristId: string, t: TerminEingabe): Promise<TerminSpeichernErgebnis> {
  const frist = (await (await rest(`fahrzeug_fristen?id=eq.${fristId}&select=*`)).json())[0]
  if (!frist) return { ok: false, fehler: 'Frist nicht gefunden.', status: 404 }
  if (!('termin_datum' in frist)) return { ok: false, fehler: 'Die Datenbank ist noch nicht erweitert. Bitte supabase/phase-188-pruefung-termine.sql im Supabase-Projekt dieser Instanz ausführen.', status: 409, sqlFehlt: true }
  const obj = (await (await rest(`fahrzeuge?id=eq.${frist.fahrzeug_id}&select=id,kennzeichen,kategorie`)).json())[0]
  if (!obj) return { ok: false, fehler: 'Eintrag nicht gefunden.', status: 404 }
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
    if (!emp) return { ok: false, fehler: 'Der gewählte Fahrer wurde nicht gefunden.', status: 400 }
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
  await rest(`aufgaben?bezug_id=eq.${frist.id}&erledigt=eq.false&titel=like.${encodeURIComponent(`${TERMIN_AUFGABE_PRAEFIX}*`)}`, { method: 'PATCH', body: JSON.stringify({ erledigt: true, erledigt_am: new Date().toISOString() }) }).catch(() => undefined)

  return { ok: true, sperre, fahrer }
}
