'use client';

import SteuerberaterPaket from '@/components/SteuerberaterPaket';
import { stundenCsv } from '@/lib/steuerberater-paket';
import { pnrVon } from '@/lib/personalnummer';
import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { workdaysInMonth, BREAK_RULE_TEXT } from '@/lib/worktime';
import ZeitTagesuebersicht from '@/components/ZeitTagesuebersicht';
import ZeitAuswertung from '@/components/ZeitAuswertung';
import ZeitUebersicht from '@/components/ZeitUebersicht';
import { ladeExcel } from '@/lib/excel-liste';
import { spesenJeTag, spesenCsv, type SpesenTagZeile } from '@/lib/spesen-export';
import { endbetrag } from '@/lib/spesen';
import { kuerzungText } from '@/lib/zeit-kuerzung';
import {
  Clock, ChevronDown, ChevronRight, Download, Plus, Pencil, X, Check,
} from 'lucide-react';

// ============================================================
// SCAFFOLD OS – Monatsübersicht Zeiterfassung (Nr. 6)
//
// Für admin / disponent / bauleiter (lesen).
// Korrigieren & Nachtragen: nur admin / disponent
// (wird zusätzlich in /api/zeiterfassung erzwungen).
//
// • Stunden je Mitarbeiter/Monat + Pause
// • Soll-Vergleich (Wochenstunden ÷ 5 × Arbeitstage Mo–Fr)
// • Überstunden (Differenz)
// • Korrektur + Nachtragen direkt in der Übersicht
// • CSV-Export (Excel-tauglich, ; und Komma-Dezimal)
// ============================================================

interface Employee {
  id: string;
  personalnummer?: string | null;
  first_name: string;
  last_name: string;
  weekly_hours: number;
  status: string;
}

interface Entry {
  id: string;
  employee_id: string;
  work_date: string;
  start_time: string | null;
  end_time: string | null;
  hours: number | null;
  break_minutes: number | null;
  note: string | null;
  project_id?: string | null;
  project?: { id: string; name: string } | null;
  spesen_euro?: number | null;
  fahrzeit_minuten?: number | null;
  uebernachtung?: boolean | null;
  kuerzung_stunden?: number | null;
  kuerzung_grund?: string | null;
}

interface Summary { ist_hours: number; pause_minutes: number; days: number }

const fmtH = (n: number) =>
  n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtTime = (ts: string | null) =>
  ts ? new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '–';

const fmtDate = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });

function currentMonth(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
}

export default function ZeiterfassungPage() {
  const [month, setMonth] = useState(currentMonth());
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [entriesBy, setEntriesBy] = useState<Record<string, Entry[]>>({});
  const [summary, setSummary] = useState<Record<string, Summary>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [canEdit, setCanEdit] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  // Korrektur-/Nachtragen-Formular
  const [editId, setEditId] = useState<string | null>(null);
  const [fVon, setFVon] = useState('');
  const [fBis, setFBis] = useState('');
  const [fStunden, setFStunden] = useState('');
  const [fPause, setFPause] = useState('');
  const [fNotiz, setFNotiz] = useState('');
  // Stundenkürzung mit internem Grund (nur Korrektur; lib/zeit-kuerzung.ts)
  const [fKuerzung, setFKuerzung] = useState('');
  const [fKuerzungGrund, setFKuerzungGrund] = useState('');
  const [fProjekt, setFProjekt] = useState('');
  const [projekte, setProjekte] = useState<{ id: string; name: string }[]>([]);
  const [fSpesen, setFSpesen] = useState('');
  const [fFahrzeit, setFFahrzeit] = useState('');
  const [fUebernachtung, setFUebernachtung] = useState(false);
  const [addFor, setAddFor] = useState<string | null>(null);
  const [aDatum, setADatum] = useState('');
  const [saving, setSaving] = useState(false);
  const [spesenTage, setSpesenTage] = useState<SpesenTagZeile[]>([]);
  const [auszahlung, setAuszahlung] = useState<string | null>(null);
  const [ansicht, setAnsicht] = useState<'monat' | 'tag' | 'uebersicht' | 'auswertung'>('monat');

  // Rolle holen → darf korrigieren?
  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single();
      setCanEdit(p?.role === 'admin' || p?.role === 'disponent');
    })();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let ep = `/api/zeiterfassung?month=${month}`;
      if (employeeFilter) ep += `&employee_id=${employeeFilter}`;
      const res = await fetch(ep, { cache: 'no-store' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setEmployees(json.employees);
      setEntriesBy(json.entriesByEmployee);
      setSummary(json.summary);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [month, employeeFilter]);

  useEffect(() => { load(); }, [load]);

  // Tages-Spesen des Monats (nur Chef und Dispo; für andere bleibt die Liste leer)
  useEffect(() => {
    if (!canEdit) { setSpesenTage([]); return; }
    fetch(`/api/spesen?monat=${month}`, { cache: 'no-store' }).then(r => r.json()).then(j => { if (j.success) { setSpesenTage(j.tage); setAuszahlung(j.auszahlung); } else setSpesenTage([]); }).catch(() => setSpesenTage([]));
  }, [month, canEdit]);

  // NEU (Phase 52): Projekte für die Soll-Ist-Zuordnung laden
  useEffect(() => {
    fetch('/api/projects').then((r) => r.json()).then((j) => {
      if (j.success) setProjekte((j.projects || []).map((p: any) => ({ id: p.id, name: p.name })));
    }).catch(() => {});
  }, []);

  // ─── Soll-Berechnung (Wochenstunden ÷ 5 × Arbeitstage Mo–Fr) ───
  const workdays = workdaysInMonth(month);
  const sollFor = (emp: Employee) =>
    Math.round((((emp.weekly_hours || 40) / 5) * workdays) * 100) / 100;

  // ─── Korrektur starten ───
  function startEdit(e: Entry) {
    setEditId(e.id);
    setFVon(e.start_time ? fmtTime(e.start_time) : '');
    setFBis(e.end_time ? fmtTime(e.end_time) : '');
    setFStunden(e.hours !== null ? String(e.hours).replace('.', ',') : '');
    setFPause(e.break_minutes ? String(e.break_minutes) : '');
    setFNotiz(e.note || '');
    setFKuerzung(e.kuerzung_stunden ? String(e.kuerzung_stunden).replace('.', ',') : '');
    setFKuerzungGrund(e.kuerzung_grund || '');
    setAddFor(null);
  }

  function startAdd(empId: string) {
    setAddFor(empId);
    setADatum(`${month}-01`);
    setFVon(''); setFBis(''); setFStunden(''); setFPause(''); setFNotiz(''); setFKuerzung(''); setFKuerzungGrund(''); setFProjekt(''); setFSpesen(''); setFFahrzeit(''); setFUebernachtung(false);
    setEditId(null);
  }

  function resetForm() {
    setEditId(null); setAddFor(null);
    setFVon(''); setFBis(''); setFStunden(''); setFPause(''); setFNotiz(''); setFKuerzung(''); setFKuerzungGrund(''); setFProjekt(''); setFSpesen(''); setFFahrzeit(''); setFUebernachtung(false);
  }

  // Von/Bis (lokal eingegeben) → ISO für die API
  function toISO(datum: string, hhmm: string): string | null {
    if (!hhmm) return null;
    return new Date(`${datum}T${hhmm}:00`).toISOString();
  }

  // ─── Speichern: Korrektur ───
  async function saveEdit(e: Entry) {
    setSaving(true); setMsg('');
    try {
      const body: any = { id: e.id };
      const nurKuerzung = !fVon && !fBis && !fStunden && (fKuerzung !== '' || (e.kuerzung_stunden ?? 0) > 0);
      if (fVon && fBis) {
        body.start_time = toISO(e.work_date, fVon);
        body.end_time = toISO(e.work_date, fBis);
      } else if (fStunden) {
        // Eingegebene Stunden gelten vor der Kürzung; die Kürzung wird darauf angewendet
        body.hours = parseFloat(fStunden.replace(',', '.'));
        body.break_minutes = fPause ? parseInt(fPause, 10) : 0;
      } else if (!nurKuerzung) {
        throw new Error('Entweder Von+Bis oder Stunden angeben.');
      }
      body.note = fNotiz || null;
      if (fKuerzung !== '' || (e.kuerzung_stunden ?? 0) > 0) { body.kuerzung_stunden = fKuerzung === '' ? 0 : parseFloat(fKuerzung.replace(',', '.')); body.kuerzung_grund = fKuerzungGrund || null; }

      const res = await fetch('/api/zeiterfassung', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setMsg('✅ Eintrag korrigiert.');
      resetForm();
      load();
    } catch (err: any) {
      setMsg('Fehler: ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  // ─── Speichern: Nachtragen ───
  async function saveAdd(empId: string) {
    setSaving(true); setMsg('');
    try {
      if (!aDatum) throw new Error('Datum fehlt.');
      const body: any = { employee_id: empId, work_date: aDatum, note: fNotiz || null, project_id: fProjekt || null, spesen_euro: fSpesen ? parseFloat(fSpesen.replace(',', '.')) : 0, fahrzeit_minuten: fFahrzeit ? parseInt(fFahrzeit, 10) : 0, uebernachtung: fUebernachtung };
      if (fVon && fBis) {
        body.start_time = toISO(aDatum, fVon);
        body.end_time = toISO(aDatum, fBis);
      } else if (fStunden) {
        body.hours = parseFloat(fStunden.replace(',', '.'));
        if (fPause) body.break_minutes = parseInt(fPause, 10);
      } else {
        throw new Error('Entweder Von+Bis oder Stunden angeben.');
      }

      const res = await fetch('/api/zeiterfassung', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setMsg('✅ Eintrag nachgetragen.');
      resetForm();
      load();
    } catch (err: any) {
      setMsg('Fehler: ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  // ─── CSV-Export (Excel: ; getrennt, Komma-Dezimal, BOM) ───
  function exportCSV() {
    const zq = (s: string) => `"${(s || '').replace(/"/g, '""')}"`;
    const zahl = (n: number) => String(n).replace('.', ',');
    const spesenTag = new Map(spesenJeTag(Object.values(entriesBy).flat(), spesenTage).map(z => [`${z.employee_id}|${z.work_date}`, z.betrag]));
    const spesenGezeigt = new Set<string>();
    const lines: string[] = ['Mitarbeiter;Datum;Von;Bis;Pause (min);Stunden;Spesen (EUR);Notiz'];

    for (const emp of employees) {
      const es = entriesBy[emp.id] || [];
      if (es.length === 0) continue;
      const name = `${emp.last_name}, ${emp.first_name}`;
      for (const e of es) {
        lines.push([
          zq(name), fmtDate(e.work_date), fmtTime(e.start_time), fmtTime(e.end_time),
          e.break_minutes || 0,
          e.hours !== null ? zahl(e.hours) : 'läuft',
          (() => { const k = `${emp.id}|${e.work_date}`; if (spesenGezeigt.has(k) || !spesenTag.has(k)) return ''; spesenGezeigt.add(k); return zahl(spesenTag.get(k)!); })(),
          zq(e.note || ''),
        ].join(';'));
      }
      const s = summary[emp.id];
      if (s) {
        const soll = sollFor(emp);
        lines.push(`${zq(name + ' – SUMME')};;; ${s.pause_minutes} ;${zahl(s.ist_hours)};`);
        lines.push(`${zq(name + ' – SOLL')};;;;;${zahl(soll)};`);
        lines.push(`${zq(name + ' – DIFFERENZ')};;;;;${zahl(Math.round((s.ist_hours - soll) * 100) / 100)};`);
      }
    }

    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `zeiterfassung_${month}.csv`;
    a.click();
  }

  // ─── Excel-Liste (.xlsx): gleiche Zeilen wie die CSV, aber mit echten Zahlen ───
  function exportExcel() {
    const spesenTag = new Map(spesenJeTag(Object.values(entriesBy).flat(), spesenTage).map(z => [`${z.employee_id}|${z.work_date}`, z.betrag]));
    const gezeigt = new Set<string>();
    const zeilen: (string | number | null)[][] = [];
    for (const emp of employees) {
      const es = entriesBy[emp.id] || [];
      if (es.length === 0) continue;
      const name = `${emp.last_name}, ${emp.first_name}`;
      for (const e of es) {
        const k = `${emp.id}|${e.work_date}`;
        const sp = !gezeigt.has(k) && spesenTag.has(k) ? spesenTag.get(k)! : null;
        if (sp !== null) gezeigt.add(k);
        zeilen.push([name, fmtDate(e.work_date), fmtTime(e.start_time), fmtTime(e.end_time), e.break_minutes || 0, e.hours !== null ? e.hours : 'läuft', sp, e.note || '']);
      }
      const s = summary[emp.id];
      if (s) {
        const soll = sollFor(emp);
        zeilen.push([`${name} – SUMME`, '', '', '', s.pause_minutes, s.ist_hours, null, '']);
        zeilen.push([`${name} – SOLL`, '', '', '', null, soll, null, '']);
        zeilen.push([`${name} – DIFFERENZ`, '', '', '', null, Math.round((s.ist_hours - soll) * 100) / 100, null, '']);
      }
    }
    ladeExcel(`zeiterfassung_${month}.xlsx`, [{ name: 'Zeiterfassung', kopf: ['Mitarbeiter', 'Datum', 'Von', 'Bis', 'Pause (min)', 'Stunden', 'Spesen (EUR)', 'Notiz'], zeilen }]);
  }

  // ─── DATEV-Lohnexport (Stundenerfassungsdaten für den Steuerberater) ───
  // Pragmatisches Importformat: Personalnummer;Name;Vorname;Datum;Stunden;Bemerkung
  // – vom Steuerberater in DATEV Lohn und Gehalt importierbar/zuordenbar.
  // Personalnummer: das Feld aus dem Personalstamm; ist es leer, das bisherige Kürzel aus der Mitarbeiter-ID.
  function exportDatev() {
    const { csv } = stundenCsv(employees, entriesBy);
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `datev_lohn_${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ─── Spesen-Export (eigene Datei, damit das bestehende DATEV-Format unverändert bleibt) ───
  function exportSpesen() {
    const ma: Record<string, { nachname: string; vorname: string; pnr: string }> = {};
    for (const e of employees) ma[e.id] = { nachname: e.last_name || '', vorname: e.first_name || '', pnr: pnrVon(e.id, e.personalnummer) };
    const csv = spesenCsv(spesenJeTag(Object.values(entriesBy).flat(), spesenTage), ma, auszahlung);
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `spesen_${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ─── Formular (Korrektur + Nachtragen, gleiche Felder) ───
  function formular(onSave: () => void, datum?: string) {
    const input = 'bg-[#f5f5f7] border border-black/10 rounded-lg px-3 py-2 text-sm text-[#1d1d1f] w-full focus:outline-none focus:border-[#e8590c]';
    return (
      <div className="bg-[#fbfbfd] border border-[#e8590c]/40 rounded-xl p-3 mt-2 space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="text-xs text-[#86868b]">Von</label>
            <input type="time" value={fVon} onChange={e => setFVon(e.target.value)} className={input} />
          </div>
          <div>
            <label className="text-xs text-[#86868b]">Bis</label>
            <input type="time" value={fBis} onChange={e => setFBis(e.target.value)} className={input} />
          </div>
          <div>
            <label className="text-xs text-[#86868b]">oder Stunden (Netto)</label>
            <input inputMode="decimal" placeholder="z. B. 7,5" value={fStunden} onChange={e => setFStunden(e.target.value)} className={input} />
          </div>
          <div>
            <label className="text-xs text-[#86868b]">Pause (min)</label>
            <input inputMode="numeric" placeholder="0" value={fPause} onChange={e => setFPause(e.target.value)} className={input} />
          </div>
        </div>
        <input placeholder="Notiz (optional)" value={fNotiz} onChange={e => setFNotiz(e.target.value)} className={input} />
        {editId !== null && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border-t border-black/5 pt-2" data-testid="kuerzung-felder">
            <div>
              <label className="text-xs text-[#86868b]">Kürzung (h)</label>
              <input inputMode="decimal" placeholder="z. B. 1" value={fKuerzung} onChange={e => setFKuerzung(e.target.value)} className={input} data-testid="kuerzung-stunden" />
            </div>
            <div className="col-span-2 sm:col-span-3">
              <label className="text-xs text-[#86868b]">Grund der Kürzung (nur im Büro sichtbar, nicht im Steuerberater-Paket, nicht im Stundenzettel)</label>
              <input placeholder="z. B. Leistung nicht erbracht" value={fKuerzungGrund} onChange={e => setFKuerzungGrund(e.target.value)} className={input} data-testid="kuerzung-grund" />
            </div>
          </div>
        )}
        <div>
          <label className="text-xs text-[#86868b]">Projekt (optional, für Soll-Ist-Vergleich)</label>
          <select value={fProjekt} onChange={e => setFProjekt(e.target.value)} className={input}>
            <option value="">– kein Projekt (z.B. Büro, allgemein) –</option>
            {projekte.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        {/* NEU (Phase 53): Spesen, Fahrzeiten, Übernachtung für die Lohnabrechnung.
            Verpflegungspauschalen (14€/28€) und Übernachtungspauschale (20€)
            aktuell recherchiert – als Schnellauswahl, weiterhin frei änderbar,
            keine Steuerberatung. */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-xs text-[#86868b]">Spesen (€)</label>
            <input inputMode="decimal" placeholder="0,00" value={fSpesen} onChange={e => setFSpesen(e.target.value)} className={input} />
            <div className="flex gap-1 mt-1">
              <button type="button" onClick={() => setFSpesen('14')} className="text-[10px] px-2 py-0.5 rounded bg-black/5 hover:bg-black/10">&gt;8h: 14€</button>
              <button type="button" onClick={() => setFSpesen('28')} className="text-[10px] px-2 py-0.5 rounded bg-black/5 hover:bg-black/10">24h: 28€</button>
            </div>
          </div>
          <div>
            <label className="text-xs text-[#86868b]">Fahrzeit (min)</label>
            <input inputMode="numeric" placeholder="0" value={fFahrzeit} onChange={e => setFFahrzeit(e.target.value)} className={input} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#424245]">
          <input type="checkbox" checked={fUebernachtung} onChange={e => { setFUebernachtung(e.target.checked); if (e.target.checked && !fSpesen) setFSpesen('20'); }} />
          Übernachtung (auswärtige Baustelle) – Pauschale 20€
        </label>
        <p className="text-xs text-[#86868b]">
          Von+Bis → Pause automatisch ({BREAK_RULE_TEXT}). Nur Stunden → gilt als Netto.
        </p>
        <div className="flex gap-2">
          <button onClick={onSave} disabled={saving}
            className="inline-flex items-center gap-1.5 bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors">
            <Check className="w-4 h-4" /> {saving ? 'Speichert …' : 'Speichern'}
          </button>
          <button onClick={resetForm}
            className="inline-flex items-center gap-1.5 border border-black/10 text-[#424245] text-sm px-4 py-2 rounded-xl hover:border-black/20 transition-colors">
            <X className="w-4 h-4" /> Abbrechen
          </button>
        </div>
      </div>
    );
  }

  const gesamtIst = employees.reduce((s, e) => s + (summary[e.id]?.ist_hours || 0), 0);
  const gesamtSoll = employees
    .filter(e => (summary[e.id]?.ist_hours || 0) > 0)
    .reduce((s, e) => s + sollFor(e), 0);

  return (
    // FIX: eigener dunkler Hintergrund – der Inhaltsbereich der Sidebar
    // ist hell (bg-slate-100), weißer Text wäre sonst unsichtbar.
    <div className="min-h-screen bg-[#fbfbfd] p-4 md:p-8">
    <div className="max-w-6xl mx-auto text-[#1d1d1f]">
      <div className="flex gap-2 mb-4">
        {([['monat', 'Monat'], ['tag', 'Tag'], ['uebersicht', 'Tagesübersicht'], ['auswertung', 'Auswertung']] as const).map(([k, l]) => (
          <button key={k} data-testid={`zeit-reiter-${k}`} onClick={() => setAnsicht(k)}
            className={`text-sm px-4 py-2 rounded-xl border ${ansicht === k ? 'bg-[#e8590c] text-white border-[#e8590c]' : 'border-black/10 text-[#424245]'}`}>{l}</button>
        ))}
      </div>
      {ansicht === 'auswertung' ? <ZeitAuswertung canEdit={canEdit} /> : ansicht === 'uebersicht' ? <ZeitUebersicht canEdit={canEdit} /> : ansicht === 'tag' ? <ZeitTagesuebersicht canEdit={canEdit} /> : (<>
      {/* Kopf */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <Clock className="w-7 h-7 text-[#e8590c]" />
        <h1 className="text-2xl font-bold">Zeiterfassung</h1>
        <div className="flex flex-wrap items-center gap-3 ml-auto">
          <input type="month" value={month} onChange={e => setMonth(e.target.value)}
            className="bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#e8590c]" />
          <select value={employeeFilter} onChange={e => setEmployeeFilter(e.target.value)}
            className="bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#e8590c]">
            <option value="">Alle Mitarbeiter</option>
            {employees.map(e => (
              <option key={e.id} value={e.id}>{e.last_name}, {e.first_name}</option>
            ))}
          </select>
          <button onClick={exportCSV}
            className="inline-flex items-center gap-1.5 border border-black/10 hover:border-[#e8590c] text-[#424245] hover:text-[#e8590c] text-sm px-4 py-2 rounded-xl transition-colors">
            <Download className="w-4 h-4" /> CSV
          </button>
          <button onClick={exportExcel} data-testid="export-excel"
            className="inline-flex items-center gap-1.5 border border-black/10 hover:border-[#e8590c] text-[#424245] hover:text-[#e8590c] text-sm px-4 py-2 rounded-xl transition-colors">
            <Download className="w-4 h-4" /> Excel
          </button>
          <button onClick={exportDatev}
            title="Stundenerfassung im DATEV-Importformat (für den Steuerberater)"
            className="inline-flex items-center gap-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-600/50 text-emerald-700 text-sm px-4 py-2 rounded-xl transition-colors">
            <Download className="w-4 h-4" /> DATEV Lohn
          </button>
          <button onClick={exportSpesen} data-testid="export-spesen"
            title="Spesen je Mitarbeiter und Tag (Tagesberechnung oder Handeingabe) mit Auszahlungsmonat"
            className="inline-flex items-center gap-1.5 border border-black/10 hover:border-[#e8590c] text-[#424245] hover:text-[#e8590c] text-sm px-4 py-2 rounded-xl transition-colors">
            <Download className="w-4 h-4" /> Spesen
          </button>
        </div>
      </div>

      <SteuerberaterPaket monat={month} />

      {msg && (
        <div className={`rounded-xl p-3 text-sm mb-4 ${msg.startsWith('✅') ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>
          {msg}
        </div>
      )}
      {error && (
        <div className="rounded-xl p-3 text-sm mb-4 bg-red-50 border border-red-200 text-red-700">{error}</div>
      )}

      {/* Summen-Karten */}
      {!loading && !error && (
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="bg-white border border-black/10 rounded-xl p-4">
            <p className="text-xs text-[#86868b]">Ist-Stunden</p>
            <p className="text-2xl font-bold text-[#e8590c]">{fmtH(Math.round(gesamtIst * 100) / 100)}</p>
          </div>
          <div className="bg-white border border-black/10 rounded-xl p-4">
            <p className="text-xs text-[#86868b]">Soll (aktive MA mit Stunden)</p>
            <p className="text-2xl font-bold">{fmtH(Math.round(gesamtSoll * 100) / 100)}</p>
          </div>
          <div className="bg-white border border-black/10 rounded-xl p-4">
            <p className="text-xs text-[#86868b]">Differenz</p>
            <p className={`text-2xl font-bold ${gesamtIst - gesamtSoll >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {gesamtIst - gesamtSoll >= 0 ? '+' : ''}{fmtH(Math.round((gesamtIst - gesamtSoll) * 100) / 100)}
            </p>
          </div>
        </div>
      )}

      {loading && <p className="text-[#86868b]">Lade Monatsdaten …</p>}

      {/* Mitarbeiter-Tabelle */}
      {!loading && !error && employees.map(emp => {
        const s = summary[emp.id] || { ist_hours: 0, pause_minutes: 0, days: 0 };
        const es = entriesBy[emp.id] || [];
        const soll = sollFor(emp);
        const diff = Math.round((s.ist_hours - soll) * 100) / 100;
        const isOpen = open === emp.id;
        if (employeeFilter === '' && es.length === 0) return null; // ohne Einträge ausblenden (bei „Alle")

        return (
          <div key={emp.id} className="bg-white border border-black/10 rounded-xl mb-3 overflow-hidden">
            <button onClick={() => setOpen(isOpen ? null : emp.id)}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-black/10/30 transition-colors text-left">
              {isOpen ? <ChevronDown className="w-4 h-4 text-[#86868b]" /> : <ChevronRight className="w-4 h-4 text-[#86868b]" />}
              <span className="font-semibold">{emp.last_name}, {emp.first_name}</span>
              {emp.status !== 'active' && <span className="text-xs text-[#86868b]">({emp.status})</span>}
              <span className="ml-auto text-sm text-[#86868b]">{s.days} Tage</span>
              <span className="text-sm text-[#86868b] w-28 text-right">Pause {s.pause_minutes} min</span>
              <span className="text-sm font-semibold text-[#e8590c] w-20 text-right">{fmtH(s.ist_hours)} h</span>
              <span className="text-sm text-[#86868b] w-20 text-right">/ {fmtH(soll)} h</span>
              <span className={`text-sm font-semibold w-20 text-right ${diff >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                {diff >= 0 ? '+' : ''}{fmtH(diff)}
              </span>
            </button>

            {isOpen && (
              <div className="border-t border-black/10 px-4 py-3">
                {es.length === 0 && <p className="text-sm text-[#86868b]">Keine Einträge in diesem Monat.</p>}
                {es.map((e, idx) => (
                  <div key={e.id} className="py-2 border-b border-black/10/50 last:border-0">
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <span className="text-[#86868b] w-14">{fmtDate(e.work_date)}</span>
                      <span>{fmtTime(e.start_time)} – {fmtTime(e.end_time)}</span>
                      <span className="text-[#86868b]">
                        {e.hours !== null ? `${fmtH(e.hours)} h` : 'läuft'}
                        {e.break_minutes ? ` · Pause ${e.break_minutes} min` : ''}
                      </span>
                      {e.note && <span className="text-[#86868b]">· {e.note}</span>}
                      {canEdit && kuerzungText(e) && <span className="text-amber-700" data-testid="kuerzung-hinweis">· {kuerzungText(e)}</span>}
                      {e.project?.name && <span className="text-blue-600">· 📁 {e.project.name}</span>}
                      {(() => {
                        // Spesen: je Mitarbeiter und Tag zählt ein Betrag. Mit Tagesberechnung steht er an der ersten Buchung des Tages, die alte Handeingabe zählt dann nicht.
                        const tag = spesenTage.find(t => t.employee_id === emp.id && t.work_date === e.work_date);
                        if (tag) return es.findIndex(x => x.work_date === e.work_date) === idx ? <span className="text-emerald-600" data-testid="spesen-tagesbetrag">· {endbetrag(tag).toFixed(2)}€ Spesen (Tagesberechnung)</span> : null;
                        return !!e.spesen_euro && <span className="text-emerald-600">· {Number(e.spesen_euro).toFixed(2)}€ Spesen</span>;
                      })()}
                      {!!e.fahrzeit_minuten && <span className="text-purple-600">· {e.fahrzeit_minuten}min Fahrzeit</span>}
                      {e.uebernachtung && <span className="text-amber-600">· 🛏️ Übernachtung</span>}
                      {canEdit && editId !== e.id && (
                        <button onClick={() => startEdit(e)}
                          className="ml-auto inline-flex items-center gap-1 text-xs border border-black/10 hover:border-[#e8590c] text-[#424245] hover:text-[#e8590c] px-2.5 py-1 rounded-md transition-colors">
                          <Pencil className="w-3 h-3" /> Bearbeiten
                        </button>
                      )}
                    </div>
                    {canEdit && editId === e.id && formular(() => saveEdit(e))}
                  </div>
                ))}

                {canEdit && addFor !== emp.id && (
                  <button onClick={() => startAdd(emp.id)}
                    className="mt-3 inline-flex items-center gap-1.5 text-sm border border-black/10 hover:border-[#e8590c] text-[#424245] hover:text-[#e8590c] px-3 py-1.5 rounded-xl transition-colors">
                    <Plus className="w-4 h-4" /> Tag nachtragen
                  </button>
                )}
                {canEdit && addFor === emp.id && (
                  <div className="mt-3">
                    <label className="text-xs text-[#86868b]">Datum</label>
                    <input type="date" value={aDatum} onChange={e => setADatum(e.target.value)}
                      min={`${month}-01`} max={`${month}-31`}
                      className="block bg-[#fbfbfd] border border-black/10 rounded-xl px-3 py-2 text-sm text-[#1d1d1f] mb-1 focus:outline-none focus:border-[#e8590c]" />
                    {formular(() => saveAdd(emp.id))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {!loading && !error && (
        <p className="text-xs text-[#86868b] mt-4">
          Soll = Wochenstunden ÷ 5 × Arbeitstage (Mo–Fr, ohne Feiertage).
          Beim laufenden Monat zählt das Soll nur bis heute. Pause: {BREAK_RULE_TEXT} (automatisch beim Ausstempeln).
        </p>
      )}
      </>)}
    </div>
    </div>
  );
}
