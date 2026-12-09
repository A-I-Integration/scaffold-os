'use client';

// ============================================================
// SCAFFOLD OS – Einstellungen: Belegvorlagen-Maker (Phase 169)
//
// Je Dokumentart eine Vorlage. Sie kann aus einer hochgeladenen PDF übernommen werden (die Texte werden gelesen,
// Beispielwerte werden zu Platzhaltern) und bleibt danach frei bearbeitbar. Zahlen, Positionen und Summen kommen beim
// Erstellen des Belegs aus der Software. Logo, Farbe, Kopf und Fußzeile stellt der Dokumenten-Maker ein.
// ============================================================

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, FileText, Plus, Save, Trash2, Upload } from 'lucide-react';
import {
  LEERE_VORLAGE, PLATZHALTER, SCHALTER, SCHALTER_LABEL, VORLAGE_ARTEN, VORLAGE_ART_LABEL, LIMITS,
  normalisiereSatz, normalisiereVorlage, vorlageAusAltfeldern,
  type Belegvorlage, type BelegvorlagenSatz, type VorlageArt,
} from '@/lib/belegvorlage-maker';

const feld = 'w-full border border-gray-300 rounded-md px-3 py-2 text-sm';
const istAb = (a: VorlageArt) => a === 'ab_mit_bestellnr' || a === 'ab_ohne_bestellnr';

export default function BelegvorlagenEinstellungen() {
  const [cs, setCs] = useState<Record<string, any>>({});
  const [satz, setSatz] = useState<BelegvorlagenSatz>({});
  const [art, setArt] = useState<VorlageArt>('ab_mit_bestellnr');
  const [v, setV] = useState<Belegvorlage>(LEERE_VORLAGE);
  const [geaendert, setGeaendert] = useState(false);
  const [lade, setLade] = useState(true);
  const [arbeitet, setArbeitet] = useState<'' | 'lesen' | 'speichern'>('');
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const dateiRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/company', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      const c = j?.company ?? {};
      const s = normalisiereSatz(c.belegvorlagen);
      setCs(c); setSatz(s); setV(s[art] ?? vorlageAusAltfeldern(art, c));
    }).catch(() => setMeldung({ ok: false, text: 'Die Firmendaten konnten nicht geladen werden.' })).finally(() => setLade(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const wechsle = (neu: VorlageArt) => {
    if (geaendert && !window.confirm('Die Änderungen an dieser Vorlage sind noch nicht gespeichert. Trotzdem wechseln?')) return;
    setArt(neu); setV(satz[neu] ?? vorlageAusAltfeldern(neu, cs)); setGeaendert(false); setMeldung(null);
  };
  const aendere = (teil: Partial<Belegvorlage>) => { setV((alt) => ({ ...alt, ...teil })); setGeaendert(true); };
  const aendereHinweis = (i: number, teil: Partial<{ titel: string; text: string }>) => aendere({ hinweise: v.hinweise.map((h, n) => (n === i ? { ...h, ...teil } : h)) });
  const verschiebe = (i: number, d: -1 | 1) => { const l = [...v.hinweise]; const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; aendere({ hinweise: l }); };

  async function leseDatei(datei: File) {
    setMeldung(null);
    if (datei.type !== 'application/pdf' && !/\.pdf$/i.test(datei.name)) { setMeldung({ ok: false, text: 'Bitte eine PDF-Datei wählen.' }); return; }
    if (datei.size > 10 * 1024 * 1024) { setMeldung({ ok: false, text: 'Die Datei ist zu groß (höchstens 10 MB).' }); return; }
    setArbeitet('lesen');
    try {
      const { leseEingangsPdf } = await import('@/lib/eingangsrechnung-pdf');
      const { text } = await leseEingangsPdf(datei);
      const r = await fetch('/api/belegvorlagen/einlesen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ art, text }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) throw new Error(j.error || 'Die Datei konnte nicht übernommen werden.');
      setV(normalisiereVorlage(j.vorlage)); setGeaendert(true);
      setMeldung({ ok: true, text: 'Texte aus der Datei übernommen. Bitte prüfen, bei Bedarf anpassen und dann speichern.' });
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Die Datei konnte nicht gelesen werden.' }); }
    finally { setArbeitet(''); if (dateiRef.current) dateiRef.current.value = ''; }
  }

  async function speichere(neuerSatz: BelegvorlagenSatz, erfolg: string) {
    setArbeitet('speichern'); setMeldung(null);
    try {
      const r = await fetch('/api/company', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ belegvorlagen: neuerSatz }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.success === false) throw new Error(j.error || 'Speichern fehlgeschlagen (SQL phase-169 ausgeführt?).');
      setSatz(neuerSatz); setGeaendert(false); setMeldung({ ok: true, text: erfolg });
      return true;
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Speichern fehlgeschlagen.' }); return false; }
    finally { setArbeitet(''); }
  }
  const speichern = () => speichere({ ...satz, [art]: normalisiereVorlage(v) }, 'Vorlage gespeichert.');
  const zuruecksetzen = async () => {
    if (!window.confirm('Die gespeicherte Vorlage für diese Dokumentart entfernen?')) return;
    const rest = { ...satz }; delete rest[art];
    if (await speichere(rest, 'Vorlage entfernt.')) setV(vorlageAusAltfeldern(art, cs));
  };

  if (lade) return <div className="mt-8 text-sm text-gray-500">Lade Belegvorlagen …</div>;

  return (
    <div className="mt-8 bg-white rounded-lg shadow p-6" data-testid="belegvorlagen">
      <div className="flex items-center gap-2 mb-1">
        <FileText className="h-5 w-5 text-gray-600" />
        <h2 className="text-lg font-semibold">Belegvorlagen</h2>
      </div>
      <p className="text-sm text-gray-600 mb-4">
        Je Dokumentart eine Vorlage. Eine vorhandene PDF kann hochgeladen werden: die Texte werden übernommen und bleiben frei bearbeitbar.
        Kunde, Nummern, Positionen und Summen setzt die Software beim Erstellen selbst ein. Logo, Farbe, Kopf und Fußzeile kommen aus dem Dokumenten-Maker.
      </p>

      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div className="min-w-[18rem] flex-1">
          <label className="block text-sm font-medium text-gray-700 mb-1">Dokumentart</label>
          <select className={feld} value={art} onChange={(e) => wechsle(e.target.value as VorlageArt)} data-testid="bv-art">
            {VORLAGE_ARTEN.map((a) => <option key={a} value={a}>{VORLAGE_ART_LABEL[a]}{satz[a] ? ' ✓' : ''}</option>)}
          </select>
        </div>
        <input ref={dateiRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void leseDatei(f); }} data-testid="bv-datei" />
        <button type="button" disabled={!!arbeitet} onClick={() => dateiRef.current?.click()} className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-md text-sm font-medium hover:bg-slate-900 disabled:opacity-60">
          <Upload className="h-4 w-4" /> {arbeitet === 'lesen' ? 'Lese Datei …' : 'Vorlage aus PDF übernehmen'}
        </button>
      </div>

      {meldung && <div className={`mb-4 px-4 py-2 rounded text-sm border ${meldung.ok ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>{meldung.text}</div>}
      {!istAb(art) && <div className="mb-4 px-4 py-2 rounded text-sm border bg-amber-50 border-amber-200 text-amber-800">Diese Vorlage wird gespeichert. Im PDF verwendet wird derzeit die Vorlage der Auftragsbestätigung.</div>}

      <p className="text-xs text-gray-500 mb-4">Platzhalter: {PLATZHALTER.map((p) => `{${p}}`).join(', ')}</p>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">Einleitung (nach der Anrede, vor den Positionen)</label>
        <textarea rows={5} maxLength={LIMITS.text} className={feld} value={v.einleitung} onChange={(e) => aendere({ einleitung: e.target.value })} data-testid="bv-einleitung" />
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">Sachbearbeiter-Zeilen (rechts oben, je Zeile ein Eintrag)</label>
        <textarea rows={3} maxLength={LIMITS.kurz} className={feld} value={v.sachbearbeiter} onChange={(e) => aendere({ sachbearbeiter: e.target.value })} placeholder={'kfm. Sachbearbeiter: {sachbearbeiter}'} />
      </div>

      {istAb(art) && (
        <fieldset className="mb-4 border border-gray-200 rounded-md p-3">
          <legend className="px-1 text-sm font-medium text-gray-700">Feste Abschnitte</legend>
          {SCHALTER.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm py-0.5">
              <input type="checkbox" checked={v.schalter[s]} onChange={(e) => aendere({ schalter: { ...v.schalter, [s]: e.target.checked } })} /> {SCHALTER_LABEL[s]}
            </label>
          ))}
        </fieldset>
      )}

      <div className="mb-4">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm font-medium text-gray-700">Hinweistexte nach den Summen (in dieser Reihenfolge)</span>
          <button type="button" disabled={v.hinweise.length >= LIMITS.hinweise} onClick={() => aendere({ hinweise: [...v.hinweise, { titel: '', text: '' }] })} className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-gray-300 hover:bg-gray-50 disabled:opacity-50"><Plus className="h-3.5 w-3.5" /> Hinweis</button>
        </div>
        {v.hinweise.length === 0 && <p className="text-xs text-gray-500">Keine Hinweistexte.</p>}
        {v.hinweise.map((h, i) => (
          <div key={i} className="border border-gray-200 rounded-md p-3 mb-2">
            <div className="flex items-center gap-2 mb-2">
              <input className={feld} maxLength={LIMITS.titel} placeholder="Überschrift (optional)" value={h.titel} onChange={(e) => aendereHinweis(i, { titel: e.target.value })} />
              <button type="button" title="Nach oben" onClick={() => verschiebe(i, -1)} className="p-1.5 rounded border border-gray-300 hover:bg-gray-50"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" title="Nach unten" onClick={() => verschiebe(i, 1)} className="p-1.5 rounded border border-gray-300 hover:bg-gray-50"><ArrowDown className="h-4 w-4" /></button>
              <button type="button" title="Entfernen" onClick={() => aendere({ hinweise: v.hinweise.filter((_, n) => n !== i) })} className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
            </div>
            <textarea rows={6} maxLength={LIMITS.text} className={feld} value={h.text} onChange={(e) => aendereHinweis(i, { text: e.target.value })} />
          </div>
        ))}
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">Schlusstext</label>
        <textarea rows={3} maxLength={LIMITS.text} className={feld} value={v.schluss} onChange={(e) => aendere({ schluss: e.target.value })} />
      </div>
      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-1">Hervorgehobener Satz (farbig, vor der Unterschrift)</label>
        <textarea rows={2} maxLength={LIMITS.kurz} className={feld} value={v.hervorgehoben} onChange={(e) => aendere({ hervorgehoben: e.target.value })} />
      </div>
      <div className="mb-5">
        <label className="block text-sm font-medium text-gray-700 mb-1">Hinweiszeile am Ende (nach der Grußformel)</label>
        <input className={feld} maxLength={LIMITS.kurz} value={v.fusshinweis} onChange={(e) => aendere({ fusshinweis: e.target.value })} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={speichern} disabled={!!arbeitet} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 disabled:opacity-60" data-testid="bv-speichern">
          <Save className="h-4 w-4" /> {arbeitet === 'speichern' ? 'Speichert …' : 'Vorlage speichern'}
        </button>
        {satz[art] && <button type="button" onClick={zuruecksetzen} disabled={!!arbeitet} className="text-sm text-red-600 underline disabled:opacity-60">Gespeicherte Vorlage entfernen</button>}
        {geaendert && <span className="text-xs text-amber-700">Nicht gespeicherte Änderungen</span>}
      </div>
    </div>
  );
}
