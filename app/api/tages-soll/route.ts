import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { pruefeTagesSoll } from '@/lib/zeit-uebersicht';

// ============================================================
// SCAFFOLD OS – Soll-Stunden je Wochentag eines Mitarbeiters (für die Tagesübersicht der Zeiterfassung)
// PATCH { employee_id, soll: { mo, di, mi, do, fr } | null }: Chef und Dispo. null = zurücksetzen (dann gilt Wochenstunden ÷ 5).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });

export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent']);
  if (!rolle.ok) return rolle.response;
  let b: any;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  if (!UUID.test(String(b?.employee_id ?? ''))) return fehler('employee_id erforderlich');
  const p = pruefeTagesSoll(b?.soll);
  if (!p.ok) return fehler(p.fehler);
  try {
    const r = await fetch(`${url}/rest/v1/employees?id=eq.${b.employee_id}`, { method: 'PATCH', headers, body: JSON.stringify({ tages_soll: p.wert }) });
    if (!r.ok) {
      const t = await r.text();
      if (/tages_soll/i.test(t)) return fehler('Die Spalte „Soll je Wochentag“ fehlt noch in der Datenbank. Bitte phase-202-tages-soll.sql in Supabase ausführen.', 409);
      throw new Error(t);
    }
    const zeilen = await r.json();
    if (!Array.isArray(zeilen) || zeilen.length === 0) return fehler('Mitarbeiter nicht gefunden', 404);
    return NextResponse.json({ success: true, soll: p.wert });
  } catch (err) {
    return serverErrorResponse(err, 'tages-soll/PATCH');
  }
}
