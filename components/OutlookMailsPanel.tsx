'use client';

import { useEffect, useState } from 'react';
import { Mail, Search } from 'lucide-react';
import type { AuftragsKontext } from '@/lib/outlook-mails';
import { ablageErgebnisText, weitereProjekte, type AblageErgebnis, type AblageOption, type AblageProjekt } from '@/lib/mail-mehrfach';

// ============================================================
// SCAFFOLD OS – Outlook-Mails am Auftrag: passende Mails aus dem verbundenen Firmenpostfach vorschlagen,
// mit einem Klick ablegen. Nichts wird automatisch abgelegt.
// ============================================================

interface Treffer { id: string; betreff: string; vonName: string; vonAdresse: string; datum: string | null; hatAnhang: boolean; vorschau: string; abgelegt: boolean; punkte: number }
type Status = { verbunden: boolean; lesen: boolean; adresse: string | null } | null;

const datumKurz = (iso: string | null) => (iso ? new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

export default function OutlookMailsPanel({ projectId, customerId, kontext, onAbgelegt }: {
  projectId: string; customerId?: string | null; kontext: AuftragsKontext; onAbgelegt: () => void;
}) {
  const [status, setStatus] = useState<Status>(null);
  const [mails, setMails] = useState<Treffer[] | null>(null);
  const [q, setQ] = useState('');
  const [laedt, setLaedt] = useState(false);
  const [arbeitet, setArbeitet] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  // Mehrfachablage: Mail zusätzlich an weiteren Aufträgen ablegen
  const [hier, setHier] = useState<string[]>([]);
  const [weiterFuer, setWeiterFuer] = useState<string | null>(null);
  const [optionen, setOptionen] = useState<AblageOption[] | null>(null);
  const [gewaehlt, setGewaehlt] = useState<string[]>([]);

  async function suchen(freitext = '') {
    setLaedt(true); setMeldung(null);
    try {
      const p = new URLSearchParams({ kundeEmail: kontext.kundeEmail || '', kundeName: kontext.kundeName || '', projekt: kontext.projektName || '', adresse: kontext.adresse || '' });
      if (freitext) p.set('q', freitext);
      const res = await fetch(`/api/outlook/mails?${p}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) throw new Error(j.error || 'Die Suche in Outlook ist fehlgeschlagen.');
      setMails(j.mails || []);
      if (j.hinweis) setMeldung({ ok: false, text: j.hinweis });
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Die Suche in Outlook ist fehlgeschlagen.' }); setMails(null); }
    finally { setLaedt(false); }
  }

  useEffect(() => {
    fetch('/api/outlook/mails?status=1').then((r) => r.json()).then((j) => {
      if (j?.success) { setStatus({ verbunden: !!j.verbunden, lesen: !!j.lesen, adresse: j.adresse }); if (j.verbunden && j.lesen) void suchen(); }
    }).catch(() => setStatus({ verbunden: false, lesen: false, adresse: null }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ablegen(t: Treffer) {
    setArbeitet(t.id); setMeldung(null);
    try {
      const res = await fetch('/api/outlook/mails', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t.id, project_id: projectId, customer_id: customerId || null }) });
      const j = await res.json().catch(() => ({}));
      if (res.status === 409 && j.code === 'SCHON_ABGELEGT') { setHier((h) => [...h, t.id]); setMeldung({ ok: true, text: 'Diese Mail ist bei diesem Auftrag schon abgelegt.' }); return; }
      if (!res.ok || !j.success) throw new Error(j.error || 'Ablegen fehlgeschlagen.');
      setHier((h) => [...h, t.id]);
      setMails((l) => (l ? l.map((x) => (x.id === t.id ? { ...x, abgelegt: true } : x)) : l));
      setMeldung({ ok: true, text: `Mail abgelegt (${j.richtung === 'gesendet' ? 'gesendet' : 'erhalten'}).${j.gekennzeichnet ? ' In Outlook ist sie mit „In SCAFFOLD OS abgelegt“ gekennzeichnet.' : ''}` });
      onAbgelegt();
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Ablegen fehlgeschlagen.' }); }
    finally { setArbeitet(null); }
  }

  async function weitereOeffnen(t: Treffer) {
    if (weiterFuer === t.id) { setWeiterFuer(null); return; }
    setWeiterFuer(t.id); setGewaehlt([]);
    if (optionen) return;
    try {
      const res = await fetch('/api/projects');
      const j = await res.json();
      if (!j.success) throw new Error();
      setOptionen(weitereProjekte((j.projects || []) as AblageProjekt[], projectId, customerId));
    } catch { setOptionen([]); setMeldung({ ok: false, text: 'Die Aufträge konnten nicht geladen werden.' }); }
  }

  async function weitereAblegen(t: Treffer) {
    if (!optionen || gewaehlt.length === 0) return;
    setArbeitet(t.id); setMeldung(null);
    const erg: AblageErgebnis[] = [];
    for (const pid of gewaehlt) {
      const o = optionen.find((x) => x.id === pid);
      try {
        const res = await fetch('/api/outlook/mails', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t.id, project_id: pid, customer_id: o?.customerId || null }) });
        const j = await res.json().catch(() => ({}));
        erg.push(res.ok && j.success ? 'abgelegt' : res.status === 409 && j.code === 'SCHON_ABGELEGT' ? 'schon' : 'fehler');
      } catch { erg.push('fehler'); }
    }
    setArbeitet(null); setGewaehlt([]);
    setMails((l) => (l ? l.map((x) => (x.id === t.id ? { ...x, abgelegt: true } : x)) : l));
    setMeldung({ ok: !erg.includes('fehler'), text: ablageErgebnisText(erg) });
    if (erg.includes('abgelegt')) onAbgelegt();
  }

  if (!status) return null;
  if (!status.verbunden) return <p className="text-xs text-[#86868b]" data-testid="outlook-nicht-verbunden">Outlook ist noch nicht verbunden. Unter „E-Mail“ lässt sich das Firmenpostfach mit Microsoft verbinden, dann schlägt SCAFFOLD OS hier passende Mails vor.</p>;
  if (!status.lesen) return <p className="text-xs text-[#86868b]" data-testid="outlook-kein-lesen">Das Postfach {status.adresse} ist nur zum Senden verbunden. Unter „E-Mail“ bitte „Outlook-Mails in Aufträgen anzeigen“ erlauben, dann erscheinen hier passende Mails.</p>;

  return (
    <div className="rounded-xl border border-sky-500/30 bg-sky-50/40 p-3 space-y-2" data-testid="outlook-panel">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#1d1d1f]"><Mail className="h-4 w-4" /> Aus Outlook ({status.adresse})</div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void suchen(q.trim()); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Suchen (Name, Betreff, Adresse) – leer lassen für Vorschläge" className="flex-1 rounded-lg border border-black/10 px-3 py-2 text-xs" data-testid="outlook-suche" />
        <button type="submit" disabled={laedt} className="rounded-lg border border-black/10 px-3 py-2 text-xs font-semibold flex items-center gap-1 disabled:opacity-60"><Search className="h-3 w-3" />{laedt ? 'Sucht …' : 'Suchen'}</button>
      </form>
      {mails && mails.length === 0 && !laedt && <p className="text-xs text-[#86868b]">Keine passenden Mails gefunden. Probiere die Suche mit einem anderen Begriff.</p>}
      <ul className="max-h-56 overflow-y-auto space-y-1" data-testid="outlook-treffer">
        {(mails || []).map((t) => (
          <li key={t.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-white border border-black/5 px-2 py-1.5">
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-[#1d1d1f] truncate">{t.betreff}{t.hatAnhang ? ' 📎' : ''}</p>
              <p className="text-[#86868b] truncate">{t.vonName || t.vonAdresse} · {datumKurz(t.datum)}</p>
              {t.vorschau && <p className="text-[#86868b] truncate">{t.vorschau}</p>}
            </div>
            <div className="shrink-0 flex flex-col items-end gap-1">
              <button type="button" disabled={hier.includes(t.id) || arbeitet === t.id} onClick={() => void ablegen(t)} data-testid="outlook-ablegen"
                className="rounded-lg bg-[#e8590c] px-2 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50">{hier.includes(t.id) ? 'Abgelegt' : arbeitet === t.id ? '…' : t.abgelegt ? 'Auch hier ablegen' : 'Ablegen'}</button>
              <button type="button" onClick={() => void weitereOeffnen(t)} data-testid="outlook-weitere" className="text-[11px] underline text-[#424245]">Weitere Aufträge …</button>
            </div>
            {weiterFuer === t.id && (
              <div className="basis-full mt-1 rounded-lg border border-black/10 bg-[#f5f5f7] p-2 space-y-1" data-testid="outlook-weitere-liste">
                <p className="text-[11px] text-[#424245]">Diese Mail zusätzlich bei weiteren Aufträgen ablegen:</p>
                {!optionen && <p className="text-[11px] text-[#86868b]">Lädt …</p>}
                <ul className="max-h-32 overflow-y-auto space-y-0.5">
                  {(optionen || []).map((o) => (
                    <li key={o.id}><label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={gewaehlt.includes(o.id)} onChange={(e) => setGewaehlt((g) => (e.target.checked ? [...g, o.id] : g.filter((x) => x !== o.id)))} data-testid="outlook-weitere-option" />{o.text}{o.gleicherKunde ? ' (gleicher Kunde)' : ''}</label></li>
                  ))}
                </ul>
                <button type="button" disabled={gewaehlt.length === 0 || arbeitet === t.id} onClick={() => void weitereAblegen(t)} data-testid="outlook-weitere-ablegen" className="rounded-lg bg-[#1d1d1f] px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50">Bei {gewaehlt.length} Auftrag/Aufträgen ablegen</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {meldung && <p className={`text-xs ${meldung.ok ? 'text-emerald-600' : 'text-red-600'}`} data-testid="outlook-meldung">{meldung.text}</p>}
    </div>
  );
}
