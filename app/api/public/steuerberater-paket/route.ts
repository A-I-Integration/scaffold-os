import { NextRequest, NextResponse } from 'next/server';
import { serverErrorResponse } from '@/lib/auth';
import { hashToken, tokenFormOk } from '@/lib/steuerberater-token';

// ============================================================
// SCAFFOLD OS – Abruf des Steuerberater-Pakets (ohne Login, nur mit dem Token aus dem Link)
// GET ?token=…            → Monat und Dateiliste
// GET ?token=…&datei=NAME → die CSV-Datei als Download
// Abgelaufene oder widerrufene Links antworten wie unbekannte (404). Jeder Abruf wird gezählt.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const kein_cache = { 'Cache-Control': 'no-store' };
const nein = () => NextResponse.json({ success: false, error: 'Dieser Link ist ungültig, abgelaufen oder wurde widerrufen.' }, { status: 404, headers: kein_cache });

export async function GET(req: NextRequest) {
  const sp = new URL(req.url).searchParams;
  const token = sp.get('token');
  if (!tokenFormOk(token)) return nein();
  try {
    const r = await fetch(`${url}/rest/v1/steuerberater_pakete?token_hash=eq.${hashToken(token)}&select=id,monat,dateien,gueltig_bis,widerrufen_am,abrufe&limit=1`, { headers, cache: 'no-store' });
    if (!r.ok) throw new Error(await r.text());
    const p = (await r.json())[0];
    if (!p || p.widerrufen_am || Date.parse(p.gueltig_bis) < Date.now()) return nein();

    const datei = sp.get('datei');
    if (datei) {
      const d = (p.dateien || []).find((x: any) => x.name === datei);
      if (!d) return nein();
      await fetch(`${url}/rest/v1/steuerberater_pakete?id=eq.${p.id}`, { method: 'PATCH', headers, body: JSON.stringify({ abgerufen_am: new Date().toISOString(), abrufe: (p.abrufe || 0) + 1 }) }).catch(() => {});
      return new NextResponse('﻿' + d.inhalt, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${String(d.name).replace(/[^\w.-]/g, '_')}"`, ...kein_cache } });
    }
    return NextResponse.json({ success: true, monat: p.monat, gueltigBis: p.gueltig_bis, dateien: (p.dateien || []).map((d: any) => ({ name: d.name, zeilen: d.zeilen })) }, { headers: kein_cache });
  } catch (err) { return serverErrorResponse(err, 'public/steuerberater-paket'); }
}
