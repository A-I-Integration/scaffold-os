'use client';

import { useEffect, useState } from 'react';

// ============================================================
// SCAFFOLD OS – Brutto-Vorschau je Mitarbeiter (nur Chef). KEINE Lohnabrechnung.
// ============================================================

interface Zeile {
  employeeId: string; name: string; stunden: number; stundenOhneLohn: number; lohn: number;
  zulagen: { label: string; betrag: number }[]; zulagenSumme: number; vorschuss: number; spesen: number;
  abwesenheiten: { art: string; tage: number }[]; summe: number; hinweise: string[];
}
interface Antwort { zeilen: Zeile[]; summe: { lohn: number; zulagen: number; spesen: number; stunden: number }; hinweise: string[] }

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const std = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
const heute = () => new Date().toISOString().slice(0, 10);

export default function BruttoVorschau() {
  const [monat, setMonat] = useState(heute().slice(0, 7));
  const [daten, setDaten] = useState<Antwort | null>(null);
  const [fehler, setFehler] = useState('');
  const [gesperrt, setGesperrt] = useState(false);

  useEffect(() => {
    let weg = false;
    (async () => {
      setFehler(''); setDaten(null);
      try {
        const res = await fetch(`/api/brutto-vorschau?monat=${monat}`, { cache: 'no-store' });
        if (res.status === 403) { if (!weg) setGesperrt(true); return; }
        const j = await res.json();
        if (!j.success) throw new Error(j.error || 'Laden fehlgeschlagen');
        if (!weg) setDaten(j);
      } catch (e) { if (!weg) setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen'); }
    })();
    return () => { weg = true; };
  }, [monat]);

  if (gesperrt) return null;

  const csv = () => {
    if (!daten) return;
    const zq = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const n = (v: number) => String(v).replace('.', ',');
    const kopf = ['Mitarbeiter', 'Stunden', 'Stunden ohne Lohn', 'Lohn (EUR)', 'Zulagen (EUR)', 'Summe vorläufig (EUR)', 'Spesen (EUR, getrennt)', 'Abwesenheiten (Kalendertage)'];
    const zeilen = daten.zeilen.map((z) => [zq(z.name), n(z.stunden), n(z.stundenOhneLohn), n(z.lohn), n(z.zulagenSumme), n(z.summe), n(z.spesen), zq(z.abwesenheiten.map((a) => `${a.art} ${a.tage}`).join(', '))].join(';'));
    const blob = new Blob(['﻿' + [kopf.join(';'), ...zeilen, '', zq('Vorschau – keine Lohnabrechnung')].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `brutto-vorschau_${monat}.csv`; a.click();
  };

  return (
    <section className="bg-white border border-black/5 rounded-2xl p-5 space-y-3" data-testid="brutto-vorschau">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-semibold">Brutto-Vorschau (keine Lohnabrechnung)</h3>
        <input type="month" value={monat} onChange={(e) => setMonat(e.target.value)} className="rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm w-44" aria-label="Monat" data-testid="brutto-vorschau-monat" />
        <button type="button" onClick={csv} disabled={!daten?.zeilen.length} className="ml-auto rounded-lg border border-black/10 px-3 py-2 text-sm disabled:opacity-40" data-testid="brutto-vorschau-csv">CSV</button>
      </div>
      {fehler && <p className="text-sm text-red-600">{fehler}</p>}
      {!daten && !fehler && <p className="text-sm text-[#86868b]">Lädt …</p>}
      {daten && (
        <>
          <ul className="text-xs text-[#86868b] list-disc pl-5 space-y-0.5">{daten.hinweise.map((h) => <li key={h}>{h}</li>)}</ul>
          {daten.zeilen.length === 0 ? <p className="text-sm text-[#86868b]">Für diesen Monat gibt es keine Stunden oder Zulagen.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase text-[#86868b]">
                  <th className="font-normal">Mitarbeiter</th><th className="font-normal text-right">Stunden</th><th className="font-normal text-right">Lohn</th>
                  <th className="font-normal text-right">Zulagen</th><th className="font-normal text-right">Summe</th><th className="font-normal text-right">Spesen (getrennt)</th><th className="font-normal pl-4">Abwesenheit</th>
                </tr></thead>
                <tbody>
                  {daten.zeilen.map((z) => (
                    <tr key={z.employeeId} className="border-t border-black/5 align-top">
                      <td className="py-1.5 pr-3">{z.name}{z.hinweise.map((h) => <div key={h} className="text-xs text-amber-700">{h}</div>)}</td>
                      <td className="text-right whitespace-nowrap">{std(z.stunden)}</td>
                      <td className="text-right whitespace-nowrap">{eur(z.lohn)}</td>
                      <td className="text-right whitespace-nowrap" title={z.zulagen.map((x) => `${x.label} ${eur(x.betrag)}`).join('\n')}>{eur(z.zulagenSumme)}</td>
                      <td className="text-right whitespace-nowrap font-semibold">{eur(z.summe)}</td>
                      <td className="text-right whitespace-nowrap">{eur(z.spesen)}</td>
                      <td className="pl-4 whitespace-nowrap text-xs">{z.abwesenheiten.map((a) => `${a.art} ${a.tage} Tg.`).join(', ') || '–'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr className="border-t border-black/10 font-semibold">
                  <td className="py-1.5">Gesamt</td><td className="text-right">{std(daten.summe.stunden)}</td><td className="text-right">{eur(daten.summe.lohn)}</td>
                  <td className="text-right">{eur(daten.summe.zulagen)}</td><td className="text-right">{eur(daten.summe.lohn + daten.summe.zulagen)}</td><td className="text-right">{eur(daten.summe.spesen)}</td><td />
                </tr></tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
