'use client';

import { useMemo, useState } from 'react';
import { Plus, Trash2, Ruler, FileText } from 'lucide-react';
import { parseBetrag, normalisiereNachtraege, nachtragNummer } from '@/lib/nachtrag';
import { abschnitteAusSchritt2, berechneAufmass } from '@/lib/aufmassblatt-pdf';
import {
  type Zwischenaufmass, normalisiereZwischenaufmasse, neuesZwischenaufmass, loescheZwischenaufmass,
  neuesZwischenaufmassJePosition, positionsTitel, zaZeilen, aktuellerStandJePosition, type ZaPositionEingabe,
  zwischenaufmassNr, neueMengeM2, aktuellerStandM2, restmengeM2, ueberabgerechnetM2, istRueckgang, bisherAbgerechneteM2,
  nurAbschnitt, abschnittsNamen, abschnittVon, normAbschnitt,
} from '@/lib/zwischenaufmass';
import { berechneFeldmass, normalisiereFeldmass } from '@/lib/feldmass';
import { standAusFeldmass, vorbelegungAusVorherigem, flaecheStand, felderStehen, feldKey } from '@/lib/feldmass-stand';
import { erzeugeZwischenaufmassPdf, zwischenaufmassPdfDateiname, type AufmassAnsicht } from '@/lib/zwischenaufmass-pdf';

// ============================================================
// SCAFFOLD OS – Zwischenaufmaß je Stichtag (Kundenseite, beim Auftrag)
// Kumuliertes Aufmaß: je Stichtag die GESAMT bis dahin gestellte Fläche.
// Abgerechnet wird nur die neue Menge – über „Rechnung aus Auftrag“ →
// Abschlagsrechnung → „nach Zwischenaufmaß“. Gespeichert in
// projects.data.zwischenaufmasse (bestehende PATCH-Route, kein SQL).
// ============================================================

interface Props {
  project: { id: string; name: string | null; adresse: string | null; data: any };
}

const heute = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD (lokal)
const fmt = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const datumDe = (iso: string) => { const d = new Date(iso + 'T12:00:00'); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('de-DE'); };
const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]';

export default function ZwischenaufmassBlock({ project }: Props) {
  const [liste, setListe] = useState<Zwischenaufmass[]>(() => normalisiereZwischenaufmasse(project.data?.zwischenaufmasse));
  const [offen, setOffen] = useState(false);
  const [form, setForm] = useState({ stichtag: heute(), flaeche: '', notiz: '', abschnitt: '' });
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);

  const aufmassZeilen = useMemo(() => berechneAufmass(abschnitteAusSchritt2(project.data?.step2)).zeilen, [project.data]);
  const gesamtAufmass = useMemo(() => berechneAufmass(abschnitteAusSchritt2(project.data?.step2)).gesamtM2, [project.data]);
  const [modus, setModus] = useState<'flaeche' | 'positionen' | 'felder'>('flaeche');
  // Feldmaß aus dem Aufmaß (Schritt 2): je Teilabrechnung die Felder abhaken, die bis zum Stichtag stehen
  const feldmass = useMemo(() => normalisiereFeldmass(project.data?.step2?.feldmass), [project.data]);
  const feldmassErg = useMemo(() => berechneFeldmass(feldmass), [feldmass]);
  const [haken, setHaken] = useState<Set<string>>(new Set());
  const hakenStand = useMemo(() => standAusFeldmass(feldmass, (k) => haken.has(k)), [feldmass, haken]);
  function aufFelder() {
    const vorher = [...nurAbschnitt(liste, form.abschnitt)].filter((x) => x.feldmass).sort((a, b) => a.nr - b.nr).pop();
    setHaken(vorbelegungAusVorherigem(feldmass, vorher?.feldmass));
    setModus('felder'); setOffen(true);
  }
  const schalte = (k: string) => setHaken((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const schalteSeite = (si: number, an: boolean) => setHaken((h) => {
    const n = new Set(h); const sz = feldmassErg.seiten[si];
    sz.zeilen.forEach((_, i) => { if (an) n.add(feldKey(si, 'f', i)); else n.delete(feldKey(si, 'f', i)); });
    sz.konsolen.forEach((_, i) => { if (an) n.add(feldKey(si, 'k', i)); else n.delete(feldKey(si, 'k', i)); });
    return n;
  });
  type Zeile = { posNr: string; bezeichnung: string; einheit: string; einzelpreis: string; menge: string; key?: string; vertrag: string; nachtragMenge: string; nachtragId: string };
  const [zeilen, setZeilen] = useState<Zeile[]>([]);
  const leereZeile = (): Zeile => ({ posNr: '', bezeichnung: '', einheit: 'm²', einzelpreis: '', menge: '', vertrag: '', nachtragMenge: '', nachtragId: '' });
  const bestaetigteNachtraege = useMemo(() => normalisiereNachtraege(project.data?.nachtraege).filter((n) => n.status === 'bestaetigt'), [project.data]);
  /** Vorbelegung: Positionen des letzten Zwischenaufmaßes (mit dem letzten Stand), sonst die Abschnitte des Aufmaßblatts. */
  function vorbelegen(abschnitt: string = form.abschnitt) {
    const stand = [...aktuellerStandJePosition(nurAbschnitt(liste, abschnitt)).values()];
    if (stand.length) return stand.filter((p) => p.menge > 0).map((p): Zeile => ({ key: p.key, posNr: p.posNr || '', bezeichnung: p.bezeichnung, einheit: p.einheit, einzelpreis: String(p.einzelpreis).replace('.', ','), menge: String(p.menge).replace('.', ','), vertrag: p.vertragsmenge ? String(p.vertragsmenge).replace('.', ',') : '', nachtragMenge: p.nachtragMenge ? String(p.nachtragMenge).replace('.', ',') : '', nachtragId: p.nachtragId || '' }));
    const fp = String(project.data?.festpreisProM2 ?? '').replace('.', ',');
    const z = aufmassZeilen.map((a): Zeile => ({ posNr: '', bezeichnung: `Gerüst ${a.bezeichnung}`, einheit: 'm²', einzelpreis: project.data?.preisModus === 'festpreis' ? fp : '', menge: '', vertrag: '', nachtragMenge: '', nachtragId: '' }));
    return z.length ? z : [leereZeile()];
  }
  function aufPositionen() { setModus('positionen'); setZeilen(vorbelegen()); setOffen(true); }
  const setZeile = (i: number, f: keyof Zeile, v: string) => setZeilen((l) => l.map((z, k) => (k === i ? { ...z, [f]: v } : z)));
  // Zahlen und Vorbelegung gelten für den gewählten Bauabschnitt (leer = ganzer Auftrag ohne Abschnitt)
  const listeAbschnitt = nurAbschnitt(liste, form.abschnitt);
  const abschnitte = abschnittsNamen(liste);
  const letzte = aktuellerStandM2(listeAbschnitt);
  const abgerechnet = bisherAbgerechneteM2(listeAbschnitt);
  const rest = restmengeM2(listeAbschnitt);
  const ueber = ueberabgerechnetM2(listeAbschnitt);
  /** Wechsel des Bauabschnitts: unberührte Positionsliste neu vorbelegen (bereits eingetippte Mengen bleiben unangetastet). */
  function setzeAbschnitt(a: string) {
    setForm((f) => ({ ...f, abschnitt: a }));
    if (modus === 'positionen' && zeilen.every((z) => !z.menge.trim())) setZeilen(vorbelegen(a));
  }

  /** Frischen Stand lesen, ändern, zurückschreiben (ein veralteter Stand überschreibt nichts). */
  async function speichere(aendere: (aktuell: Zwischenaufmass[]) => Zwischenaufmass[]): Promise<Zwischenaufmass[]> {
    const gRes = await fetch(`/api/projects?id=${project.id}`);
    const gJson = await gRes.json();
    if (!gRes.ok || !gJson.success) throw new Error(gJson.error || 'Auftrag konnte nicht geladen werden');
    const neu = aendere(normalisiereZwischenaufmasse(gJson.project?.data?.zwischenaufmasse));
    const pRes = await fetch('/api/projects', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: project.id, data: { zwischenaufmasse: neu } }),
    });
    const pJson = await pRes.json().catch(() => ({}));
    if (!pRes.ok || pJson.success === false) throw new Error(pJson.error || 'Speichern fehlgeschlagen');
    setListe(neu);
    return neu;
  }

  async function anlegen() {
    const flaeche = parseBetrag(form.flaeche);
    setLaeuft(true); setMeldung(null);
    try {
      let fehler: string | null = null;
      await speichere((aktuell) => {
        const r = neuesZwischenaufmass(aktuell, { stichtag: form.stichtag, flaecheM2: flaeche, notiz: form.notiz, abschnitt: form.abschnitt }, crypto.randomUUID());
        if (!r.ok) { fehler = r.fehler; return aktuell; }
        return [...aktuell, r.eintrag];
      });
      if (fehler) { setMeldung({ ok: false, text: fehler }); return; }
      setForm((f) => ({ stichtag: heute(), flaeche: '', notiz: '', abschnitt: f.abschnitt }));
      setOffen(false);
      setMeldung({ ok: true, text: 'Zwischenaufmaß gespeichert.' });
    } catch (e: any) {
      setMeldung({ ok: false, text: e?.message || 'Fehler beim Speichern' });
    } finally {
      setLaeuft(false);
    }
  }

  async function anlegenAusFeldern() {
    setLaeuft(true); setMeldung(null);
    try {
      let fehler: string | null = null;
      const stand = standAusFeldmass(feldmass, (k) => haken.has(k));
      await speichere((aktuell) => {
        const r = neuesZwischenaufmass(aktuell, { stichtag: form.stichtag, flaecheM2: flaecheStand(stand), notiz: form.notiz, abschnitt: form.abschnitt, feldmass: stand }, crypto.randomUUID());
        if (!r.ok) { fehler = r.fehler; return aktuell; }
        return [...aktuell, r.eintrag];
      });
      if (fehler) { setMeldung({ ok: false, text: fehler }); return; }
      setForm((f) => ({ stichtag: heute(), flaeche: '', notiz: '', abschnitt: f.abschnitt })); setOffen(false); setModus('flaeche');
      setMeldung({ ok: true, text: 'Zwischenaufmaß aus dem Feldmaß gespeichert.' });
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Fehler beim Speichern' }); }
    finally { setLaeuft(false); }
  }

  async function anlegenJePosition() {
    setLaeuft(true); setMeldung(null);
    try {
      let fehler: string | null = null;
      const eingabe: ZaPositionEingabe[] = zeilen.map((z) => ({ key: z.key, posNr: z.posNr.trim() || undefined, bezeichnung: z.bezeichnung, einheit: z.einheit, einzelpreis: parseBetrag(z.einzelpreis), menge: parseBetrag(z.menge), vertragsmenge: z.vertrag.trim() ? parseBetrag(z.vertrag) : undefined, nachtragMenge: z.nachtragMenge.trim() ? parseBetrag(z.nachtragMenge) : 0, nachtragId: z.nachtragId || undefined }));
      await speichere((aktuell) => {
        const r = neuesZwischenaufmassJePosition(aktuell, { stichtag: form.stichtag, positionen: eingabe, notiz: form.notiz, abschnitt: form.abschnitt }, crypto.randomUUID());
        if (!r.ok) { fehler = r.fehler; return aktuell; }
        return [...aktuell, r.eintrag];
      });
      if (fehler) { setMeldung({ ok: false, text: fehler }); return; }
      setForm((f) => ({ stichtag: heute(), flaeche: '', notiz: '', abschnitt: f.abschnitt })); setOffen(false); setModus('flaeche');
      setMeldung({ ok: true, text: 'Zwischenaufmaß gespeichert.' });
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Fehler beim Speichern' }); }
    finally { setLaeuft(false); }
  }

  /** PDF je Zwischenaufmaß: Einzelaufmaß (nur diese Periode) oder kumuliertes Aufmaß. Wird heruntergeladen, nichts am Auftrag verändert. */
  async function pdf(z: Zwischenaufmass, ansicht: AufmassAnsicht) {
    setLaeuft(true); setMeldung(null);
    try {
      let firma: { name?: string; street?: string; zip?: string; city?: string } | null = null;
      try {
        const j = await (await fetch('/api/company')).json();
        if (j?.company) firma = { name: j.company.company_name, street: j.company.street, zip: j.company.zip, city: j.company.city };
      } catch { /* Firmendaten sind optional, das PDF funktioniert auch ohne */ }
      const doc = erzeugeZwischenaufmassPdf({ kunde: project.name || '', adresse: project.adresse || '', z, liste, ansicht, firma });
      doc.save(zwischenaufmassPdfDateiname(zwischenaufmassNr(z), ansicht, z.stichtag));
    } catch (e: any) { setMeldung({ ok: false, text: e?.message || 'PDF konnte nicht erstellt werden' }); }
    finally { setLaeuft(false); }
  }

  async function loeschen(z: Zwischenaufmass) {
    if (z.rechnungId) return;
    if (!window.confirm(`Zwischenaufmaß ${zwischenaufmassNr(z)} wirklich löschen?`)) return;
    setLaeuft(true); setMeldung(null);
    try { await speichere((a) => loescheZwischenaufmass(a, z.id)); }
    catch (e: any) { setMeldung({ ok: false, text: e?.message || 'Fehler' }); }
    finally { setLaeuft(false); }
  }

  return (
    <div className="rounded-lg border border-black/10 bg-[#fafafa] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[#1d1d1f] flex items-center gap-1.5"><Ruler className="h-3.5 w-3.5 text-[#e8590c]" /> Zwischenaufmaß (kumuliert je Stichtag)</p>
        <span className="flex items-center gap-3">
          <button onClick={() => { setModus('flaeche'); setOffen((o) => !o) }} className="flex items-center gap-1 text-[11px] text-[#e8590c] font-semibold hover:underline">
            <Plus className="h-3 w-3" /> Gesamtfläche erfassen
          </button>
          {feldmassErg.felderAnzahl > 0 && (
            <button onClick={aufFelder} data-testid="za-aus-feldmass" className="flex items-center gap-1 text-[11px] text-[#e8590c] font-semibold hover:underline">
              <Plus className="h-3 w-3" /> Felder abhaken (Feldmaß)
            </button>
          )}
          <button onClick={aufPositionen} data-testid="za-je-position" className="flex items-center gap-1 text-[11px] text-[#e8590c] font-semibold hover:underline">
            <Plus className="h-3 w-3" /> Je Position erfassen
          </button>
        </span>
      </div>
      <p className="text-[11px] text-[#86868b]">Trage zum Stichtag die <b>gesamte</b> bis dahin gestellte Fläche ein. Abgerechnet wird nur die neue Menge seit dem letzten abgerechneten Stand. Abrechnung: „Rechnung aus Auftrag“ → Abschlagsrechnung → nach Zwischenaufmaß.</p>

      {liste.length > 0 && (
        <div className="grid grid-cols-3 gap-2 text-center text-[11px]" data-testid="za-bilanz">
          <div className="rounded-lg bg-white border border-black/10 p-2"><p className="text-[#86868b]">Aktueller Stand</p><p className="font-semibold text-[#1d1d1f]">{fmt(letzte)} m²</p></div>
          <div className="rounded-lg bg-white border border-black/10 p-2"><p className="text-[#86868b]">Abgerechnet</p><p className="font-semibold text-[#1d1d1f]">{fmt(abgerechnet)} m²</p></div>
          <div className="rounded-lg bg-white border border-black/10 p-2"><p className="text-[#86868b]">Noch offen</p><p className="font-semibold text-[#e8590c]">{fmt(rest)} m²</p></div>
        </div>
      )}
      {ueber > 0 && (
        <p className="text-[11px] text-red-600" data-testid="za-ueberabrechnung">⚠️ Es sind {fmt(ueber)} m² mehr abgerechnet, als aktuell gestellt sind (Rückbau/Korrektur). Bitte Gutschrift oder Korrektur der Abrechnung prüfen.</p>
      )}
      {liste.length === 0 ? (
        <p className="text-[11px] text-[#86868b]">Noch kein Zwischenaufmaß erfasst.</p>
      ) : (
        <ul className="divide-y divide-black/5 rounded-lg border border-black/10 bg-white text-xs">
          {liste.map((z) => (
            <li key={z.id} className="flex items-start gap-2 px-3 py-2">
              <div className="flex-1">
                <p className="font-medium text-[#1d1d1f]">{zwischenaufmassNr(z)} · Stichtag {datumDe(z.stichtag)} · kumuliert {fmt(z.flaecheM2)} m²{abschnittVon(z) ? <span className="ml-1 rounded bg-[#e8590c]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#e8590c]" data-testid="za-abschnitt-badge">{abschnittVon(z)}</span> : null}{istRueckgang(z, liste) ? <span className="ml-1 text-amber-700">(Rückgang)</span> : null}</p>
                <p className="text-[11px] text-[#86868b]">
                  {z.rechnungId
                    ? `Abgerechnet mit ${z.rechnungNr || 'Rechnung'}${z.abgerechnetAm ? ` am ${datumDe(z.abgerechnetAm)}` : ''}`
                    : `Noch nicht abgerechnet · neue Menge ${fmt(Math.max(0, neueMengeM2(z, liste)))} m²`}
                  {z.notiz ? ` · ${z.notiz}` : ''}
                </p>
                {z.feldmass && <p className="text-[11px] text-[#86868b]" data-testid="za-feldmass-info">Feldmaß: {felderStehen(z.feldmass)} Felder stehen</p>}
                {z.positionen && z.positionen.length > 0 && (
                  <table className="mt-1 w-full text-[11px] tabular-nums" data-testid="za-positionen">
                    <thead><tr className="text-left text-[#86868b]"><th className="font-normal">Position</th><th className="font-normal text-right">Vertrag</th><th className="font-normal text-right">kumuliert</th><th className="font-normal text-right">schon abgerechnet</th><th className="font-normal text-right">neu</th></tr></thead>
                    <tbody>
                      {zaZeilen(z, liste).map((r) => (
                        <tr key={r.key} className={r.zuViel > 0 ? 'text-red-600' : ''}>
                          <td>{positionsTitel(r)}</td><td className="text-right">{r.vertragsmenge ? `${fmt(r.vertragsmenge)} ${r.einheit}` : '–'}{r.nachtragMenge ? <span className="text-[#86868b]" data-testid="za-nachtragmenge"> + {fmt(r.nachtragMenge)} Nachtrag</span> : null}</td><td className="text-right">{fmt(r.menge)} {r.einheit}{r.mehrmenge > 0 ? <span className="text-amber-700" data-testid="za-mehrmenge"> (Mehrmenge {fmt(r.mehrmenge)})</span> : null}</td><td className="text-right">{z.rechnungId ? "–" : fmt(r.bisher)}</td>
                          <td className="text-right">{z.rechnungId ? '–' : fmt(r.neu)}{r.zuViel > 0 ? ` (${fmt(r.zuViel)} zu viel abgerechnet)` : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <span className="flex flex-col gap-1">
                <button onClick={() => pdf(z, 'einzel')} disabled={laeuft} data-testid={`za-pdf-einzel-${z.nr}`} className="flex items-center gap-1 text-[11px] text-[#e8590c] font-semibold hover:underline disabled:opacity-50"><FileText className="h-3 w-3" /> PDF Einzel</button>
                <button onClick={() => pdf(z, 'kumuliert')} disabled={laeuft} data-testid={`za-pdf-kumuliert-${z.nr}`} className="flex items-center gap-1 text-[11px] text-[#e8590c] font-semibold hover:underline disabled:opacity-50"><FileText className="h-3 w-3" /> PDF kumuliert</button>
              </span>
              {!z.rechnungId && (
                <button onClick={() => loeschen(z)} disabled={laeuft} aria-label={`${zwischenaufmassNr(z)} löschen`} className="p-1 rounded hover:bg-black/5 disabled:opacity-50">
                  <Trash2 className="h-3.5 w-3.5 text-[#86868b]" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {offen && modus === 'felder' && (
        <div className="rounded-lg bg-white border border-black/10 p-3 space-y-2" data-testid="za-form-felder">
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="block text-[11px] text-[#86868b] mb-1">Bauabschnitt (leer = ganzer Auftrag)</label>
              <input value={form.abschnitt} onChange={(e) => setForm({ ...form, abschnitt: e.target.value })} list="za-abschnitte" maxLength={40} placeholder="z. B. Dach" className={inputCls} />
              <datalist id="za-abschnitte">{abschnitte.map((a) => <option key={a} value={a} />)}</datalist>
            </div>
            <div><label className="block text-[11px] text-[#86868b] mb-1">Stichtag</label><input type="date" value={form.stichtag} onChange={(e) => setForm({ ...form, stichtag: e.target.value })} className={inputCls} /></div>
            <div><label className="block text-[11px] text-[#86868b] mb-1">Notiz (optional)</label><input value={form.notiz} onChange={(e) => setForm({ ...form, notiz: e.target.value })} placeholder="z. B. Straßenseite fertig" className={inputCls} /></div>
          </div>
          <p className="text-[11px] text-[#86868b]">Hake die Felder ab, die <b>bis zum Stichtag stehen</b>. Schon abgerechnete Felder sind vorbelegt. Abgerechnet wird nur, was neu dazukommt.</p>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {feldmassErg.seiten.map((sz, si) => {
              const alleAn = sz.zeilen.every((_, i) => haken.has(feldKey(si, 'f', i))) && sz.konsolen.every((_, i) => haken.has(feldKey(si, 'k', i)));
              return (
                <div key={si} className="rounded-lg border border-black/10 p-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#1d1d1f]">
                    <input type="checkbox" checked={alleAn} onChange={(e) => schalteSeite(si, e.target.checked)} aria-label={`${sz.name} komplett`} />
                    {sz.name} <span className="font-normal text-[#86868b]">({fmt(sz.summeM2)} m²)</span>
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] tabular-nums sm:grid-cols-3">
                    {sz.zeilen.map((z, i) => (
                      <label key={i} className="flex items-center gap-1.5">
                        <input type="checkbox" checked={haken.has(feldKey(si, 'f', i))} onChange={() => schalte(feldKey(si, 'f', i))} data-testid={`za-feld-${si}-${i}`} />
                        {fmt(z.breiteM)} × {fmt(z.hoeheM)} = {fmt(z.flaecheM2)} m²
                      </label>
                    ))}
                    {sz.konsolen.map((k, i) => (
                      <label key={'k' + i} className="flex items-center gap-1.5 text-[#86868b]">
                        <input type="checkbox" checked={haken.has(feldKey(si, 'k', i))} onChange={() => schalte(feldKey(si, 'k', i))} />
                        {k.bezeichnung}: {String(k.anzahl).replace('.', ',')} × {fmt(k.breiteM)} = {fmt(k.lfm)} lfm
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] font-semibold text-[#1d1d1f]" data-testid="za-felder-summe">
            Kumuliert: {felderStehen(hakenStand)} Felder · {fmt(flaecheStand(hakenStand))} m²
            {letzte > 0 ? <span className="font-normal text-[#86868b]"> · letzter Stand {fmt(letzte)} m², neu {fmt(Math.max(0, flaecheStand(hakenStand) - abgerechnet))} m²</span> : null}
          </p>
          <button onClick={anlegenAusFeldern} disabled={laeuft || flaecheStand(hakenStand) <= 0} className="rounded-lg bg-[#e8590c] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">{laeuft ? 'Speichert …' : 'Speichern'}</button>
        </div>
      )}
      {offen && modus === 'positionen' && (
        <div className="rounded-lg bg-white border border-black/10 p-3 space-y-2" data-testid="za-form-positionen">
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="block text-[11px] text-[#86868b] mb-1">Bauabschnitt (z. B. Dach oder Fassade, leer = ganzer Auftrag)</label>
              <input value={form.abschnitt} onChange={(e) => setzeAbschnitt(e.target.value)} list="za-abschnitte" maxLength={40} placeholder="z. B. Dach" className={inputCls} data-testid="za-abschnitt" />
              <datalist id="za-abschnitte">{abschnitte.map((a) => <option key={a} value={a} />)}</datalist>
              <p className="mt-1 text-[11px] text-[#86868b]">Jeder Bauabschnitt hat seine eigene Folge: Mengen, „bisher abgerechnet“ und der letzte Stand werden nur innerhalb desselben Abschnitts verglichen.</p>
            </div>
<div><label className="block text-[11px] text-[#86868b] mb-1">Stichtag</label><input type="date" value={form.stichtag} onChange={(e) => setForm({ ...form, stichtag: e.target.value })} className={inputCls} /></div>
          </div>
          <p className="text-[11px] text-[#86868b]">Kommt dieselbe Leistung (z. B. „Gerüst LK3“) mehrfach mit unterschiedlichen Preisen vor, vergib je Zeile eine eigene <b>Pos.-Nr.</b> aus der Ausschreibung. Trage je Position die <b>gesamte</b> Menge bis zum Stichtag ein (kumuliert). Berechnet wird später nur die Differenz zur bereits abgerechneten Menge. Die <b>Vertragsmenge</b> ist die vereinbarte Menge der Position; wird sie überschritten, erscheint eine Mehrmengen-Warnung. Eine <b>Nachtragsmenge</b> (nur zu einem vom Kunden bestätigten Nachtrag) erweitert die Vertragsmenge und löst keine Mehrmengen-Warnung aus. Eine spätere Änderung von Vertrags- oder Nachtragsmenge braucht eine Notiz. <b>Wichtig:</b> Wird die Menge hier abgerechnet, den zugehörigen Nachtrag nicht zusätzlich als Pauschale in die Schlussrechnung übernehmen.</p>
          <div className="space-y-1">
            {zeilen.map((z, i) => (
              <div key={i} className="grid grid-cols-[70px_1fr_60px_80px_100px_100px_24px] gap-1">
                <input value={z.posNr} onChange={(e) => setZeile(i, 'posNr', e.target.value)} placeholder="Pos.-Nr." className={inputCls} aria-label="Positionsnummer" data-testid={`za-posnr-${i}`} />
                <input value={z.bezeichnung} onChange={(e) => setZeile(i, 'bezeichnung', e.target.value)} placeholder="Position" className={inputCls} aria-label="Position" />
                <input value={z.einheit} onChange={(e) => setZeile(i, 'einheit', e.target.value)} className={inputCls} aria-label="Einheit" />
                <input value={z.einzelpreis} onChange={(e) => setZeile(i, 'einzelpreis', e.target.value)} inputMode="decimal" placeholder="Preis netto" className={inputCls} aria-label="Preis netto" />
                <input value={z.vertrag} onChange={(e) => setZeile(i, 'vertrag', e.target.value)} inputMode="decimal" placeholder="Vertragsmenge" className={inputCls} aria-label="Vertragsmenge" />
                <input value={z.menge} onChange={(e) => setZeile(i, 'menge', e.target.value)} inputMode="decimal" placeholder="Menge kumuliert" className={inputCls} aria-label="Menge kumuliert" />
                <button type="button" onClick={() => setZeilen((l) => l.filter((_, k) => k !== i))} aria-label="Zeile entfernen" className="p-1 rounded hover:bg-black/5"><Trash2 className="h-3.5 w-3.5 text-[#86868b]" /></button>
                {(bestaetigteNachtraege.length > 0 || z.nachtragId) && (
                  <div className="col-span-full flex gap-1 items-center pl-2" data-testid={`za-nachtrag-zeile-${i}`}>
                    <span className="text-[11px] text-[#86868b]">Nachtragsmenge</span>
                    <input value={z.nachtragMenge} onChange={(e) => setZeile(i, 'nachtragMenge', e.target.value)} inputMode="decimal" placeholder="0" className={inputCls + ' max-w-[90px]'} aria-label="Nachtragsmenge" />
                    <select value={z.nachtragId} onChange={(e) => setZeile(i, 'nachtragId', e.target.value)} className={inputCls + ' max-w-[260px]'} aria-label="Nachtrag">
                      <option value="">Nachtrag wählen …</option>
                      {bestaetigteNachtraege.map((n) => <option key={n.id} value={n.id}>{nachtragNummer(n)} · {n.titel}</option>)}
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setZeilen((l) => [...l, leereZeile()])} className="text-[11px] text-[#e8590c] font-semibold hover:underline">+ Position hinzufügen</button>
          <div><label className="block text-[11px] text-[#86868b] mb-1">Notiz / Grund (bei Rückgang oder geänderter Vertragsmenge Pflicht)</label><input value={form.notiz} onChange={(e) => setForm({ ...form, notiz: e.target.value })} placeholder="z. B. Südfassade fertig" className={inputCls} /></div>
          <button onClick={anlegenJePosition} disabled={laeuft} className="rounded-lg bg-[#e8590c] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">{laeuft ? 'Speichert …' : 'Speichern'}</button>
        </div>
      )}
      {offen && modus === 'flaeche' && (
        <div className="rounded-lg bg-white border border-black/10 p-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
<div className="col-span-2">
              <label className="block text-[11px] text-[#86868b] mb-1">Bauabschnitt (z. B. Dach oder Fassade, leer = ganzer Auftrag)</label>
              <input value={form.abschnitt} onChange={(e) => setzeAbschnitt(e.target.value)} list="za-abschnitte" maxLength={40} placeholder="z. B. Dach" className={inputCls} data-testid="za-abschnitt" />
              <datalist id="za-abschnitte">{abschnitte.map((a) => <option key={a} value={a} />)}</datalist>
              <p className="mt-1 text-[11px] text-[#86868b]">Jeder Bauabschnitt hat seine eigene Folge: Mengen, „bisher abgerechnet“ und der letzte Stand werden nur innerhalb desselben Abschnitts verglichen.</p>
            </div>
            <div>
              <label className="block text-[11px] text-[#86868b] mb-1">Stichtag</label>
              <input type="date" value={form.stichtag} onChange={(e) => setForm({ ...form, stichtag: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] text-[#86868b] mb-1">Gesamtfläche bis Stichtag (m², kumuliert)</label>
              <input value={form.flaeche} onChange={(e) => setForm({ ...form, flaeche: e.target.value })} inputMode="decimal" placeholder="z. B. 350" className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-[#86868b] mb-1">Notiz (optional)</label>
            <input value={form.notiz} onChange={(e) => setForm({ ...form, notiz: e.target.value })} placeholder="z. B. Südfassade fertig" className={inputCls} />
          </div>
          <p className="text-[11px] text-[#86868b]">
            {letzte > 0 ? `Letzter Stand: ${fmt(letzte)} m². ` : ''}
            {gesamtAufmass > 0 ? `Gesamtaufmaß laut Aufmaßblatt: ${fmt(gesamtAufmass)} m².` : ''}
          </p>
          <button onClick={anlegen} disabled={laeuft} className="rounded-lg bg-[#e8590c] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">{laeuft ? 'Speichert …' : 'Speichern'}</button>
        </div>
      )}
      {meldung && <p className={`text-[11px] ${meldung.ok ? 'text-emerald-700' : 'text-red-600'}`}>{meldung.ok ? '✅' : '❌'} {meldung.text}</p>}
    </div>
  );
}
