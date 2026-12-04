import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { erkenneSchema, formatiere } from '@/lib/kundennummer';

// ============================================================
// SCAFFOLD OS – Kundennummern: Schema ablesen und Bestandskunden nummerieren
// GET  → erkanntes Schema, nächste Nummer, wie viele Kunden noch keine Nummer haben
// POST { aktion: 'vergeben' } → Kunden ohne Nummer der Reihe nach (älteste zuerst) nummerieren (nur Admin)
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };

async function rolle(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    return p?.role || null;
  } catch { return null; }
}

async function lade() {
  const r = await fetch(`${url}/rest/v1/customers?select=id,name,kundennummer,created_at&order=created_at.asc&limit=100000`, { headers });
  if (!r.ok) return null;
  return (await r.json()) as { id: string; name: string; kundennummer: string | null; created_at: string }[];
}

function auswertung(rows: { kundennummer: string | null }[]) {
  const nummern = rows.map((k) => k.kundennummer).filter((n): n is string => !!n && !!n.trim());
  const s = erkenneSchema(nummern);
  const doppelt = nummern.length - new Set(nummern).size;
  return {
    spalteDa: true,
    gesamt: rows.length,
    mitNummer: nummern.length,
    ohneNummer: rows.length - nummern.length,
    schema: { praefix: s.praefix, stellen: s.stellen, hoechste: s.hoechste, abgelesen: s.abgelesen, nichtLesbar: s.nichtLesbar },
    beispiel: nummern.slice(0, 3),
    naechste: formatiere(s, s.hoechste + 1),
    doppelt,
  };
}

export async function GET() {
  const r = await rolle();
  if (!r || !['admin', 'disponent'].includes(r)) return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });
  try {
    const rows = await lade();
    if (!rows) return NextResponse.json({ success: true, spalteDa: false });
    return NextResponse.json({ success: true, ...auswertung(rows) });
  } catch (err) { return serverErrorResponse(err); }
}

export async function POST(req: Request) {
  const r = await rolle();
  if (r !== 'admin') return NextResponse.json({ success: false, error: 'Nur der Admin darf Kundennummern vergeben.' }, { status: 403 });
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.aktion !== 'vergeben') return NextResponse.json({ success: false, error: 'Unbekannte Aktion.' }, { status: 400 });
    const rows = await lade();
    if (!rows) return NextResponse.json({ success: false, error: 'Bitte zuerst phase-kundennummer.sql in Supabase ausführen.' }, { status: 409 });
    const ohne = rows.filter((k) => !k.kundennummer || !k.kundennummer.trim());
    if (ohne.length === 0) return NextResponse.json({ success: true, vergeben: 0 });
    const s = erkenneSchema(rows.map((k) => k.kundennummer));
    let zahl = s.hoechste;
    let vergeben = 0;
    for (const k of ohne) {
      for (let versuch = 0; versuch < 3; versuch++) {
        zahl += 1;
        const res = await fetch(`${url}/rest/v1/customers?id=eq.${k.id}&kundennummer=is.null`, { method: 'PATCH', headers, body: JSON.stringify({ kundennummer: formatiere(s, zahl) }) });
        if (res.ok) { vergeben += 1; break; }
        const t = await res.text();
        if (!/duplicate|unique|23505/i.test(t)) throw new Error(t);
      }
    }
    return NextResponse.json({ success: true, vergeben });
  } catch (err) { return serverErrorResponse(err); }
}
