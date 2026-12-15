'use client';

import { useCallback, useEffect, useState } from 'react';
import { Euro } from 'lucide-react';
import { stundenlohnAm, type Lohnart } from '@/lib/stundenlohn';

// ============================================================
// SCAFFOLD OS – Stundenlohn je Mitarbeiter (Bereich Personal)
// Aktueller Stundenlohn ODER Monatsgehalt mit Gültigkeitsdatum; frühere Einträge bleiben als Verlauf erhalten. Nur für den Chef sichtbar (die Route prüft das).
// Es gibt keine vorbelegten Werte, der Betrieb trägt seine Löhne selbst ein. Ein Gehalt wird für die Lohnkosten je Baustelle über die Wochenstunden des Mitarbeiters in einen Stundenwert umgerechnet.
// ============================================================

interface Eintrag { id: string; employee_id: string; lohnart: Lohnart; stundenlohn: number | string | null; monatsgehalt?: number | string | null; stundenwert?: number | null; gueltig_ab: string; notiz?: string | null }
interface Props { employees: { id: string; first_name: string; last_name: string }[]; festerMitarbeiter?: string }

const heute = () => new Date().toLocaleDateString('sv-SE');
const de = (iso: string) => iso.split('-').reverse().join('.');
const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm text-[#1d1d1f] placeholder-[#86868b] focus:border-[#e8590c] focus:outline-none';

export default function StundenlohnBlock({ employees, festerMitarbeiter }: Props) {
  const [gewaehlt, setEmpId] = useState('');
  const empId = festerMitarbeiter !== undefined ? festerMitarbeiter : gewaehlt;
  const [loehne, setLoehne] = useState<Eintrag[]>([]);
  const [wochenstunden, setWochenstunden] = useState<number | null>(null);
  const [art, setArt] = useState<Lohnart>('stunde');
  const [verboten, setVerboten] = useState(false);
  const [lohn, setLohn] = useState('');
  const [ab, setAb] = useState(heute());
  const [notiz, setNotiz] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);

  const laden = useCallback(async (id: string) => {
    if (!id) { setLoehne([]); return; }
    const res = await fetch(`/api/mitarbeiter-lohn?employee_id=${id}`, { cache: 'no-store' });
    if (res.status === 403) { setVerboten(true); return; }
    const j = await res.json().catch(() => ({}));
    if (j.success) { setLoehne(j.loehne || []); setWochenstunden(j.wochenstunden ?? null); }
    else setMeldung({ ok: false, text: j.error || 'Löhne konnten nicht geladen werden.' });
  }, []);
  useEffect(() => { setMeldung(null); laden(empId); }, [empId, laden]);

  async function speichern() {
    setLaeuft(true); setMeldung(null);
    try {
      const res = await fetch('/api/mitarbeiter-lohn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: empId, lohnart: art, ...(art === 'gehalt' ? { monatsgehalt: lohn } : { stundenlohn: lohn }), gueltig_ab: ab, notiz }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return; }
      setLohn(''); setNotiz(''); await laden(empId);
      setMeldung({ ok: true, text: art === 'gehalt' ? 'Gehalt gespeichert.' : 'Stundenlohn gespeichert.' });
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Fehler beim Speichern' }); }
    finally { setLaeuft(false); }
  }

  async function loeschen(id: string) {
    setLaeuft(true); setMeldung(null);
    const res = await fetch(`/api/mitarbeiter-lohn?id=${id}`, { method: 'DELETE' });
    const j = await res.json().catch(() => ({}));
    setLaeuft(false);
    if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Löschen fehlgeschlagen' }); return; }
    await laden(empId);
  }

  if (verboten) return (
    <section className="bg-white border border-black/5 rounded-2xl p-5" data-testid="stundenlohn-gesperrt">
      <h2 className="text-lg font-semibold flex items-center gap-2"><Euro className="w-5 h-5 text-[#e8590c]" /> Stundenlohn</h2>
      <p className="text-sm text-[#86868b] mt-1">Löhne sehen und pflegen kann nur der Chef.</p>
    </section>
  );

  const aktuellEintrag = [...loehne].filter((l) => l.gueltig_ab <= heute()).sort((a, b) => (a.gueltig_ab < b.gueltig_ab ? 1 : -1))[0] ?? null;
  const aktuell = stundenlohnAm(loehne.filter((l) => l.lohnart !== 'gehalt').map((l) => ({ stundenlohn: Number(l.stundenlohn), gueltig_ab: l.gueltig_ab })), heute());
  const gehaltAktuell = aktuellEintrag && aktuellEintrag.lohnart === 'gehalt' ? aktuellEintrag : null;
  const wertText = (l: Eintrag) => l.lohnart === 'gehalt'
    ? `${eur(Number(l.monatsgehalt))} Gehalt pro Monat${l.stundenwert ? ` (ca. ${eur(l.stundenwert)} pro Stunde bei ${wochenstunden} Wochenstunden)` : ' (Wochenstunden fehlen, kein Stundenwert)'}`
    : `${eur(Number(l.stundenlohn))} pro Stunde`;
  return (
    <section className="bg-white border border-black/5 rounded-2xl p-5 space-y-4" data-testid="stundenlohn-block">
      <h2 className="text-lg font-semibold flex items-center gap-2"><Euro className="w-5 h-5 text-[#e8590c]" /> Stundenlohn und Gehalt</h2>
      <p className="text-sm text-[#86868b]">Je Mitarbeiter entweder Stundenlohn oder Monatsgehalt, jeweils mit Gültigkeitsdatum. Eine Änderung ist ein neuer Eintrag ab einem Datum, der bisherige Eintrag bleibt im Verlauf. Grundlage für die Lohnkosten je Baustelle; ein Monatsgehalt wird dafür über die Wochenstunden des Mitarbeiters in einen Stundenwert umgerechnet.</p>
      {festerMitarbeiter === undefined && (
        <select value={empId} onChange={(e) => setEmpId(e.target.value)} className={inputCls} aria-label="Mitarbeiter für den Stundenlohn" data-testid="stundenlohn-mitarbeiter">
          <option value="">– Mitarbeiter wählen –</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.first_name} {e.last_name}</option>)}
        </select>
      )}
      {empId && (
        <>
          <p className="text-sm" data-testid="stundenlohn-aktuell">Aktuell: <strong>{gehaltAktuell ? wertText(gehaltAktuell) : aktuell === null ? 'noch kein Lohn hinterlegt' : eur(aktuell) + ' pro Stunde'}</strong></p>
          <div className="flex gap-4 text-sm" role="radiogroup" aria-label="Lohnart" data-testid="lohnart-wahl">
            <label className="flex items-center gap-1.5"><input type="radio" name="lohnart" checked={art === 'stunde'} onChange={() => { setArt('stunde'); setLohn(''); }} data-testid="lohnart-stunde" /> Stundenlohn</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="lohnart" checked={art === 'gehalt'} onChange={() => { setArt('gehalt'); setLohn(''); }} data-testid="lohnart-gehalt" /> Monatsgehalt</label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input value={lohn} onChange={(e) => setLohn(e.target.value)} inputMode="decimal" placeholder={art === 'gehalt' ? 'Monatsgehalt in € (z. B. 3.500,00)' : 'Stundenlohn in € (z. B. 18,50)'} className={inputCls} aria-label={art === 'gehalt' ? 'Monatsgehalt' : 'Stundenlohn'} data-testid="stundenlohn-wert" />
            <input type="date" value={ab} onChange={(e) => setAb(e.target.value)} className={inputCls} aria-label="Gilt ab" data-testid="stundenlohn-ab" />
            <input value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="Notiz (optional)" className={inputCls} aria-label="Notiz" />
            <button type="button" onClick={speichern} disabled={laeuft || !lohn.trim()} className="rounded-lg bg-[#e8590c] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60" data-testid="stundenlohn-speichern">{laeuft ? 'Speichert …' : 'Speichern'}</button>
          </div>
          {art === 'gehalt' && <p className="text-xs text-[#86868b]" data-testid="gehalt-hinweis">{wochenstunden ? `Für die Lohnkosten je Baustelle wird das Gehalt mit ${wochenstunden} Wochenstunden (Personalstamm) in einen Stundenwert umgerechnet: Gehalt ÷ (Wochenstunden × 52 ÷ 12).` : 'Für die Lohnkosten je Baustelle fehlen die Wochenstunden im Personalstamm. Ohne sie wird das Gehalt nicht in einen Stundenwert umgerechnet.'}</p>}
          {loehne.length > 0 && (
            <table className="w-full text-sm" data-testid="stundenlohn-verlauf">
              <thead><tr className="text-left text-[11px] uppercase text-[#86868b]"><th className="font-normal">Gilt ab</th><th className="font-normal">Lohn</th><th className="font-normal">Notiz</th><th /></tr></thead>
              <tbody>
                {loehne.map((l) => (
                  <tr key={l.id} className="border-t border-black/5">
                    <td className="py-1.5">{de(l.gueltig_ab)}</td><td data-testid="stundenlohn-zeile">{wertText(l)}</td><td className="text-[#86868b]">{l.notiz || ''}</td>
                    <td className="text-right"><button type="button" onClick={() => loeschen(l.id)} disabled={laeuft} className="text-xs text-red-600 hover:underline">löschen</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      {meldung && <p className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-600'}`}>{meldung.ok ? '✅' : '❌'} {meldung.text}</p>}
    </section>
  );
}
