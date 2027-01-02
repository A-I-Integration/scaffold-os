'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  baueUebersicht, stundenDezimal, stundenMinuten, uebersichtZeilen, UEBERSICHT_KOPF, WOCHENTAG_KEYS, WOCHENTAG_LABEL,
  type UebMitarbeiter, type UebEintrag, type UebAbschnitt, type UebAbwesenheit, type WochentagKey,
} from '@/lib/zeit-uebersicht';
import { absenceLabel } from '@/lib/abwesenheit';
import type { BundeslandCode } from '@/lib/feiertage';
import { berlinDatum } from '@/lib/zeit-abschnitte';
import { ladeExcel } from '@/lib/excel-liste';

// ============================================================
// SCAFFOLD OS – Zeiterfassung → Tagesübersicht: je Mitarbeiter und Tag Stempelzeit, Fortbildung, Schlechtwetter, Soll und was zum Soll fehlt.
// Rechenregeln: siehe lib/zeit-uebersicht.ts (auch als Hinweis unter der Tabelle).
// ============================================================

const jetzt = new Date();
const monatJetzt = `${jetzt.getFullYear()}-${String(jetzt.getMonth() + 1).padStart(2, '0')}`;
const datumDe = (d: string) => d.split('-').reverse().join('.');
const zahl = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const h = (min: number) => (min ? zahl(stundenDezimal(min)) : '');

export default function ZeitUebersicht({ canEdit }: { canEdit: boolean }) {
  const [monat, setMonat] = useState(monatJetzt);
  const [mitarbeiter, setMitarbeiter] = useState<UebMitarbeiter[]>([]);
  const [eintraege, setEintraege] = useState<UebEintrag[]>([]);
  const [abschnitte, setAbschnitte] = useState<UebAbschnitt[]>([]);
  const [abwesenheiten, setAbwesenheiten] = useState<UebAbwesenheit[]>([]);
  const [von, setVon] = useState('');
  const [land, setLand] = useState<BundeslandCode | null>(null);
  const [bis, setBis] = useState('');
  const [auswahl, setAuswahl] = useState<string[]>([]);
  const [nurAbweichung, setNurAbweichung] = useState(false);
  const [spalteFehlt, setSpalteFehlt] = useState(false);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState('');
  const [meldung, setMeldung] = useState('');

  const laden = useCallback(async () => {
    setLaedt(true); setFehler('');
    try {
      const j = await (await fetch(`/api/zeit-uebersicht?month=${monat}`, { cache: 'no-store' })).json();
      if (!j.success) throw new Error(j.error);
      setMitarbeiter((j.mitarbeiter as (UebMitarbeiter & { status?: string | null })[]).filter(m => (m.status ?? 'active') !== 'inactive'));
      setEintraege(j.eintraege); setAbschnitte(j.abschnitte); setAbwesenheiten(j.abwesenheiten);
      setVon(j.von); setBis(j.bis); setSpalteFehlt(!!j.spalteFehlt); setLand(j.bundesland ?? null);
    } catch (e: any) { setFehler(e.message || 'Laden fehlgeschlagen.'); } finally { setLaedt(false); }
  }, [monat]);
  useEffect(() => { laden(); }, [laden]);

  const heute = berlinDatum(new Date().toISOString());
  const { tage, summen } = useMemo(
    () => (von ? baueUebersicht({ mitarbeiter, eintraege, abschnitte, abwesenheiten, von, bis, heute, employeeIds: auswahl, land }, absenceLabel) : { tage: [], summen: [] }),
    [mitarbeiter, eintraege, abschnitte, abwesenheiten, von, bis, heute, auswahl, land],
  );
  const sichtbar = useMemo(() => (nurAbweichung ? tage.filter(t => t.differenzMin !== null && t.differenzMin < 0) : tage), [tage, nurAbweichung]);

  function umschalten(id: string) { setAuswahl(a => (a.includes(id) ? a.filter(x => x !== id) : [...a, id])); }
  const dateiBasis = `tagesuebersicht_${monat}`;
  function excel() {
    ladeExcel(`${dateiBasis}.xlsx`, [{ name: 'Tage', kopf: UEBERSICHT_KOPF, zeilen: uebersichtZeilen(sichtbar) }]);
  }
  function csv() {
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const zeilen = uebersichtZeilen(sichtbar).map(z => z.map(v => (typeof v === 'number' ? String(v).replace('.', ',') : q(v))).join(';'));
    const blob = new Blob(['﻿' + [UEBERSICHT_KOPF.join(';'), ...zeilen].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${dateiBasis}.csv`; a.click();
  }

  async function sollSpeichern(m: UebMitarbeiter, werte: Record<WochentagKey, string>, zuruecksetzen = false) {
    setMeldung('');
    try {
      const soll = zuruecksetzen ? null : Object.fromEntries(WOCHENTAG_KEYS.map(k => [k, werte[k]]));
      const res = await fetch('/api/tages-soll', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: m.id, soll }) });
      const j = await res.json();
      if (!j.success) throw new Error(j.error);
      setMitarbeiter(ms => ms.map(x => (x.id === m.id ? { ...x, tages_soll: j.soll } : x)));
      setMeldung(`Soll für ${m.last_name}, ${m.first_name} gespeichert.`);
    } catch (e: any) { setMeldung(e.message || 'Speichern fehlgeschlagen.'); }
  }

  const feld = 'bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#e8590c]';
  const knopf = 'border border-black/10 hover:border-[#e8590c] text-[#424245] hover:text-[#e8590c] text-sm px-4 py-2 rounded-xl transition-colors disabled:opacity-40';

  return (
    <div data-testid="zeit-uebersicht">
      <h1 className="text-2xl font-bold mb-4">Tagesübersicht</h1>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input type="month" value={monat} onChange={e => e.target.value && setMonat(e.target.value)} className={feld} aria-label="Monat" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" data-testid="uebersicht-nur-fehlt" checked={nurAbweichung} onChange={e => setNurAbweichung(e.target.checked)} />
          nur Tage, an denen das Soll nicht erreicht ist
        </label>
        <div className="flex gap-2 ml-auto">
          <button onClick={csv} disabled={!sichtbar.length} className={knopf} data-testid="uebersicht-csv">CSV</button>
          <button onClick={excel} disabled={!sichtbar.length} className={knopf} data-testid="uebersicht-excel">Excel</button>
        </div>
      </div>

      <details className="mb-4 bg-white border border-black/10 rounded-xl p-3" open={auswahl.length > 0}>
        <summary className="cursor-pointer text-sm font-medium">Mitarbeiter wählen ({auswahl.length ? `${auswahl.length} gewählt` : 'alle'})</summary>
        <div className="flex flex-wrap gap-x-5 gap-y-1 mt-3">
          {mitarbeiter.map(m => (
            <label key={m.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={auswahl.includes(m.id)} onChange={() => umschalten(m.id)} />
              {m.last_name}, {m.first_name}
            </label>
          ))}
          {auswahl.length > 0 && <button className="text-sm text-[#e8590c] underline" onClick={() => setAuswahl([])}>Auswahl aufheben</button>}
        </div>
      </details>

      {fehler && <p className="text-sm text-red-600 mb-3">{fehler}</p>}
      <p className="text-xs text-[#6e6e73] mb-3">
        Arbeitszeit = Stempelzeit; ohne Stempelzeit zählt die eingetragene Fortbildung. Schlechtwetter wird dazugezählt. Soll = je Wochentag festgelegt (siehe unten), sonst Wochenstunden ÷ 5;
        bei genehmigtem Urlaub, Krankheit, Schulung oder Sonstigem ist das Soll 0. An gesetzlichen Feiertagen (Bundesland aus den Firmendaten) ist das Soll ebenfalls 0.
      </p>

      {laedt ? <p className="text-sm text-[#6e6e73]">Lade …</p> : (
        <>
          {summen.length > 0 && (
            <table className="w-full text-sm mb-6 bg-white border border-black/10 rounded-xl overflow-hidden" data-testid="uebersicht-summen">
              <thead><tr className="text-left text-[#6e6e73]"><th className="p-2">Mitarbeiter</th><th className="p-2">Tage mit Zeit</th><th className="p-2">Summe</th><th className="p-2">Soll</th><th className="p-2">Differenz</th><th className="p-2">Fehlt an einzelnen Tagen</th></tr></thead>
              <tbody>{summen.map(s => (
                <tr key={s.employee_id} className="border-t border-black/5">
                  <td className="p-2">{s.name}</td><td className="p-2">{s.tage}</td>
                  <td className="p-2">{zahl(stundenDezimal(s.summeMin))} h</td><td className="p-2">{zahl(stundenDezimal(s.sollMin))} h</td>
                  <td className={`p-2 ${s.differenzMin < 0 ? 'text-red-600' : ''}`}>{s.differenzMin > 0 ? '+' : ''}{zahl(stundenDezimal(s.differenzMin))} h</td>
                  <td className="p-2">{s.fehltMin ? `${zahl(stundenDezimal(s.fehltMin))} h` : '–'}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {sichtbar.length === 0 ? <p className="text-sm text-[#6e6e73]" data-testid="uebersicht-leer">Keine Tage mit diesen Filtern.</p> : (
            <table className="w-full text-sm bg-white border border-black/10 rounded-xl overflow-hidden" data-testid="uebersicht-tabelle">
              <thead><tr className="text-left text-[#6e6e73]"><th className="p-2">Mitarbeiter</th><th className="p-2">Datum</th><th className="p-2">Abwesenheit</th><th className="p-2 text-right">Stempel</th><th className="p-2 text-right">Fortbildung</th><th className="p-2 text-right">Schlechtwetter</th><th className="p-2 text-right">Summe</th><th className="p-2 text-right">Soll</th><th className="p-2 text-right">Fehlt / Plus</th></tr></thead>
              <tbody>{sichtbar.map(t => (
                <tr key={`${t.employee_id}|${t.datum}`} className="border-t border-black/5" data-testid="uebersicht-zeile">
                  <td className="p-2">{t.name}</td>
                  <td className="p-2 whitespace-nowrap">{t.wochentag}, {datumDe(t.datum)}</td>
                  <td className="p-2">{t.abwesenheit ?? ''}{t.feiertag ? <span className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-800" data-testid="uebersicht-feiertag">{t.feiertag}</span> : null}</td>
                  <td className="p-2 text-right">{h(t.stempelMin)}</td>
                  <td className="p-2 text-right">{h(t.fortbildungMin)}</td>
                  <td className="p-2 text-right">{h(t.schlechtwetterMin)}</td>
                  <td className="p-2 text-right font-medium">{t.leer ? <span className="text-[#6e6e73] font-normal">nichts erfasst</span> : zahl(stundenDezimal(t.summeMin))}</td>
                  <td className="p-2 text-right">{t.sollMin === null ? '–' : zahl(stundenDezimal(t.sollMin))}</td>
                  <td className={`p-2 text-right whitespace-nowrap ${t.differenzMin !== null && t.differenzMin < 0 ? 'text-red-600' : ''}`}>
                    {t.differenzMin === null || (t.differenzMin === 0) ? '' : t.differenzMin < 0
                      ? `fehlt ${zahl(stundenDezimal(-t.differenzMin))} (${stundenMinuten(-t.differenzMin)} h)`
                      : `+${zahl(stundenDezimal(t.differenzMin))}`}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </>
      )}

      <details className="mt-8 bg-white border border-black/10 rounded-xl p-3" data-testid="uebersicht-soll">
        <summary className="cursor-pointer text-sm font-medium">Soll-Stunden je Wochentag festlegen</summary>
        {spalteFehlt && <p className="text-sm text-red-600 mt-2">Die Spalte für das Soll fehlt noch in der Datenbank. Bitte phase-202-tages-soll.sql in Supabase ausführen. Bis dahin gilt Wochenstunden ÷ 5.</p>}
        {meldung && <p className="text-sm text-emerald-700 mt-2">{meldung}</p>}
        <p className="text-xs text-[#6e6e73] mt-2">Leer lassen = Wochenstunden ÷ 5. Beispiel: Montag bis Donnerstag 8, Freitag 7.</p>
        <div className="mt-3 space-y-2">{mitarbeiter.map(m => <SollZeile key={`${m.id}|${JSON.stringify(m.tages_soll ?? null)}`} m={m} canEdit={canEdit && !spalteFehlt} onSpeichern={sollSpeichern} feld={feld} knopf={knopf} />)}</div>
        {!canEdit && <p className="text-xs text-[#6e6e73] mt-2">Nur Chef und Disposition können das Soll ändern.</p>}
      </details>
    </div>
  );
}

function SollZeile({ m, canEdit, onSpeichern, feld, knopf }: {
  m: UebMitarbeiter; canEdit: boolean; feld: string; knopf: string;
  onSpeichern: (m: UebMitarbeiter, w: Record<WochentagKey, string>, zuruecksetzen?: boolean) => void;
}) {
  const start = (m.tages_soll && typeof m.tages_soll === 'object' ? m.tages_soll : {}) as Record<string, number | undefined>;
  const [w, setW] = useState<Record<WochentagKey, string>>(() => Object.fromEntries(WOCHENTAG_KEYS.map(k => [k, start[k] === undefined ? '' : String(start[k]).replace('.', ',')])) as Record<WochentagKey, string>);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm border-t border-black/5 pt-2">
      <span className="w-48">{m.last_name}, {m.first_name}</span>
      {WOCHENTAG_KEYS.map(k => (
        <label key={k} className="flex items-center gap-1 text-[#6e6e73]">{k.toUpperCase()}
          <input value={w[k]} inputMode="decimal" disabled={!canEdit} onChange={e => setW(x => ({ ...x, [k]: e.target.value }))}
            className={`${feld} w-16 text-center text-[#1d1d1f]`} aria-label={`${WOCHENTAG_LABEL[k]} Soll für ${m.last_name}`} placeholder={m.weekly_hours ? String(Math.round((Number(m.weekly_hours) / 5) * 100) / 100).replace('.', ',') : ''} />
        </label>
      ))}
      <button className={knopf} disabled={!canEdit} onClick={() => onSpeichern(m, w)}>Speichern</button>
      <button className="text-xs text-[#e8590c] underline disabled:opacity-40" disabled={!canEdit} onClick={() => onSpeichern(m, w, true)}>zurücksetzen</button>
    </div>
  );
}
