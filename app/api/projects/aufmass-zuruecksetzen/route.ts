import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { unauthorizedResponse, serverErrorResponse } from '@/lib/auth';
import { zuruecksetzenGesperrt, zurueckgesetzteDaten } from '@/lib/aufmass-zuruecksetzen';

// ============================================================
// SCAFFOLD OS – Aufmaß zurücksetzen
//
// POST { id } → leert das Aufmaß eines Projekts (Schritt 2–6, Berechnung,
// Scan-/Plan-Auswertungen). Kunde, Baustelle und Termine bleiben.
// Vorher wird der bisherige Stand als Version gesichert, damit er
// nicht verloren ist. Regeln: lib/aufmass-zuruecksetzen.ts
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };

// Wer ein Aufmaß bearbeiten darf, aber ohne einfache Mitarbeiter
const ROLLEN = ['admin', 'disponent', 'bauleiter'];

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return unauthorizedResponse();
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    if (!profile?.role || !ROLLEN.includes(profile.role)) {
      return NextResponse.json({ success: false, error: 'Keine Berechtigung, dieses Aufmaß zurückzusetzen.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 });
    }

    const cur = await fetch(`${url}/rest/v1/projects?id=eq.${id}&select=data,name,adresse,status`, { headers });
    if (!cur.ok) throw new Error(await cur.text());
    const rows = await cur.json();
    if (!rows?.length) return NextResponse.json({ success: false, error: 'Projekt nicht gefunden.' }, { status: 404 });
    const bisher = rows[0];

    const grund = zuruecksetzenGesperrt(bisher);
    if (grund) return NextResponse.json({ success: false, code: 'ZURUECKSETZEN_GESPERRT', error: grund }, { status: 409 });

    // Alten Stand als Version sichern (best effort, wie beim bewussten Speichern)
    try {
      if (bisher.data && Object.keys(bisher.data).length > 0) {
        const cnt = await fetch(`${url}/rest/v1/project_versions?project_id=eq.${id}&select=version_number&order=version_number.desc&limit=1`, { headers });
        const cntRows = cnt.ok ? await cnt.json() : [];
        await fetch(`${url}/rest/v1/project_versions`, {
          method: 'POST', headers,
          body: JSON.stringify({ project_id: id, version_number: (cntRows?.[0]?.version_number || 0) + 1, name: bisher.name, adresse: bisher.adresse, data: bisher.data }),
        });
      }
    } catch { /* Sicherung ist best effort */ }

    const neu = zurueckgesetzteDaten(bisher.data);
    const upd = await fetch(`${url}/rest/v1/projects?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ data: neu }) });
    if (!upd.ok) throw new Error(await upd.text());
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverErrorResponse(err);
  }
}
