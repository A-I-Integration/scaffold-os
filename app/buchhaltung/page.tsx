'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { SKR03_KLASSEN, SKR03_STAND, skr03Anzahl } from '@/lib/buchhaltung/skr03';
import { centZuEuro, euroZuCent, type Buchung, type Konto, type Saldo } from '@/lib/buchhaltung/journal';

// ============================================================
// SCAFFOLD OS – Buchhaltung, Baustein 1: Kontenplan, Buchungsjournal, Saldenliste (Phase 127)
// Kein Kontenrahmen vorgegeben: Konten legt die Firma selbst an (mit der Steuerberatung). Gebuchtes bleibt unverändert; Korrektur = Storno + neue Buchung.
// KI-Vorschläge gibt es hier bewusst noch nicht.
// ============================================================

type JournalZeile = Buchung & { storniert: boolean };
const feld = 'border rounded-lg px-2 py-1.5 bg-white text-sm';
const heute = () => new Date().toISOString().slice(0, 10);
const zahl = (t: string) => { const n = Number(t.replace(/\./g, '').replace(',', '.')); return t.trim() === '' || !Number.isFinite(n) ? NaN : n; };

export default function BuchhaltungSeite() {
  const [konten, setKonten] = useState<Konto[]>([]);
  const [journal, setJournal] = useState<JournalZeile[]>([]);
  const [salden, setSalden] = useState<Saldo[]>([]);
  const [probe, setProbe] = useState<{ ok: boolean; sollCent: number; habenCent: number } | null>(null);
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null);
  const [kNr, setKNr] = useState(''); const [kName, setKName] = useState(''); const [kArt, setKArt] = useState('bestand');
  const [datum, setDatum] = useState(heute()); const [beleg, setBeleg] = useState(''); const [text, setText] = useState('');
  const [skrOffen, setSkrOffen] = useState(false);
  const [skrKlassen, setSkrKlassen] = useState<string[]>(SKR03_KLASSEN.filter((k) => k.vorgewaehlt).map((k) => k.klasse));
  const skrAnzahl = useMemo(() => skr03Anzahl(), []);
  const [pos, setPos] = useState([{ konto: '', seite: 'S', betrag: '' }, { konto: '', seite: 'H', betrag: '' }]);

  const laden = useCallback(async () => {
    const [j, s] = await Promise.all([fetch('/api/buchhaltung?was=buchungen').then((r) => r.json()), fetch('/api/buchhaltung?was=salden').then((r) => r.json())]);
    if (!j.success) { setMeldung({ art: 'fehler', text: j.error || 'Die Buchhaltung konnte nicht geladen werden.' }); return; }
    setKonten(j.konten); setJournal(j.buchungen); if (s.success) { setSalden(s.salden); setProbe(s.probe); }
  }, []);
  useEffect(() => { void laden(); }, [laden]);

  const post = async (body: object, ok: string) => {
    setMeldung(null);
    const r = await fetch('/api/buchhaltung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!j.success) { setMeldung({ art: 'fehler', text: j.error || 'Das hat nicht geklappt.' }); return false; }
    setMeldung({ art: 'ok', text: ok }); await laden(); return true;
  };

  const summe = useMemo(() => {
    let s = 0, h = 0;
    for (const p of pos) { const c = euroZuCent(zahl(p.betrag)); if (!Number.isFinite(c)) continue; if (p.seite === 'S') s += c; else h += c; }
    return { s, h };
  }, [pos]);

  const buchen = async () => {
    const positionen = pos.map((p) => ({ konto: p.konto, seite: p.seite, betragCent: euroZuCent(zahl(p.betrag)) }));
    if (await post({ aktion: 'buchung', belegdatum: datum, belegnummer: beleg, text, positionen }, 'Gebucht.')) {
      setBeleg(''); setText(''); setPos([{ konto: '', seite: 'S', betrag: '' }, { konto: '', seite: 'H', betrag: '' }]);
    }
  };
  const namen = useMemo(() => new Map(konten.map((k) => [k.nummer, k.name])), [konten]);

  return (
    <main className='max-w-6xl mx-auto p-4 md:p-6 space-y-6'>
      <header>
        <h1 className='text-2xl font-semibold'>Buchhaltung</h1>
        <p className='text-sm text-[#6e6e73] mt-1'>Kontenplan, Buchungsjournal und Saldenliste. Gebuchtes lässt sich nicht ändern oder löschen – eine Korrektur ist eine Stornobuchung plus neue Buchung. Der Kontenrahmen ist nicht vorgegeben; bitte mit der Steuerberatung abstimmen.</p>
      </header>
      {meldung && <p role='status' className={`text-sm rounded-lg p-3 ${meldung.art === 'ok' ? 'bg-green-50 text-green-900' : 'bg-amber-50 text-amber-900'}`} data-testid='buchhaltung-meldung'>{meldung.text}</p>}

      <section className='bg-white border rounded-2xl p-4 space-y-3' aria-label='Kontenplan'>
        <h2 className='font-semibold'>1 · Kontenplan</h2>
        <div className='flex flex-wrap gap-2'>
          <input className={`${feld} w-28`} placeholder='Nummer' aria-label='Kontonummer' value={kNr} onChange={(e) => setKNr(e.target.value)} />
          <input className={`${feld} flex-1 min-w-[180px]`} placeholder='Kontoname' aria-label='Kontoname' value={kName} onChange={(e) => setKName(e.target.value)} />
          <select className={feld} aria-label='Kontoart' value={kArt} onChange={(e) => setKArt(e.target.value)}><option value='bestand'>Bestandskonto</option><option value='aufwand'>Aufwand</option><option value='ertrag'>Ertrag</option></select>
          <button type='button' className='px-3 py-1.5 rounded-lg bg-slate-800 text-white text-sm' onClick={async () => { if (await post({ aktion: 'konto', nummer: kNr, name: kName, art: kArt }, `Konto ${kNr} angelegt.`)) { setKNr(''); setKName(''); } }}>Konto anlegen</button>
        </div>
        <div className='text-sm'>
          <button type='button' className='underline' onClick={() => setSkrOffen((o) => !o)} data-testid='skr03-oeffnen'>{skrOffen ? 'SKR 03 ausblenden' : 'Kontenrahmen SKR 03 übernehmen'}</button>
          {skrOffen && (
            <div className='mt-2 rounded-lg border p-3 space-y-2' data-testid='skr03-panel'>
              <p className='text-[#6e6e73]'>Vorschlag: {SKR03_STAND}. Es werden nur die gewählten Kontenklassen angelegt, vorhandene Konten bleiben unverändert. Die Kontoart ist eine Zuordnung nach Kontenklasse; bitte mit der Steuerberatung abstimmen.</p>
              {SKR03_KLASSEN.map((k) => (
                <label key={k.klasse} className='flex items-start gap-2'>
                  <input type='checkbox' checked={skrKlassen.includes(k.klasse)} onChange={(e) => setSkrKlassen((l) => (e.target.checked ? [...l, k.klasse] : l.filter((x) => x !== k.klasse)))} />
                  <span><b>Klasse {k.klasse}</b> {k.titel} <span className='text-[#86868b]'>({skrAnzahl[k.klasse] ?? 0} Konten)</span>{k.hinweis && <span className='block text-xs text-amber-800'>{k.hinweis}</span>}</span>
                </label>
              ))}
              <button type='button' disabled={skrKlassen.length === 0} className='px-3 py-1.5 rounded-lg bg-slate-800 text-white text-sm disabled:opacity-50' data-testid='skr03-uebernehmen'
                onClick={async () => {
                  setMeldung(null);
                  const r = await fetch('/api/buchhaltung', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aktion: 'skr03', klassen: skrKlassen }) });
                  const j = await r.json().catch(() => ({}));
                  if (!j.success) { setMeldung({ art: 'fehler', text: j.error || 'Das hat nicht geklappt.' }); return; }
                  setMeldung({ art: 'ok', text: `${j.angelegt} Konten angelegt${j.schonVorhanden ? `, ${j.schonVorhanden} waren schon vorhanden` : ''}.` }); setSkrOffen(false); await laden();
                }}>Gewählte Klassen übernehmen</button>
            </div>
          )}
        </div>
        {konten.length === 0 ? <p className='text-sm text-[#6e6e73]'>Noch keine Konten. Lege zuerst die Konten an, die du bebuchen willst.</p> : (
          <ul className='text-sm grid sm:grid-cols-2 gap-x-6 max-h-96 overflow-y-auto'>{konten.map((k) => <li key={k.nummer}><b>{k.nummer}</b> {k.name} <span className='text-[#86868b]'>({k.art})</span></li>)}</ul>
        )}
      </section>

      <section className='bg-white border rounded-2xl p-4 space-y-3' aria-label='Buchung erfassen'>
        <h2 className='font-semibold'>2 · Buchung erfassen</h2>
        <div className='flex flex-wrap gap-2'>
          <input type='date' className={feld} aria-label='Belegdatum' value={datum} onChange={(e) => setDatum(e.target.value)} />
          <input className={`${feld} w-36`} placeholder='Belegnummer' aria-label='Belegnummer' value={beleg} onChange={(e) => setBeleg(e.target.value)} />
          <input className={`${feld} flex-1 min-w-[200px]`} placeholder='Buchungstext' aria-label='Buchungstext' value={text} onChange={(e) => setText(e.target.value)} maxLength={300} />
        </div>
        <ul className='space-y-1.5'>
          {pos.map((p, i) => (
            <li key={i} className='flex flex-wrap gap-2 items-center'>
              <select className={`${feld} min-w-[220px]`} aria-label={`Konto Position ${i + 1}`} value={p.konto} onChange={(e) => setPos((l) => l.map((x, j) => (j === i ? { ...x, konto: e.target.value } : x)))}>
                <option value=''>Konto wählen …</option>{konten.map((k) => <option key={k.nummer} value={k.nummer}>{k.nummer} {k.name}</option>)}
              </select>
              <select className={feld} aria-label={`Seite Position ${i + 1}`} value={p.seite} onChange={(e) => setPos((l) => l.map((x, j) => (j === i ? { ...x, seite: e.target.value } : x)))}><option value='S'>Soll</option><option value='H'>Haben</option></select>
              <input inputMode='decimal' className={`${feld} w-32 text-right`} placeholder='Betrag in €' aria-label={`Betrag Position ${i + 1}`} value={p.betrag} onChange={(e) => setPos((l) => l.map((x, j) => (j === i ? { ...x, betrag: e.target.value } : x)))} />
              {pos.length > 2 && <button type='button' className='text-xs underline' onClick={() => setPos((l) => l.filter((_, j) => j !== i))}>entfernen</button>}
            </li>
          ))}
        </ul>
        <div className='flex flex-wrap items-center gap-3 text-sm'>
          <button type='button' className='underline' onClick={() => setPos((l) => [...l, { konto: '', seite: 'S', betrag: '' }])}>+ Position</button>
          <span>Soll {centZuEuro(summe.s)} € · Haben {centZuEuro(summe.h)} €{summe.s !== summe.h ? ' – noch nicht ausgeglichen' : ''}</span>
          <button type='button' className='px-3 py-1.5 rounded-lg bg-[#e8590c] text-white disabled:opacity-50' disabled={summe.s !== summe.h || summe.s === 0} onClick={buchen} data-testid='buchen'>Buchen</button>
        </div>
      </section>

      <section className='bg-white border rounded-2xl p-4' aria-label='Journal'>
        <h2 className='font-semibold'>3 · Journal</h2>
        {journal.length === 0 ? <p className='text-sm text-[#6e6e73] mt-2'>Noch keine Buchungen.</p> : (
          <ul className='mt-2 divide-y text-sm'>
            {journal.map((b) => (
              <li key={b.id} className='py-2 flex flex-wrap gap-x-4 gap-y-1 items-start'>
                <span className='w-24 shrink-0'>{b.belegdatum.split('-').reverse().join('.')}</span>
                <span className='w-28 shrink-0'>{b.belegnummer}</span>
                <span className='flex-1 min-w-[200px]'>{b.text}{b.storniert ? ' (storniert)' : ''}
                  <span className='block text-xs text-[#6e6e73]'>{b.positionen.map((p) => `${p.konto} ${namen.get(p.konto) ?? ''} ${p.seite === 'S' ? 'Soll' : 'Haben'} ${centZuEuro(p.betragCent)} €`).join(' · ')}</span></span>
                {!b.storniert && !b.stornoVon && <button type='button' className='text-xs underline' onClick={() => { if (window.confirm('Diese Buchung durch eine Stornobuchung aufheben? Das lässt sich nicht rückgängig machen (nur neu buchen).')) void post({ aktion: 'storno', id: b.id, datum: heute() }, 'Stornobuchung erstellt.'); }}>stornieren</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className='bg-white border rounded-2xl p-4' aria-label='Saldenliste'>
        <h2 className='font-semibold'>4 · Saldenliste</h2>
        {salden.length === 0 ? <p className='text-sm text-[#6e6e73] mt-2'>Noch keine Bewegungen.</p> : (
          <table className='mt-2 w-full text-sm'>
            <thead><tr className='text-left text-[#6e6e73]'><th>Konto</th><th className='text-right'>Soll</th><th className='text-right'>Haben</th><th className='text-right'>Saldo</th></tr></thead>
            <tbody>{salden.map((s) => <tr key={s.konto} className='border-t'><td>{s.konto} {s.name}</td><td className='text-right'>{centZuEuro(s.sollCent)}</td><td className='text-right'>{centZuEuro(s.habenCent)}</td><td className='text-right'>{centZuEuro(s.saldoCent)}</td></tr>)}</tbody>
          </table>
        )}
        {probe && <p className={`text-xs mt-2 ${probe.ok ? 'text-green-800' : 'text-amber-900'}`}>{probe.ok ? `Summenprobe stimmt: Soll und Haben je ${centZuEuro(probe.sollCent)} €.` : `Summenprobe stimmt NICHT: Soll ${centZuEuro(probe.sollCent)} €, Haben ${centZuEuro(probe.habenCent)} €.`}</p>}
      </section>
    </main>
  );
}
