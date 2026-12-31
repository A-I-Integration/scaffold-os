import { NextRequest, NextResponse, after } from 'next/server';
import { naechsteNummerServer } from '@/lib/nummernkreise-server';
import { createClient } from '@/lib/supabase/server';
import { trackImpact } from '@/lib/impact';
import { requireAuth, unauthorizedResponse, serverErrorResponse } from '@/lib/auth';
import { beiAngebotsannahmeSicher } from '@/lib/angebot-annahme';
import { fahrtNachholenSicher } from '@/lib/auto-tour';
import { projektFuerRolle, schreibdatenFuerRolle } from '@/lib/projekt-sicht';
import { bereichAusgeblendet } from '@/lib/sichtbarkeit-server';
import { autosaveGesperrt, filtereAutosaveData, AUTOSAVE_PROJEKT_ABGESCHLOSSEN_FEHLER } from '@/lib/aufmass-autosave-regeln';
import { istEntwurfSendung, pruefeEntwurfSendung } from '@/lib/aufmass-entwurf-regeln';
import { pruefeVorhaltePeriodenAenderung, pruefeVorhaltungVereinbarungAenderung, normalisiereVereinbarung } from '@/lib/vorhaltung';
import { normalisierePositionsMiete } from '@/lib/positions-miete';
import { pruefeAufmassAenderung } from '@/lib/aufmass-integritaet';
import { pruefePositionsEreignisseAenderung } from '@/lib/positions-status';
import { aenderungenZwischenaufmasse } from '@/lib/zwischenaufmass';
import { schreibeHistorie } from '@/lib/abrechnung-historie';
import { angebotNettoAusProjekt } from '@/lib/auftragsstand';
import { pruefeLand } from '@/lib/land';
import { filterWert } from '@/lib/filter-wert'
import { aktuellerBearbeiter, merkeBearbeiter } from '@/lib/projekt-bearbeiter'

// ============================================================
// SCAFFOLD OS – Projekte API
//
// POST   → Projekt anlegen (bestehend, unverändert)
// PATCH  → Status ändern: active ↔ completed
//          NEU (Dashboard-Aufräumen): „Projekt abschließen /
//          wieder öffnen" direkt aus dem Dashboard
// DELETE → Projekt löschen (mit deutscher FK-Fehlermeldung,
//          gleiches Muster wie in der Datenpflege)
//
// PATCH + DELETE nur für admin + disponent (Session-Check,
// gleiches Muster wie /api/zeiterfassung).
// ============================================================

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const headers = {
  'Content-Type': 'application/json',
  'apikey': key,
  'Authorization': `Bearer ${key}`,
};

const WRITE_ROLES = ['admin', 'disponent'];
// NEU (Mitarbeiter-Bereich-Erweiterung): Aufmaß anlegen/aktualisieren
// (POST/PATCH) ist jetzt zusätzlich für Bauleiter + Mitarbeiter erlaubt,
// damit sie über den neuen "Werkzeug"-Bereich selbst ein Aufmaß machen
// können. Löschen (DELETE) bleibt bei WRITE_ROLES (nur admin/disponent).
const AUFMASS_ROLES = ['admin', 'disponent', 'bauleiter', 'mitarbeiter'];

async function callerRole(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    return profile?.role || null;
  } catch {
    return null;
  }
}

// ─── GET: Projekte laden (NEU – zum Öffnen aus dem Dashboard) ───
// ?id=<uuid> → einzelnes Projekt, sonst alle (neueste zuerst)
export async function GET(req: NextRequest) {
  const role = await callerRole();
  if (!role) {
    return NextResponse.json({ success: false, error: 'Nicht angemeldet.' }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const res = await fetch(
      id
        ? `${url}/rest/v1/projects?id=eq.${filterWert(id)}&select=*`
        : `${url}/rest/v1/projects?select=*&order=created_at.desc&limit=3000`,
      { headers }
    );
    if (!res.ok) throw new Error(await res.text());
    const rows = await res.json();
    const preiseAus = await bereichAusgeblendet('preise_margen', role);
    if (id) {
      if (!rows?.length) {
        return NextResponse.json({ success: false, error: 'Projekt nicht gefunden.' }, { status: 404 });
      }
      return NextResponse.json({ success: true, project: projektFuerRolle(rows[0], role, preiseAus) });
    }
    // Mitarbeiter und Lager sehen keine Preise, ebenso Rollen, für die der Betrieb "Preise und Margen" ausgeblendet hat (siehe lib/projekt-sicht.ts)
    return NextResponse.json({ success: true, projects: rows.map((r: { data?: unknown }) => projektFuerRolle(r, role, preiseAus)) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── POST: Projekt anlegen (bestehend, unverändert) ───
export async function POST(req: NextRequest) {
  // FIX (Sicherheits-Audit): POST hatte bisher GAR KEINE Prüfung – jeder,
  // auch nicht eingeloggt, konnte ein Projekt anlegen. Jetzt: mindestens
  // eingeloggt UND eine der für Aufmaß zugelassenen Rollen.
  const role = await callerRole();
  if (!role) return unauthorizedResponse();
  if (!AUFMASS_ROLES.includes(role)) {
    return NextResponse.json(
      { success: false, error: 'Keine Berechtigung, ein Aufmaß anzulegen.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const { name, adresse, data, status, customer_id } = body;

    // Phase 79: Adresse ist beim Anlegen nicht mehr zwingend. Der
    // CAD-Flow ('Als Angebot anlegen') erzeugt Projekte ohne Adresse
    // (Kunde frisch, Baustelle noch nicht bekannt) - der Button konnte
    // vorher gar nie funktionieren. Platzhalter signalisiert auf der
    // Kunden-Seite klar, dass nachgetragen werden muss (Tourenplanung!).
    if (!name) {
      return NextResponse.json({ error: 'Name erforderlich' }, { status: 400 });
    }

    // Land der Baustelle (Paket 9): aus body.land oder dem Aufmaß-Schritt 1; leer = Deutschland (nicht gesetzt)
    const landPruefung = pruefeLand(body.land ?? data?.step1?.land);
    const landWert = landPruefung.ok && landPruefung.land ? landPruefung.land : null;
    const basis = {
      name,
      adresse: adresse || '(Adresse nachtragen)',
      data: data || {},
      status: status || 'active',
      customer_id: customer_id || null,
    };
    const sollNummerVergeben = (basis.status || 'active') !== 'entwurf' && !(data as Record<string, unknown> | null | undefined)?.entwurf && !(data as Record<string, unknown> | null | undefined)?.bauvorhabenNr
    const bvBeimAnlegen = sollNummerVergeben ? await naechsteNummerServer('project') : null
    if (bvBeimAnlegen) basis.data = { ...(basis.data as Record<string, unknown>), bauvorhabenNr: bvBeimAnlegen }
    let response = await fetch(`${url}/rest/v1/projects`, {
      method: 'POST',
      headers: { ...headers, 'Prefer': 'return=representation' },
      body: JSON.stringify(landWert ? { ...basis, land: landWert } : basis),
    });
    // SQL phase-139 (Spalte land) noch nicht ausgeführt: ohne Land speichern, nichts geht verloren (Land steckt in data.step1)
    if (!response.ok && landWert) {
      response = await fetch(`${url}/rest/v1/projects`, {
        method: 'POST',
        headers: { ...headers, 'Prefer': 'return=representation' },
        body: JSON.stringify(basis),
      });
    }

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json({ error: errorText }, { status: 500 });
    }

    const result = await response.json();
    return NextResponse.json({ id: result[0].id });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── PATCH: Aufmaß-Daten aktualisieren ODER Status ändern (abschließen / wieder öffnen) ───
export async function PATCH(req: NextRequest) {
  const role = await callerRole();
  if (!role) return unauthorizedResponse();
  const bearbeiter = aktuellerBearbeiter(); // „Zuletzt bearbeitet von“: im Request starten, am Ende ohne Wartezeit ablegen

  try {
    const body = await req.json();
    // Auto-Speichern (Aufmaß Schritt 1–5 bei Bestandsprojekten): nur data.step1–5,
    // kein Status/Name/Adresse/Kunde, keine Version, nie bei abgeschlossenen Projekten.
    const autosave = body.autosave === true;
    const { id } = body;
    const status = autosave ? undefined : body.status;
    const name = autosave ? undefined : body.name;
    const adresse = autosave ? undefined : body.adresse;
    const customer_id = autosave ? undefined : body.customer_id;
    // Bestellnummer des Kunden (Phase 168) – darf in beiden Modi mitkommen
    const bestellnummer = typeof body.bestellnummer === 'string' ? body.bestellnummer.trim().slice(0, 100) : undefined;
    // Mitarbeiter/Lager: nie Angebot, Stückliste oder Preise schreiben – nur die Aufmaß-Schritte 1–5
    let data = autosave ? filtereAutosaveData(body.data) : schreibdatenFuerRolle(body.data, role, await bereichAusgeblendet('preise_margen', role)) as Record<string, any>;
    // Nachträge werden nur über /api/nachtraege geschrieben (Versionsprüfung). Ein veralteter Browser-Stand darf sie hier nie überschreiben.
    if (data && typeof data === 'object' && 'nachtraege' in data) delete (data as Record<string, unknown>).nachtraege;
    if (autosave && Object.keys(data).length === 0) {
      return NextResponse.json({ success: false, error: 'Auto-Speichern: kein gültiger Schritt (step1–step5).' }, { status: 400 });
    }

    // FIX (Mitarbeiter-Bereich-Erweiterung): Bauleiter/Mitarbeiter dürfen
    // ihr Aufmaß weiter bearbeiten/speichern (data/name/adresse), aber
    // NICHT den Projekt-Status ändern (abschließen/wieder öffnen bleibt
    // eine Admin/Dispo-Entscheidung, da das u.a. Lager-Buchungen auslöst).
    // Archivieren/Wiederherstellen (nach Schlussrechnung) ist ebenfalls Büro-Sache.
    const archivWunsch = autosave ? undefined : (typeof body.archiviert === 'boolean' ? body.archiviert : undefined);
    const erlaubteRollen = (status || archivWunsch !== undefined) ? WRITE_ROLES : AUFMASS_ROLES;
    if (!erlaubteRollen.includes(role)) {
      return NextResponse.json(
        { success: false, error: (status || archivWunsch !== undefined) ? 'Nur Admin und Disposition dürfen den Status ändern oder archivieren.' : 'Keine Berechtigung, dieses Aufmaß zu ändern.' },
        { status: 403 }
      );
    }

    if (!id) {
      return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 });
    }
    if (status && !['active', 'completed'].includes(status)) {
      return NextResponse.json(
        { success: false, error: 'Status muss „active" oder „completed" sein.' },
        { status: 400 }
      );
    }

    const patch: Record<string, any> = {};
    if (status) patch.status = status;
    if (name !== undefined) patch.name = name;
    if (adresse !== undefined) patch.adresse = adresse;
    if (customer_id !== undefined) patch.customer_id = customer_id;
    if (bestellnummer !== undefined) patch.bestellnummer = bestellnummer || null;
    if (archivWunsch !== undefined) patch.archiviert_am = archivWunsch ? new Date().toISOString() : null;

    // NEU (Prio-2-Sprint): data-Merge – z. B. KI-Ergebnis/Angebotsstatus nachträglich sichern.
    // Bestehende Projektdaten werden gelesen und mit den neuen Feldern gemergt (nichts geht verloren).
    // Phase 25: den bisherigen Stand VOR dem Überschreiben als Version sichern (Aufmaß-Versionierung).
    // NEU: Übergang zu "angenommen" erkennen (war vorher nicht angenommen,
    // ist es jetzt) – löst automatisch Lager-Reservierung + Transportauftrag
    // aus (Zusammenspiel Aufmaß→Lager→Tour). Nur bei einem echten Übergang,
    // nicht bei jedem weiteren Speichern eines bereits angenommenen Angebots.
    let aufmassVersion: number | null = null;
    let solltAutomatikAusloesen = false;
    let solltFahrtNachholen = false;

    if (data && typeof data === 'object') {
      // aufmass_version (Phase 126) mitlesen: ein veralteter Schreibzugriff darf eine inzwischen gesetzte Reservierung/Abrechnung nicht überschreiben
      let cur = await fetch(`${url}/rest/v1/projects?id=eq.${filterWert(id)}&select=data,name,adresse,status,aufmass_version`, { headers });
      if (!cur.ok) cur = await fetch(`${url}/rest/v1/projects?id=eq.${filterWert(id)}&select=data,name,adresse,status`, { headers });
      if (!cur.ok) throw new Error(await cur.text());
      const curRows = await cur.json();
      if (!curRows?.length) {
        return NextResponse.json({ success: false, error: 'Projekt nicht gefunden.' }, { status: 404 });
      }
      const bisher = curRows[0];
      if (typeof bisher.aufmass_version === 'number') aufmassVersion = bisher.aufmass_version;

      if (autosave && autosaveGesperrt(bisher.status)) {
        return NextResponse.json(
          { success: false, error: AUTOSAVE_PROJEKT_ABGESCHLOSSEN_FEHLER, code: 'PROJEKT_ABGESCHLOSSEN' },
          { status: 409 }
        );
      }

      // Entwurf aus dem Browser (Schritt 1–5 ohne ?id=): darf nur ergänzen, nie Schritte löschen und nie ein
      // fertig gespeichertes Projekt treffen – die Datenbank ist die einzige Quelle (lib/aufmass-entwurf-regeln.ts).
      if (!autosave && istEntwurfSendung(data)) {
        const e = pruefeEntwurfSendung(bisher, { data, name, adresse });
        if (e.fehler) return NextResponse.json({ success: false, error: e.fehler, code: 'KEIN_ENTWURF' }, { status: 409 });
        data = e.data;
        delete patch.name; delete patch.adresse;
        if (e.name !== undefined) patch.name = e.name;
        if (e.adresse !== undefined) patch.adresse = e.adresse;
      }

      if (data.angebotsStatus === 'angenommen' && bisher.data?.angebotsStatus !== 'angenommen') {
        solltAutomatikAusloesen = true;
      }
      if (!autosave) {
        const v = bisher.data?.angebotsStatus, n = data.angebotsStatus
        if (n === 'versendet' && v !== 'versendet' && !bisher.data?.angebotNr && !data?.angebotNr) {
          const nr = await naechsteNummerServer('offer'); if (nr) data.angebotNr = nr
        }
        if (n === 'angenommen' && v !== 'angenommen' && !bisher.data?.auftragsbestaetigungNr && !data?.auftragsbestaetigungNr) {
          const nr = await naechsteNummerServer('order_confirm'); if (nr) data.auftragsbestaetigungNr = nr
        }
        if (!bisher.data?.bauvorhabenNr && !data?.bauvorhabenNr && bisher.data?.entwurf === true && data?.entwurf === false) {
          const bv = await naechsteNummerServer('project'); if (bv) data.bauvorhabenNr = bv
        }
      }

      // Nur sichern, wenn es überhaupt schon einen nennenswerten Stand gab
      // (sonst würde die allererste Zwischenspeicherung schon eine leere
      // "Version 1" erzeugen).
      // Auto-Save-Entwürfe (data.entwurf) werden bei jedem "Weiter" überschrieben
      // und erzeugen keine Versionen – sonst entstünden Dutzende Zwischenstände.
      if (!autosave && bisher.data && Object.keys(bisher.data).length > 0 && !bisher.data.entwurf) {
        const cntRes = await fetch(`${url}/rest/v1/project_versions?project_id=eq.${filterWert(id)}&select=version_number&order=version_number.desc&limit=1`, { headers });
        const cntRows = cntRes.ok ? await cntRes.json() : [];
        const naechsteNummer = (cntRows?.[0]?.version_number || 0) + 1;
        await fetch(`${url}/rest/v1/project_versions`, {
          method: 'POST', headers,
          body: JSON.stringify({
            project_id: id, version_number: naechsteNummer,
            name: bisher.name, adresse: bisher.adresse, data: bisher.data,
          }),
        });
      }

      // Entwurf wird endgültig gespeichert (Schritt 6 sendet entwurf:false) →
      // erst jetzt wird er ein aktives Projekt.
      if (bisher.data?.entwurf === true && data.entwurf === false && !status) patch.status = 'active';

      // Faktura F7-Sicherung: abgerechnete oder gerade reservierte Zwischenaufmaße sind über diese Route nicht änderbar/löschbar,
      // und niemand kann sich hier selbst eine Rechnung zuordnen (das macht nur das Anlegen der Rechnung).
      if (data.zwischenaufmasse !== undefined) {
        const sperre = pruefeAufmassAenderung(bisher.data?.zwischenaufmasse, data.zwischenaufmasse, bisher.data?.nachtraege);
        if (sperre) return NextResponse.json({ success: false, code: 'AUFMASS_GESPERRT', error: sperre }, { status: 409 });
      }
      // Faktura Schritt 7: Abbauereignisse je Position sind ein Verlauf (nur anfügen, nie ändern oder löschen)
      if (data.positionsEreignisse !== undefined) {
        const sperreE = pruefePositionsEreignisseAenderung(bisher.data?.positionsEreignisse, data.positionsEreignisse)
        if (sperreE) return NextResponse.json({ success: false, code: 'EREIGNISSE_GESPERRT', error: sperreE }, { status: 409 })
      }
      // Faktura F8: berechnete Vorhaltezeiträume entstehen nur beim Anlegen der Rechnung
      if (data.vorhaltePerioden !== undefined) {
        const sperreV = pruefeVorhaltePeriodenAenderung(bisher.data?.vorhaltePerioden, data.vorhaltePerioden);
        if (sperreV) return NextResponse.json({ success: false, code: 'VORHALTUNG_GESPERRT', error: sperreV }, { status: 409 });
      }
      // Faktura F8: Änderungen der Vereinbarung dürfen bereits berechnete Zeiträume nicht verändern (neue Preise nur als Preisstufe ab Datum)
      if (data.vorhaltung !== undefined && !autosave) {
        const sperreVv = pruefeVorhaltungVereinbarungAenderung(bisher.data?.vorhaltung, data.vorhaltung, bisher.data?.vorhaltePerioden);
        if (sperreVv) return NextResponse.json({ success: false, code: 'VORHALTUNG_VEREINBARUNG_GESPERRT', error: sperreVv }, { status: 409 });
      }
      patch.data = { ...(bisher.data || {}), ...data, ...(data.positionsMiete !== undefined ? { positionsMiete: normalisierePositionsMiete(data.positionsMiete) } : {}) };

      // Verlauf: Änderung des Angebotswerts nach der Annahme (best effort, ändert nichts am Speichern)
      try {
        if (!autosave && bisher.data?.angebotsStatus === 'angenommen') {
          const vorher = angebotNettoAusProjekt(bisher.data, 850);
          const nachher = angebotNettoAusProjekt(patch.data, 850);
          if (Math.abs(vorher - nachher) > 0.005) {
            const sb = await createClient();
            const { data: { user } } = await sb.auth.getUser();
            await schreibeHistorie({ aktion: 'auftragswert_geaendert', projectId: id, userId: user?.id || null,
              grund: typeof body?.aenderungsgrund === 'string' ? body.aenderungsgrund : null, details: { von: vorher, auf: nachher } });
          }
        }
      } catch { /* Verlauf ist best effort */ }

      // Verlauf: Änderung der Vorhalte-Vereinbarung (von → auf, mit Grund)
      try {
        if (!autosave && data.vorhaltung !== undefined) {
          const von = normalisiereVereinbarung(bisher.data?.vorhaltung); const auf = normalisiereVereinbarung(data.vorhaltung);
          if (JSON.stringify(von) !== JSON.stringify(auf)) {
            const sb = await createClient();
            const { data: { user } } = await sb.auth.getUser();
            await schreibeHistorie({ aktion: 'vorhaltung_vereinbart', projectId: id, userId: user?.id || null, grund: typeof body?.aenderungsgrund === 'string' ? body.aenderungsgrund : null, details: { von, auf } });
          }
        }
      } catch { /* Verlauf ist best effort */ }

      // Verlauf: Aufmaß je Stichtag (erfasst, abgerechnet, gelöscht) mit Mengen je Position
      try {
        if (!autosave && data.zwischenaufmasse !== undefined) {
          const ereignisse = aenderungenZwischenaufmasse(bisher.data?.zwischenaufmasse, patch.data?.zwischenaufmasse);
          if (ereignisse.length) {
            const sb = await createClient();
            const { data: { user } } = await sb.auth.getUser();
            for (const e of ereignisse) {
              await schreibeHistorie({ aktion: e.aktion, projectId: id, userId: user?.id || null, invoiceNumber: e.rechnungNr || null, grund: e.notiz || null, details: { aufmass: e.nr, stichtag: e.stichtag, flaecheM2: e.flaecheM2, positionen: e.positionen } });
            }
          }
        }
      } catch { /* Verlauf ist best effort */ }

      // Projektbeginn wurde NEU eingetragen oder geändert, und bei der Annahme
      // ist noch keine Fahrt entstanden (z. B. weil das Datum fehlte) →
      // Fahrt jetzt automatisch einplanen. Nur bei echter Datums-Änderung,
      // nicht bei jedem Auto-Speichern.
      const neuBeginn = patch.data?.step1?.projektbeginn;
      const altBeginn = bisher.data?.step1?.projektbeginn;
      const erg = patch.data?.lagerAutomatikErgebnis;
      if (neuBeginn && neuBeginn !== altBeginn && erg?.transportAngelegt?.length > 0 && !erg?.tour?.tourId) {
        solltFahrtNachholen = true;
      }
    }

    if (!Object.keys(patch).length) {
      return NextResponse.json({ success: false, error: 'Nichts zu ändern (status, data, name oder adresse fehlt).' }, { status: 400 });
    }

    const bedingung = patch.data !== undefined && aufmassVersion !== null ? `&aufmass_version=eq.${aufmassVersion}` : '';
    // Land der Baustelle mitführen (aus body.land oder data.step1.land). Fehlt die Spalte noch, wird ohne Land gespeichert.
    const landRoh = body.land !== undefined ? body.land : patch.data?.step1?.land;
    const landP = landRoh === undefined ? null : pruefeLand(landRoh);
    const landPatch = landP && landP.ok ? { land: landP.land || null } : {};
    let res = await fetch(`${url}/rest/v1/projects?id=eq.${filterWert(id)}${bedingung}`, {
      method: 'PATCH',
      headers: { ...headers, 'Prefer': 'return=representation' },
      body: JSON.stringify({ ...patch, ...landPatch }),
    });
    if (!res.ok && 'land' in landPatch) {
      res = await fetch(`${url}/rest/v1/projects?id=eq.${filterWert(id)}${bedingung}`, {
        method: 'PATCH',
        headers: { ...headers, 'Prefer': 'return=representation' },
        body: JSON.stringify(patch),
      });
    }
    if (!res.ok) {
      const t = await res.text();
      if (archivWunsch !== undefined && /archiviert_am|column/i.test(t)) {
        return NextResponse.json({ success: false, code: 'ARCHIV_SPALTE_FEHLT', error: 'Archivieren ist noch nicht vorbereitet: Die Datenbank-Änderung phase-205-projekt-archiv.sql fehlt.' }, { status: 503 });
      }
      throw new Error(t);
    }

    const rows = await res.json();
    if (!rows?.length && bedingung) {
      return NextResponse.json({ success: false, code: 'PROJEKT_GEAENDERT', error: 'Der Auftrag wurde gerade von jemand anderem geändert (z. B. eine Rechnung wurde angelegt). Bitte neu laden und noch einmal speichern.' }, { status: 409 });
    }
    if (!rows?.length) {
      return NextResponse.json({ success: false, error: 'Projekt nicht gefunden.' }, { status: 404 });
    }

    try { after(() => merkeBearbeiter(id, bearbeiter)); } catch { /* außerhalb eines Requests (Tests): nichts merken */ }

    // NEU: Bei echter Neu-Annahme automatisch Lager reservieren +
    // Transportaufträge anlegen (Zusammenspiel Aufmaß→Lager→Tour).
    if (solltAutomatikAusloesen) {
      after(() => beiAngebotsannahmeSicher(id));
    }
    if (solltFahrtNachholen && !solltAutomatikAusloesen) {
      after(() => fahrtNachholenSicher(id));
    }

    // Phase 17: Impact-Tracking – Abschluss mit Marge erfassen
    if (status === 'completed') {
      const p = rows[0];
      await trackImpact('projekt_abgeschlossen', p.margin_percent ?? null, '%', {
        projekt_id: p.id,
        total_value: p.total_value ?? null,
      });
    }

    return NextResponse.json({ success: true, project: projektFuerRolle(rows[0], role, await bereichAusgeblendet('preise_margen', role)) });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}

// ─── DELETE: Projekt löschen ───
export async function DELETE(req: NextRequest) {
  const role = await callerRole();
  if (!role || !WRITE_ROLES.includes(role)) {
    return NextResponse.json(
      { success: false, error: 'Nur Admin und Disposition dürfen Projekte löschen.' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'id erforderlich' }, { status: 400 });
    }

    const res = await fetch(`${url}/rest/v1/projects?id=eq.${filterWert(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (!res.ok) {
      const t = await res.text();
      // FK-Verletzung → verständliche deutsche Meldung (Muster aus Datenpflege)
      if (t.includes('foreign key') || t.includes('violates') || t.includes('23503')) {
        return NextResponse.json(
          {
            success: false,
            error: 'Projekt kann nicht gelöscht werden, weil noch Daten damit verknüpft sind (z. B. Touren, Transporte, Zeiteinträge oder Stücklisten). Tipp: Projekt stattdessen abschließen.',
          },
          { status: 409 }
        );
      }
      throw new Error(t);
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return serverErrorResponse(err);
  }
}
