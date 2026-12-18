'use client';

import { useCallback, useEffect, useState } from 'react';
import { fuelleVorlage } from '@/lib/vorlagen';
import { oeffneBriefPdf } from '@/lib/brief-pdf-client';
import { darlehenHinweis, darlehenPlan, darlehenStand, EREIGNIS_ARTEN, EREIGNIS_LABEL, type Ereignis } from '@/lib/darlehen';

// ============================================================
// SCAFFOLD OS – Arbeitgeberdarlehen im Reiter „Lohn & Konditionen“ (nur Chef; die Route prüft das)
// Restbetrag zum Stichtag + Monatsrate (+ optional Zinssatz) eintragen; der aktuelle Restbetrag rechnet sich je Monat selbst.
// Aufstockung, Sondertilgung, neue Rate und neuer Zinssatz kommen als Eintrag mit Datum in den Verlauf.
// ============================================================

interface EreignisZeile extends Ereignis { id: string; notiz: string | null }
interface DarlehenZeile { id: string; bezeichnung: string | null; start_datum: string; start_betrag: number; zinssatz: number; rate: number; rate_ab: string; notiz: string | null; ereignisse: EreignisZeile[] }

const heute = () => new Date().toLocaleDateString('sv-SE');
const de = (iso: string) => iso.split('-').reverse().join('.');
const monatDe = (m: string) => { const [j, mm] = m.split('-'); return `${mm}/${j}`; };
const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const prozent = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %';
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm text-[#1d1d1f] placeholder-[#86868b] focus:border-[#e8590c] focus:outline-none';
const kasten = 'bg-white border border-black/5 rounded-2xl p-5 space-y-3';

export default function DarlehenBlock({ employeeId }: { employeeId: string }) {
  const [liste, setListe] = useState<DarlehenZeile[]>([]);
  const [sqlFehlt, setSqlFehlt] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [neu, setNeu] = useState(false);
  const [offen, setOffen] = useState<string | null>(null);
  const [bearbeiteD, setBearbeiteD] = useState<string | null>(null);
  const [bearbeiteE, setBearbeiteE] = useState<string | null>(null);
  const [fD, setFD] = useState({ bez: '', datum: '', betrag: '', zins: '', rate: '', rateAb: '', notiz: '' });
  const [fE, setFE] = useState({ art: 'rate', datum: '', wert: '', notiz: '' });

  const [bez, setBez] = useState('');
  const [datum, setDatum] = useState(heute());
  const [betrag, setBetrag] = useState('');
  const [zins, setZins] = useState('');
  const [rate, setRate] = useState('');
  const [rateAb, setRateAb] = useState(heute().slice(0, 7));
  const [notiz, setNotiz] = useState('');

  const [eArt, setEArt] = useState('aufstockung');
  const [eDatum, setEDatum] = useState(heute());
  const [eWert, setEWert] = useState('');
  const [eNotiz, setENotiz] = useState('');

  // Darlehensvertrag: aus der Vorlage „Arbeitgeberdarlehen“ drucken, unterschrieben wieder hochladen (liegt dann unter Dokumente → Arbeitsvertrag & Verträge)
  type VertragDoc = { id: string; kategorie: string; bezeichnung: string; ausgestellt_am: string | null; file_name: string | null };
  const [vertraege, setVertraege] = useState<VertragDoc[]>([]);
  const [stand, setStand] = useState(0);
  const laden = useCallback(async () => { setStand(x => x + 1); }, []);
  useEffect(() => {
    let aktiv = true;
    fetch(`/api/mitarbeiter-darlehen?employee_id=${employeeId}`, { cache: 'no-store' })
      .then(res => res.json().catch(() => ({})))
      .then(j => {
        if (!aktiv) return;
        if (!j.success) { setMeldung({ ok: false, text: j.error || 'Laden fehlgeschlagen' }); return; }
        setListe(j.darlehen || []); setSqlFehlt(!!j.tabellenFehlen);
      })
      .catch(() => { if (aktiv) setMeldung({ ok: false, text: 'Laden fehlgeschlagen' }); });
    fetch(`/api/mitarbeiter-dokumente?employee_id=${employeeId}`, { cache: 'no-store' })
      .then(res => res.json().catch(() => ({})))
      .then(j => { if (aktiv && j.success) setVertraege(((j.dokumente || j.documents || []) as VertragDoc[]).filter(x => x.kategorie === 'vertrag' && /darlehen/i.test(x.bezeichnung))); })
      .catch(() => undefined);
    return () => { aktiv = false; };
  }, [employeeId, stand]);

  async function senden(body: Record<string, unknown>, okText: string): Promise<boolean> {
    setLaeuft(true); setMeldung(null);
    try {
      const res = await fetch('/api/mitarbeiter-darlehen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: employeeId, ...body }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return false; }
      await laden(); setMeldung({ ok: true, text: okText }); return true;
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler beim Speichern' }); return false; }
    finally { setLaeuft(false); }
  }
  async function aendern(body: Record<string, unknown>, okText: string): Promise<boolean> {
    setLaeuft(true); setMeldung(null);
    try {
      const res = await fetch('/api/mitarbeiter-darlehen', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: employeeId, ...body }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return false; }
      await laden(); setMeldung({ ok: true, text: okText }); return true;
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Fehler beim Speichern' }); return false; }
    finally { setLaeuft(false); }
  }
  const zahlText = (n: number) => String(n).replace('.', ',');
  function darlehenBearbeitenOeffnen(d: DarlehenZeile) {
    setBearbeiteE(null); setBearbeiteD(d.id);
    setFD({ bez: d.bezeichnung ?? '', datum: d.start_datum, betrag: zahlText(d.start_betrag), zins: d.zinssatz > 0 ? zahlText(d.zinssatz) : '', rate: d.rate > 0 ? zahlText(d.rate) : '', rateAb: d.rate_ab, notiz: d.notiz ?? '' });
  }
  function ereignisBearbeitenOeffnen(e: EreignisZeile) {
    setBearbeiteD(null); setBearbeiteE(e.id);
    setFE({ art: e.art, datum: e.datum, wert: zahlText(e.wert), notiz: e.notiz ?? '' });
  }
  async function vertragDrucken(d: DarlehenZeile) {
    setMeldung(null);
    try {
      const res = await fetch(`/api/dokument-vorlagen?employee_id=${employeeId}&darlehen_id=${d.id}&t=${Date.now()}`, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Die Vorlage konnte nicht geladen werden.' }); return; }
      const vorlage = ((j.vorlagen || []) as { art: string; inhalt: string }[]).find(v => v.art === 'arbeitgeberdarlehen')?.inhalt || '';
      if (!vorlage.trim()) { setMeldung({ ok: false, text: 'Für das Arbeitgeberdarlehen ist noch kein Vordruck hinterlegt. Bitte in der Mitarbeiterakte unter „Dokument erstellen“ die Dokumentart „Arbeitgeberdarlehen“ wählen und den Vordruck einlesen oder eintragen (Platzhalter wie {{darlehen_betrag}} stehen dort zur Auswahl).' }); return; }
      const f = fuelleVorlage(vorlage, j.werte || {});
      await oeffneBriefPdf(`Arbeitgeberdarlehen – ${(j.werte?.name as string) || ''}`.replace(/ – $/, ''), f.text);
      setMeldung({ ok: true, text: f.fehlend.length ? `Vertrag geöffnet. Diese Angaben fehlten und sind als Lücke ________ offen: ${f.fehlend.join(', ')}.` : 'Vertrag geöffnet. Dort drucken, unterschreiben lassen und danach unterschrieben hier hochladen.' });
    } catch { setMeldung({ ok: false, text: 'Das PDF konnte nicht erstellt werden.' }); }
  }
  async function vertragHochladen(d: DarlehenZeile, datei: File | undefined) {
    if (!datei) return;
    setLaeuft(true); setMeldung(null);
    try {
      const fd = new FormData();
      fd.append('employee_id', employeeId); fd.append('kategorie', 'vertrag'); fd.append('bezeichnung', 'Arbeitgeberdarlehen (unterschrieben)');
      fd.append('ausgestellt_am', d.start_datum); fd.append('file', datei);
      const res = await fetch('/api/mitarbeiter-dokumente', { method: 'POST', body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Hochladen fehlgeschlagen.' }); return; }
      await laden(); setMeldung({ ok: true, text: 'Unterschriebener Vertrag abgelegt (Dokumente → Arbeitsvertrag & Verträge).' });
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Hochladen fehlgeschlagen.' }); }
    finally { setLaeuft(false); }
  }
  async function vertragAnsehen(id: string) {
    const res = await fetch(`/api/mitarbeiter-dokumente/signed-url?id=${id}`);
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.success && j.url) window.open(j.url, '_blank', 'noopener');
    else setMeldung({ ok: false, text: j.error || 'Die Datei konnte nicht geöffnet werden.' });
  }
  async function loeschen(typ: 'darlehen' | 'ereignis', id: string) {
    if (typ === 'darlehen' && !window.confirm('Dieses Darlehen mit seinem ganzen Verlauf löschen?')) return;
    setLaeuft(true); setMeldung(null);
    const res = await fetch(`/api/mitarbeiter-darlehen?typ=${typ}&id=${id}`, { method: 'DELETE' });
    const j = await res.json().catch(() => ({}));
    setLaeuft(false);
    if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Löschen fehlgeschlagen' }); return; }
    await laden();
  }

  const h = heute();
  return (
    <section className={kasten} data-testid="darlehen-block">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Arbeitgeberdarlehen</h3>
        {!neu && !sqlFehlt && <button type="button" onClick={() => setNeu(true)} className="rounded-lg bg-black/10 hover:bg-black/15 px-3 py-1.5 text-sm font-medium" data-testid="darlehen-neu">Darlehen anlegen</button>}
      </div>
      {sqlFehlt && <p className="text-sm text-red-600" data-testid="darlehen-sql-fehlt">Die Tabellen für das Arbeitgeberdarlehen fehlen noch. Bitte phase-211-arbeitgeberdarlehen.sql in Supabase ausführen.</p>}

      {neu && (
        <div className="rounded-xl bg-[#f5f5f7] p-3 space-y-2" data-testid="darlehen-formular">
          <p className="text-sm text-[#86868b]">Bei einem schon laufenden Darlehen den aktuellen Restbetrag und das Datum eintragen, zu dem er gilt. Ab dem ersten Raten-Monat zieht die App die Rate jeden Monat vom Restbetrag ab.</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <div><label className="block text-xs text-[#86868b] mb-1">Restbetrag in € *</label><input value={betrag} onChange={e => setBetrag(e.target.value)} inputMode="decimal" className={inputCls} data-testid="darlehen-betrag" /></div>
            <div><label className="block text-xs text-[#86868b] mb-1">Restbetrag gilt am *</label><input type="date" value={datum} onChange={e => setDatum(e.target.value)} className={inputCls} data-testid="darlehen-datum" /></div>
            <div><label className="block text-xs text-[#86868b] mb-1">Monatliche Rate in €</label><input value={rate} onChange={e => setRate(e.target.value)} inputMode="decimal" className={inputCls} data-testid="darlehen-rate" /></div>
            <div><label className="block text-xs text-[#86868b] mb-1">Erste Rate im Monat *</label><input type="month" value={rateAb} onChange={e => setRateAb(e.target.value)} className={inputCls} data-testid="darlehen-rate-ab" /></div>
            <div><label className="block text-xs text-[#86868b] mb-1">Zinssatz % pro Jahr (leer = zinslos)</label><input value={zins} onChange={e => setZins(e.target.value)} inputMode="decimal" placeholder="z. B. 3,99" className={inputCls} data-testid="darlehen-zins" /></div>
            <div><label className="block text-xs text-[#86868b] mb-1">Bezeichnung (optional)</label><input value={bez} onChange={e => setBez(e.target.value)} className={inputCls} data-testid="darlehen-bezeichnung" /></div>
          </div>
          <input value={notiz} onChange={e => setNotiz(e.target.value)} placeholder="Notiz (optional)" className={inputCls} />
          <div className="flex gap-2">
            <button type="button" disabled={laeuft} data-testid="darlehen-speichern" className="rounded-lg bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              onClick={async () => { if (await senden({ typ: 'darlehen', bezeichnung: bez, start_datum: datum, start_betrag: betrag, zinssatz: zins, rate, rate_ab: rateAb, notiz }, 'Darlehen gespeichert.')) { setNeu(false); setBetrag(''); setRate(''); setZins(''); setBez(''); setNotiz(''); } }}>Darlehen speichern</button>
            <button type="button" onClick={() => setNeu(false)} className="rounded-lg bg-black/10 hover:bg-black/15 px-3 py-2 text-sm font-medium">Abbrechen</button>
          </div>
        </div>
      )}

      {!sqlFehlt && liste.length === 0 && !neu && <p className="text-sm text-[#86868b]">Kein Darlehen eingetragen.</p>}

      {liste.map(d => {
        const stand = darlehenStand(d, d.ereignisse, h);
        const hinweis = darlehenHinweis(d, d.ereignisse);
        const plan = darlehenPlan(d, d.ereignisse, '2099-12');
        const ende = plan.length ? plan[plan.length - 1] : null;
        const bisHeute = darlehenPlan(d, d.ereignisse, h.slice(0, 7));
        const aufgeklappt = offen === d.id;
        return (
          <div key={d.id} className="border-t border-black/5 pt-3 space-y-2" data-testid="darlehen-karte">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium">{d.bezeichnung || 'Darlehen'} <span className="text-sm text-[#86868b] font-normal">ab {de(d.start_datum)}: {eur(d.start_betrag)}{d.zinssatz > 0 ? `, ${prozent(d.zinssatz)}` : ', zinslos'}</span></p>
              <span className="flex gap-3">
                <button type="button" onClick={() => (bearbeiteD === d.id ? setBearbeiteD(null) : darlehenBearbeitenOeffnen(d))} className="text-xs text-[#e8590c] hover:underline" data-testid="darlehen-bearbeiten">{bearbeiteD === d.id ? 'Bearbeiten schließen' : 'Darlehen bearbeiten'}</button>
                <button type="button" onClick={() => loeschen('darlehen', d.id)} className="text-xs text-red-600 hover:underline" data-testid="darlehen-loeschen">Darlehen löschen</button>
              </span>
            </div>
            {bearbeiteD === d.id && (
              <div className="rounded-xl bg-[#f5f5f7] p-3 space-y-2" data-testid="darlehen-bearbeiten-formular">
                <p className="text-sm text-[#86868b]">Hier lassen sich Restbetrag, Rate, Zinssatz und die übrigen Angaben des Darlehens ändern. Bei einer Ratenänderung ab einem bestimmten Monat bitte unten „Änderung eintragen“ mit „Neue Rate“ nutzen, damit der bisherige Verlauf stimmt.</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <div><label className="block text-xs text-[#86868b] mb-1">Restbetrag in € *</label><input value={fD.betrag} onChange={e => setFD({ ...fD, betrag: e.target.value })} inputMode="decimal" className={inputCls} data-testid="darlehen-b-betrag" /></div>
                  <div><label className="block text-xs text-[#86868b] mb-1">Restbetrag gilt am *</label><input type="date" value={fD.datum} onChange={e => setFD({ ...fD, datum: e.target.value })} className={inputCls} data-testid="darlehen-b-datum" /></div>
                  <div><label className="block text-xs text-[#86868b] mb-1">Monatliche Rate in €</label><input value={fD.rate} onChange={e => setFD({ ...fD, rate: e.target.value })} inputMode="decimal" className={inputCls} data-testid="darlehen-b-rate" /></div>
                  <div><label className="block text-xs text-[#86868b] mb-1">Erste Rate im Monat *</label><input type="month" value={fD.rateAb} onChange={e => setFD({ ...fD, rateAb: e.target.value })} className={inputCls} data-testid="darlehen-b-rate-ab" /></div>
                  <div><label className="block text-xs text-[#86868b] mb-1">Zinssatz % pro Jahr (leer = zinslos)</label><input value={fD.zins} onChange={e => setFD({ ...fD, zins: e.target.value })} inputMode="decimal" className={inputCls} data-testid="darlehen-b-zins" /></div>
                  <div><label className="block text-xs text-[#86868b] mb-1">Bezeichnung (optional)</label><input value={fD.bez} onChange={e => setFD({ ...fD, bez: e.target.value })} className={inputCls} /></div>
                </div>
                <input value={fD.notiz} onChange={e => setFD({ ...fD, notiz: e.target.value })} placeholder="Notiz (optional)" className={inputCls} />
                <div className="flex gap-2">
                  <button type="button" disabled={laeuft} data-testid="darlehen-b-speichern" className="rounded-lg bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                    onClick={async () => { if (await aendern({ typ: 'darlehen', id: d.id, bezeichnung: fD.bez, start_datum: fD.datum, start_betrag: fD.betrag, zinssatz: fD.zins, rate: fD.rate, rate_ab: fD.rateAb, notiz: fD.notiz }, 'Darlehen geändert.')) setBearbeiteD(null); }}>Speichern</button>
                  <button type="button" onClick={() => setBearbeiteD(null)} className="rounded-lg bg-black/10 hover:bg-black/15 px-3 py-2 text-sm font-medium">Abbrechen</button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
              <div><p className="text-xs text-[#86868b]">Restbetrag aktuell ({monatDe(stand.monat)})</p><p className="text-lg font-semibold" data-testid="darlehen-rest">{stand.fertig ? 'abbezahlt' : eur(stand.restbetrag)}</p></div>
              <div><p className="text-xs text-[#86868b]">Rate in diesem Monat</p><p className="font-semibold" data-testid="darlehen-rate-aktuell">{stand.fertig ? '–' : eur(stand.naechsteRate)}</p></div>
              <div><p className="text-xs text-[#86868b]">Voraussichtlich abbezahlt</p><p className="font-semibold">{ende && ende.rest === 0 ? monatDe(ende.monat) : 'offen'}</p></div>
            </div>
            {d.notiz && <p className="text-sm text-[#86868b]">{d.notiz}</p>}
            {hinweis && <p className="text-sm text-amber-700" data-testid="darlehen-hinweis">{hinweis}</p>}
            {d.rate === 0 && !d.ereignisse.some(e => e.art === 'rate' && e.wert > 0) && !stand.fertig && <p className="text-sm text-[#86868b]" data-testid="darlehen-keine-rate">Es ist noch keine Monatsrate eingetragen. Über „Darlehen bearbeiten“ lässt sie sich ergänzen.</p>}

            <h4 className="text-sm font-semibold pt-1">Änderung eintragen</h4>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
              <select value={eArt} onChange={e => setEArt(e.target.value)} className={inputCls} aria-label="Art der Änderung" data-testid="darlehen-art">
                {EREIGNIS_ARTEN.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
              <input type="date" value={eDatum} onChange={e => setEDatum(e.target.value)} className={inputCls} aria-label="Gilt ab" data-testid="darlehen-e-datum" />
              {eArt === 'aussetzung'
                ? <span className="flex items-center text-xs text-[#86868b]" data-testid="darlehen-aussetzung-hinweis">Im Monat des Datums wird keine Rate gezahlt. Die Zinsen werden trotzdem berechnet und dem Restbetrag zugeschlagen.</span>
                : <input value={eWert} onChange={e => setEWert(e.target.value)} inputMode="decimal" placeholder={eArt === 'zinssatz' ? 'Zinssatz in %' : 'Betrag in €'} className={inputCls} data-testid="darlehen-e-wert" />}
              <input value={eNotiz} onChange={e => setENotiz(e.target.value)} placeholder="Notiz (optional)" className={inputCls} />
              <button type="button" disabled={laeuft || (eArt !== 'aussetzung' && !eWert.trim())} data-testid="darlehen-e-speichern" className="rounded-lg bg-black/10 hover:bg-black/15 px-3 py-2 text-sm font-medium disabled:opacity-60"
                onClick={async () => { if (await senden({ typ: 'ereignis', darlehen_id: d.id, art: eArt, datum: eDatum, wert: eArt === 'aussetzung' ? '0' : eWert, notiz: eNotiz }, 'Änderung gespeichert.')) { setEWert(''); setENotiz(''); } }}>Speichern</button>
            </div>
            {d.ereignisse.length > 0 && (
              <ul className="text-sm space-y-1" data-testid="darlehen-verlauf">
                {d.ereignisse.map(e => bearbeiteE === e.id ? (
                  <li key={e.id} className="border-t border-black/5 pt-1" data-testid="darlehen-e-bearbeiten-formular">
                    <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
                      <select value={fE.art} onChange={ev => setFE({ ...fE, art: ev.target.value })} className={inputCls} aria-label="Art der Änderung">{EREIGNIS_ARTEN.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}</select>
                      <input type="date" value={fE.datum} onChange={ev => setFE({ ...fE, datum: ev.target.value })} className={inputCls} aria-label="Gilt ab" />
                      {fE.art === 'aussetzung'
                        ? <span className="flex items-center text-xs text-[#86868b]">Im Monat des Datums keine Rate.</span>
                        : <input value={fE.wert} onChange={ev => setFE({ ...fE, wert: ev.target.value })} inputMode="decimal" className={inputCls} aria-label="Wert" data-testid="darlehen-e-b-wert" />}
                      <input value={fE.notiz} onChange={ev => setFE({ ...fE, notiz: ev.target.value })} placeholder="Notiz (optional)" className={inputCls} />
                      <span className="flex items-center gap-2">
                        <button type="button" disabled={laeuft || (fE.art !== 'aussetzung' && !fE.wert.trim())} data-testid="darlehen-e-b-speichern" className="rounded-lg bg-[#e8590c] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={async () => { if (await aendern({ typ: 'ereignis', id: e.id, art: fE.art, datum: fE.datum, wert: fE.art === 'aussetzung' ? '0' : fE.wert, notiz: fE.notiz }, 'Änderung geändert.')) setBearbeiteE(null); }}>Speichern</button>
                        <button type="button" onClick={() => setBearbeiteE(null)} className="text-xs text-[#86868b] hover:underline">Abbrechen</button>
                      </span>
                    </div>
                  </li>
                ) : (
                  <li key={e.id} className="flex justify-between border-t border-black/5 pt-1">
                    <span>ab {de(e.datum)}: {EREIGNIS_LABEL[e.art] || e.art}{e.art === 'aussetzung' ? ' (Monat ohne Rate, Zinsen laufen weiter)' : <> {e.art === 'zinssatz' ? prozent(e.wert) : eur(e.wert)}</>}{e.art === 'sondertilgung' ? ' (abgezogen)' : e.art === 'aufstockung' ? ' (dazu)' : ''}{e.notiz ? <span className="text-[#86868b]"> · {e.notiz}</span> : null}</span>
                    <span className="flex gap-3">
                      <button type="button" onClick={() => ereignisBearbeitenOeffnen(e)} className="text-xs text-[#e8590c] hover:underline" data-testid="darlehen-e-bearbeiten">bearbeiten</button>
                      <button type="button" onClick={() => loeschen('ereignis', e.id)} className="text-xs text-red-600 hover:underline">löschen</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="rounded-xl bg-[#f5f5f7] p-3 space-y-2" data-testid="darlehen-vertrag">
              <h4 className="text-sm font-semibold">Darlehensvertrag</h4>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={laeuft} onClick={() => void vertragDrucken(d)} className="rounded-lg bg-black/10 hover:bg-black/15 px-3 py-2 text-sm font-medium disabled:opacity-60" data-testid="darlehen-vertrag-drucken">Vertrag erstellen / drucken</button>
                <label className="rounded-lg bg-black/10 hover:bg-black/15 px-3 py-2 text-sm font-medium cursor-pointer">Unterschrieben hochladen
                  <input type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" disabled={laeuft} data-testid="darlehen-vertrag-upload" onChange={e => { void vertragHochladen(d, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
              </div>
              {vertraege.length > 0 && (
                <ul className="text-sm space-y-1" data-testid="darlehen-vertraege">
                  {vertraege.map(v => <li key={v.id} className="flex justify-between"><span>{v.bezeichnung}{v.ausgestellt_am ? ` · ${de(v.ausgestellt_am)}` : ''}</span><button type="button" onClick={() => void vertragAnsehen(v.id)} className="text-xs text-[#e8590c] hover:underline">ansehen</button></li>)}
                </ul>
              )}
            </div>

            <button type="button" onClick={() => setOffen(aufgeklappt ? null : d.id)} className="text-sm text-[#e8590c] hover:underline" data-testid="darlehen-plan-toggle">{aufgeklappt ? 'Tilgungsplan ausblenden' : 'Tilgungsplan anzeigen'}</button>
            {aufgeklappt && (
              <table className="w-full text-sm" data-testid="darlehen-plan">
                <thead><tr className="text-left text-[11px] uppercase text-[#86868b]"><th className="font-normal">Monat</th><th className="font-normal text-right">Restbetrag Anfang</th><th className="font-normal text-right">Rate</th><th className="font-normal text-right">davon Zinsen</th><th className="font-normal text-right">davon Tilgung</th><th className="font-normal text-right">Restbetrag Ende</th></tr></thead>
                <tbody>{plan.filter(z => z.rate > 0 || z.monat <= h.slice(0, 7) || z.anfang > 0).slice(0, 120).map(z => (
                  <tr key={z.monat} className={`border-t border-black/5 ${z.monat === h.slice(0, 7) ? 'bg-[#fff4ec] font-medium' : ''} ${z.monat < h.slice(0, 7) && bisHeute.length ? 'text-[#86868b]' : ''}`}>
                    <td className="py-1">{monatDe(z.monat)}</td><td className="text-right">{eur(z.anfang)}</td><td className="text-right">{eur(z.rate)}</td><td className="text-right">{eur(z.zinsen)}</td><td className="text-right">{eur(z.tilgung)}</td><td className="text-right">{eur(z.rest)}</td>
                  </tr>))}</tbody>
              </table>
            )}
          </div>
        );
      })}
      {meldung && <p className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-600'}`} data-testid="darlehen-meldung">{meldung.ok ? '✅' : '❌'} {meldung.text}</p>}
    </section>
  );
}
