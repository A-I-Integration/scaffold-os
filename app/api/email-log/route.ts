import { NextRequest, NextResponse } from 'next/server';
import { serverErrorResponse, pruefeRolle } from '@/lib/auth';
import { ROLLEN } from '@/lib/rollen';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – E-Mail-Verlauf abrufen (Phase 20)
//
// GET /api/email-log?project_id=... → alle ausgehenden Mails
// (Angebot/Rechnung/Mahnung), die für dieses Projekt protokolliert
// wurden (siehe /api/email – schreibt bei jedem Versand einen
// Eintrag).
//
// WICHTIG: Das ist nur der ausgehende Versand, keine eingehenden
// Antworten des Kunden.
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = {
  'Content-Type': 'application/json',
  apikey: key,
  Authorization: `Bearer ${key}`,
};

export async function GET(req: NextRequest) {
  // Mailverlauf enthält Kundenkorrespondenz: nur Büro (wie der Versand, Entscheidung 13.10.)
  const rolle = await pruefeRolle(ROLLEN.ADMIN_DISPO);
  if (!rolle.ok) return rolle.response;

  try {
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('project_id');
    // Rechnungs-/Mahn-Mails werden ohne project_id protokolliert (siehe /api/email) –
    // sie sind nur über die Rechnungsnummer auffindbar.
    const rechnungsNummern = (searchParams.get('invoice_numbers') || '')
      .split(',').map((n) => n.trim()).filter((n) => /^[\w.\-\/ ]{1,40}$/.test(n)).slice(0, 200);
    const customerId = searchParams.get('customer_id');
    if (customerId && !/^[0-9a-f-]{36}$/i.test(customerId)) {
      return NextResponse.json({ success: false, error: 'Ungültige customer_id' }, { status: 400 });
    }
    if (!projectId && !customerId && rechnungsNummern.length === 0) {
      return NextResponse.json({ success: false, error: 'project_id, customer_id oder invoice_numbers erforderlich' }, { status: 400 });
    }

    const filter = customerId
      ? `customer_id=eq.${filterWert(customerId)}`
      : projectId
      ? `project_id=eq.${encodeURIComponent(projectId)}`
      : `invoice_number=in.(${encodeURIComponent(rechnungsNummern.map((n) => `"${n}"`).join(','))})`;
    const res = await fetch(
      `${url}/rest/v1/email_log?${filter}&select=*&order=sent_at.desc`,
      { headers }
    );
    if (!res.ok) throw new Error(await res.text());
    const emails = await res.json();

    return NextResponse.json({ success: true, emails });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
