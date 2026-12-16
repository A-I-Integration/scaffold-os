'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { bedingungenDerFirma, waehleBedingung, type Zahlungsbedingung } from '@/lib/zahlungsbedingungen';
import { centZuEuro, preisMitNachlass, verkaufSummen, type VerkaufPosition, type VerkaufUnterposition } from '@/lib/materialverkauf';
import { holePdfZeilen } from '@/lib/fremdangebot-pdftext';
import { leseHerstellerangebot, zuVerkaufsPositionen } from '@/lib/herstellerangebot-lesen';
import { artVon, darfAbrechnen, verkaufStatusText, ANGEBOT_TEXT, type AngebotStand } from '@/lib/herstellerverkauf';
import MaterialAngebotPanel from '@/components/kunden/MaterialAngebotPanel';

// ============================================================
// SCAFFOLD OS – Lager, Reiter „Materialverkauf" (Phase 147)
// Entwurf mit Kunde, Material und Preisen. Ausgebucht wird erst mit „Rechnung erstellen und ausbuchen".
// ============================================================

interface Artikel { id: string; sku: string; name: string; unit: string; quantity: number; unit_price?: number | null }
interface Kunde { id: string; name: string; email?: string | null; contact_person: string | null; street: string | null; zip: string | null; city: string | null; zahlungsbedingung_id?: string | null }
interface Ort { id: string; schluessel: string; name: string; typ: string }
interface Verkauf {
  id: string; nummer: string; status: 'entwurf' | 'abrechnung' | 'abgerechnet'; customer_id: string | null; customer_name: string; customer_address: string | null; ansprechpartner: string | null
  verkaufsdatum: string; lagerort_id: string | null; uebergabe: string; zahlungsziel_tage: number; bemerkung: string | null; tax_rate: number
  positions: VerkaufPosition[]; netto: number; ust: number; brutto: number; invoice_number: string | null
  art?: string; angebot_status?: string | null; lieferzeit?: string | null; hinweise?: string | null
}
// ohneLager: Material direkt vom Hersteller, nicht im Lager. Mit Listenpreis ergibt sich der Einzelpreis aus Listenpreis und Nachlass (in %).
interface Zeile { inventory_id: string; sku: string; bezeichnung: string; einheit: string; menge: string; preis: string; hinweis?: string; ohneLager?: boolean; liste?: string; nachlass?: string; ek?: number; alternativ?: boolean; hpos?: string; unter?: VerkaufUnterposition[]; beschreibung?: string }
const mitListe = (z: Zeile) => !!z.ohneLager && !!z.liste && z.liste.trim() !== '' && Number.isFinite(zahl(z.liste));
const zeilePreis = (z: Zeile): number => {
  if (mitListe(z)) { const n = zahl(z.nachlass ?? '0'); return preisMitNachlass(zahl(z.liste!), Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0); }
  return zahl(z.preis);
};

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const datum = (d: string) => d.split('-').reverse().join('.');
const zahl = (t: string) => { const n = Number(t.replace(/\./g, '').replace(',', '.')); return t.trim() === '' || !Number.isFinite(n) ? NaN : n; };
const feld = 'border rounded-lg px-2 py-1.5 bg-white text-sm';
const heute = () => new Date().toISOString().slice(0, 10);

/** Einbettung in die Kundenakte: genau ein Verkauf (oder ein neuer für diesen Kunden), ohne Verkaufshistorie. */
export interface Einbettung {
  verkaufId: string | null
  kunde: { id: string; name: string; adresse: string; ansprech?: string | null }
  /** Nach Speichern/Abrechnen mit der Verkaufs-ID, nach Verwerfen mit null. */
  onGeaendert?: (verkaufId: string | null) => void
  /** Rechnung wurde gerade erstellt bzw. „Zur Rechnung“ geklickt: dorthin wechseln (PDF, Drucken, Bearbeiten, Senden, Zahlung). */
  onRechnung?: () => void
}

/** art = 'hersteller': eigener Bereich „Herstellerverkauf“ (Material direkt vom Hersteller): erst Angebot, nach der Annahme die Rechnung. Ohne art: Materialverkauf im Lager. */
export default function MaterialverkaufTab({ einbettung, art }: { einbettung?: Einbettung; art?: 'hersteller' } = {}) {
  const hersteller = art === 'hersteller';
  const [angebot, setAngebot] = useState<AngebotStand>(null);
  const [lieferzeit, setLieferzeit] = useState('');
  const [hinweise, setHinweise] = useState('');
  const [liste, setListe] = useState<Verkauf[]>([]);
  const [artikel, setArtikel] = useState<Artikel[]>([]);
  const [kunden, setKunden] = useState<Kunde[]>([]);
  // Zahlungsbedingungen der Firma: bei der Kundenwahl wird das Zahlungsziel der Bedingung des Kunden vorbelegt
  const [bedingungen, setBedingungen] = useState<Zahlungsbedingung[]>([]);
  useEffect(() => { fetch('/api/company').then((r) => r.json()).then((j) => setBedingungen(bedingungenDerFirma(j?.company))).catch(() => {}); }, []);
  const [orte, setOrte] = useState<Ort[]>([]);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [bereit, setBereit] = useState(false);
  const [gestartet, setGestartet] = useState(false);
  const [offen, setOffen] = useState<string | 'neu' | null>(null);

  // Formular
  const [id, setId] = useState<string | null>(null);
  const [status, setStatus] = useState<Verkauf['status']>('entwurf');
  const [nummer, setNummer] = useState('');
  const [rechnungNr, setRechnungNr] = useState<string | null>(null);
  const [kundeId, setKundeId] = useState('');
  const [kundeName, setKundeName] = useState('');
  const [kundeAdresse, setKundeAdresse] = useState('');
  const [ansprech, setAnsprech] = useState('');
  const [vdatum, setVdatum] = useState(heute());
  const [ortId, setOrtId] = useState('');
  const [uebergabe, setUebergabe] = useState('abholung');
  const [ziel, setZiel] = useState('14');
  const [ust, setUst] = useState('19');
  const [bemerkung, setBemerkung] = useState('');
  const [zeilen, setZeilen] = useState<Zeile[]>([]);
  const [allgNachlass, setAllgNachlass] = useState('0');
  const [liest, setLiest] = useState(false);
  const [suche, setSuche] = useState('');
  const [bestaetigen, setBestaetigen] = useState(false);
  const [neuerKunde, setNeuerKunde] = useState(false);
  const [nk, setNk] = useState({ name: '', contact_person: '', street: '', zip: '', city: '', email: '', phone: '', ust_id: '' });

  const laden = useCallback(async () => {
    const [v, a, k, o] = await Promise.all([
      fetch(hersteller ? '/api/materialverkauf?art=hersteller' : '/api/materialverkauf').then((r) => r.json()).catch(() => ({})),
      hersteller ? Promise.resolve({}) : fetch('/api/inventory').then((r) => r.json()).catch(() => ({})),
      fetch('/api/kunden').then((r) => r.json()).catch(() => ({})),
      hersteller ? Promise.resolve({}) : fetch('/api/lager/orte').then((r) => r.json()).catch(() => ({})),
    ]);
    // Der Lager-Reiter zeigt nur Lager-Verkäufe; der Herstellerverkauf hat seinen eigenen Bereich
    if (v.success) setListe(hersteller ? v.verkaeufe : (v.verkaeufe as Verkauf[]).filter((x) => artVon(x.art) !== 'hersteller')); else setMeldung({ ok: false, text: v.error || 'Der Materialverkauf konnte nicht geladen werden.' });
    if (a.success) setArtikel(a.items);
    if (k.success) setKunden(k.kunden);
    if (o.success) setOrte(o.orte.filter((x: Ort) => ['standort', 'lagerbereich', 'lagerplatz'].includes(x.typ)));
    setBereit(true);
  }, [hersteller]);
  useEffect(() => { void laden(); }, [laden]);

  const neu = () => {
    setId(null); setStatus('entwurf'); setAngebot(null); setLieferzeit(''); setHinweise(''); setNummer(''); setRechnungNr(null); setKundeId(''); setKundeName(''); setKundeAdresse(''); setAnsprech(''); setVdatum(heute());
    setOrtId(orte.find((o) => o.schluessel === 'HAUPTLAGER')?.id ?? ''); setUebergabe('abholung'); setZiel('14'); setUst('19'); setBemerkung(''); setZeilen([]); setSuche(''); setAllgNachlass('0');
    setBestaetigen(false); setNeuerKunde(false); setOffen('neu'); setMeldung(null);
  };
  const oeffnen = (v: Verkauf) => {
    setId(v.id); setStatus(v.status); setAngebot((v.angebot_status ?? null) as AngebotStand); setNummer(v.nummer); setRechnungNr(v.invoice_number); setKundeId(v.customer_id ?? ''); setKundeName(v.customer_name); setKundeAdresse(v.customer_address ?? '');
    setAnsprech(v.ansprechpartner ?? ''); setVdatum(v.verkaufsdatum); setOrtId(v.lagerort_id ?? ''); setUebergabe(v.uebergabe); setZiel(String(v.zahlungsziel_tage)); setUst(String(Number(v.tax_rate)));
    setBemerkung(v.bemerkung ?? ''); setZeilen(v.positions.map((p) => ({ inventory_id: p.inventory_id, sku: p.sku, bezeichnung: p.bezeichnung, einheit: p.einheit, menge: String(p.menge).replace('.', ','), preis: String(p.einzelpreis).replace('.', ','), ...(p.ohne_lager ? { ohneLager: true, liste: p.listenpreis !== undefined ? String(p.listenpreis).replace('.', ',') : '', nachlass: p.nachlass !== undefined ? String(p.nachlass).replace('.', ',') : '', ek: p.ek_betrag } : {}), ...(p.alternativ ? { alternativ: true } : {}), ...(p.hersteller_pos ? { hpos: p.hersteller_pos } : {}), ...(p.unterpositionen?.length ? { unter: p.unterpositionen } : {}), ...(p.beschreibung ? { beschreibung: p.beschreibung } : {}) })));
    setLieferzeit(v.lieferzeit ?? ''); setHinweise(v.hinweise ?? '');
    setSuche(''); setBestaetigen(false); setNeuerKunde(false); setOffen(v.id); setMeldung(null);
  };

  // Eingebettet: den gewünschten Verkauf öffnen (oder einen neuen für den Kunden anlegen), sobald Artikel, Orte und Verkäufe geladen sind.
  useEffect(() => {
    if (!einbettung || !bereit || gestartet) return;
    setGestartet(true);
    const v = einbettung.verkaufId ? liste.find((x) => x.id === einbettung.verkaufId) : undefined;
    if (v) { oeffnen(v); return; }
    neu();
    if (einbettung.verkaufId) { setMeldung({ ok: false, text: 'Dieser Materialverkauf wurde nicht gefunden.' }); return; }
    const k = einbettung.kunde;
    setKundeId(k.id); setKundeName(k.name); setKundeAdresse(k.adresse); setAnsprech(k.ansprech ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [einbettung, bereit, gestartet, liste]);

  const gewaehlt = (kid: string) => {
    setKundeId(kid);
    const k = kunden.find((x) => x.id === kid);
    if (k) { const b = waehleBedingung(bedingungen, k.zahlungsbedingung_id); if (b) setZiel(String(b.zielTage)); setKundeName(k.name); setKundeAdresse([k.street, [k.zip, k.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')); if (k.contact_person && !ansprech) setAnsprech(k.contact_person); }
  };
  const kundeAnlegen = async () => {
    const r = await fetch('/api/kunden', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...nk, kundenart: 'material' }) });
    const j = await r.json().catch(() => ({}));
    if (!j.success) { setMeldung({ ok: false, text: j.error || 'Der Kunde konnte nicht angelegt werden.' }); return; }
    const k: Kunde = j.kunde ?? j.customer;
    if (k?.id) { setKunden((l) => (l.some((x) => x.id === k.id) ? l : [...l, k])); setKundeId(k.id); setKundeName(k.name); setKundeAdresse([k.street, [k.zip, k.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')); if (k.contact_person) setAnsprech(k.contact_person); }
    setNeuerKunde(false); setNk({ name: '', contact_person: '', street: '', zip: '', city: '', email: '', phone: '', ust_id: '' }); setMeldung({ ok: true, text: 'Kunde angelegt.' });
  };

  const treffer = useMemo(() => {
    const q = suche.trim().toLowerCase();
    if (q.length < 2) return [];
    const schon = new Set(zeilen.map((z) => z.inventory_id));
    return artikel.filter((a) => !schon.has(a.id) && (a.name.toLowerCase().includes(q) || a.sku.toLowerCase().includes(q))).slice(0, 8);
  }, [suche, artikel, zeilen]);
  const hinzu = (a: Artikel) => { setZeilen((l) => [...l, { inventory_id: a.id, sku: a.sku, bezeichnung: a.name, einheit: a.unit || 'Stk.', menge: '', preis: '', hinweis: a.unit_price ? `Lagerpreis ${eur(Number(a.unit_price))}` : undefined }]); setSuche(''); };
  const nachlassZahl = () => { const n = zahl(allgNachlass); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0; };
  const ohneLagerHinzu = () => setZeilen((l) => [...l, { inventory_id: '', ohneLager: true, sku: '', bezeichnung: '', einheit: 'Stk.', menge: '', preis: '', liste: '', nachlass: String(nachlassZahl()).replace('.', ',') }]);
  const nachlassAufAlle = () => setZeilen((l) => l.map((z) => (z.ohneLager && z.liste ? { ...z, nachlass: String(nachlassZahl()).replace('.', ',') } : z)));
  const herstellerEinlesen = async (datei: File | undefined) => {
    if (!datei) return;
    setLiest(true); setMeldung(null);
    try {
      const erg = leseHerstellerangebot(await holePdfZeilen(datei));
      if (erg.positionen.length === 0) { setMeldung({ ok: false, text: erg.warnungen[0] || 'Es wurden keine Positionen erkannt. Bitte von Hand eintragen.' }); return; }
      if (erg.lieferzeit) setLieferzeit(erg.lieferzeit);
      if (erg.hinweise.length) setHinweise((alt) => [...new Set([...alt.split('\n').filter(Boolean), ...erg.hinweise])].join('\n'));
      const neue = zuVerkaufsPositionen(erg, nachlassZahl());
      const euroText = (n: number | undefined) => (n === undefined ? '' : String(n).replace('.', ','));
      setZeilen((l) => [...l, ...neue.map((p): Zeile => ({
        inventory_id: '', ohneLager: true, sku: p.sku, bezeichnung: p.bezeichnung, einheit: p.einheit, menge: String(p.menge).replace('.', ','),
        // Nebenkosten (Fracht) haben keinen Listenpreis und keinen Nachlass: Einzelpreis fest
        preis: euroText(p.einzelpreis), liste: p.listenpreis !== undefined ? euroText(p.listenpreis) : '', nachlass: p.listenpreis !== undefined ? euroText(p.nachlass) : '', ek: p.ek_betrag,
        ...(p.hersteller_pos ? { hpos: p.hersteller_pos } : {}), ...(p.unterpositionen?.length ? { unter: p.unterpositionen } : {}), ...(p.beschreibung ? { beschreibung: p.beschreibung } : {}),
      }))]);
      const ok = erg.warnungen.length === 0 && erg.nettoLaut !== null;
      setMeldung({ ok, text: `${erg.positionen.length} Position${erg.positionen.length === 1 ? '' : 'en'}${erg.nebenkosten.length ? ` und ${erg.nebenkosten.map((n) => n.bezeichnung).join(', ')}` : ''} eingelesen.${ok ? ' Die Summe stimmt mit dem Nettobetrag der PDF überein.' : ''} Der Nachlass (${nachlassZahl().toString().replace('.', ',')} %) ist angewendet.${erg.warnungen.length ? ' Bitte prüfen: ' + erg.warnungen.join(' ') : ''}` });
    } catch {
      setMeldung({ ok: false, text: 'Die PDF konnte nicht gelesen werden. Bitte die Positionen von Hand eintragen.' });
    } finally { setLiest(false); }
  };
  const aendern = (i: number, w: Partial<Zeile>) => setZeilen((l) => l.map((z, j) => (j === i ? { ...z, ...w } : z)));

  const positionen = useMemo((): VerkaufPosition[] => zeilen.map((z) => {
    const p = zeilePreis(z);
    const basis: VerkaufPosition = { inventory_id: z.inventory_id, sku: z.sku, bezeichnung: z.bezeichnung, einheit: z.einheit, menge: zahl(z.menge), einzelpreis: Number.isFinite(p) ? p : -1, ...(z.alternativ ? { alternativ: true } : {}), ...(z.hpos ? { hersteller_pos: z.hpos } : {}), ...(z.unter?.length ? { unterpositionen: z.unter } : {}), ...(z.beschreibung?.trim() ? { beschreibung: z.beschreibung } : {}) };
    if (!z.ohneLager) return basis;
    const n = zahl(z.nachlass ?? '');
    return { ...basis, ohne_lager: true, ...(mitListe(z) ? { listenpreis: zahl(z.liste!), nachlass: Number.isFinite(n) ? n : 0 } : {}), ...(z.ek !== undefined ? { ek_betrag: z.ek } : {}) };
  }), [zeilen]);
  const hatLager = zeilen.some((z) => !z.ohneLager);
  // interne Marge: nur für Positionen mit bekanntem Einkaufsbetrag (nicht auf Angebot oder Rechnung)
  const marge = useMemo(() => {
    const mit = positionen.filter((p) => !p.alternativ && p.ek_betrag !== undefined && Number.isFinite(p.menge) && p.einzelpreis >= 0);
    if (mit.length === 0) return null;
    const vk = mit.reduce((a, p) => a + Math.round(p.menge * Math.round(p.einzelpreis * 100 + 1e-9)), 0) / 100;
    const ek = mit.reduce((a, p) => a + (p.ek_betrag ?? 0), 0);
    return { vk, ek, diff: vk - ek, prozent: vk > 0 ? ((vk - ek) / vk) * 100 : 0 };
  }, [positionen]);
  const summen = useMemo(() => verkaufSummen(positionen.map((p) => ({ menge: Number.isFinite(p.menge) ? p.menge : 0, einzelpreis: Math.max(0, p.einzelpreis), alternativ: p.alternativ })), Number(ust)), [positionen, ust]);
  const bestand = (invId: string) => artikel.find((a) => a.id === invId)?.quantity;
  const gesperrt = status !== 'entwurf';

  const koerper = () => ({ aktion: 'speichern', id: id ?? undefined, customer_id: kundeId || null, customer_name: kundeName, customer_address: kundeAdresse, ansprechpartner: ansprech, verkaufsdatum: vdatum, lagerort_id: ortId || null, uebergabe, zahlungsziel_tage: Number(ziel), bemerkung, tax_rate: Number(ust), positions: positionen, lieferzeit, hinweise, ...(hersteller ? { art: 'hersteller' } : {}) });
  const post = async (body: object) => {
    const r = await fetch('/api/materialverkauf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, j: await r.json().catch(() => ({})) };
  };
  const [zurueckHinweis, setZurueckHinweis] = useState(false);
  const speichern = async (): Promise<string | null> => {
    const { j } = await post(koerper());
    setZurueckHinweis(!!j.angebotZurueckgesetzt);
    if (!j.success) { setMeldung({ ok: false, text: j.error || 'Das Speichern hat nicht geklappt.' }); return null; }
    setId(j.verkauf.id); setNummer(j.verkauf.nummer); if (hersteller) setAngebot((j.verkauf.angebot_status ?? null) as AngebotStand); await laden(); einbettung?.onGeaendert?.(j.verkauf.id as string); return j.verkauf.id as string;
  };
  const nurSpeichern = async () => { setLaedt(true); try { const vid = await speichern(); if (vid) setMeldung(hersteller ? { ok: true, text: 'Entwurf gespeichert.' } : { ok: true, text: 'Entwurf gespeichert. Es wurde nichts aus dem Lager gebucht.' }); } finally { setLaedt(false); } };
  const abrechnen = async () => {
    setLaedt(true); setBestaetigen(false);
    try {
      const vid = await speichern();
      if (!vid) return;
      const { j } = await post({ aktion: 'abrechnen', id: vid });
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Das Abrechnen hat nicht geklappt.' }); return; }
      setStatus('abgerechnet'); setRechnungNr(j.rechnung?.invoice_number ?? null);
      setMeldung({ ok: !j.warnung, text: j.warnung || `Rechnung ${j.rechnung?.invoice_number ?? ''} erstellt${hatLager ? ', Material aus dem Lager ausgebucht' : ''}.` });
      await laden();
      einbettung?.onGeaendert?.(vid);
      if (!j.warnung) einbettung?.onRechnung?.();
    } finally { setLaedt(false); }
  };
  const angebotSetzen = async (ziel: 'versendet' | 'angenommen' | 'abgelehnt' | 'offen') => {
    if (!id) return;
    setLaedt(true);
    try {
      const { j } = await post({ aktion: 'angebot_status', id, status: ziel });
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Der Stand konnte nicht gespeichert werden.' }); return; }
      setAngebot((j.verkauf.angebot_status ?? null) as AngebotStand); setZurueckHinweis(false); await laden();
      setMeldung({ ok: true, text: ziel === 'angenommen' ? 'Angenommen eingetragen. Jetzt kann die Rechnung erstellt werden.' : ziel === 'abgelehnt' ? 'Abgelehnt eingetragen.' : ziel === 'versendet' ? 'Als versendet eingetragen.' : 'Entscheidung zurückgenommen.' });
    } finally { setLaedt(false); }
  };
  const abrechnenErlaubt = darfAbrechnen(hersteller ? 'hersteller' : 'lager', angebot);
  const verwerfen = async () => {
    if (!id) { setOffen(null); return; }
    setLaedt(true);
    try {
      const { j } = await post({ aktion: 'verwerfen', id });
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Verwerfen nicht möglich.' }); return; }
      setOffen(null); setMeldung({ ok: true, text: 'Entwurf verworfen.' }); await laden(); einbettung?.onGeaendert?.(null);
    } finally { setLaedt(false); }
  };

  const ortName = orte.find((o) => o.id === ortId)?.name;

  return (
    <div className="space-y-4" data-testid="materialverkauf">
      {!einbettung && <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold text-gray-900">{hersteller ? 'Herstellerverkauf' : 'Materialverkauf'}</h2>
        <button type="button" onClick={neu} className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-sm" data-testid="mv-neu">{hersteller ? 'Neues Angebot' : 'Neuer Materialverkauf'}</button>
        <p className="text-sm text-gray-500">{hersteller ? 'Material direkt vom Hersteller verkaufen: Herstellerangebot einlesen, Nachlass festlegen, Angebot an den Kunden senden. Nimmt der Kunde an, entsteht daraus die Rechnung. Mit dem Lager hat das nichts zu tun.' : 'Material verkaufen, Rechnung schreiben und den Lagerbestand automatisch ausbuchen. Angebot, Lieferschein und E-Mail folgen.'}</p>
      </div>}
      {meldung && <p role="status" className={`text-sm rounded-lg p-3 ${meldung.ok ? 'bg-green-50 text-green-900' : 'bg-amber-50 text-amber-900'}`} data-testid="mv-meldung">{meldung.text}</p>}

      {offen && (
        <section className="bg-white border rounded-2xl p-4 space-y-4" aria-label="Materialverkauf bearbeiten">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{nummer || (hersteller ? 'Neues Angebot' : 'Neuer Materialverkauf')}</h3>
            <span className={`text-xs px-2 py-0.5 rounded-full ${status === 'abgerechnet' ? 'bg-green-100 text-green-900' : 'bg-gray-100 text-gray-700'}`}>{status === 'abgerechnet' ? `Abgerechnet · Rechnung ${rechnungNr ?? ''}` : verkaufStatusText(hersteller ? 'hersteller' : 'lager', status, angebot)}</span>
            {einbettung && status === 'abgerechnet' && <button type="button" className="px-3 py-1 rounded-lg bg-[#e8590c] text-white text-sm" onClick={() => einbettung.onRechnung?.()} data-testid="mv-zur-rechnung">Zur Rechnung: PDF, Drucken, Bearbeiten</button>}
            {!einbettung && <button type="button" className="ml-auto text-sm underline" onClick={() => setOffen(null)}>Schließen</button>}
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600">Kunde</label>
              <div className="flex gap-2">
                <select className={`${feld} flex-1`} disabled={gesperrt || !!einbettung} value={kundeId} onChange={(e) => gewaehlt(e.target.value)} aria-label="Kunde wählen">
                  <option value="">{kundeName && !kundeId ? kundeName : 'Kunde wählen …'}</option>
                  {kunden.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
                {!gesperrt && !einbettung && <button type="button" className="px-2 py-1.5 rounded-lg border text-sm" onClick={() => setNeuerKunde((x) => !x)}>Neuer Kunde</button>}
              </div>
              {neuerKunde && (
                <div className="rounded-lg border p-3 grid grid-cols-2 gap-2 bg-gray-50" data-testid="mv-neuer-kunde">
                  {([['name', 'Firma / Name *'], ['contact_person', 'Ansprechpartner'], ['street', 'Straße'], ['zip', 'PLZ'], ['city', 'Ort'], ['email', 'E-Mail'], ['phone', 'Telefon'], ['ust_id', 'USt-IdNr.']] as const).map(([f, l]) => (
                    <input key={f} className={feld} placeholder={l} aria-label={l} value={nk[f]} onChange={(e) => setNk((x) => ({ ...x, [f]: e.target.value }))} />
                  ))}
                  <button type="button" className="col-span-2 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-sm disabled:opacity-50" disabled={!nk.name.trim()} onClick={kundeAnlegen}>Kunde anlegen</button>
                </div>
              )}
              <input className={`${feld} w-full`} disabled={gesperrt} placeholder="Ansprechpartner" aria-label="Ansprechpartner" value={ansprech} onChange={(e) => setAnsprech(e.target.value)} />
              {kundeAdresse && <p className="text-xs text-gray-500">Rechnungsanschrift: {kundeAdresse}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2 content-start">
              <label className="text-xs text-gray-600">Verkaufsdatum<input type="date" className={`${feld} w-full mt-1`} disabled={gesperrt} value={vdatum} onChange={(e) => setVdatum(e.target.value)} /></label>
              {!hersteller && <label className="text-xs text-gray-600">Lagerort (Ausgabe){!hatLager && zeilen.length > 0 ? ' · nicht nötig' : ''}<select className={`${feld} w-full mt-1`} disabled={gesperrt} value={ortId} onChange={(e) => setOrtId(e.target.value)}><option value="">wählen …</option>{orte.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
              <label className="text-xs text-gray-600">Abholung / Lieferung<select className={`${feld} w-full mt-1`} disabled={gesperrt} value={uebergabe} onChange={(e) => setUebergabe(e.target.value)}><option value="abholung">Abholung</option><option value="lieferung">Lieferung</option></select></label>
              <label className="text-xs text-gray-600">Zahlungsziel (Tage)<input inputMode="numeric" className={`${feld} w-full mt-1`} disabled={gesperrt} value={ziel} onChange={(e) => setZiel(e.target.value)} /></label>
              <label className="text-xs text-gray-600">Umsatzsteuer<select className={`${feld} w-full mt-1`} disabled={gesperrt} value={ust} onChange={(e) => setUst(e.target.value)}><option value="19">19 %</option><option value="7">7 %</option><option value="0">0 %</option></select></label>
              <label className="text-xs text-gray-600">Bemerkung<input className={`${feld} w-full mt-1`} disabled={gesperrt} value={bemerkung} onChange={(e) => setBemerkung(e.target.value)} maxLength={500} /></label>
            </div>
          </div>

          {hersteller && (
            <div className="grid md:grid-cols-2 gap-3" data-testid="hv-texte">
              <label className="text-xs text-gray-600">Lieferzeit (erscheint im Angebot)<input className={`${feld} w-full mt-1`} disabled={gesperrt} value={lieferzeit} onChange={(e) => setLieferzeit(e.target.value)} maxLength={200} placeholder="z. B. ca. 5 Arbeitstage nach Auftragseingang" data-testid="hv-lieferzeit" /></label>
              <label className="text-xs text-gray-600">Hinweise zur Lieferung (erscheinen im Angebot)<textarea className={`${feld} w-full mt-1`} rows={2} disabled={gesperrt} value={hinweise} onChange={(e) => setHinweise(e.target.value)} maxLength={2000} placeholder="z. B. Für das Entladen ist der Warenempfänger zuständig." data-testid="hv-hinweise" /></label>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600">Material</label>
            {!gesperrt && !hersteller && (
              <div className="relative">
                <input className={`${feld} w-full`} placeholder="Artikel suchen (Name oder Artikelnummer), mindestens 2 Zeichen" aria-label="Artikel suchen" data-testid="mv-suche" value={suche} onChange={(e) => setSuche(e.target.value)} />
                {treffer.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full bg-white border rounded-lg shadow max-h-64 overflow-auto text-sm">
                    {treffer.map((a) => <li key={a.id}><button type="button" className="w-full text-left px-3 py-2 hover:bg-gray-50" onClick={() => hinzu(a)}>{a.sku} · {a.name} <span className="text-gray-500">(Bestand {a.quantity} {a.unit})</span></button></li>)}
                  </ul>
                )}
              </div>
            )}
            {!gesperrt && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2 bg-gray-50" data-testid="mv-hersteller">
                <span className="text-xs font-semibold text-gray-600">{hersteller ? 'Material vom Hersteller' : 'Material direkt vom Hersteller (nicht im Lager)'}</span>
                <label className="text-xs text-gray-600 flex items-center gap-1">Nachlass an den Kunden
                  <input inputMode="decimal" className={`${feld} w-16 text-right`} aria-label="Allgemeiner Nachlass in Prozent" data-testid="mv-nachlass-allg" value={allgNachlass} onChange={(e) => setAllgNachlass(e.target.value)} /> %
                </label>
                <label className={`px-3 py-1.5 rounded-lg border text-sm bg-white cursor-pointer ${liest ? 'opacity-50 pointer-events-none' : ''}`}>
                  {liest ? 'Liest …' : 'Herstellerangebot (PDF) einlesen'}
                  <input type="file" accept="application/pdf,.pdf" className="sr-only" data-testid="mv-hersteller-pdf" aria-label="Herstellerangebot als PDF auswählen" onChange={(e) => { void herstellerEinlesen(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                <button type="button" className="px-3 py-1.5 rounded-lg border text-sm bg-white" onClick={ohneLagerHinzu} data-testid="mv-ohne-lager">Position ohne Lager</button>
                {zeilen.some((z) => z.ohneLager && z.liste) && <button type="button" className="text-xs underline" onClick={nachlassAufAlle} data-testid="mv-nachlass-alle">Nachlass auf alle Positionen anwenden</button>}
              </div>
            )}
            {zeilen.length === 0 ? <p className="text-sm text-gray-500">Noch kein Material.</p> : (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-gray-500"><th>Artikel</th><th className="w-40 text-right">Menge</th>{zeilen.some((z) => z.ohneLager) && <><th className="w-28 text-right">Listenpreis €</th><th className="w-20 text-right">Nachlass %</th></>}<th className="w-32 text-right">Einzelpreis €</th><th className="w-28 text-right">Summe</th><th /></tr></thead>
                <tbody>
                  {zeilen.map((z, i) => {
                    const m = zahl(z.menge), p = zeilePreis(z), b = z.ohneLager ? undefined : bestand(z.inventory_id);
                    const abgeleitet = mitListe(z);
                    return (
                      <tr key={z.ohneLager ? `ol-${i}` : z.inventory_id} className="border-t align-top" data-testid={z.ohneLager ? 'mv-zeile-ohne-lager' : 'mv-zeile'}>
                        <td className="py-1.5">
                          {z.ohneLager ? (
                            <div className="space-y-1">
                              <div className="flex gap-1"><input className={`${feld} w-28`} placeholder="Materialnr." aria-label="Materialnummer" disabled={gesperrt} value={z.sku} onChange={(e) => aendern(i, { sku: e.target.value })} /><input className={`${feld} flex-1 min-w-40`} placeholder="Bezeichnung" aria-label="Bezeichnung" disabled={gesperrt} value={z.bezeichnung} onChange={(e) => aendern(i, { bezeichnung: e.target.value })} /></div>
                              <span className="inline-block text-xs px-1.5 rounded bg-slate-100 text-slate-700">ohne Lager</span>
                            </div>
                          ) : <>{z.sku} · {z.bezeichnung}</>}
                          {z.hinweis && <span className="block text-xs text-gray-500">{z.hinweis}</span>}{!gesperrt && b !== undefined && Number.isFinite(m) && m > b && <span className="block text-xs text-amber-800">Mehr als im Lager (Bestand {b})</span>}
                          {z.unter && z.unter.length > 0 && (
                            <details className="mt-1 text-xs text-slate-600" data-testid="mv-unterpositionen">
                              <summary className="cursor-pointer">{z.unter.length} Unterposition{z.unter.length === 1 ? '' : 'en'} laut Herstellerangebot (erscheinen im Angebot unter der Position)</summary>
                              <ul className="mt-1 space-y-0.5">{z.unter.map((u, k) => <li key={k}>{u.pos ? u.pos + ' · ' : ''}{u.sku} {u.bezeichnung} – {String(u.menge).replace('.', ',')} {u.einheit}</li>)}</ul>
                            </details>
                          )}
                          {(hersteller || z.ohneLager) && (
                            <div className="mt-1 space-y-1">
                              <label className="flex items-center gap-1.5 text-xs text-gray-700"><input type="checkbox" disabled={gesperrt} checked={!!z.alternativ} onChange={(e) => aendern(i, { alternativ: e.target.checked })} data-testid="mv-alternativ" />Alternativposition (zum Vergleich, nicht in der Summe)</label>
                              <textarea className={`${feld} w-full text-xs`} rows={z.beschreibung ? 3 : 1} disabled={gesperrt} placeholder="Beschreibung und enthaltene Artikel (erscheint unter der Position im Angebot)" aria-label={`Beschreibung ${z.bezeichnung}`} value={z.beschreibung ?? ''} onChange={(e) => aendern(i, { beschreibung: e.target.value })} maxLength={3000} />
                            </div>
                          )}
                        </td>
                        <td className="text-right whitespace-nowrap"><input inputMode={z.ohneLager ? 'decimal' : 'numeric'} className={`${feld} w-24 text-right`} disabled={gesperrt} aria-label={`Menge ${z.bezeichnung}`} value={z.menge} onChange={(e) => aendern(i, { menge: e.target.value })} />{z.ohneLager ? <input className={`${feld} w-14 ml-1`} aria-label="Einheit" disabled={gesperrt} value={z.einheit} onChange={(e) => aendern(i, { einheit: e.target.value })} /> : <> <span className="text-xs text-gray-500">{z.einheit}</span></>}</td>
                        {zeilen.some((x) => x.ohneLager) && (z.ohneLager ? <>
                          <td className="text-right"><input inputMode="decimal" className={`${feld} w-24 text-right`} disabled={gesperrt} aria-label={`Listenpreis ${z.bezeichnung}`} value={z.liste ?? ''} onChange={(e) => aendern(i, { liste: e.target.value })} /></td>
                          <td className="text-right"><input inputMode="decimal" className={`${feld} w-16 text-right`} disabled={gesperrt || !abgeleitet} aria-label={`Nachlass ${z.bezeichnung}`} value={abgeleitet ? (z.nachlass ?? '') : ''} onChange={(e) => aendern(i, { nachlass: e.target.value })} /></td>
                        </> : <><td /><td /></>)}
                        <td className="text-right">{abgeleitet ? <span className="inline-block pt-2" data-testid="mv-einzelpreis">{Number.isFinite(p) ? p.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–'}</span> : <input inputMode="decimal" className={`${feld} w-28 text-right`} disabled={gesperrt} aria-label={`Einzelpreis ${z.bezeichnung}`} value={z.preis} onChange={(e) => aendern(i, { preis: e.target.value })} />}</td>
                        <td className={`text-right pt-2 ${z.alternativ ? 'text-gray-400' : ''}`}>{Number.isFinite(m) && Number.isFinite(p) ? (z.alternativ ? `(${eur(m * p)}) Alternativ` : eur(m * p)) : '–'}</td>
                        <td className="text-right">{!gesperrt && <button type="button" className="text-xs underline" onClick={() => setZeilen((l) => l.filter((_, j) => j !== i))}>entfernen</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {hersteller && id && status === 'entwurf' && (
            <div className="rounded-lg border p-3 space-y-3 bg-gray-50" data-testid="hv-angebot">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold">Angebot an den Kunden</h4>
                <span className="text-xs px-2 py-0.5 rounded-full bg-white border" data-testid="hv-stand">{angebot ? ANGEBOT_TEXT[angebot] : 'Noch nicht versendet'}</span>
              </div>
              {zurueckHinweis && <p className="text-xs text-amber-900">Die Positionen haben sich geändert. Das Angebot muss neu versendet und neu angenommen werden.</p>}
              <div className="flex flex-wrap gap-2">
                {angebot === null && <button type="button" className="px-3 py-1.5 rounded-lg border text-sm bg-white disabled:opacity-50" disabled={laedt} onClick={() => void angebotSetzen('versendet')} data-testid="hv-versendet">Als versendet eintragen</button>}
                {angebot === 'versendet' && <>
                  <button type="button" className="px-3 py-1.5 rounded-lg bg-green-700 text-white text-sm disabled:opacity-50" disabled={laedt} onClick={() => void angebotSetzen('angenommen')} data-testid="hv-angenommen">Kunde hat angenommen</button>
                  <button type="button" className="px-3 py-1.5 rounded-lg border text-sm bg-white disabled:opacity-50" disabled={laedt} onClick={() => void angebotSetzen('abgelehnt')} data-testid="hv-abgelehnt">Kunde hat abgelehnt</button>
                </>}
                {(angebot === 'angenommen' || angebot === 'abgelehnt') && <button type="button" className="px-3 py-1.5 rounded-lg border text-sm bg-white disabled:opacity-50" disabled={laedt} onClick={() => void angebotSetzen('offen')} data-testid="hv-zuruecknehmen">Entscheidung zurücknehmen</button>}
              </div>
              {kundeId ? (
                <MaterialAngebotPanel
                  verkauf={{ id: id ?? undefined, nummer, status, customer_name: kundeName, customer_address: kundeAdresse || null, ansprechpartner: ansprech || null, verkaufsdatum: vdatum, tax_rate: ust, bemerkung: bemerkung || null, positions: positionen, lieferzeit: lieferzeit || null, hinweise: hinweise || null }}
                  kunde={{ id: kundeId, email: kunden.find((k) => k.id === kundeId)?.email ?? null }}
                  onGesendet={() => void angebotSetzen('versendet')}
                  auftrag={angebot === 'angenommen'}
                />
              ) : <p className="text-xs text-gray-600">Für das Senden bitte einen Kunden aus der Liste wählen.</p>}
              <p className="text-xs text-gray-500">Zuerst „Entwurf speichern“, dann senden. Änderungen an Positionen oder Preisen nach dem Versand setzen den Stand zurück.</p>
            </div>
          )}

          <div className="flex flex-wrap items-end gap-6 border-t pt-3">
            <dl className="text-sm grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5" data-testid="mv-summen">
              <dt className="text-gray-600">Nettobetrag</dt><dd className="text-right">{eur(centZuEuro(summen.nettoCent))}</dd>
              <dt className="text-gray-600">{ust} % Umsatzsteuer</dt><dd className="text-right">{eur(centZuEuro(summen.ustCent))}</dd>
              <dt className="font-semibold">Gesamtbetrag</dt><dd className="text-right font-semibold">{eur(centZuEuro(summen.bruttoCent))}</dd>
            </dl>
            {marge && (
              <p className="text-xs text-gray-600 max-w-xs" data-testid="mv-marge">
                Nur intern: Einkauf {eur(marge.ek)}, Verkauf netto {eur(marge.vk)}, Marge {eur(marge.diff)} ({marge.prozent.toFixed(1).replace('.', ',')} %). Steht nicht auf Angebot und Rechnung.
              </p>
            )}
            {!gesperrt && (
              <div className="flex flex-wrap gap-2 ml-auto items-center">
                <button type="button" className="px-3 py-1.5 rounded-lg border text-sm disabled:opacity-50" disabled={laedt || !kundeName.trim()} onClick={nurSpeichern} data-testid="mv-speichern">Entwurf speichern</button>
                {!bestaetigen ? (
                  <button type="button" className="px-3 py-1.5 rounded-lg bg-[#e8590c] text-white text-sm disabled:opacity-50" disabled={laedt || zeilen.length === 0 || (hatLager && !ortId) || !kundeName.trim() || !abrechnenErlaubt.ok} title={abrechnenErlaubt.ok ? undefined : abrechnenErlaubt.grund} onClick={() => setBestaetigen(true)} data-testid="mv-abrechnen">{hatLager ? 'Rechnung erstellen und ausbuchen' : 'Rechnung erstellen'}</button>
                ) : (
                  <span className="flex items-center gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-sm" data-testid="mv-bestaetigung">
                    <strong>Noch nicht ausgeführt.</strong> Es wird eine Rechnung über {eur(centZuEuro(summen.bruttoCent))} erstellt{hatLager ? <> und das Material aus „{ortName ?? 'Lager'}" ausgebucht{zeilen.some((z) => z.ohneLager) ? ' (Positionen ohne Lager werden nicht gebucht)' : ''}</> : '. Es wird nichts aus dem Lager gebucht'}.
                    <button type="button" className="px-2 py-1 rounded bg-[#e8590c] text-white" onClick={abrechnen} data-testid="mv-bestaetigen">Ja, ausführen</button>
                    <button type="button" className="underline" onClick={() => setBestaetigen(false)}>Abbrechen</button>
                  </span>
                )}
                <button type="button" className="text-sm underline text-gray-600" onClick={verwerfen} disabled={laedt}>Entwurf verwerfen</button>
              </div>
            )}
          </div>
        </section>
      )}

      {!einbettung && <section className="bg-white border rounded-2xl p-4" aria-label="Verkäufe">
        <h3 className="font-semibold mb-2">{hersteller ? 'Angebote und Verkäufe' : 'Verkaufshistorie'}</h3>
        {liste.length === 0 ? <p className="text-sm text-gray-500">{hersteller ? 'Noch kein Angebot angelegt.' : 'Noch keine Materialverkäufe.'}</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-gray-500"><th>Nummer</th><th>Datum</th><th>Kunde</th><th>Status</th><th className="text-right">Brutto</th><th>Rechnung</th></tr></thead>
            <tbody>
              {liste.map((v) => (
                <tr key={v.id} className="border-t cursor-pointer hover:bg-gray-50" onClick={() => oeffnen(v)}>
                  <td className="py-1.5">{v.nummer}</td><td>{datum(v.verkaufsdatum)}</td><td>{v.customer_name}</td>
                  <td>{verkaufStatusText(hersteller ? 'hersteller' : 'lager', v.status, (v.angebot_status ?? null) as AngebotStand)}</td>
                  <td className="text-right">{eur(Number(v.brutto))}</td><td>{v.invoice_number ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>}
    </div>
  );
}
