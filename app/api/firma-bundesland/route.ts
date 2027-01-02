import { NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { firmaBundesland } from '@/lib/feiertage-server';

// Bundesland des Betriebs, erkannt aus der PLZ der Firmendaten (für die gesetzlichen Feiertage).
// GET → { bundesland: { code, name, plz, quelle } | null }. null: nicht erkannt (keine PLZ, Adressdienst aus oder nichts gefunden).
export async function GET() {
  const r = await pruefeRolle(ROLLEN.ALLE);
  if (!r.ok) return r.response;
  try {
    return NextResponse.json({ success: true, bundesland: await firmaBundesland() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) { return serverErrorResponse(err, 'firma-bundesland/GET'); }
}
