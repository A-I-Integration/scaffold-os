'use client';

// ============================================================
// SCAFFOLD OS – Einstellungen: Belegvorlagen-Maker (Phase 169)
//
// Je Dokumentart eine Vorlage. Sie kann aus einer hochgeladenen PDF übernommen werden (die Texte werden gelesen,
// Beispielwerte werden zu Platzhaltern) und bleibt danach frei bearbeitbar. Zahlen, Positionen und Summen kommen beim
// Erstellen des Belegs aus der Software. Logo, Farbe, Kopf und Fußzeile stellt der Dokumenten-Maker ein.
// ============================================================

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, FileText, Plus, Save, Trash2, Upload } from 'lucide-react';
import {
  LEERE_VORLAGE, PLATZHALTER, REGEL_TEXT, gruppeVon, SCHALTER, SCHALTER_LABEL, VORLAGE_ARTEN, VORLAGE_ART_LABEL, LIMITS,
  normalisiereSatz, normalisiereVorlage, vorlageAusAltfeldern,
  type Belegvorlage, type BelegvorlagenSatz, type Einsatz, type VorlageArt,
} from '@/lib/belegvorlage-maker';

const feld = 'w-full border border-gray-300 rounded-md px-3 py-2 text-sm';
const istAb = (a: VorlageArt) => a === 'ab_mit_bestellnr' || a === 'ab_ohne_bestellnr';
// Vorschau gibt es für Auftragsbestätigung und Lieferschein
const hatVorschau = (a: VorlageArt) => istAb(a) || a === 'lieferschein';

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
  const [vorschauOffen, setVorschauOffen] = useState(false);
  const [vorschauUrl, setVorschauUrl] = useState<string | null>(null);
  const [vorschauFehler, setVorschauFehler] = useState('');

  // Vorschau: Auftragsbestätigung mit Beispieldaten und dem aktuellen (auch ungespeicherten) Stand der Vorlage
  useEffect(() => {
    if (!vorschauOffen || !hatVorschau(art)) return;
    let aktuell = true; let url: string | null = null;
    const timer = setTimeout(async () => {
      try {
        const [{ generateAbPdf }, { stelleLayoutSicher }, { generateLieferscheinPDF }] = await Promise.all([import('@/lib/ab-pdf'), import('@/lib/dokument-layout-client'), import('@/lib/lieferschein-pdf')]);
        await stelleLayoutSicher();
        const heute = new Date().toISOString().slice(0, 10);
        const doc = art === 'lieferschein' ? generateLieferscheinPDF({
          id: 'vorschau', ls_number: 'LS-2026-0001', type: 'aufbau', performed_date: heute, customer_name: 'Mustermann Bau GmbH', customer_address: 'Musterweg 1\n12345 Musterstadt',
          materials: [{ name: 'Gerüstrahmen 2,00 m', quantity: 24, unit: 'Stk.' }, { name: 'Belagboden 3,07 m', quantity: 36, unit: 'Stk.' }, { name: 'Geländer', quantity: 18, unit: 'Stk.' }],
          notes: null, signed_by_name: null, signature_data_url: null, created_at: heute,
        } as never, { vorlage: normalisiereVorlage(v), firma: cs }) : generateAbPdf({
          abNummer: 'AB-2026-00042', bestellnummer: art === 'ab_mit_bestellnr' ? 'B-2026/0815' : null, kundenNr: '10042', objekt: 'Musterstraße 12, 12345 Musterstadt',
          datum: new Date().toISOString().slice(0, 10), kundenname: 'Mustermann Bau GmbH', ansprechpartner: 'Max Mustermann', kundenadresse: ['Musterweg 1', '12345 Musterstadt'],
          positionen: [
            { beschreibung: 'Fassadengerüst, Lastklasse 3, auf- und abbauen', menge: 250, einheit: 'm²', einzelpreisEur: 9.5, gesamtpreisEur: 2375 },
            { beschreibung: 'Vorhaltung über die Grundstandzeit hinaus, je Woche', menge: 4, einheit: 'Wo.', einzelpreisEur: 120, gesamtpreisEur: 480 },
          ],
          nettoEur: 2855, ustSatz: 19, ustEur: 542.45, bruttoEur: 3397.45, zahlungsziel: '14 Tage netto',
          rechnungen: [{ nummer: 'RE-2026-0100', datum: new Date().toISOString().slice(0, 10), netto: 1000, ust: 190, brutto: 1190, bezahlt: 1190, offen: 0 }],
          firma: cs, vorlage: normalisiereVorlage(v),
        });
        url = URL.createObjectURL(doc.output('blob'));
        if (aktuell) { setVorschauUrl(url); setVorschauFehler(''); } else URL.revokeObjectURL(url);
      } catch (e: any) { if (aktuell) setVorschauFehler(e?.message || 'Die Vorschau konnte nicht erstellt werden.'); }
    }, 500);
    return () => { aktuell = false; clearTimeout(timer); if (url) URL.revokeObjectURL(url); };
  }, [vorschauOffen, art, v, cs]);

  useEffect(() => {
    fetch('/api/company', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      const c = j?.company ?? {};
      const s = normalisiereSatz(c.belegvorlagen);
      setCs(c); setSatz(s); setV(s[art] ?? vorlageAusAltfeldern(art, c));
    }).catch(() => setMeldung({ ok: false, text: 'Die Firmendaten konnten nicht geladen werden.' })).finally(() => setLade(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const wechsle = (neu: VorlageArt): boolean => {
    if (neu === art) return true;
    if (geaendert && !window.confirm('Die Änderungen an dieser Vorlage sind noch nicht gespeichert. Trotzdem wechseln?')) return false;
    setArt(neu); setV(satz[neu] ?? vorlageAusAltfeldern(neu, cs)); setGeaendert(false); setMeldung(null);
    return true;
  };
  // Aus der Übersicht unten: Vorlage zum Bearbeiten öffnen oder ihre Vorschau zeigen
  const kartenRef = useRef<HTMLDivElement>(null);
  const vorschauRef = useRef<HTMLDivElement>(null);
  const oeffne = (ziel: VorlageArt, mitVorschau: boolean) => {
    if (!wechsle(ziel)) return;
    setVorschauOffen(mitVorschau);
    setTimeout(() => (mitVorschau ? vorschauRef : kartenRef).current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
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
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ belegvorlagen: neuerSatz }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.success === false) throw new Error(j.error || 'Speichern fehlgeschlagen (SQL phase-169 ausgeführt?).');
      setSatz(neuerSatz); setGeaendert(false); setMeldung({ ok: true, text: erfolg });
      return true;
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Speichern fehlgeschlagen.' }); return false; }
    finally { setArbeitet(''); }
  }
  const speichern = () => {
    const neu: BelegvorlagenSatz = { ...satz, [art]: normalisiereVorlage(v) };
    // „immer“ kann in einer Gruppe nur eine Vorlage haben: die anderen gehen zurück auf ihre Regel
    if (v.einsatz === 'immer') for (const a of gruppeVon(art)) { const andere = neu[a]; if (a !== art && andere?.einsatz === 'immer') neu[a] = { ...andere, einsatz: 'regel' }; }
    return speichere(neu, 'Vorlage gespeichert.');
  };
  const entferne = async (ziel: VorlageArt) => {
    if (!window.confirm(`Die gespeicherte Vorlage „${VORLAGE_ART_LABEL[ziel]}“ entfernen?`)) return;
    const rest = { ...satz }; delete rest[ziel];
    const warGeaendert = geaendert;
    // speichere() setzt „geändert“ zurück: beim Entfernen einer anderen Vorlage bleiben offene Änderungen im Formular als ungespeichert markiert
    if (await speichere(rest, 'Vorlage entfernt.')) { if (ziel === art) setV(vorlageAusAltfeldern(art, cs)); else setGeaendert(warGeaendert); }
  };
  const zuruecksetzen = () => entferne(art);

  if (lade) return <div className="mt-8 text-sm text-gray-500">Lade Belegvorlagen …</div>;

  return (
    <div ref={kartenRef} className="mt-8 bg-white rounded-lg shadow p-6 scroll-mt-4" data-testid="belegvorlagen">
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
      {!hatVorschau(art) && <div className="mb-4 px-4 py-2 rounded text-sm border bg-amber-50 border-amber-200 text-amber-800">Diese Vorlage wird gespeichert. Im PDF verwendet wird derzeit die Vorlage der Auftragsbestätigung.</div>}

      <div className="mb-4 border border-gray-200 rounded-md p-3" data-testid="bv-einsatz">
        <label className="block text-sm font-medium text-gray-700 mb-1">Wann soll diese Vorlage verwendet werden?</label>
        <select className={feld} value={v.einsatz} onChange={(e) => aendere({ einsatz: e.target.value as Einsatz })}>
          <option value="regel">Automatisch: {REGEL_TEXT[art]}</option>
          <option value="immer">Immer{gruppeVon(art).length > 1 ? ` (auch dann, wenn sonst „${gruppeVon(art).filter((a) => a !== art).map((a) => VORLAGE_ART_LABEL[a]).join(', ')}“ käme)` : ''}</option>
          <option value="nie">Nie verwenden</option>
        </select>
        {gruppeVon(art).some((a) => a !== art && satz[a]?.einsatz === 'immer') && v.einsatz !== 'immer' && <p className="mt-1 text-xs text-amber-700">Zurzeit steht eine andere Vorlage dieser Gruppe auf „Immer“. Diese Vorlage kommt deshalb nicht zum Zug.</p>}
      </div>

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
        {hatVorschau(art) && <button type="button" onClick={() => setVorschauOffen((x) => !x)} className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-gray-300 text-sm hover:bg-gray-50" data-testid="bv-vorschau-knopf"><Eye className="h-4 w-4" /> {vorschauOffen ? 'Vorschau schließen' : 'Vorschau'}</button>}
        {geaendert && <span className="text-xs text-amber-700">Nicht gespeicherte Änderungen</span>}
      </div>
      {vorschauOffen && hatVorschau(art) && (
        <div ref={vorschauRef} className="mt-4 scroll-mt-4">
          <p className="mb-1 text-xs text-gray-500">Vorschau mit Beispieldaten. Sie zeigt den aktuellen Stand im Formular, auch wenn er noch nicht gespeichert ist.</p>
          {vorschauFehler ? <div className="px-4 py-2 rounded text-sm border bg-red-50 border-red-200 text-red-700">{vorschauFehler}</div>
            : vorschauUrl ? <iframe title="Vorschau der Belegvorlage" src={vorschauUrl} className="h-[80vh] w-full rounded-lg border border-slate-300 bg-white" data-testid="bv-vorschau" />
            : <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-300 text-sm text-slate-500">Vorschau wird erstellt …</div>}
        </div>
      )}

      <div className="mt-8 border-t border-gray-200 pt-5" data-testid="bv-uebersicht">
        <h3 className="text-base font-semibold mb-1">Hinterlegte Vorlagen</h3>
        <p className="text-sm text-gray-600 mb-3">Alle Dokumentarten auf einen Blick. Eine Vorlage anklicken, um sie oben zu bearbeiten und zu speichern.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-gray-500 border-b border-gray-200"><th className="py-2 pr-3 font-medium">Dokumentart</th><th className="py-2 pr-3 font-medium">Vorlage</th><th className="py-2 pr-3 font-medium">Wird verwendet</th><th className="py-2 font-medium text-right">Aktionen</th></tr></thead>
            <tbody>
              {VORLAGE_ARTEN.map((a) => {
                const g = satz[a];
                return (
                  <tr key={a} className={`border-b border-gray-100 ${a === art ? 'bg-blue-50' : ''}`} data-testid="bv-zeile">
                    <td className="py-2 pr-3"><button type="button" className="text-left font-medium text-blue-700 hover:underline" onClick={() => oeffne(a, false)}>{VORLAGE_ART_LABEL[a]}</button></td>
                    <td className="py-2 pr-3">{g ? <span className="inline-block rounded px-2 py-0.5 text-xs bg-green-100 text-green-800">hinterlegt</span> : <span className="inline-block rounded px-2 py-0.5 text-xs bg-slate-100 text-slate-600">nicht hinterlegt</span>}</td>
                    <td className="py-2 pr-3 text-gray-700">{!g ? '—' : g.einsatz === 'immer' ? 'immer' : g.einsatz === 'nie' ? 'nie' : `automatisch: ${REGEL_TEXT[a]}`}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <button type="button" className="ml-2 px-2 py-1 text-xs rounded-md border border-gray-300 hover:bg-gray-50" onClick={() => oeffne(a, false)}>{g ? 'Bearbeiten' : 'Anlegen'}</button>
                      {hatVorschau(a) && <button type="button" className="ml-2 px-2 py-1 text-xs rounded-md border border-gray-300 hover:bg-gray-50" onClick={() => oeffne(a, true)}>Vorschau</button>}
                      {g && <button type="button" disabled={!!arbeitet} className="ml-2 px-2 py-1 text-xs rounded-md border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50" onClick={() => void entferne(a)}>Entfernen</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
