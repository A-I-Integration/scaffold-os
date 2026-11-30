'use client';

import { useMemo, useRef, useState } from 'react';
import { verkleinereBild } from '@/lib/bild-verkleinern';
import KameraAufnahme from '@/components/lager/KameraAufnahme';
import { baueTypZeilen, gruppiereTypen } from '@/lib/ki-zaehlen';
import { baueWareneingang, type ArtikelKurz } from '@/lib/ki-lager';

interface Ort { id: string; schluessel: string; name: string }
// typ: von der KI erkannte Art (ohne Länge); ids: passende Artikel. inventory_id bleibt leer, bis der Mitarbeiter die Länge wählt.
interface Zeile { typ: string | null; ids: string[]; inventory_id: string; menge_text: string; sicherheit: 'hoch' | 'mittel' | 'niedrig'; einbuchen: boolean }
const inputCls = 'w-full px-2 py-1.5 border rounded-lg text-sm';

// Foto machen → KI erkennt Artikel und Stückzahl aus dem Artikelstamm → Mitarbeiter prüft und bestätigt → Buchung ins Lager.
// Die KI bucht nie selbst. Gebucht wird als Wareneingang (WE) mit dem Vermerk „Rücklauf per Foto“.
export default function RuecklaufFotoPanel({ artikel, orte, onGebucht }: { artikel: ArtikelKurz[]; orte: Ort[]; onGebucht?: () => void }) {
  const [liest, setLiest] = useState(false);
  const [bild, setBild] = useState<string | null>(null);
  const [zeilen, setZeilen] = useState<Zeile[] | null>(null);
  const [hinweis, setHinweis] = useState<string | null>(null);
  const [lagerort, setLagerort] = useState('');
  const [bucht, setBucht] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const datei = useRef<HTMLInputElement>(null);
  const gruppen = useMemo(() => gruppiereTypen(artikel), [artikel]);

  const waehle = async (f: File | undefined) => {
    if (!f) return;
    setMeldung(null); setZeilen(null); setHinweis(null); setLiest(true);
    try {
      if (artikel.length === 0) throw new Error('Der Artikelstamm ist noch nicht geladen oder leer.');
      const b = await verkleinereBild(f);
      setBild(b);
      const r = await fetch('/api/ki-lager-zaehlen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bild: b, modus: 'katalog', artikel: gruppen.map((g) => ({ name: g.typ })) }) });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.error || 'Auswertung fehlgeschlagen.');
      const z = baueTypZeilen({ zaehlung: j.zaehlung, hinweis: j.hinweis }, gruppen);
      setHinweis(j.hinweis || null);
      // Nichts ist vorausgewählt: Die KI rät bei Stapeln und kann Längen nicht lesen. Der Mitarbeiter wählt die Länge und hakt an. Gibt es nur eine Länge, ist sie eingetragen.
      setZeilen(z.map((x) => ({ typ: x.typ, ids: x.ids, inventory_id: x.ids.length === 1 ? x.ids[0] : '', menge_text: String(x.menge), sicherheit: x.sicherheit, einbuchen: false })));
      if (z.length === 0) setMeldung({ ok: false, text: 'Auf dem Foto konnte ich kein Material aus dem Artikelstamm erkennen. Bitte ein näheres, schärferes Foto versuchen.' });
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }); }
    finally { setLiest(false); if (datei.current) datei.current.value = ''; }
  };

  const aendere = (i: number, t: Partial<Zeile>) => setZeilen((z) => (z ? z.map((x, k) => (k === i ? { ...x, ...t } : x)) : z));
  const entferne = (i: number) => setZeilen((z) => (z ? z.filter((_, k) => k !== i) : z));
  const ergaenze = (id: string) => { if (id) setZeilen((z) => [...(z ?? []), { typ: null, ids: [id], inventory_id: id, menge_text: '1', sicherheit: 'niedrig', einbuchen: true }]); };
  const gleicheArtNochmal = (i: number) => setZeilen((z) => { if (!z) return z; const q = z[i]; return [...z.slice(0, i + 1), { ...q, inventory_id: q.ids.length === 1 ? q.ids[0] : '', menge_text: '', einbuchen: false }, ...z.slice(i + 1)]; });
  const nameVon = (id: string) => { const a = artikel.find((x) => x.id === id); return a ? (a.sku ? `${a.name} (${a.sku})` : a.name) : 'Artikel'; };

  const pruefung = zeilen ? baueWareneingang(zeilen.map((z) => ({ inventory_id: z.inventory_id, menge: z.menge_text.trim() === '' ? null : Number(z.menge_text), einbuchen: z.einbuchen && !!z.inventory_id })), lagerort || null) : null;
  const summe = zeilen ? zeilen.filter((z) => z.einbuchen).reduce((s, z) => s + (Number(z.menge_text) || 0), 0) : 0;

  const verwerfen = () => { setBild(null); setZeilen(null); setHinweis(null); setMeldung(null); setLagerort(''); };

  const buchen = async () => {
    if (!pruefung || !pruefung.ok || bucht) return;
    setBucht(true); setMeldung(null);
    try {
      const r = await fetch('/api/lager/buchen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bewegungsart: 'WE', positionen: pruefung.positionen, bemerkung: 'Rücklauf per Foto-Erkennung (KI-Vorschlag, vom Mitarbeiter bestätigt)' }) });
      const j = await r.json();
      if (!j.success) throw new Error(j.error || 'Buchung fehlgeschlagen.');
      setMeldung({ ok: true, text: `Zurück ins Lager gebucht: ${pruefung.positionen.length} Artikel, ${summe} Stück.` });
      setZeilen(null); setBild(null); setHinweis(null); setLagerort('');
      onGebucht?.();
    } catch (e) { setMeldung({ ok: false, text: (e as Error).message }); }
    finally { setBucht(false); }
  };

  return (
    <div className="bg-white border rounded-2xl p-4 space-y-3" data-testid="rueck-foto">
      <h3 className="text-base font-semibold text-gray-900">Material per Foto zurück ins Lager</h3>
      <p className="text-sm text-gray-600">Foto vom Material aufnehmen oder hochladen. Die KI erkennt die Art, zum Beispiel „Belag“, und schätzt die Stückzahl. Die Länge wählst du selbst, weil die KI sie auf dem Foto nicht zuverlässig sieht. Du prüfst, zählst bei Stapeln nach und bestätigst. Erst dann wird gebucht. Die KI bucht nie selbst.</p>
      <label className={`flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-8 text-center cursor-pointer ${liest || bucht ? 'border-gray-200 bg-gray-50 text-gray-400' : 'border-[#0071e3] bg-blue-50 text-[#0071e3] hover:bg-blue-100'}`}>
        <span className="text-2xl">📷</span>
        <span className="text-sm font-semibold">{liest ? 'KI schaut sich das Foto an …' : 'Foto vom Material aufnehmen oder auswählen'}</span>
        <span className="text-xs text-gray-500">Hier tippen. JPEG, PNG oder WebP.</span>
        <input ref={datei} type="file" accept="image/*" capture="environment" onChange={(e) => waehle(e.target.files?.[0])} disabled={liest || bucht} className="hidden" data-testid="rueck-datei" />
      </label>
      <div><KameraAufnahme disabled={liest || bucht} onFoto={(f) => waehle(f)} /></div>
      <p className="text-[11px] text-gray-500">Das Foto geht zur Auswertung an die KI und wird nicht gespeichert. Bitte keine Personen fotografieren.</p>

      {meldung && <p className={`rounded-lg border p-3 text-sm ${meldung.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`} data-testid="rueck-meldung">{meldung.ok ? '✅ ' : '❌ '}{meldung.text}</p>}

      {zeilen && zeilen.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-gray-900">Die KI erkennt folgende Arten. Bitte Länge wählen, Stückzahl prüfen und anhaken.</p>
            {hinweis && <p className="text-xs text-amber-800">Hinweis der KI: {hinweis}</p>}
            <div className="space-y-2">
              {zeilen.map((z, i) => (
                <div key={`${z.typ}-${i}`} className={`rounded-xl border p-3 flex flex-wrap items-center gap-3 ${z.einbuchen && z.inventory_id ? 'border-green-300 bg-green-50/40' : 'border-gray-200'}`}>
                  <input type="checkbox" checked={z.einbuchen && !!z.inventory_id} disabled={!z.inventory_id} onChange={(e) => aendere(i, { einbuchen: e.target.checked })} aria-label="zurückbuchen" />
                  <div className="flex-1 min-w-[200px] space-y-1">
                    {z.typ ? (<>
                      <div className="text-sm font-medium text-gray-900">{z.typ}</div>
                      {z.ids.length > 1 ? (
                        <select className="w-full px-2 py-1 border rounded-lg text-sm" value={z.inventory_id} onChange={(e) => aendere(i, { inventory_id: e.target.value, einbuchen: !!e.target.value })} aria-label={`Länge für ${z.typ}`}>
                          <option value="">Länge / Artikel wählen …</option>
                          {z.ids.map((id) => <option key={id} value={id}>{nameVon(id)}</option>)}
                        </select>
                      ) : <div className="text-xs text-gray-500">{nameVon(z.ids[0])}</div>}
                      <div className="text-[11px] text-amber-700">KI-Schätzung der Stückzahl (Sicherheit {z.sicherheit}). Die Länge sieht die KI nicht, bitte wählen und die Zahl nachzählen.</div>
                    </>) : <div className="text-sm font-medium text-gray-900">{nameVon(z.inventory_id)} <span className="text-[11px] font-normal text-gray-500">(von Hand ergänzt)</span></div>}
                  </div>
                  <input className="w-24 px-2 py-1.5 border rounded-lg text-sm" inputMode="numeric" value={z.menge_text} onChange={(e) => aendere(i, { menge_text: e.target.value.replace(/[^0-9]/g, '') })} aria-label="Stück" />
                  <span className="text-xs text-gray-500">Stück</span>
                  {z.typ && z.ids.length > 1 && <button type="button" onClick={() => gleicheArtNochmal(i)} className="text-xs text-[#0071e3] hover:underline">+ andere Länge</button>}
                  <button type="button" onClick={() => entferne(i)} className="text-xs text-gray-400 hover:text-red-600" aria-label="Zeile entfernen">✕</button>
                </div>
              ))}
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">Fehlt etwas? Artikel ergänzen</label>
              <select className={inputCls} value="" onChange={(e) => ergaenze(e.target.value)} aria-label="Artikel ergänzen">
                <option value="">Artikel wählen …</option>
                {artikel.map((a) => <option key={a.id} value={a.id}>{a.name}{a.sku ? ` (${a.sku})` : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">Zurück in Lagerort *</label>
              <select className={inputCls} value={lagerort} onChange={(e) => setLagerort(e.target.value)} data-testid="rueck-lagerort">
                <option value="">Bitte Lagerort wählen</option>
                {orte.map((o) => <option key={o.id} value={o.id}>{o.schluessel} · {o.name}</option>)}
              </select>
            </div>
            {pruefung && !pruefung.ok && <p className="text-xs text-amber-800">{pruefung.fehler}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={buchen} disabled={bucht || !pruefung || !pruefung.ok} className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 disabled:opacity-50" data-testid="rueck-buchen">{bucht ? 'Bucht …' : `Bestätigen und ${summe} Stück zurück ins Lager buchen`}</button>
              <button type="button" onClick={verwerfen} disabled={bucht} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl">Verwerfen</button>
            </div>
          </div>
          {bild && <div className="bg-white border rounded-2xl p-2 h-fit"><img src={bild} alt="Foto vom Material" className="w-full rounded-lg" /></div>}
        </div>
      )}
    </div>
  );
}
