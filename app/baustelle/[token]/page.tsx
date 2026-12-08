'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

// ============================================================
// SCAFFOLD OS – Baustellenunterlagen (QR-Code am Gerüst, ohne Login)
// Für Auftraggeber, Auftragnehmer und Prüfer: aktuelle Unterlagen der
// Baustelle ansehen oder herunterladen. Große Schrift, handytauglich.
// ============================================================

interface Dok { id: string; name: string; bezeichnung: string | null; kategorie: string; datum: string | null; typ: string | null }
interface Meldung { id: string; ton: 'gruen' | 'orange' | 'rot' | 'blau'; text: string; seit: string | null }
interface AbschnittOeff { id: string; bezeichnung: string; label: string; ton: Meldung['ton'] | 'grau'; hinweis: string; freigegeben_von: string | null; freigegeben_at: string | null }
const TON: Record<Meldung['ton'], { bg: string; rand: string; icon: string }> = {
  gruen: { bg: '#e7f6ec', rand: '#1a7f3c', icon: '✔' }, orange: { bg: '#fff3e0', rand: '#c25e00', icon: '⚠' },
  rot: { bg: '#fdeaea', rand: '#b00020', icon: '⛔' }, blau: { bg: '#e8f1fb', rand: '#1b5fa8', icon: 'ℹ' },
}
const datum = (d?: string | null) => (d ? new Date(d).toLocaleDateString('de-DE') : '');

export default function BaustellePage() {
  const { token } = useParams<{ token: string }>();
  const [daten, setDaten] = useState<{ projekt: { name: string; adresse: string | null }; firma: { name: string | null; telefon: string | null; email: string | null } | null; dokumente: Dok[]; meldungen?: Meldung[]; abschnitte?: AbschnittOeff[] } | null>(null);
  const [fehler, setFehler] = useState('');
  const [laedt, setLaedt] = useState(true);
  // Freimeldung: der Auftraggeber meldet, ab wann das Gerüst frei ist. Der Betrieb bestätigt die Meldung.
  const [frei, setFrei] = useState<{ offen: boolean; name: string; bereich: string; frei_ab: string; bemerkung: string }>({ offen: false, name: '', bereich: '', frei_ab: '', bemerkung: '' });
  const [freiStand, setFreiStand] = useState<{ art: 'laeuft' | 'ok' | 'fehler'; text?: string } | null>(null);
  async function freimelden(e: React.FormEvent) {
    e.preventDefault();
    setFreiStand({ art: 'laeuft' });
    try {
      const r = await fetch('/api/public/baustelle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, name: frei.name, bereich: frei.bereich, frei_ab: frei.frei_ab, bemerkung: frei.bemerkung }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Die Freimeldung konnte nicht gesendet werden.');
      setFreiStand({ art: 'ok' }); setFrei({ offen: false, name: '', bereich: '', frei_ab: '', bemerkung: '' });
    } catch (err) { setFreiStand({ art: 'fehler', text: err instanceof Error ? err.message : 'Die Freimeldung konnte nicht gesendet werden.' }); }
  }

  useEffect(() => {
    fetch(`/api/public/baustelle?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((j) => { if (!j.success) setFehler(j.error || 'Unterlagen nicht gefunden.'); else setDaten(j); })
      .catch(() => setFehler('Die Unterlagen konnten nicht geladen werden.'))
      .finally(() => setLaedt(false));
  }, [token]);

  if (laedt) return <div className="min-h-screen flex items-center justify-center bg-white"><p className="text-lg text-black">Lade Unterlagen…</p></div>;
  if (!daten) return <div className="min-h-screen flex items-center justify-center bg-white px-4"><p className="text-lg text-black text-center">{fehler}</p></div>;

  const gruppen = daten.dokumente.reduce<Record<string, Dok[]>>((a, d) => { (a[d.kategorie] ||= []).push(d); return a; }, {});

  return (
    <div className="min-h-screen bg-white text-black">
      <header className="px-4 py-5 border-b border-black/20" style={{ background: '#171b20', color: '#fff' }}>
        <p className="text-sm opacity-90">Baustellenunterlagen</p>
        <h1 className="text-2xl font-bold">{daten.projekt.name}</h1>
        {daten.projekt.adresse && <p className="text-base mt-1">{daten.projekt.adresse}</p>}
      </header>
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-6">
        {(daten.meldungen ?? []).map((m) => (
          <div key={m.id} role="alert" data-testid="baustelle-meldung" className="rounded border-2 px-4 py-3 text-lg font-bold" style={{ background: TON[m.ton].bg, borderColor: TON[m.ton].rand, color: '#111' }}>
            <span aria-hidden="true">{TON[m.ton].icon} </span>{m.text}
            {m.seit && <span className="block text-sm font-normal text-black/70 mt-1">Gemeldet am {datum(m.seit)}</span>}
          </div>
        ))}
        {(daten.abschnitte ?? []).length > 0 && (
          <section data-testid="baustelle-abschnitte">
            <h2 className="text-lg font-bold mb-2">Gerüststatus</h2>
            <ul className="space-y-2">
              {(daten.abschnitte ?? []).map((a) => {
                const t = a.ton === 'grau' ? { bg: '#f3f3f4', rand: '#6e6e73' } : TON[a.ton];
                return (
                  <li key={a.id} className="rounded border-2 px-4 py-3" style={{ background: t.bg, borderColor: t.rand }}>
                    <span className="block text-lg font-bold">{a.bezeichnung}: {a.label}</span>
                    <span className="block text-base">{a.hinweis}</span>
                    {a.freigegeben_von && a.freigegeben_at && <span className="block text-sm text-black/70 mt-1">Freigegeben durch {a.freigegeben_von} am {new Date(a.freigegeben_at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} Uhr</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {daten.dokumente.length === 0 && <p className="text-lg">Für diese Baustelle sind noch keine Unterlagen freigegeben.</p>}
        {Object.entries(gruppen).map(([kat, liste]) => (
          <section key={kat}>
            <h2 className="text-lg font-bold mb-2">{kat}</h2>
            <ul className="space-y-2">
              {liste.map((d) => (
                <li key={d.id}>
                  <a href={`/api/public/baustelle/datei?token=${encodeURIComponent(token)}&id=${d.id}`} target="_blank" rel="noreferrer"
                    className="block rounded border border-black/30 px-4 py-3 hover:bg-[#f3f5f7]">
                    <span className="block text-lg font-semibold">{d.bezeichnung || d.name}</span>
                    <span className="block text-sm text-black/70">{d.bezeichnung ? d.name + ' · ' : ''}Stand {datum(d.datum)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section className="border-t border-black/20 pt-4" data-testid="baustelle-freimeldung">
          <h2 className="text-lg font-bold mb-2">Gerüst freimelden</h2>
          {freiStand?.art === 'ok' && <p role="status" className="rounded border-2 px-4 py-3 text-lg font-bold" style={{ background: TON.gruen.bg, borderColor: TON.gruen.rand }} data-testid="freimeldung-ok">Ihre Freimeldung ist eingegangen. Der Gerüstersteller meldet sich wegen des Abbaus.</p>}
          {!frei.offen ? (
            <button type="button" onClick={() => { setFrei({ ...frei, offen: true }); setFreiStand(null); }} className="w-full rounded border-2 border-black px-4 py-3 text-lg font-bold hover:bg-[#f3f5f7]" data-testid="freimeldung-oeffnen">Gerüst wird nicht mehr gebraucht</button>
          ) : (
            <form onSubmit={freimelden} className="space-y-3">
              <p className="text-base">Sie melden dem Gerüstersteller, ab wann das Gerüst abgebaut werden kann. Der Abbautermin wird danach mit Ihnen abgestimmt.</p>
              <label className="block text-base font-semibold">Ihr Name<input required minLength={2} maxLength={80} value={frei.name} onChange={(e) => setFrei({ ...frei, name: e.target.value })} className="mt-1 block w-full rounded border border-black/40 px-3 py-3 text-lg font-normal" data-testid="freimeldung-name" /></label>
              <label className="block text-base font-semibold">Frei ab<input required type="date" value={frei.frei_ab} onChange={(e) => setFrei({ ...frei, frei_ab: e.target.value })} className="mt-1 block w-full rounded border border-black/40 px-3 py-3 text-lg font-normal" data-testid="freimeldung-datum" /></label>
              <label className="block text-base font-semibold">Bereich (leer lassen für das gesamte Gerüst)<input maxLength={80} value={frei.bereich} onChange={(e) => setFrei({ ...frei, bereich: e.target.value })} placeholder="z. B. Nordseite" className="mt-1 block w-full rounded border border-black/40 px-3 py-3 text-lg font-normal" data-testid="freimeldung-bereich" /></label>
              <label className="block text-base font-semibold">Bemerkung<textarea maxLength={500} rows={2} value={frei.bemerkung} onChange={(e) => setFrei({ ...frei, bemerkung: e.target.value })} className="mt-1 block w-full rounded border border-black/40 px-3 py-3 text-lg font-normal" data-testid="freimeldung-bemerkung" /></label>
              {freiStand?.art === 'fehler' && <p role="alert" className="rounded border-2 px-4 py-3 text-base font-bold" style={{ background: TON.rot.bg, borderColor: TON.rot.rand }} data-testid="freimeldung-fehler">{freiStand.text}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={freiStand?.art === 'laeuft'} className="flex-1 rounded px-4 py-3 text-lg font-bold text-white disabled:opacity-60" style={{ background: '#171b20' }} data-testid="freimeldung-senden">{freiStand?.art === 'laeuft' ? 'Wird gesendet …' : 'Freimeldung senden'}</button>
                <button type="button" onClick={() => setFrei({ ...frei, offen: false })} className="rounded border border-black/40 px-4 py-3 text-lg">Abbrechen</button>
              </div>
            </form>
          )}
        </section>
        {daten.firma && (daten.firma.name || daten.firma.telefon) && (
          <footer className="border-t border-black/20 pt-4 text-base">
            <p className="font-semibold">Gerüstersteller / Ansprechpartner</p>
            {daten.firma.name && <p>{daten.firma.name}</p>}
            {daten.firma.telefon && <p><a href={`tel:${daten.firma.telefon}`} className="underline">{daten.firma.telefon}</a></p>}
            {daten.firma.email && <p><a href={`mailto:${daten.firma.email}`} className="underline">{daten.firma.email}</a></p>}
          </footer>
        )}
      </main>
    </div>
  );
}
