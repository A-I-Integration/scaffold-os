'use client';

import { useEffect, useState } from 'react';

// Resturlaub aus dem Vorjahr (Übertrag) eintragen und festlegen, ob der Urlaub monatlich in ganzen Tagen aufgebaut wird.
// Nur der Chef sieht und pflegt das (Konditionen). Das Urlaubskonto oben rechnet den Resturlaub sofort mit ein.

type Eintrag = { id: string; jahr: number; tage: number | string; notiz: string | null };
const inputCls = 'w-full rounded-lg border border-black/10 bg-white px-3 py-2 text-sm';
const zahlDe = (n: number) => String(n).replace('.', ',');

export default function UrlaubUebertragBlock({ employeeId, onGeaendert }: { employeeId: string; onGeaendert?: () => void }) {
  const [liste, setListe] = useState<Eintrag[]>([]);
  const [ganz, setGanz] = useState(false);
  const [fehlt, setFehlt] = useState(false);
  const [jahr, setJahr] = useState(String(new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0)));
  const [tage, setTage] = useState('');
  const [notiz, setNotiz] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [stand, setStand] = useState(0);
  const [aendern, setAendern] = useState<Eintrag | null>(null);

  useEffect(() => {
    let aktuell = true;
    fetch(`/api/mitarbeiter-urlaubsuebertrag?employee_id=${employeeId}`)
      .then(r => r.json())
      .then(j => { if (aktuell && j.success) { setListe(j.uebertrag || []); setGanz(!!j.ganzeTage); setFehlt(!!j.tabelleFehlt); } })
      .catch(() => { /* Anzeige bleibt leer */ });
    return () => { aktuell = false; };
  }, [employeeId, stand]);

  async function senden(body: Record<string, unknown>, okText: string): Promise<boolean> {
    setLaeuft(true); setMeldung(null);
    try {
      const res = await fetch('/api/mitarbeiter-urlaubsuebertrag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen' }); return false; }
      setMeldung({ ok: true, text: okText }); setStand(x => x + 1); onGeaendert?.(); return true;
    } catch { setMeldung({ ok: false, text: 'Speichern fehlgeschlagen' }); return false; }
    finally { setLaeuft(false); }
  }
  async function speichern() {
    const alt = aendern;
    const ok = await senden({ employee_id: employeeId, jahr, tage, notiz }, alt ? 'Resturlaub geändert.' : 'Resturlaub gespeichert.');
    if (!ok) return;
    // Wurde beim Ändern das Jahr korrigiert, fällt der Eintrag mit dem falschen Jahr weg.
    if (alt && String(alt.jahr) !== jahr.trim()) await loeschen(alt.id, false);
    setTage(''); setNotiz(''); setAendern(null);
  }
  function aendernStarten(u: Eintrag) {
    setAendern(u); setJahr(String(u.jahr)); setTage(zahlDe(Number(u.tage))); setNotiz(u.notiz || ''); setMeldung(null);
  }
  function aendernAbbrechen() {
    setAendern(null); setTage(''); setNotiz('');
    setJahr(String(new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0)));
  }
  async function loeschen(id: string, nachfragen = true) {
    if (nachfragen && !window.confirm('Diesen Resturlaub wirklich löschen?')) return;
    setLaeuft(true); setMeldung(null);
    const res = await fetch(`/api/mitarbeiter-urlaubsuebertrag?id=${id}`, { method: 'DELETE' });
    const j = await res.json().catch(() => ({}));
    setLaeuft(false);
    if (!res.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Löschen fehlgeschlagen' }); return; }
    setStand(x => x + 1); onGeaendert?.();
  }

  return (
    <div className="space-y-2" data-testid="urlaub-uebertrag-block">
      <h4 className="text-sm font-semibold pt-2">Resturlaub aus dem Vorjahr</h4>
      <p className="text-xs text-[#86868b]">Die Tage, die am 1. Januar des Jahres zusätzlich zur Verfügung stehen (z. B. Rest aus 2026 für 2027).</p>
      {fehlt && <p className="text-xs text-amber-700" data-testid="urlaub-uebertrag-sql-fehlt">Zum Speichern fehlt noch das SQL „phase-212“ (einmal im SQL-Editor ausführen).</p>}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
        <input value={jahr} onChange={e => setJahr(e.target.value)} inputMode="numeric" placeholder="Jahr" className={inputCls} aria-label="Gilt im Jahr" data-testid="urlaub-uebertrag-jahr" />
        <input value={tage} onChange={e => setTage(e.target.value)} inputMode="decimal" placeholder="Resttage (z. B. 7,5)" className={inputCls} data-testid="urlaub-uebertrag-tage" />
        <input value={notiz} onChange={e => setNotiz(e.target.value)} placeholder="Notiz (optional)" className={inputCls} />
        <button type="button" disabled={laeuft || !tage.trim()} onClick={speichern}
          className="rounded-lg bg-black/10 hover:bg-black/15 px-3 py-2 text-sm font-medium disabled:opacity-60" data-testid="urlaub-uebertrag-speichern">{aendern ? 'Änderung speichern' : 'Resturlaub speichern'}</button>
      </div>
      {aendern && (
        <p className="text-xs text-[#86868b]" data-testid="urlaub-uebertrag-aendern-hinweis">
          Du änderst den Eintrag für {aendern.jahr}. Jahr, Tage und Notiz kannst du oben korrigieren.{' '}
          <button type="button" onClick={aendernAbbrechen} className="underline" data-testid="urlaub-uebertrag-abbrechen">Abbrechen</button>
        </p>
      )}
      {liste.length > 0 && (
        <ul className="text-sm space-y-1" data-testid="urlaub-uebertrag-liste">
          {liste.map(u => (
            <li key={u.id} className="flex justify-between border-t border-black/5 pt-1">
              <span>{u.jahr}: {zahlDe(Number(u.tage))} Tage Resturlaub (aus {u.jahr - 1}){u.notiz ? ` – ${u.notiz}` : ''}</span>
              <span className="flex gap-3">
                <button type="button" onClick={() => aendernStarten(u)} className="text-xs text-[#e8590c] hover:underline" data-testid="urlaub-uebertrag-aendern">Ändern</button>
                <button type="button" onClick={() => loeschen(u.id)} className="text-xs text-red-600 hover:underline">Löschen</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <label className="flex items-start gap-2 text-sm pt-1">
        <input type="checkbox" checked={ganz} disabled={laeuft} onChange={e => senden({ typ: 'rundung', ganz: e.target.checked }, e.target.checked ? 'Urlaub baut sich jetzt in ganzen Tagen auf.' : 'Urlaub baut sich jetzt in halben Tagen auf.')} data-testid="urlaub-rundung-ganz" />
        <span>Urlaub in ganzen Tagen aufbauen (für alle Mitarbeiter). Beispiel bei 30 Tagen: Ende Januar 2, Ende Februar 5, Ende März 7 Tage.</span>
      </label>
      {meldung && <p className={`text-xs ${meldung.ok ? 'text-green-700' : 'text-red-600'}`} data-testid="urlaub-uebertrag-meldung">{meldung.text}</p>}
    </div>
  );
}
