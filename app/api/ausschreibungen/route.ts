import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { ABGABEN, AUSGEFUELLT_ENDUNGEN, AUSGEFUELLT_MAX, AUSSCHREIBUNG_STATUS, BEHANDLUNGEN, DATEI_STATUS, KATEGORIEN, LIMITS, endung, ordneEin } from '@/lib/ausschreibung'
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Ausschreibungsmanagement, Paket 1 (Admin + Disposition)
//
// GET                      → Liste der Ausschreibungen mit Zählern
// GET ?id=…                → eine Ausschreibung mit ihren Dateien
// GET ?datei=…[&laden=1]   → kurzlebige Adresse (60 s) zum Ansehen bzw. Herunterladen einer Datei
// POST { aktion: 'anlegen', kopf, dateien[] }   → legt Ausschreibung und Dateizeilen an; Antwort enthält je Datei Pfad und Token für den
//                                                  direkten Upload aus dem Browser (die Dateien sind zu groß für eine Anfrage)
// POST { aktion: 'hochgeladen', ids[] }         → bestätigt hochgeladene Dateien
// PATCH { id, … } bzw. { datei_id, … }          → Kopfdaten bzw. Einordnung und Status einer Datei ändern
// DELETE ?id=…             → Ausschreibung mit allen Dateien löschen
// Paket 5:
// GET ?beleg=…             → kurzlebige Adresse zum Abgabebeleg
// POST { aktion: 'datei_hinzu', id, dateien[{name, groesse}] } → weitere Dateien zu einer bestehenden Ausschreibung (Einordnung automatisch);
//                                                  Antwort wie bei 'anlegen': je Datei Pfad und Upload-Token
// POST { aktion: 'beleg', id, name, groesse }   → Pfad und Token für den Upload des Abgabebelegs
// POST { aktion: 'beleg_fertig', id, pfad, name } → Beleg eintragen; die Ausschreibung gilt damit als abgegeben
// PATCH { id, freigabe: true|false }            → Angebot freigeben bzw. Freigabe zurücknehmen (nur Admin). Jede spätere Änderung
//                                                  an einer Unterlage hebt die Freigabe wieder auf.
// PATCH { datei_id, status: 'nicht_noetig', nicht_noetig_grund } → „nicht nötig“ nur mit Begründung
// Ausgefüllte Fassung (SQL phase-178):
// GET ?datei=…&fassung=ausgefuellt              → kurzlebige Adresse zur hochgeladenen ausgefüllten Fassung
// POST { aktion: 'ausgefuellt', datei_id, name, groesse }      → Pfad und Token für den Upload
// POST { aktion: 'ausgefuellt_fertig', datei_id, pfad, name, groesse } → ausgefüllte Fassung eintragen, Stand wird „fertig“, Freigabe entfällt
// POST { aktion: 'datei_entfernen', datei_id }                 → eine einzelne Datei der Ausschreibung samt Speicherobjekten löschen (Freigabe entfällt)
// POST { aktion: 'ausgefuellt_entfernen', datei_id }           → ausgefüllte Fassung wieder entfernen (Original bleibt)
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const BUCKET = 'ausschreibungen'
const ROLLEN = ['admin', 'disponent']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const MIGRATION = 'Die Datenbank-Erweiterung für Ausschreibungen fehlt noch (SQL phase-171-ausschreibungen.sql im Supabase SQL Editor ausführen).'
const MIGRATION_174 = 'Die Datenbank-Erweiterung für die Abgabe fehlt noch (SQL phase-174-ausschreibung-abgabe.sql im Supabase SQL Editor ausführen).'
const spalteFehlt = (t: string) => /PGRST204|42703|column .* does not exist|Could not find the '/i.test(t)
const BELEG_ENDUNGEN = ['pdf', 'png', 'jpg', 'jpeg']
const BELEG_MAX = 20 * 1024 * 1024
const MIGRATION_178 = 'Die Datenbank-Erweiterung für ausgefüllte Fassungen fehlt noch (SQL phase-178-ausschreibung-ausgefuellte-datei.sql im Supabase SQL Editor ausführen).'
const MIGRATION_230 = 'Die Datenbank-Erweiterung für die Kundenverknüpfung fehlt noch (SQL phase-230-ausschreibung-kunde.sql im Supabase SQL Editor ausführen). Bis dahin lässt sich alles andere speichern, nur ohne Kunden-Auswahl.'
const tabelleFehlt = (t: string) => /PGRST205|schema cache|relation "?(public\.)?ausschreibung\w*"? does not exist/i.test(t)
const kurz = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max)
const wahl = <T extends string>(v: unknown, liste: readonly T[], d: T): T => ((liste as readonly string[]).includes(String(v)) ? (v as T) : d)
const istDatum = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
const istZeitpunkt = (s: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && istDatum(s.slice(0, 10)) && Number(s.slice(11, 13)) < 24 && Number(s.slice(14, 16)) < 60
const pfadTeil = (p: string) => p.split('/').map(encodeURIComponent).join('/')

async function rest(pfad: string, init?: RequestInit): Promise<any> {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) }, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.status === 204 ? null : r.json().catch(() => null)
}
const migrationOder = (err: unknown, wo: string) => { const t = String((err as Error)?.message ?? err); return /customer_id/.test(t) && spalteFehlt(t) ? fehler(MIGRATION_230, 503) : tabelleFehlt(t) ? fehler(MIGRATION, 503) : /ausgefuellt_/.test(t) && spalteFehlt(t) ? fehler(MIGRATION_178, 503) : spalteFehlt(t) ? fehler(MIGRATION_174, 503) : serverErrorResponse(err, wo) }
/** Hebt eine erteilte Freigabe auf (nach Änderungen an den Unterlagen). Vor Phase 174 gibt es die Spalten nicht: dann nichts zu tun. */
const hebeFreigabeAuf = (ausschreibungId: string) => rest(`ausschreibungen?id=eq.${ausschreibungId}&freigabe_am=not.is.null`, { method: 'PATCH', body: JSON.stringify({ freigabe_von: null, freigabe_am: null }) }).catch(() => undefined)
async function signiere(pfad: string, download?: string): Promise<string> {
  const sign = await fetch(`${url}/storage/v1/object/sign/${BUCKET}/${pfadTeil(pfad)}`, { method: 'POST', headers, body: JSON.stringify({ expiresIn: 60, ...(download ? { download } : {}) }) })
  if (!sign.ok) throw new Error(await sign.text())
  return `${url}/storage/v1${(await sign.json()).signedURL}`
}

function kopfFelder(roh: any): { werte: Record<string, unknown>; fehler?: string } {
  const w: Record<string, unknown> = {}
  if (roh.titel !== undefined) { const t = kurz(roh.titel, 200); if (!t) return { werte: w, fehler: 'Der Titel darf nicht leer sein.' }; w.titel = t }
  for (const f of ['vergabenummer', 'auftraggeber', 'massnahme', 'leistung'] as const) if (roh[f] !== undefined) w[f] = kurz(roh[f], 300) || null
  if (roh.customer_id !== undefined) {
    const c = String(roh.customer_id || '')
    if (c && !UUID.test(c)) return { werte: w, fehler: 'Der Kunde ist ungültig.' }
    w.customer_id = c || null
  }
  if (roh.notiz !== undefined) w.notiz = String(roh.notiz ?? '').slice(0, 4000).trim() || null
  if (roh.angebotsfrist !== undefined) { const s = String(roh.angebotsfrist || ''); if (s && !istZeitpunkt(s)) return { werte: w, fehler: 'Die Angebotsfrist ist kein gültiger Zeitpunkt.' }; w.angebotsfrist = s ? s.slice(0, 16) : null }
  if (roh.bindefrist !== undefined) { const s = String(roh.bindefrist || ''); if (s && !istDatum(s)) return { werte: w, fehler: 'Die Bindefrist ist kein gültiges Datum.' }; w.bindefrist = s || null }
  if (roh.plattform_url !== undefined) {
    const s = String(roh.plattform_url || '').trim()
    if (s) { let ok = false; try { ok = new URL(s).protocol === 'https:' } catch { ok = false } if (!ok || s.length > 500) return { werte: w, fehler: 'Die Adresse der Vergabeplattform muss mit https:// beginnen.' } }
    w.plattform_url = s || null
  }
  if (roh.status !== undefined) { if (!(AUSSCHREIBUNG_STATUS as readonly string[]).includes(roh.status)) return { werte: w, fehler: 'Status ungültig.' }; w.status = roh.status }
  return { werte: w }
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  const p = new URL(req.url).searchParams
  try {
    const belegId = p.get('beleg') || ''
    if (belegId) {
      if (!UUID.test(belegId)) return fehler('Ausschreibung ungültig.')
      const a = (await rest(`ausschreibungen?id=eq.${belegId}&select=beleg_pfad,beleg_name`))[0]
      if (!a?.beleg_pfad) return fehler('Zu dieser Ausschreibung ist kein Abgabebeleg hinterlegt.', 404)
      return NextResponse.json({ success: true, url: await signiere(a.beleg_pfad), name: a.beleg_name })
    }
    const dateiId = p.get('datei') || ''
    if (dateiId) {
      if (!UUID.test(dateiId)) return fehler('Datei ungültig.')
      if (p.get('fassung') === 'ausgefuellt') {
        const f = (await rest(`ausschreibung_dateien?id=eq.${dateiId}&select=ausgefuellt_pfad,ausgefuellt_name`).catch(() => null))?.[0]
        if (!f?.ausgefuellt_pfad) return fehler('Zu dieser Unterlage ist keine ausgefüllte Fassung hinterlegt.', 404)
        return NextResponse.json({ success: true, url: await signiere(f.ausgefuellt_pfad, p.get('laden') ? f.ausgefuellt_name : undefined), name: f.ausgefuellt_name })
      }
      const d = (await rest(`ausschreibung_dateien?id=eq.${dateiId}&select=pfad,name,hochgeladen`))[0]
      if (!d) return fehler('Datei nicht gefunden.', 404)
      if (!d.hochgeladen) return fehler('Diese Datei wurde beim Import nicht vollständig hochgeladen.', 409)
      return NextResponse.json({ success: true, url: await signiere(d.pfad, p.get('laden') ? d.name : undefined), name: d.name })
    }
    const id = p.get('id') || ''
    if (id) {
      if (!UUID.test(id)) return fehler('Ausschreibung ungültig.')
      const a = (await rest(`ausschreibungen?id=eq.${filterWert(id)}&select=*`))[0]
      if (!a) return fehler('Ausschreibung nicht gefunden.', 404)
      const dateien = await rest(`ausschreibung_dateien?ausschreibung_id=eq.${filterWert(id)}&select=*&order=sortierung.asc,name.asc`)
      return NextResponse.json({ success: true, ausschreibung: a, dateien, rolle: rolle.role }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const liste = await rest('ausschreibungen?select=*&order=created_at.desc&limit=500')
    const dateien: any[] = liste.length ? await rest(`ausschreibung_dateien?select=ausschreibung_id,behandlung,abgabe,status&ausschreibung_id=in.(${liste.map((a: any) => a.id).join(',')})&limit=20000`) : []
    const je = new Map<string, any[]>()
    for (const d of dateien) { const l = je.get(d.ausschreibung_id) || []; l.push(d); je.set(d.ausschreibung_id, l) }
    return NextResponse.json({ success: true, ausschreibungen: liste.map((a: any) => ({ ...a, dateien: je.get(a.id) || [] })) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return migrationOder(err, 'ausschreibungen GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const body = await req.json().catch(() => ({}))
    if (body.aktion === 'hochgeladen') {
      const ids: string[] = (Array.isArray(body.ids) ? body.ids : []).filter((x: unknown) => typeof x === 'string' && UUID.test(x)).slice(0, LIMITS.dateien)
      if (!ids.length) return fehler('Keine Dateien angegeben.')
      await rest(`ausschreibung_dateien?id=in.(${ids.join(',')})`, { method: 'PATCH', body: JSON.stringify({ hochgeladen: true, updated_at: new Date().toISOString() }) })
      return NextResponse.json({ success: true })
    }
    if (body.aktion === 'datei_entfernen') {
      const dateiId = String(body.datei_id || '')
      if (!UUID.test(dateiId)) return fehler('Datei ungültig.')
      let d: any
      try { d = (await rest(`ausschreibung_dateien?id=eq.${dateiId}&select=id,ausschreibung_id,pfad,ausgefuellt_pfad`))[0] } catch (err) {
        if (!/ausgefuellt_/.test(String((err as Error)?.message)) || !spalteFehlt(String((err as Error)?.message))) throw err
        d = (await rest(`ausschreibung_dateien?id=eq.${dateiId}&select=id,ausschreibung_id,pfad`))[0] // vor Phase 178 ohne ausgefüllte Fassung
      }
      if (!d) return fehler('Datei nicht gefunden.', 404)
      await rest(`ausschreibung_dateien?id=eq.${dateiId}`, { method: 'DELETE' })
      const pfade = [d.pfad, d.ausgefuellt_pfad].filter(Boolean)
      if (pfade.length) await fetch(`${url}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers, body: JSON.stringify({ prefixes: pfade }) }).catch(() => undefined)
      await hebeFreigabeAuf(d.ausschreibung_id)
      return NextResponse.json({ success: true })
    }
    if (body.aktion === 'ausgefuellt' || body.aktion === 'ausgefuellt_fertig' || body.aktion === 'ausgefuellt_entfernen') {
      const dateiId = String(body.datei_id || '')
      if (!UUID.test(dateiId)) return fehler('Datei ungültig.')
      let d: any
      try { d = (await rest(`ausschreibung_dateien?id=eq.${dateiId}&select=id,ausschreibung_id,ausgefuellt_pfad`))[0] } catch (err) { if (spalteFehlt(String((err as Error)?.message))) return fehler(MIGRATION_178, 503); throw err }
      if (!d) return fehler('Datei nicht gefunden.', 404)
      const loescheAlt = (pfad: string | null | undefined, neu?: string) => (pfad && pfad !== neu ? fetch(`${url}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers, body: JSON.stringify({ prefixes: [pfad] }) }).catch(() => undefined) : undefined)
      const jetzt = new Date().toISOString()
      if (body.aktion === 'ausgefuellt_entfernen') {
        const z = await rest(`ausschreibung_dateien?id=eq.${dateiId}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ausgefuellt_pfad: null, ausgefuellt_name: null, ausgefuellt_groesse: null, ausgefuellt_am: null, status: 'in_arbeit', updated_at: jetzt }) })
        await loescheAlt(d.ausgefuellt_pfad)
        await hebeFreigabeAuf(d.ausschreibung_id)
        return NextResponse.json({ success: true, datei: z[0] })
      }
      const name = kurz(body.name, LIMITS.name), e = endung(name)
      if (!name || !(AUSGEFUELLT_ENDUNGEN as readonly string[]).includes(e)) return fehler('Die ausgefüllte Fassung muss eine PDF- oder Bilddatei sein (PDF, PNG, JPG).')
      if (body.aktion === 'ausgefuellt') {
        const groesse = Math.round(Number(body.groesse))
        if (!Number.isFinite(groesse) || groesse <= 0) return fehler('Die Datei ist leer.')
        if (groesse > AUSGEFUELLT_MAX) return fehler('Die Datei ist zu groß (höchstens 20 MB).')
        const pfad = `${d.ausschreibung_id}/ausgefuellt-${crypto.randomUUID()}.${e}`
        const r = await fetch(`${url}/storage/v1/object/upload/sign/${BUCKET}/${pfadTeil(pfad)}`, { method: 'POST', headers, body: '{}' })
        if (!r.ok) throw new Error(await r.text())
        const token = new URL((await r.json()).url, url).searchParams.get('token')
        if (!token) throw new Error('Kein Upload-Token erhalten')
        return NextResponse.json({ success: true, bucket: BUCKET, pfad, token })
      }
      const pfad = String(body.pfad || '')
      if (!new RegExp(`^${d.ausschreibung_id}/ausgefuellt-[0-9a-f-]{36}\\.(${AUSGEFUELLT_ENDUNGEN.join('|')})$`).test(pfad)) return fehler('Datei ungültig.')
      try { await signiere(pfad) } catch { return fehler('Die Datei wurde nicht vollständig hochgeladen. Bitte erneut versuchen.', 409) }
      const groesse = Math.max(0, Math.round(Number(body.groesse)) || 0)
      const z = await rest(`ausschreibung_dateien?id=eq.${dateiId}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ausgefuellt_pfad: pfad, ausgefuellt_name: name, ausgefuellt_groesse: groesse, ausgefuellt_am: jetzt, status: 'fertig', nicht_noetig_grund: null, updated_at: jetzt }) })
      await loescheAlt(d.ausgefuellt_pfad, pfad)
      // jede Änderung an einer Unterlage hebt eine erteilte Freigabe auf
      await hebeFreigabeAuf(d.ausschreibung_id)
      return NextResponse.json({ success: true, datei: z[0] })
    }
    if (body.aktion === 'datei_hinzu') {
      if (!UUID.test(String(body.id))) return fehler('Ausschreibung ungültig.')
      const roh: { name?: unknown; groesse?: unknown }[] = Array.isArray(body.dateien) ? body.dateien : []
      if (!roh.length) return fehler('Keine Dateien angegeben.')
      if (roh.length > 20) return fehler('Bitte höchstens 20 Dateien auf einmal hinzufügen.')
      const vorhanden = await rest(`ausschreibungen?id=eq.${body.id}&select=id`)
      if (!vorhanden?.[0]) return fehler('Ausschreibung nicht gefunden.', 404)
      const bisher = await rest(`ausschreibung_dateien?ausschreibung_id=eq.${body.id}&select=sortierung,groesse`)
      if ((bisher?.length ?? 0) + roh.length > LIMITS.dateien) return fehler(`Zu viele Dateien (höchstens ${LIMITS.dateien} je Ausschreibung).`)
      let summe = (bisher || []).reduce((t: number, x: { groesse?: unknown }) => t + (Number(x.groesse) || 0), 0)
      let sort = (bisher || []).reduce((m: number, x: { sortierung?: unknown }) => Math.max(m, Number(x.sortierung) || 0), 0)
      const zeilen = roh.map((d) => {
        const name = kurz(d?.name, LIMITS.name), groesse = Math.round(Number(d?.groesse))
        if (!name || !Number.isFinite(groesse) || groesse <= 0) throw new Error('EINGABE:Eine Datei hat keinen Namen oder keine Größe.')
        if (groesse > LIMITS.dateiBytes) throw new Error(`EINGABE:„${name}“ ist zu groß (höchstens 50 MB je Datei).`)
        summe += groesse
        const o = ordneEin(name, '', 0)
        return { name, ordner: '', groesse, kategorie: o.kategorie, behandlung: o.behandlung, abgabe: o.abgabe, separat: o.separat, formblatt: o.formblatt, felder: 0, hinweis: kurz(o.hinweis, 300) || null, sortierung: ++sort }
      })
      if (summe > LIMITS.gesamtBytes) return fehler('Die Ausschreibung wäre zu groß (höchstens 400 MB insgesamt).')
      const mitPfad = zeilen.map((z) => { const id = crypto.randomUUID(); const e = endung(z.name).replace(/[^a-z0-9]/g, '').slice(0, 8); return { id, ausschreibung_id: body.id, ...z, pfad: `${body.id}/${id}${e ? '.' + e : ''}` } })
      await rest('ausschreibung_dateien', { method: 'POST', body: JSON.stringify(mitPfad) })
      try {
        const uploads = await Promise.all(mitPfad.map(async (z) => {
          const r = await fetch(`${url}/storage/v1/object/upload/sign/${BUCKET}/${pfadTeil(z.pfad)}`, { method: 'POST', headers, body: '{}' })
          if (!r.ok) throw new Error(await r.text())
          const token = new URL((await r.json()).url, url).searchParams.get('token')
          if (!token) throw new Error('Kein Upload-Token erhalten')
          return { id: z.id, pfad: z.pfad, token }
        }))
        // neue Unterlage: eine erteilte Freigabe gilt nicht mehr
        await hebeFreigabeAuf(String(body.id))
        return NextResponse.json({ success: true, bucket: BUCKET, uploads })
      } catch (err) {
        await rest(`ausschreibung_dateien?id=in.(${mitPfad.map((z) => z.id).join(',')})`, { method: 'DELETE' }).catch(() => undefined)
        throw err
      }
    }
    if (body.aktion === 'beleg' || body.aktion === 'beleg_fertig') {
      const id = String(body.id || '')
      if (!UUID.test(id)) return fehler('Ausschreibung ungültig.')
      const a = (await rest(`ausschreibungen?id=eq.${filterWert(id)}&select=id,beleg_pfad,abgegeben_am`))[0]
      if (!a) return fehler('Ausschreibung nicht gefunden.', 404)
      const name = kurz(body.name, LIMITS.name), e = endung(name)
      if (!name || !BELEG_ENDUNGEN.includes(e)) return fehler('Der Abgabebeleg muss eine PDF- oder Bilddatei sein (PDF, PNG, JPG).')
      if (body.aktion === 'beleg') {
        const groesse = Math.round(Number(body.groesse))
        if (!Number.isFinite(groesse) || groesse <= 0) return fehler('Die Datei ist leer.')
        if (groesse > BELEG_MAX) return fehler('Der Abgabebeleg ist zu groß (höchstens 20 MB).')
        const pfad = `${id}/beleg-${crypto.randomUUID()}.${e}`
        const r = await fetch(`${url}/storage/v1/object/upload/sign/${BUCKET}/${pfadTeil(pfad)}`, { method: 'POST', headers, body: '{}' })
        if (!r.ok) throw new Error(await r.text())
        const token = new URL((await r.json()).url, url).searchParams.get('token')
        if (!token) throw new Error('Kein Upload-Token erhalten')
        return NextResponse.json({ success: true, bucket: BUCKET, pfad, token })
      }
      const pfad = String(body.pfad || '')
      if (!new RegExp(`^${id}/beleg-[0-9a-f-]{36}\\.(${BELEG_ENDUNGEN.join('|')})$`).test(pfad)) return fehler('Beleg ungültig.')
      // liegt die Datei wirklich im Speicher?
      try { await signiere(pfad) } catch { return fehler('Der Abgabebeleg wurde nicht vollständig hochgeladen. Bitte erneut versuchen.', 409) }
      const jetzt = new Date().toISOString()
      const z = await rest(`ausschreibungen?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ beleg_pfad: pfad, beleg_name: name, status: 'abgegeben', abgegeben_am: a.abgegeben_am || jetzt, updated_at: jetzt }) })
      // ein ersetzter Beleg wird aus dem Speicher entfernt
      if (a.beleg_pfad && a.beleg_pfad !== pfad) await fetch(`${url}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers, body: JSON.stringify({ prefixes: [a.beleg_pfad] }) }).catch(() => undefined)
      return NextResponse.json({ success: true, ausschreibung: z[0] })
    }
    if (body.aktion !== 'anlegen') return fehler('Unbekannte Aktion.')

    const k = kopfFelder({ titel: body.kopf?.titel, vergabenummer: body.kopf?.vergabenummer ?? '', auftraggeber: body.kopf?.auftraggeber ?? '', massnahme: body.kopf?.massnahme ?? '', leistung: body.kopf?.leistung ?? '', angebotsfrist: body.kopf?.angebotsfrist ?? '', bindefrist: body.kopf?.bindefrist ?? '' })
    if (k.fehler) return fehler(k.fehler)
    if (!k.werte.titel) return fehler('Der Titel fehlt.')
    const roh: any[] = Array.isArray(body.dateien) ? body.dateien : []
    if (!roh.length) return fehler('Das Paket enthält keine Dateien.')
    if (roh.length > LIMITS.dateien) return fehler(`Zu viele Dateien (höchstens ${LIMITS.dateien}).`)
    let summe = 0
    const zeilen = roh.map((d, i) => {
      const name = kurz(d?.name, LIMITS.name), groesse = Math.round(Number(d?.groesse))
      if (!name || !Number.isFinite(groesse) || groesse <= 0) throw new Error('EINGABE:Eine Datei hat keinen Namen oder keine Größe.')
      if (groesse > LIMITS.dateiBytes) throw new Error(`EINGABE:„${name}“ ist zu groß (höchstens 50 MB je Datei).`)
      summe += groesse
      return {
        name, ordner: kurz(d?.ordner, 300), groesse,
        kategorie: wahl(d?.kategorie, KATEGORIEN, 'sonstiges'), behandlung: wahl(d?.behandlung, BEHANDLUNGEN, 'lesen'), abgabe: wahl(d?.abgabe, ABGABEN, 'keine'),
        separat: d?.separat === true, formblatt: kurz(d?.formblatt, 10) || null, felder: Math.max(0, Math.min(100000, Math.round(Number(d?.felder)) || 0)), hinweis: kurz(d?.hinweis, 300) || null, sortierung: i,
      }
    })
    if (summe > LIMITS.gesamtBytes) return fehler('Das Paket ist zu groß (höchstens 400 MB).')

    const a = (await rest('ausschreibungen', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...k.werte, paket_name: kurz(body.kopf?.paket_name, 200) || null, created_by: rolle.userId }) }))[0]
    try {
      const mitPfad = zeilen.map((z) => { const id = crypto.randomUUID(); const e = endung(z.name).replace(/[^a-z0-9]/g, '').slice(0, 8); return { id, ausschreibung_id: a.id, ...z, pfad: `${a.id}/${id}${e ? '.' + e : ''}` } })
      await rest('ausschreibung_dateien', { method: 'POST', body: JSON.stringify(mitPfad) })
      const uploads = await Promise.all(mitPfad.map(async (z) => {
        const r = await fetch(`${url}/storage/v1/object/upload/sign/${BUCKET}/${pfadTeil(z.pfad)}`, { method: 'POST', headers, body: '{}' })
        if (!r.ok) throw new Error(await r.text())
        const token = new URL((await r.json()).url, url).searchParams.get('token')
        if (!token) throw new Error('Kein Upload-Token erhalten')
        return { id: z.id, pfad: z.pfad, token }
      }))
      return NextResponse.json({ success: true, id: a.id, bucket: BUCKET, uploads })
    } catch (err) {
      await rest(`ausschreibungen?id=eq.${a.id}`, { method: 'DELETE' }).catch(() => undefined)
      throw err
    }
  } catch (err) {
    const m = String((err as Error)?.message ?? '')
    if (m.startsWith('EINGABE:')) return fehler(m.slice(8))
    if (/bucket/i.test(m) && /not found/i.test(m)) return fehler(MIGRATION, 503)
    return migrationOder(err, 'ausschreibungen POST')
  }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const body = await req.json().catch(() => ({}))
    const jetzt = new Date().toISOString()
    if (body.datei_id) {
      if (!UUID.test(body.datei_id)) return fehler('Datei ungültig.')
      const w: Record<string, unknown> = {}
      if (body.kategorie !== undefined) { if (!(KATEGORIEN as readonly string[]).includes(body.kategorie)) return fehler('Kategorie ungültig.'); w.kategorie = body.kategorie }
      if (body.behandlung !== undefined) { if (!(BEHANDLUNGEN as readonly string[]).includes(body.behandlung)) return fehler('Behandlung ungültig.'); w.behandlung = body.behandlung }
      if (body.abgabe !== undefined) { if (!(ABGABEN as readonly string[]).includes(body.abgabe)) return fehler('Abgabe ungültig.'); w.abgabe = body.abgabe }
      if (body.status !== undefined) {
        if (!(DATEI_STATUS as readonly string[]).includes(body.status)) return fehler('Status ungültig.')
        w.status = body.status
        // „nicht nötig“ nur mit Begründung; bei jedem anderen Stand entfällt sie
        if (body.status === 'nicht_noetig') { const grund = kurz(body.nicht_noetig_grund, 300); if (grund.length < 3) return fehler('Bitte kurz begründen, warum diese Unterlage nicht nötig ist.'); w.nicht_noetig_grund = grund }
      }
      if (body.separat !== undefined) w.separat = body.separat === true
      if (body.hinweis !== undefined) w.hinweis = kurz(body.hinweis, 300) || null
      if (body.summe_netto !== undefined) { const n = body.summe_netto === null ? null : Number(body.summe_netto); if (n !== null && (!Number.isFinite(n) || n < 0 || n > 1e11)) return fehler('Summe ungültig.'); w.summe_netto = n === null ? null : Math.round(n * 100) / 100 }
      if (body.werte !== undefined) {
        // Formularwerte: Feldnummer → Text bzw. angekreuzt
        const roh = body.werte && typeof body.werte === 'object' && !Array.isArray(body.werte) ? Object.entries(body.werte as Record<string, unknown>) : null
        if (!roh || roh.length > 3000) return fehler('Formularwerte ungültig.')
        const werte: Record<string, string | boolean> = {}
        for (const [k, v] of roh) {
          if (!/^\d{1,5}$/.test(k)) return fehler('Formularwerte ungültig.')
          if (typeof v === 'boolean') werte[k] = v
          else if (typeof v === 'string') werte[k] = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 5000)
          else return fehler('Formularwerte ungültig.')
        }
        w.werte = werte
      }
      if (!Object.keys(w).length) return fehler('Nichts zu ändern.')
      // „Nur Information“ hat keine Abgabe
      if (w.behandlung === 'lesen') { w.abgabe = 'keine'; w.separat = false }
      const patch = (werte: Record<string, unknown>) => rest(`ausschreibung_dateien?id=eq.${body.datei_id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...werte, updated_at: jetzt }) })
      let z: any[]
      if (w.status !== undefined && w.status !== 'nicht_noetig') {
        // Begründung leeren; vor Phase 174 gibt es die Spalte nicht, dann ohne sie speichern
        try { z = await patch({ ...w, nicht_noetig_grund: null }) } catch (err) { if (!spalteFehlt(String((err as Error)?.message))) throw err; z = await patch(w) }
      } else z = await patch(w)
      if (!z?.[0]) return fehler('Datei nicht gefunden.', 404)
      // Jede Änderung an einer Unterlage hebt eine erteilte Freigabe auf
      await hebeFreigabeAuf(z[0].ausschreibung_id)
      return NextResponse.json({ success: true, datei: z[0] })
    }
    if (!UUID.test(String(body.id || ''))) return fehler('Ausschreibung ungültig.')
    const k = kopfFelder(body)
    if (k.fehler) return fehler(k.fehler)
    if (body.freigabe !== undefined) {
      if (rolle.role !== 'admin') return fehler('Freigeben darf nur die Geschäftsführung (Rolle Admin).', 403)
      if (body.freigabe === true) {
        const p = (await rest(`profiles?id=eq.${rolle.userId}&select=full_name,email`).catch(() => []))?.[0]
        k.werte.freigabe_von = kurz(p?.full_name || p?.email || 'Admin', 120); k.werte.freigabe_am = jetzt
      } else { k.werte.freigabe_von = null; k.werte.freigabe_am = null }
    }
    if (k.werte.status === 'abgegeben') {
      const alt = (await rest(`ausschreibungen?id=eq.${body.id}&select=*`))[0]
      if (alt && 'abgegeben_am' in alt && !alt.abgegeben_am) k.werte.abgegeben_am = jetzt
    }
    if (!Object.keys(k.werte).length) return fehler('Nichts zu ändern.')
    const z = await rest(`ausschreibungen?id=eq.${body.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...k.werte, updated_at: jetzt }) })
    if (!z?.[0]) return fehler('Ausschreibung nicht gefunden.', 404)
    return NextResponse.json({ success: true, ausschreibung: z[0] })
  } catch (err) { return migrationOder(err, 'ausschreibungen PATCH') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!UUID.test(id)) return fehler('Ausschreibung ungültig.')
    const dateien: { pfad: string }[] = await rest(`ausschreibung_dateien?ausschreibung_id=eq.${filterWert(id)}&select=pfad`)
    const beleg = (await rest(`ausschreibungen?id=eq.${filterWert(id)}&select=*`).catch(() => []))?.[0]?.beleg_pfad
    if (beleg) dateien.push({ pfad: beleg })
    // erst die Dateien im Speicher, dann die Zeilen (die Dateizeilen fallen mit der Ausschreibung weg)
    for (let i = 0; i < dateien.length; i += 100) {
      await fetch(`${url}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers, body: JSON.stringify({ prefixes: dateien.slice(i, i + 100).map((d) => d.pfad) }) }).catch(() => undefined)
    }
    await rest(`ausschreibungen?id=eq.${filterWert(id)}`, { method: 'DELETE' })
    return NextResponse.json({ success: true })
  } catch (err) { return migrationOder(err, 'ausschreibungen DELETE') }
}
