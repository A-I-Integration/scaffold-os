'use client';

// ============================================================
// SCAFFOLD OS – Einstellungen: Zahlungsbedingungen
//
// Zentraler Standardtext und Standard-Zahlungsziel für Rechnungen,
// Angebote und Mietangebote. Platzhalter:
//   {faelligkeit}        – Zieldatum
//   {rechnungsnummer}    – Belegnummer
//   {betrag}             – Rechnungsbetrag
//   {skonto_prozent}     – % Skonto
//   {skonto_tage}        – Skonto-Frist in Tagen
// Je Beleg kann man den Text weiter überschreiben.
// ============================================================

import { useEffect, useState } from 'react';
import { Save, CreditCard } from 'lucide-react';
import { STANDARD_TEXT, erstelleZahlungstext } from '@/lib/zahlungsbedingungen';

interface Werte {
  default_zahlungsziel_tage: number;
  default_zahlungstext: string;
  default_skonto_prozent: number;
  default_skonto_tage: number;
}

const LEER: Werte = {
  default_zahlungsziel_tage: 14,
  default_zahlungstext: '',
  default_skonto_prozent: 0,
  default_skonto_tage: 0,
};

export default function ZahlungsbedingungenEinstellungen() {
  const [w, setW] = useState<Werte>(LEER);
  const [lade, setLade] = useState(true);
  const [speichert, setSpeichert] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [erfolg, setErfolg] = useState(false);

  useEffect(() => {
    fetch('/api/company')
      .then((r) => r.json())
      .then((j) => {
        const c = j?.company;
        setW({
          default_zahlungsziel_tage: c?.default_zahlungsziel_tage ?? 14,
          default_zahlungstext: c?.default_zahlungstext ?? '',
          default_skonto_prozent: Number(c?.default_skonto_prozent ?? 0),
          default_skonto_tage: c?.default_skonto_tage ?? 0,
        });
      })
      .catch(() => setFehler('Konnte die Firmendaten nicht laden.'))
      .finally(() => setLade(false));
  }, []);

  const speichern = async () => {
    setSpeichert(true);
    setFehler(null);
    setErfolg(false);
    try {
      const r = await fetch('/api/company', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(w),
      });
      if (!r.ok) throw new Error((await r.json()).error || 'Speichern fehlgeschlagen');
      setErfolg(true);
      setTimeout(() => setErfolg(false), 2500);
    } catch (e: any) {
      setFehler(e.message);
    } finally {
      setSpeichert(false);
    }
  };

  const heute = new Date();
  const faelligDatum = new Date(heute);
  faelligDatum.setDate(heute.getDate() + (w.default_zahlungsziel_tage || 0));
  const vorschau = erstelleZahlungstext(w.default_zahlungstext, {
    faelligkeit: faelligDatum.toLocaleDateString('de-DE'),
    rechnungsnummer: 'RE-2026-0042',
    betrag: '1.234,56 EUR',
    skontoProzent: String(w.default_skonto_prozent || 0),
    skontoTage: String(w.default_skonto_tage || 0),
  });

  if (lade) return <div className="mt-8 text-sm text-gray-500">Lade Zahlungsbedingungen …</div>;

  return (
    <div className="mt-8 bg-white rounded-lg shadow p-6">
      <div className="flex items-center gap-2 mb-1">
        <CreditCard className="h-5 w-5 text-gray-600" />
        <h2 className="text-lg font-semibold">Zahlungsbedingungen</h2>
      </div>
      <p className="text-sm text-gray-600 mb-4">
        Standard-Zahlungsziel und ‑Text für neue Rechnungen, Angebote und Mietangebote. Je Beleg kann der Text weiter angepasst werden.
      </p>

      {fehler && <div className="mb-4 bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded text-sm">{fehler}</div>}
      {erfolg && <div className="mb-4 bg-green-50 border border-green-200 text-green-700 px-4 py-2 rounded text-sm">Gespeichert.</div>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Zahlungsziel in Tagen</label>
          <input
            type="number"
            min={0}
            max={120}
            value={w.default_zahlungsziel_tage}
            onChange={(e) => setW({ ...w, default_zahlungsziel_tage: Number(e.target.value) || 0 })}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
          />
          <p className="text-xs text-gray-500 mt-1">Fälligkeit = Rechnungsdatum + Tage.</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Skonto in %</label>
          <input
            type="number"
            min={0}
            max={20}
            step={0.1}
            value={w.default_skonto_prozent}
            onChange={(e) => setW({ ...w, default_skonto_prozent: Number(e.target.value) || 0 })}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
          />
          <p className="text-xs text-gray-500 mt-1">0 = kein Skonto.</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Skonto-Frist in Tagen</label>
          <input
            type="number"
            min={0}
            max={60}
            value={w.default_skonto_tage}
            onChange={(e) => setW({ ...w, default_skonto_tage: Number(e.target.value) || 0 })}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">Zahlungstext</label>
        <textarea
          rows={4}
          value={w.default_zahlungstext}
          placeholder={STANDARD_TEXT}
          onChange={(e) => setW({ ...w, default_zahlungstext: e.target.value })}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm font-mono"
        />
        <p className="text-xs text-gray-500 mt-1">
          Platzhalter: <code>{'{faelligkeit}'}</code>, <code>{'{rechnungsnummer}'}</code>, <code>{'{betrag}'}</code>, <code>{'{skonto_prozent}'}</code>, <code>{'{skonto_tage}'}</code>. Leer lassen = Standard verwenden.
        </p>
      </div>

      <div className="mb-5 bg-gray-50 border border-gray-200 rounded p-3">
        <p className="text-xs font-semibold text-gray-600 mb-1">Vorschau mit Beispiel­daten</p>
        <p className="text-sm text-gray-800 whitespace-pre-wrap">{vorschau}</p>
      </div>

      <button
        onClick={speichern}
        disabled={speichert}
        className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
      >
        <Save className="h-4 w-4" />
        {speichert ? 'Speichert …' : 'Speichern'}
      </button>
    </div>
  );
}
