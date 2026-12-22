import { NextRequest, NextResponse } from 'next/server'
import { pruefeRolle, serverErrorResponse } from '@/lib/auth'
import { LIMITS, STATUS, bereinigePositionen, naechsteNummer, rechne } from '@/lib/freies-angebot'
import { naechsteNummerServer } from '@/lib/nummernkreise-server'
import { setzePhaseBeauftragt } from '@/lib/angebot-annahme'
import { filterWert } from '@/lib/filter-wert'
import { sicherungNoetig } from '@/lib/freies-angebot-fassung'

// ============================================================
// SCAFFOLD OS – Freie Angebote (Admin + Disposition): Angebot ohne Aufmaß mit frei geschriebenen Positionen
//
// GET                 → Liste (neueste zuerst) mit Kundenname und Baustelle; ?customer_id=… bzw. ?project_id=… filtert
// GET ?id=…           → ein Angebot mit Kunde und Baustelle
// GET ?projekte_von=… → Baustellen eines Kunden (zum Zuordnen)
// POST { … }          → anlegen; ohne Nummer wird die nächste freie des Jahres vergeben (Muster AN26/0001)
// PATCH { id, … }     → ändern; { id, rechnung_hinzu: { id, nummer } } merkt eine aus dem Angebot erstellte Rechnung
// DELETE ?id=…        → löschen
// Die Angebotsnummer kommt aus dem Nummernkreis für Angebote (Einstellungen); ist keiner eingerichtet, zählt die Software je Jahr selbst.
// Wird ein Angebot angenommen, bekommt es Datum und – falls noch keine da ist – die Nummer der Auftragsbestätigung aus dem Nummernkreis.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const ROLLEN = ['admin', 'disponent']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status })
const MIGRATION = 'Die Datenbank-Erweiterung für freie Angebote fehlt noch (SQL phase-175-freie-angebote.sql im Supabase SQL Editor ausführen).'
const MIGRATION_176 = 'Die Datenbank-Erweiterung für Annahme und Auftragsbestätigung fehlt noch (SQL phase-176-freie-angebote-auftrag.sql im Supabase SQL Editor ausführen).'
const spalteFehlt = (t: string) => /PGRST204|42703|column .* does not exist|Could not find the '/i.test(t)
const tabelleFehlt = (t: string) => /PGRST205|schema cache|relation "?(public\.)?freie_angebote"? does not exist/i.test(t)
const istDatum = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
const text = (v: unknown, max: number) => String(v ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim().slice(0, max)
const MIT = '*,customers(*),projects(id,name,adresse)'

async function rest(pfad: string, init?: RequestInit): Promise<any> {
  const r = await fetch(`${url}/rest/v1/${pfad}`, { ...init, headers: { ...headers, ...(init?.headers || {}) }, cache: 'no-store' })
  if (!r.ok) throw new Error(await r.text())
  return r.status === 204 ? null : r.json().catch(() => null)
}
const antwortFehler = (err: unknown, wo: string) => { const t = String((err as Error)?.message ?? err); return tabelleFehlt(t) ? fehler(MIGRATION, 503) : spalteFehlt(t) ? fehler(MIGRATION_176, 503) : serverErrorResponse(err, wo) }

/** Liest die änderbaren Felder aus der Anfrage. */
function felder(b: Record<string, unknown>): { werte: Record<string, unknown>; fehler?: string } {
  const w: Record<string, unknown> = {}
  if ('nummer' in b) w.nummer = text(b.nummer, 40).replace(/\s+/g, ' ')
  for (const f of ['customer_id', 'project_id'] as const) if (f in b) { const v = b[f]; if (v && !UUID.test(String(v))) return { werte: w, fehler: f === 'customer_id' ? 'Kunde ungültig.' : 'Baustelle ungültig.' }; w[f] = v ? String(v) : null }
  if ('objekt' in b) w.objekt = text(b.objekt, LIMITS.kurz) || null
  if ('sachbearbeiter' in b) w.sachbearbeiter = text(b.sachbearbeiter, 600) || null
  if ('einleitung' in b) w.einleitung = text(b.einleitung, LIMITS.lang) || null
  if ('schlusstext' in b) w.schlusstext = text(b.schlusstext, 20000) || null
  if ('zahlungsbedingung' in b) w.zahlungsbedingung = text(b.zahlungsbedingung, LIMITS.zahlung) || null
  if ('datum' in b) { const d = text(b.datum, 10); if (!istDatum(d)) return { werte: w, fehler: 'Das Datum ist ungültig.' }; w.datum = d }
  if ('gueltig_bis' in b) { const d = text(b.gueltig_bis, 10); if (d && !istDatum(d)) return { werte: w, fehler: '„Gültig bis“ ist kein gültiges Datum.' }; w.gueltig_bis = d || null }
  if ('ust_satz' in b) { const n = Number(String(b.ust_satz).replace(',', '.')); if (!Number.isFinite(n) || n < 0 || n > 30) return { werte: w, fehler: 'Der Umsatzsteuersatz muss zwischen 0 und 30 % liegen.' }; w.ust_satz = Math.round(n * 100) / 100 }
  if ('status' in b) { if (!(STATUS as readonly string[]).includes(String(b.status))) return { werte: w, fehler: 'Status ungültig.' }; w.status = b.status }
  // Wie wurde der Auftrag erteilt (Abfrage vor „angenommen“): Art, wer, wann, Notiz
  if ('annahme_art' in b) { const a = text(b.annahme_art, 20); w.annahme_art = ['email', 'telefon', 'persoenlich', 'schriftlich'].includes(a) ? a : null }
  if ('annahme_durch' in b) w.annahme_durch = text(b.annahme_durch, 120) || null
  if ('annahme_notiz' in b) w.annahme_notiz = text(b.annahme_notiz, 1000) || null
  if ('annahme_datum' in b) { const d = text(b.annahme_datum, 10); if (d && !istDatum(d)) return { werte: w, fehler: 'Das Datum der Auftragserteilung ist ungültig.' }; w.annahme_datum = d || null }
  if ('mengen_ca' in b) w.mengen_ca = b.mengen_ca === true
  if ('mietbedingungen' in b) w.mietbedingungen = b.mietbedingungen === true
  if ('bestellnummer' in b) w.bestellnummer = text(b.bestellnummer, 80) || null
  if (b.ab_erstellt === true) w.ab_erstellt_am = new Date().toISOString()
  if ('positionen' in b) { const p = bereinigePositionen(b.positionen); if (!p.ok) return { werte: w, fehler: p.fehler }; w.positionen = p.positionen; w.netto = rechne(p.positionen, 0).nettoCent / 100 }
  return { werte: w }
}
/** Gibt es die Nummer schon bei einem anderen Angebot? */
async function nummerVergeben(nummer: string, ausser?: string): Promise<boolean> {
  const z = await rest(`freie_angebote?nummer=eq.${encodeURIComponent(nummer)}&select=id${ausser ? `&id=neq.${ausser}` : ''}&limit=1`)
  return z.length > 0
}

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  const p = new URL(req.url).searchParams
  try {
    const kunde = p.get('projekte_von') || ''
    if (kunde) {
      if (!UUID.test(kunde)) return fehler('Kunde ungültig.')
      return NextResponse.json({ success: true, projekte: await rest(`projects?customer_id=eq.${kunde}&select=id,name,adresse,created_at,ap_name:data->step1->>ansprechpartnerName,ap_email:data->step1->>ansprechpartnerEmail,ap_tel:data->step1->>ansprechpartnerTelefon&order=created_at.desc&limit=500`) })
    }
    const id = p.get('id') || ''
    if (id) {
      if (!UUID.test(id)) return fehler('Angebot ungültig.')
      const a = (await rest(`freie_angebote?id=eq.${filterWert(id)}&select=${MIT}`))[0]
      if (!a) return fehler('Angebot nicht gefunden.', 404)
      return NextResponse.json({ success: true, angebot: a }, { headers: { 'Cache-Control': 'no-store' } })
    }
    // Liste, wahlweise nur für einen Kunden oder eine Baustelle (Kundenakte)
    let filter = ''
    for (const f of ['customer_id', 'project_id'] as const) { const v = p.get(f) || ''; if (v) { if (!UUID.test(v)) return fehler('Filter ungültig.'); filter += `&${f}=eq.${v}` } }
    const liste = await rest(`freie_angebote?select=*,customers(id,name,street,zip,city),projects(name)${filter}&order=created_at.desc&limit=1000`)
    return NextResponse.json({ success: true, angebote: liste }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) { return antwortFehler(err, 'freie-angebote GET') }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const f = felder({ positionen: [], ...b })
    if (f.fehler) return fehler(f.fehler)
    delete f.werte.status
    const jahr = Number(String(f.werte.datum || new Date().toISOString()).slice(0, 4))
    if (!f.werte.nummer) {
      // zuerst der Nummernkreis für Angebote; ohne ihn (oder bei einer schon belegten Nummer) zählt die Software je Jahr selbst
      const ausKreis = await naechsteNummerServer('offer')
      if (ausKreis && !(await nummerVergeben(ausKreis))) f.werte.nummer = ausKreis
      else {
        const alle: { nummer: string }[] = await rest('freie_angebote?select=nummer&order=created_at.desc&limit=5000')
        f.werte.nummer = naechsteNummer(alle.map((x) => x.nummer), jahr)
      }
    } else if (await nummerVergeben(String(f.werte.nummer))) return fehler(`Die Angebotsnummer ${f.werte.nummer} ist schon vergeben.`, 409)
    const z = await rest(`freie_angebote?select=${MIT}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...f.werte, created_by: rolle.userId }) })
    return NextResponse.json({ success: true, angebot: z[0] })
  } catch (err) { return antwortFehler(err, 'freie-angebote POST') }
}

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const id = String(b.id || '')
    if (!UUID.test(id)) return fehler('Angebot ungültig.')
    const f = felder(b)
    if (f.fehler) return fehler(f.fehler)
    // Aus dem Angebot wurde eine Rechnung erstellt: Nummer merken (ein Angebot kann mehrere haben, z. B. Pauschale und später die Miete)
    const rh = b.rechnung_hinzu as { id?: unknown; nummer?: unknown } | undefined
    if (rh) {
      if (!UUID.test(String(rh.id || ''))) return fehler('Rechnung ungültig.')
      const alt = (await rest(`freie_angebote?id=eq.${filterWert(id)}&select=rechnungen`))[0]
      if (!alt) return fehler('Angebot nicht gefunden.', 404)
      const liste = Array.isArray(alt.rechnungen) ? alt.rechnungen as { id: string; nummer: string; datum: string }[] : []
      if (!liste.some((r) => r.id === String(rh.id))) liste.push({ id: String(rh.id), nummer: text(rh.nummer, 40), datum: new Date().toISOString().slice(0, 10) })
      f.werte.rechnungen = liste
    }
    if (!Object.keys(f.werte).length) return fehler('Nichts zu ändern.')
    if ('nummer' in f.werte) {
      if (!f.werte.nummer) return fehler('Die Angebotsnummer darf nicht leer sein.')
      if (await nummerVergeben(String(f.werte.nummer), id)) return fehler(`Die Angebotsnummer ${f.werte.nummer} ist schon vergeben.`, 409)
    }
    // Ändern sich die Positionen, nachdem das Angebot angenommen wurde, bleibt der Stand bei Annahme erhalten (Angebots-PDF, Vergleich).
    // Fehlt die Spalte noch (SQL phase-232), wird ohne diese Sicherung gespeichert.
    if ('positionen' in f.werte) {
      try {
        const alt = (await rest(`freie_angebote?id=eq.${filterWert(id)}&select=status,positionen,positionen_angebot`))[0]
        const stand = sicherungNoetig(alt, f.werte.positionen)
        if (stand) f.werte.positionen_angebot = stand
      } catch { /* Spalte fehlt noch oder Angebot nicht lesbar: ohne Sicherung weiter */ }
    }
    if (f.werte.status === 'angenommen') {
      // Annahme im Büro gesetzt: Zeitpunkt festhalten und die Nummer der Auftragsbestätigung vergeben (vor Phase 176 ohne beides)
      const alt = (await rest(`freie_angebote?id=eq.${filterWert(id)}&select=*`))[0]
      if (alt && 'angenommen_am' in alt) {
        if (!alt.angenommen_am) {
          const art = ({ email: 'per E-Mail', telefon: 'telefonisch', persoenlich: 'persönlich', schriftlich: 'schriftlich' } as Record<string, string>)[String(f.werte.annahme_art || '')]
          const d = f.werte.annahme_datum ? String(f.werte.annahme_datum) : ''
          f.werte.angenommen_am = d ? `${d}T12:00:00.000Z` : new Date().toISOString()
          f.werte.angenommen_von = [art ? `Auftrag ${art}` : 'von Hand gesetzt', f.werte.annahme_durch ? `durch ${f.werte.annahme_durch}` : ''].filter(Boolean).join(' ')
        }
        if (!alt.ab_nummer) { const nr = await naechsteNummerServer('order_confirm'); if (nr) f.werte.ab_nummer = nr }
      }
    }
    const patch = (werte: Record<string, unknown>) => rest(`freie_angebote?id=eq.${filterWert(id)}&select=${MIT}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...werte, updated_at: new Date().toISOString() }) })
    let z
    try { z = await patch(f.werte) } catch (e) {
      // Spalten für die Auftragserteilung fehlen (SQL phase-212 noch nicht ausgeführt): ohne sie speichern, die Annahme selbst geht trotzdem durch
      if (!spalteFehlt(String((e as Error)?.message ?? e)) || !Object.keys(f.werte).some((k) => k.startsWith('annahme_'))) throw e
      z = await patch(Object.fromEntries(Object.entries(f.werte).filter(([k]) => !k.startsWith('annahme_'))))
    }
    if (!z?.[0]) return fehler('Angebot nicht gefunden.', 404)
    // Angenommen: die Baustelle wird zum Auftrag (Phase „Beauftragt“), damit sie aus der Liste der Anfragen und Angebote in die Projekte wandert
    if (f.werte.status === 'angenommen' && z[0].project_id) await setzePhaseBeauftragt(String(z[0].project_id))
    return NextResponse.json({ success: true, angebot: z[0] })
  } catch (err) { return antwortFehler(err, 'freie-angebote PATCH') }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(ROLLEN)
  if (!rolle.ok) return rolle.response
  try {
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!UUID.test(id)) return fehler('Angebot ungültig.')
    await rest(`freie_angebote?id=eq.${filterWert(id)}`, { method: 'DELETE' })
    // Anlage (phase-200) mit aufräumen; ein Fehler hier ändert am Löschen nichts
    await fetch(`${url}/storage/v1/object/project-media/freie-angebote-anlagen/${id}.pdf`, { method: 'DELETE', headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => null)
    return NextResponse.json({ success: true })
  } catch (err) { return antwortFehler(err, 'freie-angebote DELETE') }
}
