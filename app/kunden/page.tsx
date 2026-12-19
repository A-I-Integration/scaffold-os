'use client';

import { speichereDokument } from '@/lib/dokument-layout-pdf';
import KundennummernKarte from '@/components/KundennummernKarte';
import KiAngebotFenster from '@/components/KiAngebotFenster';
import LandAuswahl from '@/components/LandAuswahl';
import { berechneForderung, mitBezugsGutschriften } from '@/lib/forderung';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Users, Plus, X, Save, Download, Mail, Check, RotateCcw, Search, FileText, Briefcase,
} from 'lucide-react';
import { generateInvoicePDF, fmtEur, fmtDate, type Invoice } from '@/lib/invoice-pdf';
import KundeAuftrag from '@/components/KundeAuftrag';
import { useRechnungVersenden } from '@/components/RechnungVersendenDialog';
import KundenKontakteEntwurf from '@/components/KundenKontakteEntwurf';
import AnfrageBaustelleFelder from '@/components/AnfrageBaustelleFelder';
import { LEERE_BAUSTELLE, baustelleAusgefuellt, haengeAnfrageDateienAn, legeAnfrageBaustelleAn, type AnfrageBaustelle } from '@/lib/anfrage-neu';
import { bereinigeKontakte, LEERER_KONTAKT, type KontaktEntwurf } from '@/lib/kunden-kontakte';
import { lokalesDatumIso } from '@/lib/datum'
import { kundenAlsCsv } from '@/lib/kunden-csv'
import { AUFTRAGGEBERARTEN, AUFTRAGGEBERART_LABEL, aehnlicheKunden, auftraggeberartAus, dubletteText, kundentypFuer, type Dublette } from '@/lib/kunden-dubletten'
import { WIN } from '@/components/win/Win'
import { FELD, KNOPF, KNOPF_HAUPT, TD_TEXT, TH_C, TH_L, TH_R, Fehlerzeile } from '@/components/fachtabelle/dicht'

// ============================================================
// SCAFFOLD OS – Kunden (Reiter für Admin/CEO + Disposition)
//
// • Kundenstamm ansehen und bearbeiten (Tabelle „customers")
// • Pro Kunde: alle Rechnungen mit Zahlungsstatus
// • Rechnung erneut per E-Mail versenden (PDF im Anhang)
// • Rechnung als PDF herunterladen / drucken
//
// Zuordnung Rechnung ↔ Kunde läuft über den Kundennamen
// (Schreibweise muss übereinstimmen – Hinweis unten).
// Rechte werden zusätzlich in /api/kunden erzwungen.
// ============================================================

interface Kunde {
  id: string;
  name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  mobil?: string | null;
  webseite?: string | null;
  branche?: string | null;
  anrede?: string | null;
  street: string | null;
  zip: string | null;
  city: string | null;
  land?: string | null;
  kundennummer?: string | null;
  notes: string | null;
  is_active: boolean;
  // NEU (Phase 95, DATEV-Sammeldebitor-Fix): optionale, vom Steuerberater
  // vergebene Einzeldebitoren-Kontonummer.
  datev_konto: string | null;
  kundentyp?: 'gewerblich' | 'privat';
  auftraggeberart?: string | null;
  kundenart?: 'bau' | 'material' | 'beides';
  ust_id?: string | null;
  leitweg_id?: string | null;
  bauleister_nachweis_bis?: string | null;
  created_at: string;
}

const LEER_FORM = {
  name: '', contact_person: '', email: '', phone: '', mobil: '', anrede: '', branche: '', webseite: '',
  street: '', zip: '', city: '', land: 'Deutschland', notes: '', datev_konto: '', kundentyp: 'gewerblich', auftraggeberart: 'unternehmen', kundenart: 'bau', ust_id: '', leitweg_id: '', bauleister_nachweis_bis: '',
};

const STATUS_LABEL: Record<string, string> = {
  offen: 'Offen',
  bezahlt: 'Bezahlt',
  ueberfaellig: 'Überfällig',
  storniert: 'Storniert',
};

const STATUS_BADGE: Record<string, string> = {
  offen: 'bg-amber-500/20 text-[#e8590c] border-amber-500/40',
  bezahlt: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  ueberfaellig: 'bg-red-500/20 text-red-300 border-red-500/40',
  storniert: 'bg-black/5 text-[#86868b] border-black/20/40',
};

const TYP_BADGE: Record<string, string> = {
  abschlag: 'Abschlag',
  schluss: 'Schluss',
};

// Rechnungen werden dem Kunden über den Namen zugeordnet
const nameMatch = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export default function KundenPage() {
  const router = useRouter();
  const [kiAnfrage, setKiAnfrage] = useState(false);
  const [kunden, setKunden] = useState<Kunde[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string | null; adresse: string | null; data: any; customer_id?: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  // Solange Rechnungen laden oder nicht geladen werden konnten, wird kein offener Betrag gezeigt
  const [rechnungenLadung, setRechnungenLadung] = useState<'laed' | 'ok' | 'fehler'>('laed');
  const [error, setError] = useState<string | null>(null);
  const [migrationFehlt, setMigrationFehlt] = useState(false);

  const [search, setSearch] = useState('');
  type SortKey = 'nummer' | 'name' | 'ort' | 'kontakt' | 'rechnungen' | 'offen' | 'angelegt';
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortAuf, setSortAuf] = useState(true);
  const [reiter, setReiter] = useState<'bau' | 'material'>('bau');
  const [nurOffen, setNurOffen] = useState(false);
  const [inaktivZeigen, setInaktivZeigen] = useState(false);
  const [aktivZeile, setAktivZeile] = useState<string | null>(null);
  const sucheRef = useRef<HTMLInputElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [neu, setNeu] = useState(false);
  const [form, setForm] = useState({ ...LEER_FORM });
  const [kontakte, setKontakte] = useState<KontaktEntwurf[]>([]);
  const [mitAnfrage, setMitAnfrage] = useState(false);
  const [anfrage, setAnfrage] = useState<AnfrageBaustelle>(LEERE_BAUSTELLE());
  const [anfrageDateien, setAnfrageDateien] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  // Dublettenprüfung: Treffer der Schnittstelle beim Speichern (Rückfrage „Trotzdem anlegen“)
  const [dubletten, setDubletten] = useState<Dublette[]>([]);
  // Live-Hinweis beim Tippen: vorhandene Kunden mit gleichem/ähnlichem Namen, gleicher E-Mail, Telefonnummer oder Anschrift
  const liveDubletten = neu ? aehnlicheKunden(form, kunden) : [];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setRechnungenLadung('laed');
    try {
      const [kRes, rRes, pRes] = await Promise.all([
        fetch('/api/kunden'),
        fetch('/api/invoices'),
        fetch('/api/projects'),
      ]);
      const kJson = await kRes.json();
      if (!kJson.success) {
        if (kJson.error === 'KUNDENSTAMM_MIGRATION_FEHLT') {
          setMigrationFehlt(true);
        } else {
          throw new Error(kJson.error || 'Kunden konnten nicht geladen werden');
        }
      } else {
        setKunden(kJson.kunden || []);
      }
      const rJson = await rRes.json();
      if (rJson.success) setInvoices(rJson.invoices || []);
      setRechnungenLadung(rJson.success ? 'ok' : 'fehler');
      const pJson = await pRes.json();
      if (pJson.success) setProjects(pJson.projects || []);
    } catch (err: any) {
      setError(err.message);
      setRechnungenLadung((z) => (z === 'ok' ? z : 'fehler'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const selected = kunden.find((k) => k.id === selectedId) || null;

  function selectKunde(k: Kunde) {
    router.push(`/kunden/${k.id}`);
  }

  function neuAnlegen() {
    setSelectedId(null);
    setNeu(true);
    setForm({ ...LEER_FORM, kundenart: reiter });
    setKontakte([LEERER_KONTAKT()]);
    setMitAnfrage(false);
    setAnfrage(LEERE_BAUSTELLE());
    setAnfrageDateien([]);
    // Das Formular steht unter der Liste: dorthin springen, sonst wirkt der Button wirkungslos
    setTimeout(() => {
      const feld = document.querySelector<HTMLInputElement>('[data-testid="neu-name"]');
      const ziel = feld ?? document.getElementById('kunden-detail');
      ziel?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      feld?.focus({ preventScroll: true });
    }, 50);
  }

  async function speichern(trotzdem = false) {
    if (!form.name.trim()) { alert('Bitte Name eingeben!'); return; }
    setDubletten([]);
    const pruefung = neu ? bereinigeKontakte(kontakte) : { kontakte: [] as KontaktEntwurf[], fehler: null };
    if (pruefung.fehler) { alert(pruefung.fehler); return; }
    const mitBaustelle = neu && mitAnfrage && baustelleAusgefuellt(anfrage);
    if (neu && mitAnfrage && !mitBaustelle) { alert('Bitte Bezeichnung, Adresse oder Beschreibung der Anfrage eintragen oder die Anfrage abwählen.'); return; }
    setSaving(true);
    try {
      const payload = Object.fromEntries(
        Object.entries(form).map(([k, v]) => [k, v.trim() || null])
      );
      payload.name = form.name.trim();
      const res = neu
        ? await fetch('/api/kunden', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...payload, dublettenPruefung: true, trotzdem }),
          })
        : await fetch('/api/kunden', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: selectedId, updates: payload }),
          });
      const json = await res.json();
      if (!json.success && Array.isArray(json.dubletten) && json.dubletten.length) { setDubletten(json.dubletten); return; }
      if (!json.success) throw new Error(json.error || 'Speichern fehlgeschlagen');
      if (json.bereitsVorhanden) { alert('Ein Kunde mit genau diesem Namen ist schon vorhanden und wurde geöffnet.'); }
      // Weitere Ansprechpartner anlegen (nur bei neuem Kunden); Fehler einzeln sammeln, der Kunde ist da.
      const nichtGespeichert: string[] = [];
      if (neu && json.kunde?.id) {
        for (const k of pruefung.kontakte) {
          try {
            const r = await fetch('/api/kunden-kontakte', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ customer_id: json.kunde.id, ...k }),
            });
            const rj = await r.json();
            if (!rj.success) throw new Error(rj.error || 'Fehler');
          } catch { nichtGespeichert.push(k.name); }
        }
      }
      // Anfrage (Baustelle) gleich mit anlegen
      let anfrageProjektId: string | null = null;
      let anfrageFehler: string | null = null;
      let dateiFehler: string | null = null;
      if (mitBaustelle && json.kunde?.id) {
        try { anfrageProjektId = await legeAnfrageBaustelleAn(anfrage, { id: json.kunde.id, name: json.kunde.name || form.name.trim() }); }
        catch (e) { anfrageFehler = e instanceof Error ? e.message : 'Fehler'; }
        if (anfrageProjektId && anfrageDateien.length) {
          const r = await haengeAnfrageDateienAn(anfrageProjektId, anfrageDateien);
          if (r.fehlgeschlagen.length) dateiFehler = `Nicht hochgeladen: ${r.fehlgeschlagen.map((x) => `${x.name} (${x.grund})`).join('; ')}. Bitte in der Baustelle im Reiter „Dokumente“ nachladen.`;
        }
      }
      await load();
      if (json.kunde?.id) setSelectedId(json.kunde.id);
      setNeu(false);
      setKontakte([]);
      setMitAnfrage(false);
      setAnfrage(LEERE_BAUSTELLE());
      const mitDateien = anfrageDateien.length > 0;
      setAnfrageDateien([]);
      if (dateiFehler) alert(dateiFehler);
      if (anfrageFehler) alert(`Kunde angelegt. Die Anfrage konnte nicht angelegt werden: ${anfrageFehler}`);
      else if (anfrageProjektId) {
        if (nichtGespeichert.length) alert(`Nicht gespeichert: ${nichtGespeichert.join(', ')}. Bitte im Kunden unter „Weitere Ansprechpartner“ nachtragen.`);
        router.push(`/kunden/${json.kunde.id}?baustelle=${anfrageProjektId}${mitDateien ? '&tab=dokumente' : ''}`);
      } else alert(nichtGespeichert.length
        ? `Kunde angelegt. Nicht gespeichert: ${nichtGespeichert.join(', ')}. Bitte im Kunden unter „Weitere Ansprechpartner“ nachtragen.`
        : neu ? 'Kunde angelegt.' : 'Kunde gespeichert.');
    } catch (err: any) {
      alert('Fehler: ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  /** Kundentyp direkt in der Liste ändern (zum Beispiel Privatkunden nach einem Import). */
  async function setzeKundentyp(k: Kunde, typ: 'gewerblich' | 'privat') {
    if (typ === (k.kundentyp === 'privat' ? 'privat' : 'gewerblich')) return;
    const vorher = k.kundentyp;
    setKunden((l) => l.map((x) => (x.id === k.id ? { ...x, kundentyp: typ } : x)));
    try {
      const res = await fetch('/api/kunden', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: k.id, updates: { kundentyp: typ } }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Speichern fehlgeschlagen');
    } catch (err) {
      setKunden((l) => l.map((x) => (x.id === k.id ? { ...x, kundentyp: vorher } : x)));
      alert('Der Kundentyp konnte nicht geändert werden: ' + (err instanceof Error ? err.message : 'Fehler'));
    }
  }

  async function toggleAktiv(k: Kunde) {
    try {
      const res = await fetch('/api/kunden', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: k.id, updates: { is_active: !k.is_active } }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      await load();
    } catch (err: any) {
      alert('Fehler: ' + err.message);
    }
  }

  // NEU: echtes Löschen für versehentlich angelegte, noch leere Kunden
  // (ohne Projekte/Rechnungen/Ansprechpartner) – für alles andere bleibt
  // "Deaktivieren" der richtige Weg, damit keine Daten verwaisen.
  async function handleLoeschen(k: Kunde) {
    if (!confirm(`„${k.name}" wirklich endgültig löschen? Das lässt sich nicht rückgängig machen.`)) return;
    try {
      const res = await fetch(`/api/kunden?id=${k.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setSelectedId(null);
      await load();
    } catch (err: any) {
      alert('Fehler: ' + err.message);
    }
  }

  // ─── Rechnungen des Kunden ───
  // NEU (Phase 34): echte Verknüpfung über customer_id ODER über ein Projekt
  // dieses Kunden. Namensvergleich nur noch Rückfalloption für alte Daten.
  const rechnungenVon = (k: Kunde) => {
    const eigeneIds = new Set(auftraegeVon(k).map((p) => p.id));
    const eigene = invoices.filter((i) =>
      i.customer_id === k.id ||
      (i.project_id && eigeneIds.has(i.project_id)) ||
      (!i.customer_id && !i.project_id && nameMatch(i.customer_name, k.name))
    );
    // Gutschriften gehören zu ihrer Bezugsrechnung, auch wenn sie selbst keiner Baustelle/keinem Kunden zugeordnet sind
    return mitBezugsGutschriften(eigene, invoices);
  };

  // ─── Aufträge (Projekte) des Kunden ───
  const auftraegeVon = (k: Kunde) =>
    projects.filter((p) => p.customer_id === k.id || (!p.customer_id && p.name && nameMatch(p.name, k.name)));

  function handlePDF(inv: Invoice) {
    const doc = generateInvoicePDF(inv);
    void speichereDokument(doc, 'rechnung', `Rechnung_${inv.invoice_number}.pdf`);
  }

  const versand = useRechnungVersenden();
  function handleMail(inv: Invoice, kunde: Kunde) {
    versand.starten(inv, kunde.email || '');
  }

  async function handleBezahlt(inv: Invoice) {
    const neuerStatus = inv.status === 'bezahlt' ? 'offen' : 'bezahlt';
    try {
      const res = await fetch('/api/invoices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: inv.id, status: neuerStatus }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      await load();
    } catch (err: any) {
      alert('Fehler: ' + err.message);
    }
  }

  const heute = lokalesDatumIso();
  const istFaelligUeberschritten = (inv: Invoice) =>
    inv.status === 'offen' && inv.due_date && inv.due_date < heute;

  // Gefilterte Liste (Suche über Name, Ort, Ansprechpartner)
  const q = search.trim().toLowerCase();
  const offenGesamt = (k: Kunde) =>
    berechneForderung(rechnungenVon(k) as never[]).offen;
  const ortVon = (k: Kunde) => [[k.zip, k.city].filter(Boolean).join(' '), k.land && k.land !== 'Deutschland' ? k.land : ''].filter(Boolean).join(', ');
  const sortWert = (k: Kunde): string | number => {
    switch (sortKey) {
      case 'nummer': { const n = k.kundennummer || ''; const z = Number(n.replace(/\D/g, '')); return n && Number.isFinite(z) ? z : Number.MAX_SAFE_INTEGER; }
      case 'ort': return (k.city || '').toLowerCase();
      case 'kontakt': return (k.contact_person || '').toLowerCase();
      case 'rechnungen': return rechnungenVon(k).length;
      case 'offen': return rechnungenLadung === 'ok' ? offenGesamt(k) : 0;
      case 'angelegt': return k.created_at || '';
      default: return k.name.toLowerCase();
    }
  };
  // Baukunden = bau + beides, Materialkunden = material + beides (Beides erscheint in beiden Reitern)
  const imReiter = (k: Kunde, r: 'bau' | 'material') => (k.kundenart || 'bau') === 'beides' || (k.kundenart || 'bau') === r;
  const anzahlBau = kunden.filter((k) => (inaktivZeigen || k.is_active) && imReiter(k, 'bau')).length;
  const anzahlMaterial = kunden.filter((k) => (inaktivZeigen || k.is_active) && imReiter(k, 'material')).length;
  const gefiltert = kunden
    .filter((k) => imReiter(k, reiter))
    .filter((k) => inaktivZeigen || k.is_active)
    .filter((k) =>
      !q ||
      k.name.toLowerCase().includes(q) ||
      (k.kundennummer || '').toLowerCase().includes(q) ||
      (k.city || '').toLowerCase().includes(q) ||
      (k.zip || '').toLowerCase().includes(q) ||
      (k.contact_person || '').toLowerCase().includes(q) ||
      (k.email || '').toLowerCase().includes(q) ||
      (k.phone || '').toLowerCase().includes(q) ||
      (k.mobil || '').toLowerCase().includes(q) ||
      (k.branche || '').toLowerCase().includes(q) ||
      (k.webseite || '').toLowerCase().includes(q)
    )
    .filter((k) => !nurOffen || (rechnungenLadung === 'ok' && offenGesamt(k) > 0))
    .sort((a, b) => {
      const x = sortWert(a), y = sortWert(b);
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de');
      return (sortAuf ? c : -c) || a.name.localeCompare(b.name, 'de');
    });
  const exportCsv = () => {
    const blob = new Blob(['\uFEFF' + kundenAlsCsv(gefiltert)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `Kunden_${lokalesDatumIso()}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const sortiere = (k: SortKey) => {
    if (k === sortKey) setSortAuf(!sortAuf);
    else { setSortKey(k); setSortAuf(k !== 'rechnungen' && k !== 'offen' && k !== 'angelegt'); }
  };
  const summeOffen = rechnungenLadung === 'ok' ? gefiltert.reduce((a, k) => a + offenGesamt(k), 0) : null;

  // Tastatur: Pfeile wählen, Enter öffnet, „/“ sucht, Strg+Alt+N neuer Kunde
  const taste = (e: KeyboardEvent) => {
    const ziel = e.target as HTMLElement | null;
    const imFeld = !!ziel && /^(INPUT|SELECT|TEXTAREA)$/.test(ziel.tagName) && !(ziel.tagName === 'INPUT' && (ziel as HTMLInputElement).type === 'checkbox');
    if (e.key === '/' && !imFeld) { e.preventDefault(); sucheRef.current?.focus(); return; }
    if (imFeld && !(e.key === 'ArrowDown' && ziel === sucheRef.current)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (gefiltert.length === 0) return;
      e.preventDefault();
      const i = gefiltert.findIndex((k) => k.id === aktivZeile);
      const n = e.key === 'ArrowDown' ? Math.min(gefiltert.length - 1, i + 1) : Math.max(0, i - 1);
      setAktivZeile(gefiltert[n].id);
      if (ziel === sucheRef.current) sucheRef.current?.blur();
      document.querySelector(`[data-kunde="${gefiltert[n].id}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && aktivZeile) {
      const k = gefiltert.find((x) => x.id === aktivZeile);
      if (k) selectKunde(k);
    }
  };
  const tasteRef = useRef(taste);
  tasteRef.current = taste;
  useEffect(() => {
    const h = (e: KeyboardEvent) => tasteRef.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const inputCls = `${FELD} w-full focus:outline-none focus:shadow-[inset_0_0_0_1.5px_#f07832]`;

  return (
    <div className="min-h-full" style={{ background: WIN.grund }}>
      {versand.dialog}
      {kiAnfrage && <KiAngebotFenster onClose={() => setKiAnfrage(false)} onFertig={(kundeId, projektId, zumAngebot) => router.push(zumAngebot ? `/aufmass/schritt6?id=${projektId}` : `/kunden/${kundeId}`)} />}
      <div className="p-3 flex flex-col gap-2">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[16px] font-bold">Kunden / Adressen</h1>
          <span className="text-[12px]">Klick auf Spaltenkopf sortiert · Pfeile wählen · Enter oder Doppelklick öffnet · „/“ sucht</span>
        </div>

        <div className="flex gap-1" role="tablist" data-testid="kunden-reiter">
          {([['bau', 'Baukunden', anzahlBau], ['material', 'Materialkunden', anzahlMaterial]] as const).map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={reiter === key}
              data-testid={`kunden-reiter-${key}`}
              onClick={() => { setReiter(key); setAktivZeile(null); }}
              className={`px-3 py-1 text-[13px] border ${reiter === key ? 'bg-white font-bold' : 'bg-[#e8e8e8]'}`}
              style={{ borderColor: '#b8b8b8' }}
            >{label} ({n})</button>
          ))}
        </div>

        {/* Hinweis, falls die Kundenstamm-Migration noch fehlt */}
        {migrationFehlt && (
          <Fehlerzeile>
            <strong>Kundenstamm-Tabelle fehlt auf dieser Instanz.</strong> Bitte einmal die Datei{' '}
            <code>supabase/migration-kundenstamm.sql</code>{' '}
            im Supabase SQL-Editor dieser Instanz ausführen – danach funktioniert dieser Reiter.
          </Fehlerzeile>
        )}
        {error && <Fehlerzeile>Fehler: {error}</Fehlerzeile>}

        <div className="flex flex-wrap items-end gap-3 border bg-white px-3 py-2" style={{ borderColor: '#b8b8b8' }}>
          <label className="text-[12px] flex flex-col gap-0.5">Suche (Kundennummer, Name, Ort, Ansprechpartner, E-Mail, Telefon, Mobil, Branche)
            <input ref={sucheRef} value={search} onChange={(e) => setSearch(e.target.value)} className={`${FELD} w-[300px]`} />
          </label>
          <label className="text-[12px] flex items-center gap-1.5 h-[24px]"><input type="checkbox" checked={nurOffen} onChange={(e) => setNurOffen(e.target.checked)} />nur mit offenem Betrag</label>
          <label className="text-[12px] flex items-center gap-1.5 h-[24px]"><input type="checkbox" checked={inaktivZeigen} onChange={(e) => setInaktivZeigen(e.target.checked)} />inaktive zeigen</label>
          <span className="ml-auto flex gap-2">
            <button type="button" className={KNOPF} onClick={exportCsv} data-testid="kunden-csv">CSV-Export</button>
            <button type="button" className={KNOPF} onClick={() => setKiAnfrage(true)} data-testid="ki-anfrage-oeffnen">KI-Angebot</button>
            <a href="/kunden/import" className={`${KNOPF} inline-flex items-center`}>Import</a>
            <button type="button" className={KNOPF_HAUPT} style={{ background: '#d9622b' }} onClick={neuAnlegen}>Neuer Kunde</button>
          </span>
        </div>

        <KundennummernKarte onGeaendert={() => void load()} />

        <div className="border bg-white" style={{ borderColor: '#b8b8b8' }}>
          <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 230px)' }}>
            <table className="border-collapse text-[12.5px] w-full">
              <thead>
                <tr>
                  {([['nummer', 'Kd.-Nr.', false], ['name', 'Name / Firma', false], ['ort', 'Ort', false], ['kontakt', 'Ansprechpartner', false]] as [SortKey, string, boolean][]).map(([k, l]) => (
                    <th key={k} className={`${TH_L} cursor-pointer`} onClick={() => sortiere(k)}>{l}{sortKey === k ? (sortAuf ? ' ▲' : ' ▼') : ''}</th>
                  ))}
                  <th className={TH_L}>Telefon</th>
                  <th className={TH_L}>Mobil</th>
                  <th className={TH_L}>Branche</th>
                  <th className={TH_L}>E-Mail</th>
                  <th className={TH_L} style={{ width: 84 }}>Typ</th>
                  <th className={`${TH_R} cursor-pointer`} style={{ width: 84 }} onClick={() => sortiere('rechnungen')}>Rechnungen{sortKey === 'rechnungen' ? (sortAuf ? ' ▲' : ' ▼') : ''}</th>
                  <th className={`${TH_R} cursor-pointer`} style={{ width: 110 }} onClick={() => sortiere('offen')}>Offen (€){sortKey === 'offen' ? (sortAuf ? ' ▲' : ' ▼') : ''}</th>
                  <th className={`${TH_L} cursor-pointer`} style={{ width: 84 }} onClick={() => sortiere('angelegt')}>Angelegt{sortKey === 'angelegt' ? (sortAuf ? ' ▲' : ' ▼') : ''}</th>
                  <th className={TH_C} style={{ width: 62 }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={11} className="px-3 py-6 text-center">Lade Kunden …</td></tr>}
                {!loading && gefiltert.length === 0 && (
                  <tr><td colSpan={11} className="px-3 py-6 text-center">
                    {kunden.length === 0 ? 'Noch keine Kunden. Lege den ersten an oder importiere Bestandskunden.' : 'Kein Kunde passt zu den Filtern.'}
                  </td></tr>
                )}
                {gefiltert.map((k) => {
                  const offen = rechnungenLadung === 'ok' ? offenGesamt(k) : null;
                  const aktiv = k.id === aktivZeile;
                  return (
                    <tr key={k.id} data-kunde={k.id} onClick={() => setAktivZeile(k.id)} onDoubleClick={() => selectKunde(k)}
                      style={{ background: aktiv ? '#fdeee5' : !k.is_active ? '#f6f6f6' : undefined, outline: aktiv ? '1.5px solid #f07832' : undefined, outlineOffset: -1.5, color: !k.is_active ? '#777' : undefined }}>
                      <td className={`${TD_TEXT} tabular-nums`} style={{ maxWidth: 110 }} data-testid="kunde-nummer">{k.kundennummer || ''}</td>
                      <td className={TD_TEXT} style={{ maxWidth: 280 }} title={k.name}>{k.name}</td>
                      <td className={TD_TEXT} style={{ maxWidth: 200 }} title={ortVon(k)}>{ortVon(k)}</td>
                      <td className={TD_TEXT} style={{ maxWidth: 160 }}>{k.contact_person || ''}</td>
                      <td className={TD_TEXT} style={{ maxWidth: 130 }}>{k.phone || ''}</td>
                      <td className={TD_TEXT} style={{ maxWidth: 130 }} data-testid="kunde-liste-mobil">{k.mobil || ''}</td>
                      <td className={TD_TEXT} style={{ maxWidth: 140 }} title={k.webseite || ''} data-testid="kunde-liste-branche">{k.branche || ''}</td>
                      <td className={TD_TEXT} style={{ maxWidth: 200 }} title={k.email || ''}>{k.email || ''}</td>
                      <td className={TD_TEXT} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                        <select aria-label={`Kundentyp von ${k.name}`} value={k.kundentyp === 'privat' ? 'privat' : 'gewerblich'} onChange={(e) => setzeKundentyp(k, e.target.value as 'gewerblich' | 'privat')} className="w-full cursor-pointer rounded border border-transparent bg-transparent px-0.5 py-0 text-inherit hover:border-slate-300 focus:border-[#f07832] focus:outline-none" data-testid="kunde-liste-typ">
                          <option value="gewerblich">Gewerblich</option>
                          <option value="privat">Privat</option>
                        </select>
                      </td>
                      <td className={`${TD_TEXT} text-right tabular-nums`}>{rechnungenVon(k).length || ''}</td>
                      <td className={`${TD_TEXT} text-right tabular-nums`} data-testid={rechnungenLadung !== 'ok' ? 'forderung-ladezustand' : undefined}>
                        {offen == null ? (rechnungenLadung === 'laed' ? '…' : 'n. v.') : offen > 0 ? fmtEur(offen) : ''}
                      </td>
                      <td className={`${TD_TEXT} tabular-nums`}>{k.created_at ? fmtDate(k.created_at.slice(0, 10)) : ''}</td>
                      <td className={`${TD_TEXT} text-center`}>{k.is_active ? '' : 'inaktiv'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-3 py-1.5 border-t text-[12.5px] tabular-nums" style={{ background: '#e9ecef', borderColor: '#b8b8b8' }}>
            <span>{gefiltert.length} von {kunden.length} Kunden</span>
            <span>{invoices.length} Rechnungen im System</span>
            <span className="ml-auto">Offen gesamt (Auswahl): {summeOffen == null ? (rechnungenLadung === 'laed' ? '…' : 'nicht verfügbar') : `${fmtEur(summeOffen)} €`}</span>
          </div>
        </div>

        <div className="space-y-6">
          {/* ─── Rechte Spalte: Detail / Bearbeiten ─── */}
          <div className="space-y-6" id="kunden-detail">
            {(selected || neu) ? (
              <>
                {/* Kundendaten-Formular */}
                <div className="border bg-white p-3 space-y-2" style={{ borderColor: '#b8b8b8' }}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-[14px] font-bold">
                      {neu ? 'Neuen Kunden anlegen' : selected!.name}
                    </h2>
                    {selected && (
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => toggleAktiv(selected)}
                          className="text-xs text-[#86868b] hover:text-[#1d1d1f] underline"
                        >
                          {selected.is_active ? 'Deaktivieren' : 'Wieder aktivieren'}
                        </button>
                        <button
                          onClick={() => handleLoeschen(selected)}
                          title="Nur möglich, wenn keine Projekte/Rechnungen/Ansprechpartner vorhanden sind"
                          className="text-xs text-red-600 hover:text-red-700 underline"
                        >
                          Endgültig löschen
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-x-3 gap-y-2">
                    <div className="md:col-span-3">
                      <label className="block text-[12px] mb-0.5">Name / Firma *</label>
                      <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="Bauunternehmen Mustermann GmbH" data-testid="neu-name" />
                      {neu && liveDubletten.length > 0 && (
                        <div className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-[12px]" data-testid="kunde-dubletten-live">
                          <div className="font-medium text-amber-900">Schon vorhanden? Bitte vor dem Anlegen prüfen:</div>
                          <ul className="mt-0.5 space-y-0.5">
                            {liveDubletten.map((d) => (
                              <li key={d.kunde.id} className="flex items-center justify-between gap-2">
                                <span className="text-amber-900">{dubletteText(d)}</span>
                                <button type="button" className="shrink-0 underline text-amber-900" onClick={() => { setNeu(false); setSelectedId(d.kunde.id); }}>Öffnen</button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Ansprechpartner</label>
                      <input value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} className={inputCls} placeholder="Max Mustermann" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Telefon</label>
                      <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} placeholder="0123 456789" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Mobil</label>
                      <input value={form.mobil} onChange={(e) => setForm({ ...form, mobil: e.target.value })} className={inputCls} placeholder="0170 1234567" data-testid="neu-mobil" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Anrede</label>
                      <input value={form.anrede} onChange={(e) => setForm({ ...form, anrede: e.target.value })} className={inputCls} placeholder="Herr, Frau, Familie oder Firma" data-testid="neu-anrede" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Branche</label>
                      <input value={form.branche} onChange={(e) => setForm({ ...form, branche: e.target.value })} className={inputCls} data-testid="neu-branche" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Webseite</label>
                      <input value={form.webseite} onChange={(e) => setForm({ ...form, webseite: e.target.value })} className={inputCls} placeholder="www.beispiel.de" data-testid="neu-webseite" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">E-Mail (für Rechnungsversand)</label>
                      <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} placeholder="buchhaltung@kunde.de" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Straße</label>
                      <input value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} className={inputCls} placeholder="Musterstraße 1" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">PLZ</label>
                      <input value={form.zip} onChange={(e) => setForm({ ...form, zip: e.target.value })} className={inputCls} placeholder="PLZ (z. B. 12345 oder L-1234)" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Ort</label>
                      <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputCls} placeholder="Musterstadt" />
                    </div>
                    <LandAuswahl label="Land" value={form.land} onChange={(land) => setForm({ ...form, land })} className={inputCls} testId="kunde-land" />
                    <div>
                      <label className="block text-[12px] mb-0.5">DATEV-Kontonummer (Einzeldebitor, optional)</label>
                      <input value={form.datev_konto} onChange={(e) => setForm({ ...form, datev_konto: e.target.value })} className={inputCls} placeholder="z. B. 10001 – sonst Sammelkonto" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Kundenart</label>
                      <select value={form.kundenart} onChange={(e) => setForm({ ...form, kundenart: e.target.value })} className={inputCls} data-testid="kunde-kundenart">
                        <option value="bau">Baukunde (Projekte / Baustellen)</option>
                        <option value="material">Materialkunde (Materialverkauf)</option>
                        <option value="beides">Beides</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Auftraggeberart</label>
                      <select value={form.auftraggeberart} onChange={(e) => { const art = auftraggeberartAus(e.target.value, form.kundentyp); setForm({ ...form, auftraggeberart: art, kundentyp: kundentypFuer(art) }); }} className={inputCls} data-testid="kunde-auftraggeberart">
                        {AUFTRAGGEBERARTEN.map((a) => <option key={a} value={a}>{AUFTRAGGEBERART_LABEL[a]}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Kundentyp (folgt der Auftraggeberart)</label>
                      <select value={form.kundentyp} onChange={(e) => setForm({ ...form, kundentyp: e.target.value })} className={inputCls}>
                        <option value="gewerblich">Unternehmen / Gewerbe</option>
                        <option value="privat">Privatperson</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">USt-IdNr. / TVA-Nr. (optional, z. B. LU12345678)</label>
                      <input value={form.ust_id} onChange={(e) => setForm({ ...form, ust_id: e.target.value })} className={inputCls} placeholder="DE123456789" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Leitweg-ID (nur Behörden, optional)</label>
                      <input value={form.leitweg_id} onChange={(e) => setForm({ ...form, leitweg_id: e.target.value })} className={inputCls} placeholder="z. B. 04011000-12345-67" />
                    </div>
                    <div>
                      <label className="block text-[12px] mb-0.5">Bescheinigung USt 1 TG gültig bis (für § 13b)</label>
                      <input type="date" value={form.bauleister_nachweis_bis} onChange={(e) => setForm({ ...form, bauleister_nachweis_bis: e.target.value })} className={inputCls} />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[12px] mb-0.5">Notizen</label>
                      <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls + ' h-auto min-h-[56px] py-1'} placeholder="z.B. zahlt immer schnell, Pönalen vereinbart…" />
                    </div>
                  </div>

                  {neu && <KundenKontakteEntwurf liste={kontakte} onChange={setKontakte} />}

                  {neu && (
                    <div className="space-y-2" data-testid="kunde-anfrage-block">
                      <label className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f]"><input type="checkbox" checked={mitAnfrage} onChange={(e) => setMitAnfrage(e.target.checked)} data-testid="kunde-anfrage-checkbox" /> Gleich eine Anfrage (Baustelle) für diesen Kunden anlegen</label>
                      {mitAnfrage && <AnfrageBaustelleFelder wert={anfrage} onChange={setAnfrage} dateien={anfrageDateien} onDateien={setAnfrageDateien} />}
                    </div>
                  )}

                  {dubletten.length > 0 && (
                    <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm" data-testid="kunde-dubletten">
                      <div className="font-semibold text-amber-900">Ein ähnlicher Kunde ist schon vorhanden. Nicht angelegt.</div>
                      <ul className="mt-1 space-y-0.5 text-[12px]">
                        {dubletten.map((d) => (
                          <li key={d.kunde.id} className="flex items-center justify-between gap-2">
                            <span className="text-amber-900">{dubletteText(d)}</span>
                            <button type="button" className="shrink-0 underline text-amber-900" onClick={() => { setDubletten([]); setNeu(false); setSelectedId(d.kunde.id); }}>Öffnen</button>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-2 flex gap-2">
                        <button type="button" className={KNOPF} onClick={() => speichern(true)} disabled={saving} data-testid="kunde-trotzdem-anlegen">Trotzdem als neuen Kunden anlegen</button>
                        <button type="button" className={KNOPF} onClick={() => setDubletten([])}>Eingabe ändern</button>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      onClick={() => speichern()}
                      disabled={saving}
                      className={`${KNOPF_HAUPT} flex items-center justify-center gap-2`} style={{ background: '#d9622b' }}
                    >
                      <Save className="h-4 w-4" /> {saving ? 'Speichert…' : neu ? 'Kunde anlegen' : 'Änderungen speichern'}
                    </button>
                    <button
                      onClick={() => { setNeu(false); setSelectedId(null); }}
                      className={`${KNOPF} flex items-center gap-2`}
                    >
                      <X className="h-4 w-4" /> Abbrechen
                    </button>
                  </div>
                </div>

                {selected && auftraegeVon(selected).length === 0 && rechnungenVon(selected).length === 0 && (
                  <p className="px-1 text-sm text-[#86868b]">
                    Keine Aufträge oder Rechnungen für diesen Kunden gefunden. Hinweis: Die Zuordnung läuft über den
                    Namen ("Kunde/Projektname" im Aufmaß bzw. "Kundenname" auf der Rechnung) – die Schreibweise muss
                    exakt mit dem Kundennamen hier übereinstimmen.
                  </p>
                )}

                {/* Aufträge des Kunden: je Auftrag Angebot, Rechnungen, Zusatzrechnung,
                    Fotos, Dokumentation und E-Mail-Verlauf (Phase 20) */}
                {selected && (() => {
                  const auftraege = auftraegeVon(selected);
                  if (auftraege.length === 0) return null;
                  return (
                    <div className="space-y-3">
                      <h2 className="text-lg font-bold text-[#1d1d1f] flex items-center gap-2 px-1">
                        <Briefcase className="h-5 w-5 text-[#e8590c]" /> Aufträge ({auftraege.length})
                      </h2>
                      {auftraege.map((p) => (
                        <KundeAuftrag
                          key={p.id}
                          project={p as any}
                          kunde={selected}
                          invoices={invoices}
                          rechnungenBereit={rechnungenLadung === 'ok'}
                          onInvoiceCreated={load}
                        />
                      ))}
                    </div>
                  );
                })()}

                {/* Rechnungen ohne zuordenbaren Auftrag (z.B. abweichende Schreibweise) */}
                {selected && (() => {
                  const auftraege = auftraegeVon(selected);
                  const rechnungen = mitBezugsGutschriften(
                    rechnungenVon(selected).filter((i) => !auftraege.some((p) => p.id === i.project_id)),
                    invoices,
                  );
                  const offen = berechneForderung(rechnungen as never[]).offen;
                  if (rechnungen.length === 0) return null;
                  return (
                    <div className="bg-[#f5f5f7] rounded-xl border border-blue-500/20 overflow-hidden">
                      <div className="px-6 py-4 border-b border-black/10 flex items-center justify-between">
                        <h2 className="text-lg font-bold text-[#1d1d1f] flex items-center gap-2">
                          <FileText className="h-5 w-5 text-[#e8590c]" /> Weitere Rechnungen (keinem Auftrag zugeordnet)
                        </h2>
                        <p className="text-sm text-[#86868b]">
                          {rechnungen.length} Stück{rechnungenLadung !== 'ok' ? (
                            <span> · Offen: {rechnungenLadung === 'laed' ? '…' : 'nicht verfügbar'}</span>
                          ) : offen > 0 && (
                            <span className="text-[#e8590c] font-semibold"> · {fmtEur(offen)} € offen</span>
                          )}
                        </p>
                      </div>
                      {rechnungen.length === 0 ? (
                        <p className="p-6 text-sm text-[#86868b]">
                          Keine Rechnungen für diesen Kunden gefunden. Hinweis: Rechnungen werden über den
                          Kundennamen zugeordnet – die Schreibweise muss exakt übereinstimmen.
                        </p>
                      ) : (
                        <ul className="divide-y divide-black/5">
                          {rechnungen.map((inv) => (
                            <li key={inv.id} className="px-6 py-4 flex flex-wrap items-center gap-3">
                              <div className="flex-1 min-w-[200px]">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-sm text-[#1d1d1f]">{inv.invoice_number}</span>
                                  {inv.invoice_type && inv.invoice_type !== 'standard' && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-700 border border-blue-500/40">
                                      {TYP_BADGE[inv.invoice_type]}
                                    </span>
                                  )}
                                  <span className={`text-[10px] px-1.5 py-0.5 rounded border ${STATUS_BADGE[inv.status]}`}>
                                    {STATUS_LABEL[inv.status]}
                                  </span>
                                </div>
                                <p className="text-xs text-[#86868b] mt-0.5">
                                  {fmtDate(inv.invoice_date)} · fällig{' '}
                                  <span className={istFaelligUeberschritten(inv) ? 'text-red-600 font-semibold' : ''}>
                                    {fmtDate(inv.due_date)}
                                  </span>
                                </p>
                              </div>
                              <span className="font-bold text-[#1d1d1f] whitespace-nowrap">
                                {fmtEur(Number(inv.gross_amount))} €
                              </span>
                              <div className="flex gap-1">
                                <button
                                  onClick={() => handlePDF(inv)}
                                  title="PDF herunterladen / drucken"
                                  className="p-2 rounded-lg bg-black/10 hover:bg-black/20 text-[#1d1d1f] transition-colors"
                                >
                                  <Download className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => handleMail(inv, selected)}
                                  title="Rechnung erneut per E-Mail senden"
                                  className="p-2 rounded-lg bg-blue-600/20 hover:bg-blue-600/40 text-blue-700 transition-colors"
                                >
                                  <Mail className="h-4 w-4" />
                                </button>
                                {inv.status !== 'storniert' && (
                                  <button
                                    onClick={() => handleBezahlt(inv)}
                                    title={inv.status === 'bezahlt' ? 'Wieder auf offen setzen' : 'Als bezahlt markieren'}
                                    className={`p-2 rounded-lg transition-colors ${
                                      inv.status === 'bezahlt'
                                        ? 'bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-700'
                                        : 'bg-black/10 hover:bg-emerald-600/30 text-[#86868b] hover:text-emerald-700'
                                    }`}
                                  >
                                    {inv.status === 'bezahlt' ? <RotateCcw className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                                  </button>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
