'use client';

// ============================================================
// SCAFFOLD OS – Einstellungen: Zahlungsbedingungen (Phase 170)
//
// Beliebig viele eigene Zahlungsbedingungen (Name, Zahlungsziel, Skonto, Text). Genau eine ist der Standard.
// Am Kunden kann eine Bedingung zugeordnet werden; neue Rechnungen übernehmen Zahlungsziel und Text daraus.
// Platzhalter im Text: {faelligkeit}, {rechnungsnummer}, {betrag}, {skonto_prozent}, {skonto_tage}
// ============================================================

import { useEffect, useState } from 'react';
import { CreditCard, Plus, Save, Trash2 } from 'lucide-react';
import { MAX_BEDINGUNGEN, STANDARD_TEXT, bedingungenDerFirma, bedingungKurz, erstelleZahlungstext, neueBedingungId, normalisiereBedingungen, type Zahlungsbedingung } from '@/lib/zahlungsbedingungen';

const feld = 'w-full border border-gray-300 rounded-md px-3 py-2 text-sm';

export default function ZahlungsbedingungenEinstellungen() {
  const [liste, setListe] = useState<Zahlungsbedingung[]>([]);
  const [offen, setOffen] = useState<string | null>(null);
  const [geaendert, setGeaendert] = useState(false);
  const [lade, setLade] = useState(true);
  const [speichert, setSpeichert] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/company', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { const l = bedingungenDerFirma(j?.company); setListe(l); setOffen(l[0]?.id ?? null); })
      .catch(() => setMeldung({ ok: false, text: 'Die Firmendaten konnten nicht geladen werden.' }))
      .finally(() => setLade(false));
  }, []);

  const aendere = (id: string, teil: Partial<Zahlungsbedingung>) => { setListe((l) => l.map((b) => (b.id === id ? { ...b, ...teil } : b))); setGeaendert(true); };
  const alsStandard = (id: string) => { setListe((l) => l.map((b) => ({ ...b, standard: b.id === id }))); setGeaendert(true); };
  const neu = () => {
    const b: Zahlungsbedingung = { id: neueBedingungId(), name: 'Neue Zahlungsbedingung', zielTage: 14, skontoProzent: 0, skontoTage: 0, text: '', standard: liste.length === 0 };
    setListe((l) => [...l, b]); setOffen(b.id); setGeaendert(true);
  };
  const entferne = (id: string) => {
    if (!window.confirm('Diese Zahlungsbedingung entfernen? Kunden, denen sie zugeordnet ist, bekommen dann den Standard.')) return;
    setListe((l) => { const rest = l.filter((b) => b.id !== id); if (rest.length && !rest.some((b) => b.standard)) rest[0] = { ...rest[0], standard: true }; return rest; });
    setGeaendert(true);
  };

  async function speichern() {
    setMeldung(null);
    if (liste.some((b) => !b.name.trim())) { setMeldung({ ok: false, text: 'Jede Zahlungsbedingung braucht einen Namen.' }); return; }
    if (!liste.length) { setMeldung({ ok: false, text: 'Mindestens eine Zahlungsbedingung muss bleiben.' }); return; }
    setSpeichert(true);
    try {
      const r = await fetch('/api/company', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zahlungsbedingungen: normalisiereBedingungen(liste) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.success === false) throw new Error(j.error || 'Speichern fehlgeschlagen (SQL phase-170 ausgeführt?).');
      setListe(bedingungenDerFirma(j.company)); setGeaendert(false); setMeldung({ ok: true, text: 'Zahlungsbedingungen gespeichert.' });
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Speichern fehlgeschlagen.' }); }
    finally { setSpeichert(false); }
  }

  if (lade) return <div className="mt-8 text-sm text-gray-500">Lade Zahlungsbedingungen …</div>;

  const beispielDatum = (tage: number) => { const d = new Date(); d.setDate(d.getDate() + tage); return d.toLocaleDateString('de-DE'); };

  return (
    <div className="mt-8 bg-white rounded-lg shadow p-6" data-testid="zahlungsbedingungen">
      <div className="flex items-center gap-2 mb-1">
        <CreditCard className="h-5 w-5 text-gray-600" />
        <h2 className="text-lg font-semibold">Zahlungsbedingungen</h2>
      </div>
      <p className="text-sm text-gray-600 mb-4">
        Eigene Zahlungsbedingungen anlegen. Der Standard gilt für alle Kunden ohne eigene Zuordnung; in der Kundenakte (Stammdaten) kann jedem Kunden eine andere Bedingung zugeordnet werden.
        Neue Rechnungen übernehmen Zahlungsziel und Text.
      </p>
      {meldung && <div className={`mb-4 px-4 py-2 rounded text-sm border ${meldung.ok ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>{meldung.text}</div>}

      <div className="space-y-2 mb-4">
        {liste.map((b) => (
          <div key={b.id} className="border border-gray-200 rounded-md" data-testid="zb-zeile">
            <div className="flex flex-wrap items-center gap-3 px-3 py-2">
              <button type="button" className="flex-1 min-w-[12rem] text-left" onClick={() => setOffen(offen === b.id ? null : b.id)}>
                <span className="font-medium text-sm">{b.name || 'Ohne Namen'}</span>
                <span className="ml-2 text-xs text-gray-500">{bedingungKurz(b)}</span>
              </button>
              <label className="inline-flex items-center gap-1.5 text-xs"><input type="radio" name="zb-standard" checked={b.standard} onChange={() => alsStandard(b.id)} /> Standard</label>
              <button type="button" title="Entfernen" disabled={liste.length <= 1} onClick={() => entferne(b.id)} className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>
            </div>
            {offen === b.id && (
              <div className="border-t border-gray-200 p-3">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-3">
                  <label className="text-sm md:col-span-1">Name<input className={feld} maxLength={80} value={b.name} onChange={(e) => aendere(b.id, { name: e.target.value })} /></label>
                  <label className="text-sm">Zahlungsziel in Tagen<input type="number" min={0} max={120} className={feld} value={b.zielTage} onChange={(e) => aendere(b.id, { zielTage: Number(e.target.value) || 0 })} /></label>
                  <label className="text-sm">Skonto in %<input type="number" min={0} max={20} step={0.1} className={feld} value={b.skontoProzent} onChange={(e) => aendere(b.id, { skontoProzent: Number(e.target.value) || 0 })} /></label>
                  <label className="text-sm">Skonto-Frist in Tagen<input type="number" min={0} max={60} className={feld} value={b.skontoTage} onChange={(e) => aendere(b.id, { skontoTage: Number(e.target.value) || 0 })} /></label>
                </div>
                <label className="block text-sm mb-1">Text auf der Rechnung</label>
                <textarea rows={3} maxLength={2000} className={feld} value={b.text} placeholder={STANDARD_TEXT} onChange={(e) => aendere(b.id, { text: e.target.value })} />
                <p className="text-xs text-gray-500 mt-1">Platzhalter: {'{faelligkeit}'}, {'{rechnungsnummer}'}, {'{betrag}'}, {'{skonto_prozent}'}, {'{skonto_tage}'}. Leer = Standardsatz.</p>
                <div className="mt-2 bg-gray-50 border border-gray-200 rounded p-2 text-sm whitespace-pre-wrap">
                  {erstelleZahlungstext(b.text, { faelligkeit: beispielDatum(b.zielTage), rechnungsnummer: 'RE-2026-0042', betrag: '1.234,56 €', skontoProzent: String(b.skontoProzent).replace('.', ','), skontoTage: String(b.skontoTage) })}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={neu} disabled={liste.length >= MAX_BEDINGUNGEN} className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-gray-300 text-sm hover:bg-gray-50 disabled:opacity-50" data-testid="zb-neu"><Plus className="h-4 w-4" /> Zahlungsbedingung hinzufügen</button>
        <button type="button" onClick={speichern} disabled={speichert} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 disabled:opacity-60" data-testid="zb-speichern"><Save className="h-4 w-4" /> {speichert ? 'Speichert …' : 'Speichern'}</button>
        {geaendert && <span className="text-xs text-amber-700">Nicht gespeicherte Änderungen</span>}
      </div>
    </div>
  );
}
