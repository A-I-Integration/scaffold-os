'use client';

// ============================================================
// SCAFFOLD OS – Einstellungen: Belegvorlagen (Phase 168)
//
// Zentrale Textbausteine für Angebot (gewerblich/privat), Auftragsbestätigung
// (Begleittext, Diebstahl-Hinweis, Parabolspiegel-Hinweis, Grußformel) und
// Lieferschein. Logo-Hochladen und Zuordnung zu Dokumentarten läuft über die
// Karte "Dokumenten-Maker" (dokument_layout.logo.fuer).
// ============================================================

import { useEffect, useState } from 'react';
import { FileText, Save, Wand2 } from 'lucide-react';
import { STANDARD_TEXTE, type Belegvorlagen } from '@/lib/belegvorlagen';

interface Antwort {
  angebotstext_gewerblich: string | null;
  angebotstext_privat: string | null;
  ab_begleittext: string | null;
  ab_hinweis_diebstahl: string | null;
  ab_hinweis_parabolspiegel: string | null;
  ab_grussformel: string | null;
  lieferschein_begleittext: string | null;
}

const PLATZHALTER_HINWEIS = 'Platzhalter: {kunde}, {anrede}, {bestellnummer}, {ab_nummer}, {datum}, {projekt}, {objekt}, {sachbearbeiter}, {firmenname}';

export default function BelegvorlagenEinstellungen() {
  const [w, setW] = useState<Belegvorlagen>({
    angebotstextGewerblich: '',
    angebotstextPrivat: '',
    abBegleittext: '',
    abHinweisDiebstahl: '',
    abHinweisParabolspiegel: '',
    abGrussformel: '',
    lieferscheinBegleittext: '',
  });
  const [lade, setLade] = useState(true);
  const [speichert, setSpeichert] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [erfolg, setErfolg] = useState(false);

  useEffect(() => {
    fetch('/api/company')
      .then((r) => r.json())
      .then((c: Antwort) => {
        setW({
          angebotstextGewerblich: c.angebotstext_gewerblich ?? '',
          angebotstextPrivat: c.angebotstext_privat ?? '',
          abBegleittext: c.ab_begleittext ?? '',
          abHinweisDiebstahl: c.ab_hinweis_diebstahl ?? '',
          abHinweisParabolspiegel: c.ab_hinweis_parabolspiegel ?? '',
          abGrussformel: c.ab_grussformel ?? '',
          lieferscheinBegleittext: c.lieferschein_begleittext ?? '',
        });
      })
      .catch(() => setFehler('Konnte die Firmendaten nicht laden.'))
      .finally(() => setLade(false));
  }, []);

  const uebernehmeStandard = () => {
    setW({ ...STANDARD_TEXTE });
  };

  const speichern = async () => {
    setSpeichert(true);
    setFehler(null);
    setErfolg(false);
    try {
      const r = await fetch('/api/company', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          angebotstext_gewerblich: w.angebotstextGewerblich,
          angebotstext_privat: w.angebotstextPrivat,
          ab_begleittext: w.abBegleittext,
          ab_hinweis_diebstahl: w.abHinweisDiebstahl,
          ab_hinweis_parabolspiegel: w.abHinweisParabolspiegel,
          ab_grussformel: w.abGrussformel,
          lieferschein_begleittext: w.lieferscheinBegleittext,
        }),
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

  if (lade) return <div className="mt-8 text-sm text-gray-500">Lade Belegvorlagen …</div>;

  const Textfeld = (label: string, key: keyof Belegvorlagen, zeilen = 4) => (
    <div className="mb-4">
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <textarea
        rows={zeilen}
        value={w[key]}
        onChange={(e) => setW({ ...w, [key]: e.target.value })}
        className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
        placeholder={STANDARD_TEXTE[key]}
      />
    </div>
  );

  return (
    <div className="mt-8 bg-white rounded-lg shadow p-6">
      <div className="flex items-center gap-2 mb-1">
        <FileText className="h-5 w-5 text-gray-600" />
        <h2 className="text-lg font-semibold">Belegvorlagen</h2>
      </div>
      <p className="text-sm text-gray-600 mb-2">
        Textbausteine für Angebot (gewerblich/privat), Auftragsbestätigung und Lieferschein. {PLATZHALTER_HINWEIS}
      </p>
      <p className="text-xs text-gray-500 mb-4">
        Das Logo und seine Zuordnung zu Dokumentarten wird im „Dokumenten-Maker" eingestellt (Logo kann nun auch Auftragsbestätigung und Lieferschein erhalten).
      </p>

      {fehler && <div className="mb-4 bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded text-sm">{fehler}</div>}
      {erfolg && <div className="mb-4 bg-green-50 border border-green-200 text-green-700 px-4 py-2 rounded text-sm">Gespeichert.</div>}

      <div className="flex justify-end mb-4">
        <button
          onClick={uebernehmeStandard}
          type="button"
          className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-100 text-slate-700 rounded-md text-xs font-medium hover:bg-slate-200"
          title="Vorbelegung übernehmen – überschreibt die aktuellen Texte, Speichern erst danach"
        >
          <Wand2 className="h-3.5 w-3.5" />
          Vorbelegung übernehmen
        </button>
      </div>

      <section className="mb-6">
        <h3 className="text-sm font-semibold text-slate-800 mb-2">Angebot</h3>
        {Textfeld('Angebotstext für gewerbliche Kunden', 'angebotstextGewerblich', 5)}
        {Textfeld('Angebotstext für Privatkunden', 'angebotstextPrivat', 5)}
      </section>

      <section className="mb-6">
        <h3 className="text-sm font-semibold text-slate-800 mb-2">Auftragsbestätigung (AB)</h3>
        {Textfeld('Begleittext (nach Anrede)', 'abBegleittext', 5)}
        {Textfeld('Hinweis zur Verhinderung von Diebstählen', 'abHinweisDiebstahl', 8)}
        {Textfeld('Hinweis Parabolspiegel / Bildübertragung', 'abHinweisParabolspiegel', 5)}
        {Textfeld('Grußformel / Unterschriftsaufforderung', 'abGrussformel', 4)}
      </section>

      <section className="mb-6">
        <h3 className="text-sm font-semibold text-slate-800 mb-2">Lieferschein</h3>
        {Textfeld('Begleittext', 'lieferscheinBegleittext', 4)}
      </section>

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
