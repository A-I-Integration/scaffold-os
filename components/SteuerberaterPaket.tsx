'use client';

import { useCallback, useEffect, useState } from 'react';

// Monatspaket an den externen Steuerberater (nur Chef; für alle anderen unsichtbar). Server baut das Paket und sendet den Link.
interface PaketZeile { id: string; monat: string; empfaenger: string; gueltig_bis: string; widerrufen_am: string | null; mail_gesendet_am: string | null; erstellt_am: string; abgerufen_am: string | null; abrufe: number }
const monatText = (m: string) => { const [y, mm] = m.split('-'); return `${mm}/${y}`; };
const zeit = (t: string) => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const inp = 'bg-white border border-black/10 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#e8590c]';

export default function SteuerberaterPaket({ monat }: { monat: string }) {
  const [erlaubt, setErlaubt] = useState(false);
  const [offen, setOffen] = useState(false);
  const [pakete, setPakete] = useState<PaketZeile[]>([]);
  const [mail, setMail] = useState('');
  const [m, setM] = useState(monat);
  const [frage, setFrage] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ art: 'fehler' | 'ok'; text: string } | null>(null);
  const [ergebnis, setErgebnis] = useState<{ link: string; mail: boolean; mailHinweis: string | null; dateien: { name: string; zeilen: number }[]; leer: string[] } | null>(null);

  const laden = useCallback(async () => {
    try {
      const r = await fetch('/api/steuerberater-paket', { cache: 'no-store' });
      if (!r.ok) { setErlaubt(false); return; }
      const j = await r.json();
      if (!j.success) { setErlaubt(false); return; }
      setErlaubt(true); setPakete(j.pakete || []);
      setMail((alt) => alt || j.pakete?.[0]?.empfaenger || '');
    } catch { setErlaubt(false); }
  }, []);
  useEffect(() => { laden(); }, [laden]);
  useEffect(() => { setM(monat); }, [monat]);

  async function senden() {
    setLaeuft(true); setMeldung(null); setErgebnis(null);
    try {
      const r = await fetch('/api/steuerberater-paket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ monat: m, empfaenger: mail.trim() }) });
      const j = await r.json();
      if (!j.success) throw new Error(j.error || 'Das hat nicht geklappt.');
      setErgebnis(j); setFrage(false);
      setMeldung({ art: 'ok', text: j.mail ? `Link per E-Mail an ${mail.trim()} gesendet.` : (j.mailHinweis || 'Paket erstellt, aber nicht gesendet.') });
      await laden();
    } catch (e: any) { setMeldung({ art: 'fehler', text: e.message }); setFrage(false); }
    finally { setLaeuft(false); }
  }

  async function widerrufen(id: string) {
    const r = await fetch(`/api/steuerberater-paket?id=${id}`, { method: 'DELETE' });
    const j = await r.json().catch(() => ({}));
    if (!j.success) setMeldung({ art: 'fehler', text: j.error || 'Widerrufen fehlgeschlagen.' }); else await laden();
  }

  if (!erlaubt) return null;
  const mailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail.trim());
  return (
    <div className="mb-4 rounded-xl border border-black/10 bg-white p-4" data-testid="steuerberater-paket">
      <button type="button" onClick={() => setOffen((v) => !v)} className="text-sm font-semibold text-[#1d1d1f]" data-testid="sb-oeffnen">{offen ? '▾' : '▸'} An Steuerberater senden</button>
      {offen && (
        <div className="mt-3 space-y-3 text-sm">
          <p className="text-[#424245]">Schickt dem Steuerberater einen Link (7 Tage gültig, widerrufbar) mit den Daten des Monats: Ausgangsrechnungen, Stunden, Spesen, Zulagen, Krank/Urlaub/Gleitzeit. Dateien ohne Daten werden weggelassen.</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-[#86868b]">Monat<input type="month" value={m} onChange={(e) => { setM(e.target.value); setFrage(false); }} className={inp + ' block'} data-testid="sb-monat" /></label>
            <label className="min-w-[240px] flex-1 text-xs text-[#86868b]">E-Mail des Steuerberaters<input type="email" value={mail} onChange={(e) => { setMail(e.target.value); setFrage(false); }} placeholder="name@kanzlei.de" className={inp + ' block w-full'} data-testid="sb-mail" /></label>
            <button type="button" disabled={!mailOk || !m || laeuft} onClick={() => setFrage(true)} className="rounded-xl bg-[#e8590c] px-4 py-2 text-white disabled:opacity-50" data-testid="sb-weiter">Senden …</button>
          </div>
          {frage && (
            <div className="rounded-lg border border-[#e8590c]/40 bg-orange-50 p-3 space-y-2" data-testid="sb-frage">
              <p>Lohn-, Spesen- und Rechnungsdaten für <b>{monatText(m)}</b> jetzt an <b>{mail.trim()}</b> senden? Die Mail lässt sich nicht zurückholen, der Link aber widerrufen.</p>
              <div className="flex gap-2"><button type="button" disabled={laeuft} onClick={senden} className="rounded-xl bg-[#e8590c] px-4 py-2 text-white disabled:opacity-50" data-testid="sb-ja">{laeuft ? 'Sendet …' : 'Ja, senden'}</button><button type="button" onClick={() => setFrage(false)} className="rounded-xl border border-black/15 bg-white px-4 py-2">Abbrechen</button></div>
            </div>
          )}
          {meldung && <p className={meldung.art === 'fehler' ? 'text-red-700' : 'text-green-700'} data-testid="sb-meldung">{meldung.art === 'fehler' ? '❌ ' : '✅ '}{meldung.text}</p>}
          {ergebnis && (
            <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-1" data-testid="sb-ergebnis">
              <div className="font-semibold">Enthalten</div>
              {ergebnis.dateien.map((d) => <div key={d.name}>{d.name} <span className="text-[#86868b]">({d.zeilen} Zeilen)</span></div>)}
              {ergebnis.leer.length > 0 && <div className="text-[#86868b]">Keine Daten, nicht enthalten: {ergebnis.leer.join(', ')}</div>}
              {!ergebnis.mail && <div className="pt-1 break-all">Link: <a href={ergebnis.link} className="text-blue-600 underline">{ergebnis.link}</a></div>}
            </div>
          )}
          {pakete.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-semibold text-[#424245]">Bisher gesendet</div>
              <ul className="space-y-1" data-testid="sb-protokoll">
                {pakete.map((p) => {
                  const abgelaufen = Date.parse(p.gueltig_bis) < Date.now();
                  const status = p.widerrufen_am ? 'widerrufen' : abgelaufen ? 'abgelaufen' : 'gültig';
                  return (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span>{monatText(p.monat)}</span><span>an {p.empfaenger}</span><span className="text-[#86868b]">{zeit(p.erstellt_am)}{p.mail_gesendet_am ? '' : ' (Mail nicht gesendet)'}</span>
                      <span>{p.abrufe > 0 ? `abgerufen (${p.abrufe}×, zuletzt ${zeit(p.abgerufen_am!)})` : 'noch nicht abgerufen'}</span><span className="text-[#86868b]">{status}</span>
                      {status === 'gültig' && <button type="button" onClick={() => widerrufen(p.id)} className="ml-auto rounded-md border border-black/10 px-2 py-1 text-red-600">Widerrufen</button>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
