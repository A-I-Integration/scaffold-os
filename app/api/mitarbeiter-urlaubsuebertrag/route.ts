import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { pruefeUebertrag, URLAUB_RUNDUNG_SCHLUESSEL } from '@/lib/urlaub-uebertrag';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Resturlaub (Übertrag) und Rundung des Urlaubsanspruchs (nur Chef)
//
// GET    ?employee_id=…      → Überträge des Mitarbeiters + Betriebseinstellung „ganze Tage"
// POST   { employee_id, jahr, tage, notiz }   → Übertrag für ein Jahr setzen (überschreibt das Jahr)
// POST   { typ: 'rundung', ganz: boolean }    → Rundung des anteiligen Anspruchs für alle (halbe / ganze Tage)
// DELETE ?id=…               → Übertrag löschen
// Fehlt die Tabelle noch (SQL Phase 212), kommt tabelleFehlt:true statt eines Absturzes.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });
const tabelleFehlt = (t: string) => /employee_urlaubsuebertrag|42P01|PGRST205/.test(t);

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('employee_id') || '';
  if (!UUID.test(id)) return fehler('employee_id erforderlich');
  try {
    const [r, s] = await Promise.all([
      fetch(`${url}/rest/v1/employee_urlaubsuebertrag?employee_id=eq.${filterWert(id)}&select=id,jahr,tage,notiz&order=jahr.desc`, { headers }),
      fetch(`${url}/rest/v1/lohn_saetze?schluessel=eq.${URLAUB_RUNDUNG_SCHLUESSEL}&select=wert,gueltig_ab&order=gueltig_ab.desc&limit=1`, { headers }),
    ]);
    const ganz = s.ok ? Number((await s.json())[0]?.wert ?? 0) === 1 : false;
    if (!r.ok) {
      const t = await r.text();
      if (tabelleFehlt(t)) return NextResponse.json({ success: true, uebertrag: [], ganzeTage: ganz, tabelleFehlt: true });
      throw new Error(t);
    }
    return NextResponse.json({ success: true, uebertrag: await r.json(), ganzeTage: ganz, tabelleFehlt: false });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-urlaubsuebertrag/GET');
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object') return fehler('Ungültige Anfrage');
  try {
    if (b.typ === 'rundung') {
      const r = await fetch(`${url}/rest/v1/lohn_saetze?on_conflict=schluessel,gueltig_ab`, {
        method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ schluessel: URLAUB_RUNDUNG_SCHLUESSEL, wert: b.ganz === true ? 1 : 0, gueltig_ab: '2000-01-01', updated_by: rolle.userId }),
      });
      if (!r.ok) throw new Error(await r.text());
      return NextResponse.json({ success: true, ganzeTage: b.ganz === true });
    }
    if (!UUID.test(String(b.employee_id || ''))) return fehler('employee_id erforderlich');
    const p = pruefeUebertrag(b);
    if (!p.ok) return fehler(p.fehler);
    const r = await fetch(`${url}/rest/v1/employee_urlaubsuebertrag?on_conflict=employee_id,jahr`, {
      method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ employee_id: b.employee_id, jahr: p.jahr, tage: p.tage, notiz: p.notiz, created_by: rolle.userId }),
    });
    if (!r.ok) {
      const t = await r.text();
      if (tabelleFehlt(t)) return fehler('Die Tabelle für den Resturlaub fehlt noch. Bitte zuerst das SQL „phase-212" ausführen.', 409);
      throw new Error(t);
    }
    return NextResponse.json({ success: true, uebertrag: (await r.json())[0] ?? null });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-urlaubsuebertrag/POST');
  }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin']);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!UUID.test(id)) return fehler('id erforderlich');
  try {
    const r = await fetch(`${url}/rest/v1/employee_urlaubsuebertrag?id=eq.${filterWert(id)}`, { method: 'DELETE', headers });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-urlaubsuebertrag/DELETE');
  }
}
