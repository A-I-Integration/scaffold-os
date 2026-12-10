'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { naechsterGeburtstag } from '@/lib/geburtstage';
import DateiDrop from '@/components/DateiDrop';
import { DOKUMENT_KATEGORIEN, DOKUMENT_VORSCHLAEGE, istGutscheinKategorie, faelligkeit, faelligkeitText, sortiereNachFaelligkeit } from '@/lib/personal-dokumente';

// ============================================================
// SCAFFOLD OS – Reiter „Dokumente“
// Personalien, Lehrgänge, G-Untersuchungen, Führer-/Kranscheine mit Gültig-bis-Datum und Fälligkeitsübersicht.
// Chef und Disposition. Bei G-Untersuchungen nur die Bescheinigung ablegen, keine medizinischen Befunde.
// ============================================================

interface Dok { id: string; employee_id: string; kategorie: string; bezeichnung: string; ausgestellt_am: string | null; gueltig_bis: string | null; file_name: string | null; notiz: string | null; mitarbeiter?: string; fuer_mitarbeiter?: boolean; gutschein_code?: string | null; gruss?: string | null; sichtbar_ab?: string | null }
interface Ma { id: string; first_name: string; last_name: string }

const istBild = (n: string | null) => !!n && /\.(jpe?g|png)$/i.test(n);
const heute = () => new Date().toLocaleDateString('sv-SE');
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm text-[#1d1d1f] placeholder-[#86868b] focus:border-[#e8590c] focus:outline-none';
const farbe = { abgelaufen: 'bg-red-50 text-red-700 border-red-200', bald: 'bg-amber-50 text-amber-700 border-amber-200', gueltig: 'bg-emerald-50 text-emerald-700 border-emerald-200', unbefristet: 'bg-black/5 text-[#424245] border-black/10' } as const;

export default function PersonalDokumente({ employees, festerMitarbeiter, nurKategorien }: { employees: Ma[]; festerMitarbeiter?: string; nurKategorien?: string[] }) {
  // Akte: Mitarbeiter steht fest, keine Auswahl und kein Fälligkeitsbereich; nur die Kategorien des gewählten Reiters
  const kategorien = nurKategorien ? DOKUMENT_KATEGORIEN.filter(k => nurKategorien.includes(k.value)) : DOKUMENT_KATEGORIEN;
  const [alle, setAlle] = useState<Dok[]>([]);
  const [stammFristen, setStammFristen] = useState<{ schluessel: string; employee_id: string; mitarbeiter: string; was: string; gueltig_bis: string }[]>([]);
  const [empId, setEmpId] = useState(festerMitarbeiter || '');
  useEffect(() => { if (festerMitarbeiter !== undefined) setEmpId(festerMitarbeiter); }, [festerMitarbeiter]);
  const [kategorie, setKategorie] = useState(nurKategorien?.[0] || 'lehrgang');
  const [bezeichnung, setBezeichnung] = useState('');
  const [bearbeiteId, setBearbeiteId] = useState<string | null>(null);
  const [ausgestellt, setAusgestellt] = useState('');
  const [gueltigBis, setGueltigBis] = useState('');
  const [notiz, setNotiz] = useState('');
  const [sichtbar, setSichtbar] = useState(false);
  const [gruss, setGruss] = useState('');
  const [gutscheinCode, setGutscheinCode] = useState('');
  const [sichtbarAb, setSichtbarAb] = useState('');
  const [dateien, setDateien] = useState<File[]>([]);
  const [dateiKey, setDateiKey] = useState(0); // setzt die Dateiauswahl zurück
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);

  const laden = useCallback(async () => {
    const res = await fetch('/api/mitarbeiter-dokumente', { cache: 'no-store' });
    const j = await res.json().catch(() => ({}));
    if (j.success) setAlle(j.dokumente || []);
    else setMeldung({ ok: false, text: j.error || 'Dokumente konnten nicht geladen werden.' });
  }, []);
  useEffect(() => { laden(); }, [laden]);
  // Ausweis, Reisepass und Führerschein stehen im Personalstamm (nur Chef): für die Disposition kommt hier 403 und die Liste bleibt leer
  useEffect(() => {
    fetch('/api/mitarbeiter-stamm?faellig=1', { cache: 'no-store' }).then(r => r.ok ? r.json() : null)
      .then(j => { if (j?.success) setStammFristen(j.fristen || []); }).catch(() => undefined);
  }, []);

  const tag = heute();
  const faellig = useMemo(() => {
    const aus: Dok[] = stammFristen.map(f => ({ id: f.schluessel, employee_id: f.employee_id, kategorie: 'personalien', bezeichnung: f.was, ausgestellt_am: null, gueltig_bis: f.gueltig_bis, file_name: null, notiz: null, mitarbeiter: f.mitarbeiter }));
    return sortiereNachFaelligkeit([...alle, ...aus].filter(d => ['abgelaufen', 'bald'].includes(faelligkeit(d.gueltig_bis, tag))), tag);
  }, [alle, stammFristen, tag]);
  const stammDokus = useMemo(() => stammFristen.filter(f => f.employee_id === empId).map(f => ({ id: f.schluessel, employee_id: f.employee_id, kategorie: 'personalien', bezeichnung: f.was, ausgestellt_am: null, gueltig_bis: f.gueltig_bis, file_name: null, notiz: 'aus dem Personalstamm', mitarbeiter: f.mitarbeiter } as Dok)), [stammFristen, empId]);
  const vomMa = useMemo(() => sortiereNachFaelligkeit([...alle.filter(d => d.employee_id === empId), ...stammDokus], tag), [alle, stammDokus, empId, tag]);
  // Vorschaubilder: für JPG/PNG des gewählten Mitarbeiters kurzlebige Links holen (60 s reichen zum Laden der Vorschau)
  const [bilder, setBilder] = useState<Record<string, string>>({});
  useEffect(() => {
    let ok = true;
    for (const d of alle.filter(x => x.employee_id === empId && istBild(x.file_name))) {
      fetch(`/api/mitarbeiter-dokumente/signed-url?id=${d.id}`).then(r => r.json()).then(j => { if (ok && j?.success) setBilder(b => ({ ...b, [d.id]: j.url })); }).catch(() => undefined);
    }
    return () => { ok = false; };
  }, [alle, empId]);
  const name = (id: string) => { const e = employees.find(x => x.id === id); return e ? `${e.first_name} ${e.last_name}` : '–'; };

  function leeren() {
    setBezeichnung(''); setAusgestellt(''); setGueltigBis(''); setNotiz(''); setDateien([]); setDateiKey(k => k + 1); setSichtbar(false); setGruss(''); setGutscheinCode(''); setSichtbarAb(''); setBearbeiteId(null);
  }

  // Bestehenden Eintrag zum Ändern ins Formular laden (z. B. Zahlendreher im Gutscheincode)
  function bearbeiten(d: Dok) {
    setMeldung(null); setBearbeiteId(d.id); setKategorie(d.kategorie); setBezeichnung(d.bezeichnung);
    setAusgestellt(d.ausgestellt_am || ''); setGueltigBis(d.gueltig_bis || ''); setNotiz(d.notiz || '');
    setGruss(d.gruss || ''); setGutscheinCode(d.gutschein_code || ''); setSichtbarAb(d.sichtbar_ab || '');
    setDateien([]); setDateiKey(k => k + 1);
    setTimeout(() => document.querySelector('[data-testid="dok-eintragen"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  async function aendernSpeichern() {
    if (!bearbeiteId) return;
    setLaeuft(true); setMeldung(null);
    try {
      const res = await fetch('/api/mitarbeiter-dokumente', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        id: bearbeiteId, bezeichnung, ausgestellt_am: ausgestellt, gueltig_bis: gueltigBis, notiz, gruss, gutschein_code: gutscheinCode, sichtbar_ab: sichtbarAb,
      }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return; }
      await laden(); leeren(); setMeldung({ ok: true, text: 'Änderung gespeichert.' });
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Fehler beim Speichern' }); } finally { setLaeuft(false); }
  }

  async function speichern() {
    if (bearbeiteId) { await aendernSpeichern(); return; }
    setLaeuft(true); setMeldung(null);
    try {
      // Mehrere Dateien: je Datei ein eigener Eintrag mit denselben Angaben (je Anfrage nur eine Datei, damit die Anfragen klein bleiben)
      const jobs: (File | null)[] = dateien.length ? dateien : [null];
      const offen: File[] = [];
      let gespeichert = 0; let ersterFehler = '';
      for (const datei of jobs) {
        const fd = new FormData();
        fd.set('employee_id', empId); fd.set('kategorie', kategorie); fd.set('bezeichnung', bezeichnung);
        fd.set('ausgestellt_am', ausgestellt); fd.set('gueltig_bis', gueltigBis); fd.set('notiz', notiz);
        if (datei) fd.set('file', datei);
        if (sichtbar) fd.set('fuer_mitarbeiter', '1');
        if (istGutscheinKategorie(kategorie)) { fd.set('gruss', gruss); fd.set('gutschein_code', gutscheinCode); fd.set('sichtbar_ab', sichtbarAb); }
        let fehlerText = '';
        try {
          const res = await fetch('/api/mitarbeiter-dokumente', { method: 'POST', body: fd });
          const j = await res.json().catch(() => ({}));
          if (!res.ok || !j.success) fehlerText = j.error || (res.status === 413 ? 'Die Datei ist zu groß für den Upload.' : 'Speichern fehlgeschlagen');
        } catch (e: any) { fehlerText = e?.message || 'Fehler beim Speichern'; }
        if (fehlerText) { if (!ersterFehler) ersterFehler = fehlerText; if (datei) offen.push(datei); } else gespeichert++;
      }
      if (gespeichert) await laden();
      if (offen.length || (!dateien.length && ersterFehler)) {
        // Nur die nicht gespeicherten Dateien bleiben ausgewählt (die Auswahl selbst muss neu getroffen werden)
        setDateien(offen); setDateiKey(k => k + 1);
        const teil = dateien.length > 1 ? `${gespeichert} von ${dateien.length} Dateien gespeichert. ` : '';
        setMeldung({ ok: false, text: `${teil}${ersterFehler}${offen.length ? ' – bitte die nicht gespeicherten Dateien erneut auswählen: ' + offen.map(f => f.name).join(', ') : ''}` });
        return;
      }
      leeren();
      setMeldung({ ok: true, text: gespeichert > 1 ? `${gespeichert} Dokumente gespeichert.` : 'Dokument gespeichert.' });
    } finally { setLaeuft(false); }
  }

  async function oeffnen(id: string) {
    const res = await fetch(`/api/mitarbeiter-dokumente/signed-url?id=${id}`);
    const j = await res.json().catch(() => ({}));
    if (j.success) window.open(j.url, '_blank', 'noopener');
    else setMeldung({ ok: false, text: j.error || 'Datei konnte nicht geöffnet werden.' });
  }

  // „Sichtbar ab“ mit dem nächsten Geburtstag vorbelegen (Geburtsdatum steht im Personalstamm, nur Chef)
  async function geburtstagUebernehmen() {
    setMeldung(null);
    try {
      const res = await fetch(`/api/mitarbeiter-stamm?employee_id=${empId}`, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      const datum = res.ok && j.success ? naechsterGeburtstag(j.personal?.geburtsdatum, tag) : null;
      if (datum) setSichtbarAb(datum);
      else setMeldung({ ok: false, text: res.status === 403 ? 'Das Geburtsdatum sieht nur der Chef. Bitte das Datum von Hand eintragen.' : 'Für diesen Mitarbeiter ist kein Geburtsdatum hinterlegt. Bitte das Datum von Hand eintragen.' });
    } catch { setMeldung({ ok: false, text: 'Das Geburtsdatum konnte nicht geladen werden. Bitte das Datum von Hand eintragen.' }); }
  }

  async function sichtbarSetzen(id: string, wert: boolean) {
    const res = await fetch('/api/mitarbeiter-dokumente', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, fuer_mitarbeiter: wert }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return; }
    await laden();
  }

  async function loeschen(id: string) {
    if (!confirm('Dieses Dokument wirklich löschen?')) return;
    const res = await fetch(`/api/mitarbeiter-dokumente?id=${id}`, { method: 'DELETE' });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Löschen fehlgeschlagen' }); return; }
    await laden();
  }

  const zeile = (d: Dok, mitName: boolean) => {
    const f = faelligkeit(d.gueltig_bis, tag);
    const kat = DOKUMENT_KATEGORIEN.find(k => k.value === d.kategorie)?.label || d.kategorie;
    return (
      <li key={d.id} data-testid="dok-zeile" className={`flex flex-wrap items-center justify-between gap-2 text-sm rounded-lg border px-3 py-2 ${farbe[f]}`}>
        <span><b>{mitName ? `${d.mitarbeiter || name(d.employee_id)} · ` : ''}{d.bezeichnung}</b> <span className="opacity-70">({kat})</span> – {faelligkeitText(d.gueltig_bis, tag)}{d.notiz ? ` · ${d.notiz}` : ''}</span>
        <span className="flex gap-3 text-xs font-medium">
          {d.file_name && <button onClick={() => oeffnen(d.id)} className="underline">Ansehen</button>}
          {!d.id.includes(':') && <button onClick={() => loeschen(d.id)} className="text-red-700 underline">Löschen</button>}
        </span>
      </li>
    );
  };

  const karte = (d: Dok) => {
    const f = faelligkeit(d.gueltig_bis, tag);
    const hatDatei = !!d.file_name && !d.id.includes(':');
    return (
      <li key={d.id} data-testid="dok-karte" className={`rounded-xl border overflow-hidden flex flex-col ${farbe[f]}`}>
        <div className="h-36 bg-white/60 flex items-center justify-center">
          {istBild(d.file_name) && bilder[d.id]
            // eslint-disable-next-line @next/next/no-img-element
            ? <button type="button" onClick={() => oeffnen(d.id)} className="h-full w-full"><img src={bilder[d.id]} alt={d.bezeichnung} className="h-full w-full object-contain" data-testid="dok-vorschau" /></button>
            : hatDatei ? <button type="button" onClick={() => oeffnen(d.id)} className="text-center text-xs text-[#424245]"><span className="block text-3xl">{istBild(d.file_name) ? '🖼️' : '📄'}</span>{istBild(d.file_name) ? 'Vorschau lädt …' : 'PDF ansehen'}</button>
            : <span className="text-xs text-[#86868b] px-3 text-center">{d.id.includes(':') ? 'Eintrag im Personalstamm' : 'Keine Datei hinterlegt'}</span>}
        </div>
        <div className="p-3 text-sm flex-1 space-y-0.5">
          <p className="font-semibold">{d.bezeichnung}</p>
          <p className="text-xs">{faelligkeitText(d.gueltig_bis, tag)}</p>
          {d.notiz && <p className="text-xs opacity-80">{d.notiz}</p>}
          {istGutscheinKategorie(d.kategorie) && <p className="text-xs" data-testid="dok-geschenk-status">{d.kategorie === 'sachbezug' ? '⛽' : '🎁'} {d.sichtbar_ab ? `Für den Mitarbeiter sichtbar ab ${d.sichtbar_ab.split('-').reverse().join('.')}` : 'Für den Mitarbeiter sichtbar'}{d.gutschein_code ? ` · Code: ${d.gutschein_code}` : ''}</p>}
          {hatDatei && !istGutscheinKategorie(d.kategorie) && <p className="text-xs" data-testid="dok-sichtbar-status">{d.fuer_mitarbeiter ? '👁️ Für den Mitarbeiter sichtbar' : 'Nur im Büro sichtbar'}</p>}
        </div>
        <div className="px-3 pb-2 flex gap-3 text-xs font-medium">
          {hatDatei && <button onClick={() => oeffnen(d.id)} className="underline">Ansehen</button>}
          {hatDatei && !istGutscheinKategorie(d.kategorie) && <button onClick={() => sichtbarSetzen(d.id, !d.fuer_mitarbeiter)} className="underline" data-testid="dok-sichtbar-toggle">{d.fuer_mitarbeiter ? 'Für Mitarbeiter verbergen' : 'Für Mitarbeiter freigeben'}</button>}
          {!d.id.includes(':') && <button onClick={() => bearbeiten(d)} className="underline" data-testid="dok-bearbeiten">Bearbeiten</button>}
          {!d.id.includes(':') && <button onClick={() => loeschen(d.id)} className="text-red-700 underline">Löschen</button>}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-6" data-testid="personal-dokumente">
      {festerMitarbeiter === undefined && (<>
      <section className="bg-white border border-black/5 rounded-2xl p-5 space-y-3">
        <h2 className="text-lg font-semibold">⏰ Bald fällig oder abgelaufen</h2>
        {faellig.length === 0
          ? <p className="text-sm text-[#86868b]" data-testid="dok-nichts-faellig">Nichts fällig in den nächsten 30 Tagen.</p>
          : <ul className="space-y-1.5" data-testid="dok-faellig">{faellig.map(d => zeile(d, true))}</ul>}
      </section>

      <section className="bg-white border border-black/5 rounded-2xl p-5 space-y-3">
        <h2 className="text-lg font-semibold">👤 Mitarbeiter wählen</h2>
        <select value={empId} onChange={e => { setEmpId(e.target.value); setBilder({}); setMeldung(null); }} className={inputCls + ' md:max-w-sm'} data-testid="dok-mitarbeiter">
          <option value="">– wählen –</option>{employees.map(e => <option key={e.id} value={e.id}>{e.last_name}, {e.first_name}</option>)}
        </select>
        {!empId && <p className="text-sm text-[#86868b]">Nach der Auswahl siehst du, was für diesen Mitarbeiter hinterlegt ist, und kannst weitere Dokumente eintragen.</p>}
      </section>

      </>)}

      {empId && (
        <section className="bg-white border border-black/5 rounded-2xl p-5 space-y-4" data-testid="dok-hinterlegt">
          <h2 className="text-lg font-semibold">🗂️ Hinterlegt bei {name(empId)}</h2>
          {vomMa.length === 0 ? <p className="text-sm text-[#86868b]">Noch keine Dokumente für {name(empId)}.</p>
            : kategorien.map(k => {
                const dk = vomMa.filter(d => d.kategorie === k.value);
                return dk.length === 0 ? null : (
                  <div key={k.value}>
                    <h3 className="text-sm font-semibold text-[#424245] mb-2">{k.label}</h3>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{dk.map(d => karte(d))}</ul>
                  </div>
                );
              })}
        </section>
      )}

      {empId && (
        <section className="bg-white border border-black/5 rounded-2xl p-5 space-y-4" data-testid="dok-eintragen">
          <h2 className="text-lg font-semibold">{bearbeiteId ? `✏️ Eintrag ändern für ${name(empId)}` : `📎 Dokument eintragen für ${name(empId)}`}</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div><label className="block text-xs text-[#86868b] mb-1">Kategorie *</label>
              <select value={kategorie} onChange={e => setKategorie(e.target.value)} disabled={!!bearbeiteId} className={inputCls} data-testid="dok-kategorie">
                {kategorien.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select></div>
            <div><label className="block text-xs text-[#86868b] mb-1">Bezeichnung *</label>
              <input value={bezeichnung} onChange={e => setBezeichnung(e.target.value)} className={inputCls} placeholder={DOKUMENT_KATEGORIEN.find(k => k.value === kategorie)?.beispiel || ''} data-testid="dok-bezeichnung" list={istGutscheinKategorie(kategorie) ? undefined : 'dok-vorschlaege'} />
              {istGutscheinKategorie(kategorie)
                ? <div className="mt-1 flex flex-wrap gap-1">{(DOKUMENT_VORSCHLAEGE[kategorie as keyof typeof DOKUMENT_VORSCHLAEGE] || []).map(v => <button key={v} type="button" onClick={() => setBezeichnung(v)} className="rounded-full border border-gray-300 px-2 py-0.5 text-xs hover:bg-gray-100" data-testid="dok-vorschlag">{v}</button>)}</div>
                : <datalist id="dok-vorschlaege">{(DOKUMENT_VORSCHLAEGE[kategorie as keyof typeof DOKUMENT_VORSCHLAEGE] || []).map(v => <option key={v} value={v} />)}</datalist>}</div>
            {!istGutscheinKategorie(kategorie) && <>
            <div><label className="block text-xs text-[#86868b] mb-1">Ausgestellt am</label>
              <input type="date" value={ausgestellt} onChange={e => setAusgestellt(e.target.value)} className={inputCls} /></div>
            <div><label className="block text-xs text-[#86868b] mb-1">{kategorie === 'a1' ? 'Gültig bis (Ablaufdatum) *' : 'Gültig bis (leer = unbefristet)'}</label>
              <input type="date" value={gueltigBis} onChange={e => setGueltigBis(e.target.value)} className={inputCls} data-testid="dok-gueltig-bis" /></div></>}
            {istGutscheinKategorie(kategorie) && <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3" data-testid="dok-geschenk-felder">
              <div><label className="block text-xs text-[#86868b] mb-1">Gutscheincode (wird dem Mitarbeiter angezeigt)</label>
                <input value={gutscheinCode} onChange={e => setGutscheinCode(e.target.value)} className={inputCls} maxLength={120} data-testid="dok-gutschein-code" /></div>
              <div><label className="block text-xs text-[#86868b] mb-1">Sichtbar ab (leer = sofort)</label>
                <div className="flex gap-2"><input type="date" value={sichtbarAb} onChange={e => setSichtbarAb(e.target.value)} className={inputCls} data-testid="dok-sichtbar-ab" />
                  {kategorie === 'sachbezug'
                    ? <button type="button" onClick={() => { const d = new Date(); setSichtbarAb(new Date(d.getFullYear(), d.getMonth() + 1, 2).toISOString().slice(0, 10).slice(0, 8) + '01') }} className="shrink-0 rounded-lg bg-black/10 hover:bg-black/15 px-3 text-xs font-medium" data-testid="dok-monatserster">Nächster Monatserster</button>
                    : <button type="button" onClick={geburtstagUebernehmen} disabled={!empId} className="shrink-0 rounded-lg bg-black/10 hover:bg-black/15 disabled:opacity-50 px-3 text-xs font-medium" data-testid="dok-geburtstag-uebernehmen">Nächster Geburtstag</button>}</div></div>
              <div className="md:col-span-2"><label className="block text-xs text-[#86868b] mb-1">Grußkarte (Text für den Mitarbeiter)</label>
                <textarea value={gruss} onChange={e => setGruss(e.target.value)} rows={3} maxLength={600} className={inputCls} placeholder="Alles Gute zum Geburtstag! …" data-testid="dok-gruss" /></div>
            </div>}
            {!bearbeiteId && <div className="md:col-span-2"><label className="block text-xs text-[#86868b] mb-1">Dateien (PDF, JPG, PNG, je max. 10 MB, mehrere möglich)</label>
              <DateiDrop accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" testId="dok-drop" onFiles={neue => { setMeldung(null); setDateien(alt => [...alt, ...neue.filter(n => !alt.some(a => a.name === n.name && a.size === n.size))]) }}>
                <input key={dateiKey} type="file" multiple accept="application/pdf,image/jpeg,image/png" onChange={e => { const neue = Array.from(e.target.files || []); setDateien(alt => [...alt, ...neue.filter(n => !alt.some(a => a.name === n.name && a.size === n.size))]); e.target.value = '' }} data-testid="dok-dateien"
                  className="w-full text-sm text-[#424245] file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-black/10 file:text-sm file:font-medium" />
                {dateien.length > 0 && <ul className="mt-2 space-y-1" data-testid="dok-dateiliste">{dateien.map(f => <li key={`${f.name}-${f.size}`} className="flex items-center justify-between gap-2 rounded-lg bg-black/5 px-2.5 py-1 text-xs"><span className="truncate">{f.name} <span className="text-[#86868b]">({Math.max(1, Math.round(f.size / 1024))} KB)</span></span><button type="button" onClick={() => setDateien(alt => alt.filter(x => x !== f))} className="shrink-0 text-red-700" aria-label={`${f.name} entfernen`}>✕</button></li>)}</ul>}
              </DateiDrop></div>}
            {bearbeiteId && <p className="md:col-span-2 text-xs text-[#86868b]">Die hinterlegte Datei bleibt unverändert. Zum Austauschen den Eintrag löschen und neu anlegen.</p>}
          </div>
          <div><label className="block text-xs text-[#86868b] mb-1">Notiz</label>
            <input value={notiz} onChange={e => setNotiz(e.target.value)} className={inputCls} /></div>
          {!istGutscheinKategorie(kategorie) && !bearbeiteId && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={sichtbar} onChange={e => setSichtbar(e.target.checked)} className="mt-1" data-testid="dok-sichtbar" /><span>Im Zugang des Mitarbeiters sichtbar machen <span className="block text-xs text-[#86868b]">Der Mitarbeiter sieht die Datei unter „Meine Dokumente“ und kann sie herunterladen, z. B. das Badge Social für Luxemburg. Nur mit Datei möglich.</span></span></label>}
          {kategorie === 'g_untersuchung' && <p className="text-xs text-[#86868b]">Bitte nur die Bescheinigung (Eignung, nächster Termin) ablegen, keine medizinischen Befunde.</p>}
          <div className="flex items-center gap-3">
            <button onClick={speichern} disabled={laeuft} data-testid="dok-speichern" className="rounded-xl bg-[#e8590c] hover:bg-[#d9480f] text-white disabled:opacity-50 px-5 py-2.5 font-semibold transition">{laeuft ? '⏳ Speichere…' : bearbeiteId ? 'Änderung speichern' : 'Speichern'}</button>
            {bearbeiteId && <button type="button" onClick={() => { leeren(); setMeldung(null); }} className="rounded-xl bg-black/10 hover:bg-black/15 px-4 py-2.5 text-sm font-medium" data-testid="dok-abbrechen">Abbrechen</button>}
            {meldung && <span data-testid="dok-meldung" className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`}>{meldung.text}</span>}
          </div>
        </section>
      )}
    </div>
  );
}
