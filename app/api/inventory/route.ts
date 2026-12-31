import { NextResponse } from 'next/server';
import { aktuellerPlan, UPGRADE_HINWEIS } from '@/lib/plan-limits';
import { serverErrorResponse, pruefeRolle } from '@/lib/auth';
import { bereichAusgeblendet } from '@/lib/sichtbarkeit-server';
import { ROLLEN } from '@/lib/rollen';
import { filterWert } from '@/lib/filter-wert'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

// Paket-Lagergrenze: Summe der Bestände (quantity) aller aktiven Artikel.
// Gibt null zurück, wenn kein Limit gilt oder die Summe nicht lesbar ist
// (fail-open – kein Kunde wird durch einen Lesefehler blockiert).
// Gibt eine Fehlermeldung zurück, wenn `delta` das Limit überschreiten würde.
async function lagerLimitVerletzt(delta: number): Promise<string | null> {
  const plan = aktuellerPlan();
  if (!plan || plan.grenzen.maxLagerTeile === null || delta <= 0) return null;
  const limit = plan.grenzen.maxLagerTeile;
  const res = await fetch(`${url}/rest/v1/inventory?select=quantity&is_active=eq.true`, { headers });
  if (!res.ok) return null;
  const rows: { quantity: number }[] = await res.json();
  const summe = rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
  if (summe + delta > limit) {
    return `${plan.grenzen.label}-Paket: Lagerlimit ${limit.toLocaleString('de-DE')} Teile (aktuell ${summe.toLocaleString('de-DE')}). ${UPGRADE_HINWEIS}`;
  }
  return null;
}

// GET /api/inventory
export async function GET() {
  const rolle = await pruefeRolle(ROLLEN.ALLE);
  if (!rolle.ok) return rolle.response;
  try {
    const res = await fetch(`${url}/rest/v1/inventory?select=*&is_active=eq.true&order=name`, { headers });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    // Den Stückpreis sehen nur Admin, Disposition und Lager (Entscheidung Prüfung 4).
    const mitPreis = (ROLLEN.ARTIKELPREISE as readonly string[]).includes(rolle.role) && !(await bereichAusgeblendet('preise_margen', rolle.role));
    const items = mitPreis ? data : data.map(({ unit_price: _preis, ...rest }: Record<string, unknown>) => rest);
    return NextResponse.json({ success: true, items });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// POST /api/inventory – Neuer Artikel
export async function POST(req: Request) {
  const rollenPruefung = await pruefeRolle(ROLLEN.LAGER);
  if (!rollenPruefung.ok) return rollenPruefung.response;
  try {
    const body = await req.json();
    const item = {
      sku: body.sku,
      name: body.name,
      category: body.category,
      description: body.description || null,
      quantity: parseInt(body.quantity) || 0,
      min_stock: parseInt(body.min_stock) || 10,
      reorder_point: parseInt(body.reorder_point) || 20,
      unit: body.unit || 'Stk',
      unit_price: parseFloat(body.unit_price) || 0,
      weight_kg: parseFloat(body.weight_kg) || 0,
      supplier: body.supplier || null,
      supplier_lead_time: parseInt(body.supplier_lead_time) || 7,
      location_in_warehouse: body.location_in_warehouse || null,
      barcode: body.barcode || null,
      is_active: true,
    };
    const verletzt = await lagerLimitVerletzt(item.quantity);
    if (verletzt) {
      return NextResponse.json({ success: false, error: verletzt }, { status: 403 });
    }
    const res = await fetch(`${url}/rest/v1/inventory`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify(item),
    });
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true, item: await res.json() });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// PUT /api/inventory – Artikel aktualisieren
export async function PUT(req: Request) {
  const rollenPruefung = await pruefeRolle(ROLLEN.LAGER);
  if (!rollenPruefung.ok) return rollenPruefung.response;
  try {
    const body = await req.json();
    const { id, ...updates } = body;
    // Lagergrenze auch bei Bestands-Erhöhung prüfen
    if (updates.quantity !== undefined) {
      const altRes = await fetch(`${url}/rest/v1/inventory?id=eq.${filterWert(id)}&select=quantity`, { headers });
      if (altRes.ok) {
        const alt = (await altRes.json())?.[0];
        const delta = (parseInt(updates.quantity) || 0) - (Number(alt?.quantity) || 0);
        const verletzt = await lagerLimitVerletzt(delta);
        if (verletzt) {
          return NextResponse.json({ success: false, error: verletzt }, { status: 403 });
        }
      }
    }
    const res = await fetch(`${url}/rest/v1/inventory?id=eq.${filterWert(id)}`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify(updates),
    });
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true, item: await res.json() });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// DELETE /api/inventory?id=... – Artikel deaktivieren
export async function DELETE(req: Request) {
  const rollenPruefung = await pruefeRolle(ROLLEN.LAGER);
  if (!rollenPruefung.ok) return rollenPruefung.response;
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) throw new Error('ID fehlt');
    const res = await fetch(`${url}/rest/v1/inventory?id=eq.${filterWert(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ is_active: false }),
    });
    if (!res.ok) throw new Error(await res.text());
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}