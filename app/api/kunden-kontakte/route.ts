import { NextRequest, NextResponse } from 'next/server';
import { normalisiereZustaendigkeit } from '@/lib/kunden-zustaendigkeit';
import { createClient } from '@/lib/supabase/server';
import { serverErrorResponse } from '@/lib/auth';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Mehrere Kunden-Ansprechpartner (Phase 28)
//
// GET    ?customer_id=... → alle Kontakte dieses Kunden
// POST   { customer_id, name, bezeichnung?, email?, phone?, mobil?, anrede?, notiz?, is_primary? }
// DELETE ?id=...
//
// Rollen: admin + disponent (gleiches Muster wie /api/kunden).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = {
  'Content-Type': 'application/json',
  apikey: key,
  Authorization: `Bearer ${key}`,
};

const ZUST_FEHLT = 'Die Zuständigkeit konnte nicht gespeichert werden: bitte phase-227-branchen-zustaendigkeit.sql in Supabase ausführen.';
const ROLES = ['admin', 'disponent'];

import { ohneKontaktfelder } from '@/lib/sichtbarkeit';
import { bereichAusgeblendet } from '@/lib/sichtbarkeit-server';

async function callerRole(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
    return profile?.role || null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const role = await callerRole();
  if (!role || !ROLES.includes(role)) return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });

  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get('customer_id');
    if (!customerId) return NextResponse.json({ success: false, error: 'customer_id erforderlich' }, { status: 400 });

    const res = await fetch(
      `${url}/rest/v1/customer_contacts?customer_id=eq.${filterWert(customerId)}&select=*&order=is_primary.desc,created_at.asc`,
      { headers }
    );
    if (!res.ok) throw new Error(await res.text());
    const kontaktAus = await bereichAusgeblendet('kundendaten', role);
    const kontakte = (await res.json()) as Record<string, unknown>[];
    return NextResponse.json({ success: true, contacts: kontaktAus ? kontakte.map(ohneKontaktfelder) : kontakte });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  const role = await callerRole();
  if (!role || !ROLES.includes(role)) return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });

  try {
    const eingabe = await req.json();
    const kontaktAus = await bereichAusgeblendet('kundendaten', role);
    if (kontaktAus) { delete eingabe.email; delete eingabe.phone; delete eingabe.mobil; } // ausgeblendete Felder nicht schreiben
    const { customer_id, name, bezeichnung, email, phone, mobil, anrede, notiz, is_primary, zustaendig_fuer } = eingabe;
    const zust = zustaendig_fuer === undefined ? null : normalisiereZustaendigkeit(zustaendig_fuer);
    if (!customer_id || !name?.trim()) {
      return NextResponse.json({ success: false, error: 'customer_id und name erforderlich' }, { status: 400 });
    }

    const res = await fetch(`${url}/rest/v1/customer_contacts`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({
        customer_id, name: name.trim(), bezeichnung: bezeichnung?.trim() || null,
        email: email?.trim() || null, phone: phone?.trim() || null, is_primary: !!is_primary,
        ...(mobil?.trim() ? { mobil: mobil.trim() } : {}),
        ...(anrede?.trim() ? { anrede: anrede.trim() } : {}),
        ...(notiz?.trim() ? { notiz: notiz.trim() } : {}),
        ...(zust && zust.length ? { zustaendig_fuer: zust } : {}),
      }),
    });
    let warnung: string | undefined;
    if (!res.ok && zust && zust.length) {
      const t = await res.text();
      if (!/zustaendig_fuer/.test(t)) throw new Error(t);
      // Spalte fehlt noch (SQL phase-227): ohne Zuständigkeit anlegen und das sagen
      const ohne = await fetch(`${url}/rest/v1/customer_contacts`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ customer_id, name: name.trim(), bezeichnung: bezeichnung?.trim() || null, email: email?.trim() || null, phone: phone?.trim() || null, is_primary: !!is_primary, ...(mobil?.trim() ? { mobil: mobil.trim() } : {}), ...(anrede?.trim() ? { anrede: anrede.trim() } : {}), ...(notiz?.trim() ? { notiz: notiz.trim() } : {}) }) });
      if (!ohne.ok) throw new Error(await ohne.text());
      const rows = await ohne.json();
      return NextResponse.json({ success: true, contact: rows[0], warnung: ZUST_FEHLT });
    }
    if (!res.ok) throw new Error(await res.text());
    const rows = await res.json();
    return NextResponse.json({ success: true, contact: kontaktAus && rows[0] ? ohneKontaktfelder(rows[0]) : rows[0], ...(warnung ? { warnung } : {}) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// PATCH { id, zustaendig_fuer?, bezeichnung?, email?, phone?, mobil?, anrede?, notiz? } → Ansprechpartner ändern
export async function PATCH(req: NextRequest) {
  const role = await callerRole();
  if (!role || !ROLES.includes(role)) return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });
  try {
    const b = await req.json().catch(() => null);
    const id = String(b?.id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ success: false, error: 'Ungültige ID.' }, { status: 400 });
    const patch: Record<string, unknown> = {};
    const kontaktAus = await bereichAusgeblendet('kundendaten', role);
    for (const f of ['bezeichnung', 'email', 'phone', 'mobil', 'anrede', 'notiz'] as const) {
      if (kontaktAus && (f === 'email' || f === 'phone' || f === 'mobil')) continue; // ausgeblendete Felder nicht ändern
      if (b[f] !== undefined) { const t = String(b[f] ?? '').trim().slice(0, 200); if (/[<>]/.test(t)) return NextResponse.json({ success: false, error: 'Keine spitzen Klammern.' }, { status: 400 }); patch[f] = t || null; }
    }
    if (b.name !== undefined) { const t = String(b.name ?? '').trim().slice(0, 200); if (!t) return NextResponse.json({ success: false, error: 'Name darf nicht leer sein.' }, { status: 400 }); patch.name = t; }
    if (b.zustaendig_fuer !== undefined) patch.zustaendig_fuer = normalisiereZustaendigkeit(b.zustaendig_fuer);
    if (!Object.keys(patch).length) return NextResponse.json({ success: false, error: 'Nichts zu ändern.' }, { status: 400 });
    const res = await fetch(`${url}/rest/v1/customer_contacts?id=eq.${filterWert(id)}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify(patch) });
    if (!res.ok) {
      const t = await res.text();
      if (/zustaendig_fuer/.test(t)) return NextResponse.json({ success: false, error: ZUST_FEHLT }, { status: 409 });
      throw new Error(t);
    }
    const rows = await res.json();
    if (!rows?.length) return NextResponse.json({ success: false, error: 'Ansprechpartner nicht gefunden.' }, { status: 404 });
    return NextResponse.json({ success: true, contact: kontaktAus ? ohneKontaktfelder(rows[0]) : rows[0] });
  } catch (err) {
    return serverErrorResponse(err);
  }
}

export async function DELETE(req: NextRequest) {
  const role = await callerRole();
  if (!role || !ROLES.includes(role)) return NextResponse.json({ success: false, error: 'Nur Admin und Disposition.' }, { status: 403 });

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 });

    const res = await fetch(`${url}/rest/v1/customer_contacts?id=eq.${filterWert(id)}`, { method: 'DELETE', headers });
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
