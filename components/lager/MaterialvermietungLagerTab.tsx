'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { centZuEuro, mietTage, STATUS_LABEL, vermietungSummen, type VermietungPosition, type VermietungStatus } from '@/lib/materialvermietung';

// ============================================================
// SCAFFOLD OS – Lager, Reiter „Materialvermietung" (Übersicht)
//
// Zeigt ALLE Vermietungen quer über alle Kunden. Bearbeiten, PDF, Rechnung
// bleiben in der Kundenakte (dort gibt es den Reiter „Materialvermietung"
// mit dem vollen Formular). Hier: schneller Überblick, Filter, Sprung in
// die Kundenakte.
// ============================================================

interface Zeile {
  id: string; nummer: string; status: VermietungStatus;
  customer_id: string | null; customer_name: string;
  mietbeginn: string; mietende_vorgesehen: string | null; mietende_tatsaechlich: string | null;
  positions: VermietungPosition[]; tax_rate: number; invoice_number: string | null;
  updated_at: string;
}

const datum = (d: string | null) => (d ? d.split('-').reverse().join('.') : '—');
const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

const STATUS_FARBE: Record<VermietungStatus, string> = {
  entwurf: 'bg-slate-100 text-slate-700',
  angeboten: 'bg-amber-100 text-amber-800',
  aktiv: 'bg-blue-100 text-blue-800',
  zurueckgegeben: 'bg-teal-100 text-teal-800',
  abgerechnet: 'bg-green-100 text-green-800',
};

export default function MaterialvermietungLagerTab() {
  const [liste, setListe] = useState<Zeile[]>([]);
  const [filterStatus, setFilterStatus] = useState<'' | VermietungStatus>('');
  const [suche, setSuche] = useState('');
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    let abgebrochen = false;
    (async () => {
      try {
        setLaedt(true);
        const r = await fetch('/api/materialvermietung', { cache: 'no-store' });
        if (!r.ok) throw new Error('Konnte Vermietungen nicht laden.');
        const j = await r.json();
        if (!abgebrochen) setListe(Array.isArray(j?.liste) ? j.liste : []);
      } catch (e: any) {
        if (!abgebrochen) setFehler(e.message || 'Unbekannter Fehler.');
      } finally {
        if (!abgebrochen) setLaedt(false);
      }
    })();
    return () => { abgebrochen = true; };
  }, []);

  const gefiltert = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return liste.filter((z) => {
      if (filterStatus && z.status !== filterStatus) return false;
      if (q) {
        const treffer = (z.nummer + ' ' + z.customer_name).toLowerCase().includes(q);
        if (!treffer) return false;
      }
      return true;
    });
  }, [liste, filterStatus, suche]);

  if (laedt) return <div className="text-sm text-slate-500">Lade Vermietungen …</div>;
  if (fehler) return <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded text-sm">{fehler}</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold text-slate-900">Materialvermietung – Übersicht</h2>
        <span className="text-xs text-slate-500">{gefiltert.length} von {liste.length}</span>
        <div className="ml-auto flex items-center gap-2">
          <input
            type="search"
            placeholder="Kunde oder Nummer"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
          />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
            aria-label="Status filtern"
          >
            <option value="">Alle Status</option>
            {(Object.keys(STATUS_LABEL) as VermietungStatus[]).map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </div>
      </div>

      {gefiltert.length === 0 ? (
        <div className="bg-white border rounded-2xl p-6 text-sm text-slate-600">
          Noch keine Vermietungen angelegt. In der Kundenakte unter „Materialvermietung" kannst du eine neue Mietposition anlegen.
        </div>
      ) : (
        <div className="bg-white border rounded-2xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2">Nummer</th>
                <th className="px-3 py-2">Kunde</th>
                <th className="px-3 py-2">Mietzeit</th>
                <th className="px-3 py-2 text-right">Tage</th>
                <th className="px-3 py-2 text-right">Netto</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Rechnung</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {gefiltert.map((z) => {
                const tage = mietTage(z.mietbeginn, z.mietende_tatsaechlich || z.mietende_vorgesehen || null);
                const summen = vermietungSummen(z.positions, tage, z.tax_rate);
                return (
                  <tr key={z.id} className="border-t">
                    <td className="px-3 py-2 font-mono text-xs">{z.nummer}</td>
                    <td className="px-3 py-2">{z.customer_name}</td>
                    <td className="px-3 py-2 text-slate-700">
                      {datum(z.mietbeginn)} – {datum(z.mietende_tatsaechlich || z.mietende_vorgesehen)}
                    </td>
                    <td className="px-3 py-2 text-right">{tage}</td>
                    <td className="px-3 py-2 text-right">{eur(centZuEuro(summen.nettoCent))}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded px-2 py-0.5 text-xs ${STATUS_FARBE[z.status]}`}>{STATUS_LABEL[z.status]}</span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">{z.invoice_number || '—'}</td>
                    <td className="px-3 py-2 text-right">
                      {z.customer_id ? (
                        <Link
                          href={`/kunden/${z.customer_id}?reiter=mvermietung`}
                          className="text-blue-600 hover:underline text-xs"
                        >
                          Öffnen →
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
