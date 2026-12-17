import { NextRequest, NextResponse } from 'next/server';
import { pruefeRolle, serverErrorResponse } from '@/lib/auth';
import { pruefeDokumentEingabe, istGutscheinKategorie } from '@/lib/personal-dokumente';
import { filterWert } from '@/lib/filter-wert'

// ============================================================
// SCAFFOLD OS – Mitarbeiter-Dokumente (Reiter „Dokumente“)
// Personalien, Lehrgänge, G-Untersuchungen, Führer-/Kranscheine mit Gültigkeit. Chef und Disposition.
// Dateien liegen im privaten Bucket employee-documents; Ansehen nur über signed-url.
//
// GET ?employee_id=…  → Dokumente eines Mitarbeiters; ohne employee_id: alle (mit Name) für die Fälligkeitsübersicht
// POST multipart: employee_id, kategorie, bezeichnung, ausgestellt_am?, gueltig_bis?, notiz?, file? (PDF/JPG/PNG, max. 10 MB)
// DELETE ?id=…        → Eintrag und Datei löschen
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fehler = (text: string, status = 400) => NextResponse.json({ success: false, error: text }, { status });
const ERLAUBT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const SPALTE_FEHLT = /PGRST204|42703|column .* does not exist|Could not find the '/i;
const MIGRATION_SICHTBAR = 'Die Datenbank-Erweiterung für „im Zugang des Mitarbeiters sichtbar“ fehlt noch (SQL phase-mitarbeiter-dokumente-sichtbar.sql im Supabase SQL Editor ausführen).';
const MELDUNG_BUCKET = 'Der Speicherbereich für Mitarbeiter-Dokumente fehlt in der Datenbank (SQL phase-133-personalstamm.sql im Supabase SQL Editor ausführen).';
const MELDUNG_KATEGORIE = 'Diese Kategorie ist in der Datenbank noch nicht freigeschaltet (SQL phase-mitarbeiterakte.sql im Supabase SQL Editor ausführen).';
const MELDUNG_KATEGORIE_A1 = 'Die Kategorie A1-Bescheinigung ist in der Datenbank noch nicht freigeschaltet (SQL phase-183-a1-bescheinigung.sql im Supabase SQL Editor ausführen).';
const MELDUNG_GESCHENK = 'Die Datenbank-Erweiterung für Geschenke und Sachbezüge fehlt noch (SQL phase-190-sachbezuege.sql im Supabase SQL Editor ausführen).';
const file0 = (form: FormData) => { const d = form.get('file'); return d instanceof File && d.size > 0; };
const FELDER = 'id,employee_id,kategorie,bezeichnung,ausgestellt_am,gueltig_bis,file_name,notiz,created_at';

export async function GET(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent']);
  if (!rolle.ok) return rolle.response;
  const empId = new URL(req.url).searchParams.get('employee_id');
  if (empId && !UUID.test(empId)) return fehler('employee_id ungültig');
  try {
    const filter = empId ? `&employee_id=eq.${filterWert(empId)}` : '';
    // fuer_mitarbeiter gibt es erst nach dem SQL phase-mitarbeiter-dokumente-sichtbar; davor ohne die Spalte lesen
    // Geschenk-Felder gibt es erst nach dem SQL phase-179; davor ohne diese Spalten lesen
    const lese = (felder: string) => fetch(`${url}/rest/v1/employee_documents?select=${felder}${filter}&order=created_at.desc`, { headers });
    let res = await lese(`${FELDER},fuer_mitarbeiter,gutschein_code,gruss,sichtbar_ab`);
    if (!res.ok && SPALTE_FEHLT.test(await res.clone().text())) res = await lese(`${FELDER},fuer_mitarbeiter`);
    if (!res.ok && SPALTE_FEHLT.test(await res.clone().text())) res = await lese(FELDER);
    if (!res.ok) throw new Error(await res.text());
    const dokumente = await res.json();
    let namen: Record<string, string> = {};
    if (!empId) {
      const m = await fetch(`${url}/rest/v1/employees?select=id,first_name,last_name`, { headers });
      if (m.ok) for (const e of await m.json()) namen[e.id] = `${e.first_name} ${e.last_name}`;
    }
    return NextResponse.json({ success: true, dokumente: dokumente.map((d: any) => ({ ...d, mitarbeiter: namen[d.employee_id] ?? undefined })) });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-dokumente/GET');
  }
}

export async function POST(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent']);
  if (!rolle.ok) return rolle.response;
  let form: FormData;
  try { form = await req.formData(); } catch { return fehler('Ungültige Anfrage'); }
  const employeeId = String(form.get('employee_id') || '');
  if (!UUID.test(employeeId)) return fehler('Bitte einen Mitarbeiter wählen.');
  const p = pruefeDokumentEingabe({
    kategorie: form.get('kategorie'), bezeichnung: form.get('bezeichnung'),
    ausgestellt_am: form.get('ausgestellt_am'), gueltig_bis: form.get('gueltig_bis'), notiz: form.get('notiz'),
    gruss: form.get('gruss'), gutschein_code: form.get('gutschein_code'), sichtbar_ab: form.get('sichtbar_ab'),
  });
  if (!p.ok) return fehler(p.fehler);
  const geschenk = istGutscheinKategorie(p.kategorie);
  // Ein Geschenk ist für den Mitarbeiter gedacht: immer freigegeben, sichtbar wird es ab „sichtbar ab“
  const sichtbar = geschenk || form.get('fuer_mitarbeiter') === '1';
  if (geschenk && !file0(form) && !p.gutschein_code && !p.gruss) return fehler('Bitte einen Gutscheincode, eine Grußkarte oder eine Datei angeben.');
  const datei = form.get('file');
  const file = datei instanceof File && datei.size > 0 ? datei : null;
  if (file) {
    if (!ERLAUBT[file.type]) return fehler('Nur PDF, JPG oder PNG erlaubt.');
    if (file.size > 10 * 1024 * 1024) return fehler('Datei zu groß (max. 10 MB).');
  }
  try {
    const emp = await fetch(`${url}/rest/v1/employees?id=eq.${employeeId}&select=id`, { headers });
    if (!emp.ok || (await emp.json()).length === 0) return fehler('Mitarbeiter nicht gefunden', 404);

    let filePath: string | null = null;
    if (file) {
      filePath = `${employeeId}/${crypto.randomUUID()}.${ERLAUBT[file.type]}`;
      const up = await fetch(`${url}/storage/v1/object/employee-documents/${filePath}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': file.type },
        body: Buffer.from(await file.arrayBuffer()),
      });
      if (!up.ok) {
        const text = await up.text();
        console.error('[mitarbeiter-dokumente/POST] Storage-Upload fehlgeschlagen', up.status, text);
        if (/bucket not found/i.test(text) || up.status === 404) return fehler(MELDUNG_BUCKET, 503);
        return fehler(`Die Datei konnte nicht im Speicher abgelegt werden (Fehler ${up.status}). Bitte erneut versuchen; wenn es bleibt, das Server-Protokoll prüfen.`, 502);
      }
    }
    const ins = await fetch(`${url}/rest/v1/employee_documents`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({
        employee_id: employeeId, kategorie: p.kategorie, bezeichnung: p.bezeichnung,
        ausgestellt_am: p.ausgestellt_am, gueltig_bis: p.gueltig_bis, notiz: p.notiz,
        file_path: filePath, file_name: file ? file.name.slice(0, 200) : null, created_by: rolle.userId,
        ...(sichtbar ? { fuer_mitarbeiter: true } : {}),
        ...(geschenk ? { gruss: p.gruss, gutschein_code: p.gutschein_code, sichtbar_ab: p.sichtbar_ab } : {}),
      }),
    });
    if (!ins.ok) {
      const t = await ins.text();
      // Die Datei ist schon im Speicher: bei einem Fehler wieder entfernen, damit nichts liegen bleibt
      if (filePath) await fetch(`${url}/storage/v1/object/employee-documents/${filePath}`, { method: 'DELETE', headers }).catch(() => undefined);
      if (geschenk && (SPALTE_FEHLT.test(t) || /employee_documents_kategorie_check|23514/i.test(t))) { console.error('[mitarbeiter-dokumente/POST] Geschenk-Eintrag', ins.status, t); return fehler(`${MELDUNG_GESCHENK} Datenbankantwort: ${t.slice(0, 300)}`, 503); }
      if (sichtbar && SPALTE_FEHLT.test(t)) return fehler(MIGRATION_SICHTBAR, 503);
      if (/employee_documents_kategorie_check|23514/i.test(t)) return fehler(p.kategorie === 'a1' ? MELDUNG_KATEGORIE_A1 : MELDUNG_KATEGORIE, 503);
      console.error('[mitarbeiter-dokumente/POST] Eintrag fehlgeschlagen', ins.status, t);
      return fehler(`Der Eintrag konnte nicht gespeichert werden (Datenbankfehler ${ins.status}). Bitte das Server-Protokoll prüfen.`, 502);
    }
    return NextResponse.json({ success: true, dokument: (await ins.json())[0] });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-dokumente/POST');
  }
}

export async function DELETE(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent']);
  if (!rolle.ok) return rolle.response;
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!UUID.test(id)) return fehler('id erforderlich');
  try {
    const sel = await fetch(`${url}/rest/v1/employee_documents?id=eq.${filterWert(id)}&select=file_path`, { headers });
    if (!sel.ok) throw new Error(await sel.text());
    const zeile = (await sel.json())[0];
    if (!zeile) return fehler('Nicht gefunden', 404);
    const del = await fetch(`${url}/rest/v1/employee_documents?id=eq.${filterWert(id)}`, { method: 'DELETE', headers });
    if (!del.ok) throw new Error(await del.text());
    if (zeile.file_path) {
      // Datei-Löschung ist nachrangig: der Eintrag ist weg, ein Rest im Bucket ist ohne Eintrag nicht mehr abrufbar.
      await fetch(`${url}/storage/v1/object/employee-documents/${zeile.file_path}`, { method: 'DELETE', headers }).catch(() => undefined);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-dokumente/DELETE');
  }
}

// PATCH { id, fuer_mitarbeiter: boolean } → Dokument für den Mitarbeiter im eigenen Zugang sichtbar machen bzw. wieder verbergen
export async function PATCH(req: NextRequest) {
  const rolle = await pruefeRolle(['admin', 'disponent']);
  if (!rolle.ok) return rolle.response;
  const body = await req.json().catch(() => ({}));
  if (!UUID.test(String(body.id))) return fehler('id erforderlich');
  if (typeof body.fuer_mitarbeiter !== 'boolean') {
    // Bearbeiten: Angaben eines bestehenden Eintrags ändern (die Datei selbst bleibt; zum Austauschen löschen und neu eintragen)
    try {
      const alt = await fetch(`${url}/rest/v1/employee_documents?id=eq.${body.id}&select=kategorie`, { headers });
      if (!alt.ok) throw new Error(await alt.text());
      const zeile = (await alt.json())[0];
      if (!zeile) return fehler('Nicht gefunden', 404);
      const p = pruefeDokumentEingabe({ ...body, kategorie: zeile.kategorie });
      if (!p.ok) return fehler(p.fehler);
      const geschenk = istGutscheinKategorie(zeile.kategorie);
      const r = await fetch(`${url}/rest/v1/employee_documents?id=eq.${body.id}`, {
        method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({
          bezeichnung: p.bezeichnung, ausgestellt_am: p.ausgestellt_am, gueltig_bis: p.gueltig_bis, notiz: p.notiz,
          ...(geschenk ? { gruss: p.gruss, gutschein_code: p.gutschein_code, sichtbar_ab: p.sichtbar_ab } : {}),
        }),
      });
      if (!r.ok) {
        const t = await r.text();
        console.error('[mitarbeiter-dokumente/PATCH] Bearbeiten fehlgeschlagen', r.status, t);
        if (geschenk && SPALTE_FEHLT.test(t)) return fehler(`${MELDUNG_GESCHENK} Datenbankantwort: ${t.slice(0, 300)}`, 503);
        throw new Error(t);
      }
      if (!(await r.json())[0]) return fehler('Nicht gefunden', 404);
      return NextResponse.json({ success: true });
    } catch (err) {
      return serverErrorResponse(err, 'mitarbeiter-dokumente/PATCH-bearbeiten');
    }
  }
  try {
    const r = await fetch(`${url}/rest/v1/employee_documents?id=eq.${body.id}`, { method: 'PATCH', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ fuer_mitarbeiter: body.fuer_mitarbeiter }) });
    if (!r.ok) {
      const t = await r.text();
      if (SPALTE_FEHLT.test(t)) return fehler(MIGRATION_SICHTBAR, 503);
      throw new Error(t);
    }
    if (!(await r.json())[0]) return fehler('Nicht gefunden', 404);
    return NextResponse.json({ success: true });
  } catch (err) {
    return serverErrorResponse(err, 'mitarbeiter-dokumente/PATCH');
  }
}
