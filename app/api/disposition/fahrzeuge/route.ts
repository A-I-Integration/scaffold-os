import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';

// ============================================================
// SCAFFOLD OS – Disposition: Fahrzeugmaße und Maut-Satz pflegen
// PATCH { id, hoehe_m?, breite_m?, laenge_m?, achslast_kg?, achsen?, maut_pro_km_cent?, schadstoffklasse?, zulaessiges_gesamtgewicht_kg? }
// Leer oder null löscht den Wert. Nur Admin und Disposition.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (m: string) => NextResponse.json({ success: false, error: m }, { status: 400 });
const GRENZEN: Record<string, [number, boolean]> = {
  hoehe_m: [9.99, false], breite_m: [9.99, false], laenge_m: [99.99, false],
  achslast_kg: [30000, true], achsen: [10, true], maut_pro_km_cent: [999.99, false], zulaessiges_gesamtgewicht_kg: [100000, false],
};

export async function PATCH(req: NextRequest) {
  const auth = await pruefeRolle(['admin', 'disponent']); if (!auth.ok) return auth.response;
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fehler('Ungültige Anfrage'); }
  const id = typeof b.id === 'string' ? b.id : '';
  if (!UUID.test(id)) return fehler('Fahrzeug fehlt.');
  const felder: Record<string, unknown> = {};
  for (const [feld, [max, ganz]] of Object.entries(GRENZEN)) {
    if (b[feld] === undefined) continue;
    if (b[feld] === null || b[feld] === '') { felder[feld] = null; continue; }
    const n = Number(String(b[feld]).replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0 || n > max || (ganz && !Number.isInteger(n))) return fehler('Ein Wert ist ungültig.');
    felder[feld] = n;
  }
  if (b.schadstoffklasse !== undefined) felder.schadstoffklasse = typeof b.schadstoffklasse === 'string' ? b.schadstoffklasse.trim().slice(0, 30) || null : null;
  if (Object.keys(felder).length === 0) return fehler('Nichts zu ändern.');
  try {
    const r = await fetch(`${url}/rest/v1/vehicles?id=eq.${id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify(felder) });
    if (!r.ok) throw new Error(await r.text());
    return NextResponse.json({ success: true });
  } catch (e) { return serverErrorResponse(e, 'dispo fahrzeuge PATCH'); }
}
