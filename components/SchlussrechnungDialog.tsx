'use client';

import { frageUndSchliesseAb } from '@/lib/projekt-abschluss';
import { RegieUebernahme } from '@/components/RegieberichtBlock';
import { useEffect, useMemo, useState } from 'react';
import { fetchRechnungAnlegen } from '@/lib/rechnung-anlegen-client'
import { MIN_GRUND_LAENGE } from '@/lib/abrechnung-pruefung'
import { X, Receipt } from 'lucide-react';
import { normalisiereNachtraege, nachtragNummer, type Nachtrag } from '@/lib/nachtrag';
import { abschnitteAusSchritt2, berechneAufmass } from '@/lib/aufmassblatt-pdf';
import { berechneProzentAbschlag } from '@/lib/abschlag-miete';
import {
  baueRechnungsPositionen, eingabeAusProjektData, summeNetto, abschlagAbzug, baueAbzugsPositionen, abzugsHinweis, istAbzugZuHoch, istAbschlagZuHoch,
  type RechnungsBasis, type RechnungsEingabe,
} from '@/lib/schlussrechnung';
import type { Invoice, Position } from '@/lib/invoice-pdf';
import { aktualisierePosition, bereinigePosition } from '@/lib/rechnung-position';
import { katalogAlsPosition, normalisiereKatalog, type KatalogPosition, type LeistungKatalogEintrag } from '@/lib/leistungskatalog';
import PositionDetails from '@/components/rechnung/PositionDetails';
import { normalisiereBauphasen, berechneBauphasen, baueBauphasenPosition, markiereBauphaseAbgerechnet, type Bauphase, type BauphasenEinstellung } from '@/lib/bauphasen';
import { aufmassStand } from '@/lib/aufmass-integritaet';
import { nurAbschnitt, abschnittsNamen, normalisiereZwischenaufmasse, baueTeilleistungsPosition, baueTeilleistungsPositionen, baueKumulierteAbschlagPositionen, baueSchlussaufmassPositionen, zwischenaufmassNr, neueMengeM2, nachtraegeUeberAufmass, rechnungenAusAufmass, abschnittVon, type Zwischenaufmass } from '@/lib/zwischenaufmass';

// ============================================================
// SCAFFOLD OS – Schlussrechnung aus Auftrag erstellen
// Basis wählbar: Angebotspreis ODER aufgemessene Fläche × Preis/m².
// Bestätigte Nachträge (N-01 …) können mit auf die Rechnung.
// Wird auf der Kundenseite und in Aufmaß Schritt 6 benutzt.
// ============================================================

interface Props {
  projectId: string;
  customerName: string;
  customerAddress?: string;
  /** Optional: aktueller Stand (z. B. Schritt 6, auch ungespeichert). Ohne Angabe: gespeicherter Stand aus der Datenbank. */
  daten?: any;
  /** Optional: Rechnungsart und Prozentwert vorbelegen (z. B. Teilrechnung aus der Auftragsübersicht). */
  startArt?: 'schluss' | 'standard' | 'abschlag';
  startProzent?: number;
  /** Bauphasen-Rechnung direkt für diese Phase vorbelegen (Abschlag, Modus „Nach Bauphase“) */
  startPhaseId?: string;
  onClose: () => void;
  onCreated: (invoice: Invoice) => void;
  /** Wenn gesetzt, erscheint die Option „Danach Dokumente hinzufügen“; die Seite öffnet dann den Anhänge-Dialog zur neuen Rechnung. */
  onAnhaengeHinzufuegen?: (invoice: Invoice) => void;
}

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const inputCls = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]';

export default function SchlussrechnungDialog({ projectId, customerName, customerAddress, daten, startArt, startProzent, startPhaseId, onClose, onCreated, onAnhaengeHinzufuegen }: Props) {
  const [laden, setLaden] = useState(true);
  const [fehlerLaden, setFehlerLaden] = useState('');
  const [projektDaten, setProjektDaten] = useState<any>(null);
  const [nachtraege, setNachtraege] = useState<Nachtrag[]>([]);
  const [kranTagessatz, setKranTagessatz] = useState(850);
  const [firmenPreisM2, setFirmenPreisM2] = useState('');
  const [bestehende, setBestehende] = useState<Invoice[]>([]);
  const [abschlagKandidaten, setAbschlagKandidaten] = useState<Invoice[]>([]);
  const [gewaehlteAbschlaege, setGewaehlteAbschlaege] = useState<Set<string>>(new Set());

  const [basis, setBasis] = useState<RechnungsBasis>('angebot');
  const [art, setArt] = useState<'schluss' | 'standard' | 'abschlag'>(startArt ?? 'schluss');
  const [abschlagProzent, setAbschlagProzent] = useState(startProzent ? String(startProzent).replace('.', ',') : '');
  const [abschlagBetrag, setAbschlagBetrag] = useState('');
  // Prozent-Abschlag: Miete zu 100 % getrennt abrechnen (lib/abschlag-miete.ts)
  const [mieteVoll, setMieteVoll] = useState(true);
  const [zwischenaufmasse, setZwischenaufmasse] = useState<Zwischenaufmass[]>([]);
  const [zaKumuliert, setZaKumuliert] = useState(false);
  const [abschlagModus, setAbschlagModus] = useState<'betrag' | 'zwischenaufmass' | 'bauphase'>(startPhaseId ? 'bauphase' : 'betrag');
  const [bauphasen, setBauphasen] = useState<Bauphase[]>([]);
  const [bauphasenEinst, setBauphasenEinst] = useState<Partial<BauphasenEinstellung>>({});
  const [gewaehltePhase, setGewaehltePhase] = useState('');
  const [gewaehltesZA, setGewaehltesZA] = useState('');
  // Schlussrechnung nach Schlussaufmaß (letztes Zwischenaufmaß je Position, Gesamtleistung abzüglich Abschläge)
  const [schlussAufmass, setSchlussAufmass] = useState(false);
  // Teilschlussrechnung: für welchen Bauabschnitt (nur bei Aufträgen mit Bauabschnitten)
  const [schlussAbschnitt, setSchlussAbschnitt] = useState('');
  const [preisM2, setPreisM2] = useState('');
  const [gewaehlteNachtraege, setGewaehlteNachtraege] = useState<Set<string>>(new Set());

  // Kopfdaten der Rechnung
  const [geruestNr, setGeruestNr] = useState('');
  const [leistungsdatum, setLeistungsdatum] = useState('');
  const [leistungVon, setLeistungVon] = useState('');
  const [bemerkung, setBemerkung] = useState('');
  const [danachAnhaenge, setDanachAnhaenge] = useState(false);
  // Weitere Einzelpositionen (Modul, Zusatzarbeitslage, Rollgerüst, Hängegerüst, Gitterträger, Konsolen, Plane, Zelt …)
  const [extra, setExtra] = useState<Position[]>([]);
  const [katalog, setKatalog] = useState<LeistungKatalogEintrag[]>([]);
  // Artikelnummern aus dem Katalog mit in die Position übernehmen (für Verkauf von gebrauchtem Material abschalten)
  const [artikelnummerUebernehmen, setArtikelnummerUebernehmen] = useState(true);
  useEffect(() => {
    fetch('/api/leistungskatalog', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j?.success) setKatalog(normalisiereKatalog(j.eintraege).filter((k) => k.is_active !== false)) }).catch(() => {});
  }, []);
  const [extraDetail, setExtraDetail] = useState<Record<number, boolean>>({});
  const [regieIds, setRegieIds] = useState<string[]>([]);

  const [laeuft, setLaeuft] = useState(false);
  const [angelegt, setAngelegt] = useState(false);
  const [fehler, setFehler] = useState('');
  const [brauchtBegruendung, setBrauchtBegruendung] = useState<string | null>(null);
  const [begruendung, setBegruendung] = useState('');
  // Abweichung in der Abrechnung: Begründung als Eingabefeld im Dialog statt Browser-Prompt
  const [abwFrage, setAbwFrage] = useState<{ text: string; antwort: (g: string | null) => void } | null>(null);
  const [abwGrund, setAbwGrund] = useState('');
  const [hinweis, setHinweis] = useState('');
  const fragAbweichung = (text: string) => new Promise<string | null>((resolve) => { setAbwGrund(''); setAbwFrage({ text, antwort: (g) => { setAbwFrage(null); resolve(g); } }); });

  useEffect(() => {
    (async () => {
      try {
        const [pRes, cRes, iRes] = await Promise.all([
          fetch(`/api/projects?id=${projectId}`).then((r) => r.json()),
          fetch('/api/company').then((r) => r.json()).catch(() => null),
          fetch('/api/invoices').then((r) => r.json()).catch(() => null),
        ]);
        if (!pRes?.success) throw new Error(pRes?.error || 'Auftrag konnte nicht geladen werden');
        const d = daten ?? pRes.project?.data ?? {};
        setProjektDaten(d);
        const n = normalisiereNachtraege(pRes.project?.data?.nachtraege).filter((x) => x.status === 'bestaetigt');
        setNachtraege(n);
        const za = normalisiereZwischenaufmasse(pRes.project?.data?.zwischenaufmasse);
        setZwischenaufmasse(za);
        const bp = normalisiereBauphasen(pRes.project?.data?.bauphasen?.phasen);
        setBauphasen(bp);
        setBauphasenEinst((pRes.project?.data?.bauphasen?.einstellung ?? {}) as Partial<BauphasenEinstellung>);
        const bpOffen = bp.filter((x) => !x.rechnungId);
        if (startPhaseId && bpOffen.some((x) => x.id === startPhaseId)) setGewaehltePhase(startPhaseId); else if (bpOffen.length > 0) setGewaehltePhase(bpOffen[0].id);
        const offen = za.filter((z) => !z.rechnungId);
        if (offen.length > 0) setGewaehltesZA(offen[offen.length - 1].id);
        { const ueberAufmass = nachtraegeUeberAufmass(za); setGewaehlteNachtraege(new Set(n.filter((x) => !ueberAufmass.has(x.id)).map((x) => x.id))); }
        if (cRes?.success && cRes.company) {
          setKranTagessatz(Number(cRes.company.calc_crane_day) || 850);
          const f = cRes.company.calc_festpreis_pro_m2;
          if (f != null && f !== '') setFirmenPreisM2(String(f));
        }
        if (iRes?.success) {
          const alle: Invoice[] = iRes.invoices || [];
          const dieser = alle.filter((i) => i.project_id === projectId && i.status !== 'storniert');
          setBestehende(dieser);
          // Gerüst-Nr. der letzten Rechnung dieser Baustelle vorschlagen (bleibt änderbar)
          const letzte = [...dieser].reverse().find((i) => i.geruest_nr);
          if (letzte?.geruest_nr) setGeruestNr(letzte.geruest_nr);
          // Abschlagsrechnungen dieses Auftrags (§ 14 Abs. 5 UStG: in der Endrechnung abzusetzen);
          // Abschläge ohne Auftragszuordnung nur bei gleichem Kundennamen und nie vorausgewählt.
          const kn = customerName.trim().toLowerCase();
          const kand = alle.filter((i) => i.invoice_type === 'abschlag' && i.status !== 'storniert'
            && (i.project_id === projectId || (!i.project_id && i.customer_name.trim().toLowerCase() === kn)));
          setAbschlagKandidaten(kand);
          setGewaehlteAbschlaege(new Set(kand
            .filter((i) => i.project_id === projectId)
            .map((i) => abschlagAbzug(i))
            .filter((a) => a.abziehbar && a.gezahlt)
            .map((a) => a.id)));
        }
        // Vorbelegung Preis/m²: gespeicherter Festpreis des Auftrags, sonst Firmenstandard
        const fp = String(d.festpreisProM2 ?? '');
        setPreisM2(fp || (cRes?.company?.calc_festpreis_pro_m2 != null ? String(cRes.company.calc_festpreis_pro_m2) : ''));
      } catch (e: any) {
        setFehlerLaden(e?.message || 'Fehler beim Laden');
      } finally {
        setLaden(false);
      }
    })();
    // daten bewusst nur beim Öffnen gelesen (Momentaufnahme), sonst Endlosschleife bei neuem Objekt je Render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const eingabe: RechnungsEingabe | null = useMemo(
    () => (projektDaten ? eingabeAusProjektData(projektDaten, kranTagessatz) : null),
    [projektDaten, kranTagessatz],
  );
  const aufmassM2 = useMemo(() => (projektDaten ? berechneAufmass(abschnitteAusSchritt2(projektDaten.step2)).gesamtM2 : 0), [projektDaten]);
  const preisM2Zahl = parseFloat(String(preisM2).replace(',', '.')) || 0;

  const nachtraegeAufmass = useMemo(() => nachtraegeUeberAufmass(zwischenaufmasse), [zwischenaufmasse]);
  const letztesZA = zwischenaufmasse.length ? zwischenaufmasse[zwischenaufmasse.length - 1] : null;
  // Aufträge mit Bauabschnitten: kein gemeinsames Schlussaufmaß, sondern eine Teilschlussrechnung je Bauabschnitt (nach dessen letztem Zwischenaufmaß)
  const hatAbschnitte = zwischenaufmasse.some((z) => !!abschnittVon(z));
  const abschnittsListe = useMemo(() => abschnittsNamen(zwischenaufmasse), [zwischenaufmasse]);
  const schlussZA = useMemo(() => {
    if (!hatAbschnitte) return letztesZA;
    if (!schlussAbschnitt) return null;
    const l = nurAbschnitt(zwischenaufmasse, schlussAbschnitt);
    return l.length ? l[l.length - 1] : null;
  }, [hatAbschnitte, letztesZA, schlussAbschnitt, zwischenaufmasse]);
  const schlussModus = art === 'schluss' && (hatAbschnitte || schlussAufmass) && !!schlussZA;
  const schlussPos = useMemo(() => (schlussModus && schlussZA ? baueSchlussaufmassPositionen(schlussZA, zwischenaufmasse) : null), [schlussModus, schlussZA, zwischenaufmasse]);
  // Bei Bauabschnitten gibt es ohne gewählten Abschnitt keine Schlussrechnung (eine Rechnung für den ganzen Auftrag würde die Abschnitte doppelt berechnen)
  const abschnittFehlt = art === 'schluss' && hatAbschnitte && !schlussZA;

  const leistungsPositionen = useMemo(() => {
    if (!eingabe) return [];
    if (schlussModus) {
      // Gesamtleistung aus dem Schlussaufmaß; Kran, Nachträge, Statik, Rabatt usw. wie bei der Angebotsbasis (ohne deren Hauptposition)
      if (!schlussPos || schlussPos.fehler) return [];
      // Teilschlussrechnung eines Bauabschnitts: keine Kran-/Statik-/Rabatt-/Nachtragspositionen aus dem Gesamtangebot (sie würden je Abschnitt doppelt berechnet); weitere Positionen bei Bedarf unter „Weitere Positionen“
      if (hatAbschnitte) return [...schlussPos.positionen];
      return [...schlussPos.positionen, ...baueRechnungsPositionen({ eingabe, basis: 'angebot', nachtraege: nachtraege.filter((n) => gewaehlteNachtraege.has(n.id)) }).slice(1)];
    }
    return baueRechnungsPositionen({
      eingabe, basis, aufmassM2, aufmassPreisProM2: preisM2Zahl,
      nachtraege: nachtraege.filter((n) => gewaehlteNachtraege.has(n.id)),
    });
  }, [eingabe, basis, aufmassM2, preisM2Zahl, nachtraege, gewaehlteNachtraege, schlussModus, schlussPos, hatAbschnitte]);
  // Abzug bereits gestellter Abschlagsrechnungen – nur bei der Schlussrechnung
  const abzuege = useMemo(
    () => (art === 'schluss' ? abschlagKandidaten.filter((i) => gewaehlteAbschlaege.has(i.id)).map((i) => abschlagAbzug(i)) : []),
    [art, abschlagKandidaten, gewaehlteAbschlaege],
  );
  const extraGueltig = useMemo(() => extra.filter((e) => e.bezeichnung.trim() && e.menge > 0).map((e) => bereinigePosition(e) as Position), [extra]);
  const gesamtNetto = summeNetto([...leistungsPositionen, ...extraGueltig]);
  // Abschlagsrechnung: Betrag netto direkt ODER Prozent der Gesamtleistung (netto)
  const zahl = (v: string) => parseFloat(String(v).replace(',', '.')) || 0;
  const zaModus = art === 'abschlag' && abschlagModus === 'zwischenaufmass';
  const zaAuswahl = zwischenaufmasse.find((z) => z.id === gewaehltesZA) || null;
  const teilleistung = useMemo(
    () => (zaModus && zaAuswahl ? baueTeilleistungsPosition({ z: zaAuswahl, liste: zwischenaufmasse, preisProM2: preisM2Zahl }) : { position: null, fehler: null }),
    [zaModus, zaAuswahl, zwischenaufmasse, preisM2Zahl],
  );
  const zaJePosition = !!zaAuswahl?.positionen?.length;
  const teilleistungen = useMemo(
    () => (zaModus && zaAuswahl && zaAuswahl.positionen?.length ? baueTeilleistungsPositionen(zaAuswahl, zwischenaufmasse) : { positionen: [], fehler: null as string | null, hinweise: [] as string[] }),
    [zaModus, zaAuswahl, zwischenaufmasse],
  );
  // Kumulierte Darstellung (optional): Gesamtleistung bis zum Stichtag, davon die bisherigen Abschläge abgezogen. Voreinstellung ist AUS.
  const kumuliert = zaModus && zaJePosition && zaKumuliert && !!zaAuswahl;
  const kumResult = useMemo(() => {
    if (!kumuliert || !zaAuswahl) return null;
    const r = baueKumulierteAbschlagPositionen(zaAuswahl, zwischenaufmasse);
    if (r.fehler) return { ...r, abzugsPositionen: [] as ReturnType<typeof baueAbzugsPositionen>, fehlend: [] as string[] };
    const ids = new Set(r.vorherRechnungIds);
    const gefunden = abschlagKandidaten.filter((i) => ids.has(i.id));
    // Frühere Abschläge werden mit ihrem vollen Nettobetrag abgezogen (nach Leistung, nicht nach Zahlung)
    const abz = gefunden.map((i) => ({ ...abschlagAbzug(i), netto: Math.round(Number(i.net_amount) * 100) / 100, ust: Math.round(Number(i.tax_amount) * 100) / 100, brutto: Math.round(Number(i.gross_amount) * 100) / 100, gezahlt: true, teilweise: false }));
    const fehlend = [...ids].filter((id) => !gefunden.some((i) => i.id === id));
    return { ...r, abzugsPositionen: baueAbzugsPositionen(abz), fehlend };
  }, [kumuliert, zaAuswahl, zwischenaufmasse, abschlagKandidaten]);
  const bpModus = art === 'abschlag' && abschlagModus === 'bauphase';
  const bpErgebnis = useMemo(() => berechneBauphasen(bauphasen, bauphasenEinst), [bauphasen, bauphasenEinst]);
  const bpAuswahl = bauphasen.find((x) => x.id === gewaehltePhase) || null;
  const bpPosition = useMemo(() => {
    const e = bpAuswahl ? bpErgebnis.phasen.find((x) => x.id === bpAuswahl.id) : undefined;
    return bpModus && bpAuswahl && e ? baueBauphasenPosition(bpAuswahl, e) : { position: null, fehler: null };
  }, [bpModus, bpAuswahl, bpErgebnis]);
  const prozentAbschlag = useMemo(() => berechneProzentAbschlag([...leistungsPositionen, ...extraGueltig], zahl(abschlagProzent), mieteVoll, basis === 'angebot' ? Number(eingabe?.kiResult?.totalAreaM2) || 0 : 0), [leistungsPositionen, extraGueltig, abschlagProzent, mieteVoll, basis, eingabe]);
  const abschlagNetto = art !== 'abschlag' ? 0
    : bpModus ? Math.round((bpPosition.position ? bpPosition.position.menge * bpPosition.position.einzelpreis : 0) * 100) / 100
    : kumuliert ? (kumResult && !kumResult.fehler && kumResult.fehlend.length === 0 ? summeNetto([...kumResult.positionen, ...kumResult.abzugsPositionen]) : 0)
    : zaModus && zaJePosition ? summeNetto(teilleistungen.positionen)
    : zaModus ? Math.round((teilleistung.position ? teilleistung.position.menge * teilleistung.position.einzelpreis : 0) * 100) / 100
    : zahl(abschlagBetrag) > 0 ? Math.round(zahl(abschlagBetrag) * 100) / 100
    : prozentAbschlag.abschlagNetto;
  const abschlagZuHoch = art === 'abschlag' && !zaModus && !bpModus && istAbschlagZuHoch(abschlagNetto, gesamtNetto);
  const positionen = useMemo(() => {
    if (bpModus) return bpPosition.position ? [bpPosition.position] : [];
    if (kumResult && !kumResult.fehler && kumResult.fehlend.length === 0) return [...kumResult.positionen, ...kumResult.abzugsPositionen];
    if (kumuliert) return [];
    if (zaModus && zaJePosition) return teilleistungen.positionen;
    if (zaModus) return teilleistung.position ? [teilleistung.position] : [];
    if (art === 'abschlag') {
      if (abschlagNetto <= 0) return [];
      if (zahl(abschlagBetrag) <= 0) return prozentAbschlag.positionen;
      return [{ bezeichnung: 'Abschlagszahlung Gerüstbau', menge: 1, einheit: 'Pauschale', einzelpreis: abschlagNetto }];
    }
    return [...leistungsPositionen, ...extraGueltig, ...baueAbzugsPositionen(abzuege)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, zaModus, kumResult, kumuliert, teilleistung, abschlagNetto, abschlagBetrag, abschlagProzent, prozentAbschlag, leistungsPositionen, extraGueltig, abzuege]);
  const netto = summeNetto(positionen);
  const abzugNetto = Math.round(abzuege.reduce((s, a) => s + a.netto, 0) * 100) / 100;
  const ustRest = Math.round(netto * 19) / 100;
  const abzugsText = art === 'abschlag' ? 'Abschlagszahlung; die Verrechnung erfolgt in der Schlussrechnung.' : [abzugsHinweis(gesamtNetto, abzuege), schlussModus ? schlussPos?.mengenuebersicht : ''].filter(Boolean).join(' ') || undefined;
  // Vergleich: nach Zwischenaufmaß bereits abgerechneter Wert gegen die abgezogenen Abschläge (nur Hinweis, nichts wird still geändert)
  const abzugAbweichung = schlussModus && schlussPos && !schlussPos.fehler && Math.abs(schlussPos.bisherNetto - abzugNetto) > 0.01 ? { bisher: schlussPos.bisherNetto, abzug: abzugNetto } : null;

  const hatAngebotspreis = !!eingabe?.kiResult;
  const aufmassMoeglich = aufmassM2 > 0;
  const basisOk = basis === 'angebot' ? hatAngebotspreis : aufmassMoeglich && preisM2Zahl > 0;
  // Abschlag mit festem Betrag braucht keine Kalkulationsbasis, mit Prozent schon
  const kannAnlegen = !laeuft && !angelegt && !abschnittFehlt && positionen.length > 0 && netto > 0 && !abschlagZuHoch
    && (schlussModus ? !!schlussPos && !schlussPos.fehler : zaModus ? (kumuliert ? !!kumResult && !kumResult.fehler && kumResult.fehlend.length === 0 && netto > 0 : zaJePosition ? teilleistungen.positionen.length > 0 : !!teilleistung.position) : art === 'abschlag' && zahl(abschlagBetrag) > 0 ? true : basisOk || (art !== 'abschlag' && extraGueltig.length > 0));

  async function anlegen(overrideGrund?: string) {
    if (!eingabe) return;
    setLaeuft(true); setFehler(''); setHinweis('');
    let abgelehnt = false;
    try {
      const res = await fetchRechnungAnlegen('/api/invoices', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId,
          customer_name: customerName,
          customer_address: customerAddress || undefined,
          invoice_type: art,
          notes: [bemerkung.trim(), [eingabe.anpassungen?.skonto ? '2% Skonto bei Zahlung innerhalb von 8 Tagen.' : '', abzugsText || ''].filter(Boolean).join(' ')].filter(Boolean).join('\n') || undefined,
          geruest_nr: geruestNr.trim() || undefined,
          leistungsdatum: leistungsdatum || undefined,
          leistung_von: leistungVon && leistungsdatum ? leistungVon : undefined,
          positions: positionen,
          regiebericht_ids: regieIds.length && art !== 'abschlag' ? regieIds : undefined,
          override_grund: overrideGrund || undefined,
          // Die Menge wird auf dem Server noch einmal geprüft und atomar reserviert (Doppelabrechnung, geändertes Aufmaß)
          aufmass: zaModus && zaAuswahl ? { za_id: zaAuswahl.id, stand: aufmassStand(zaAuswahl), ...(kumuliert ? { kumuliert: true } : {}) } : schlussModus && schlussZA ? { za_id: schlussZA.id, stand: aufmassStand(schlussZA) } : undefined,
        }),
      }, async (text) => { const g = await fragAbweichung(text); if (!g) abgelehnt = true; return g; });
      const json = await res.json().catch(() => ({}));
      if (!json.success) {
        // Bewusst nicht angelegt: ruhiger Hinweis statt rotem Fehler
        if (abgelehnt && json.code === 'ABRECHNUNG_ABWEICHUNG') { setHinweis('Nicht angelegt. Es wurde nichts gespeichert.'); return; }
        if (json.code === 'REGIE_NICHT_IN_RECHNUNG') setRegieIds((prev) => prev.filter((x) => !(json.regie_ids || []).includes(x)));
        if (json.code === 'FREIGABE_FEHLT_OVERRIDE_MOEGLICH') { setBrauchtBegruendung(json.error); return; }
        throw new Error(json.error || 'Rechnung konnte nicht angelegt werden.');
      }
      let warnung = typeof json.aufmass_warnung === 'string' ? json.aufmass_warnung : '';
      // Das Zwischenaufmaß wird vom Server der Rechnung zugeordnet (gleiche Transaktionssperre), nicht mehr vom Browser.
      if (bpModus && bpAuswahl && json.invoice?.id) {
        // Bauphase als abgerechnet markieren (frisch lesen, damit nichts überschrieben wird)
        try {
          const fr = await fetch(`/api/projects?id=${projectId}`).then((r) => r.json());
          const alt = fr?.project?.data?.bauphasen ?? {};
          const neu = markiereBauphaseAbgerechnet(normalisiereBauphasen(alt.phasen), bpAuswahl.id, { id: json.invoice.id, nummer: json.invoice.invoice_number || '' }, new Date().toISOString().slice(0, 10));
          const pr = await fetch('/api/projects', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: projectId, data: { bauphasen: { ...alt, phasen: neu } } }) }).then((r) => r.json());
          if (!pr?.success) throw new Error(pr?.error || 'unbekannt');
        } catch (e) {
          warnung = `Die Rechnung ${json.invoice.invoice_number || ''} wurde angelegt, aber die Bauphase konnte nicht als abgerechnet markiert werden (${e instanceof Error ? e.message : 'Fehler'}). Bitte NICHT erneut anlegen, sonst wird doppelt berechnet.`;
        }
      }
      onCreated(json.invoice);
      if (danachAnhaenge && onAnhaengeHinzufuegen && json.invoice?.id) onAnhaengeHinzufuegen(json.invoice);
      // Schlussrechnung angelegt: wie auf der Rechnungen-Seite fragen, ob das Projekt abgeschlossen und archiviert wird (rückgängig machbar)
      if (art === 'schluss' && json.invoice?.id) { const erg = await frageUndSchliesseAb(projectId); if (erg !== 'archiviert' && erg !== 'abgelehnt') warnung = [warnung, erg].filter(Boolean).join('\n\n'); }
      if (warnung) { setAngelegt(true); setFehler(warnung); return; }
      onClose();
    } catch (e: any) {
      setFehler(e?.message || 'Fehler');
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1d1d1f] flex items-center gap-1.5"><Receipt className="h-4 w-4 text-[#e8590c]" /> Rechnung aus Auftrag erstellen</h3>
            <p className="text-[11px] text-[#86868b]">{customerName}</p>
          </div>
          <button onClick={onClose} aria-label="Schließen" className="p-1 rounded-lg hover:bg-black/5"><X className="h-4 w-4" /></button>
        </div>

        {laden ? <p className="text-xs text-[#86868b]">Lade Auftragsdaten …</p> : fehlerLaden ? <p className="text-xs text-red-600">{fehlerLaden}</p> : (
          <>
            {bestehende.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-900">
                <p className="font-semibold mb-1">Zu diesem Auftrag gibt es schon Rechnungen:</p>
                <ul className="space-y-0.5">
                  {bestehende.map((i) => <li key={i.id}>{i.invoice_number} · {eur(Number(i.gross_amount))} brutto · {i.status}</li>)}
                </ul>
                <p className="mt-1">Nur <b>Abschlagsrechnungen</b> kannst du unten abziehen. Andere bereits abgerechnete Leistungen werden hier <b>nicht</b> automatisch abgezogen. Bitte prüfen, dass nichts doppelt berechnet wird.</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-[#86868b] mb-1">Rechnungsart</label>
                <select value={art} onChange={(e) => setArt(e.target.value as 'schluss' | 'standard' | 'abschlag')} className={inputCls}>
                  <option value="abschlag">Abschlagsrechnung</option>
                  <option value="schluss">Schlussrechnung</option>
                  <option value="standard">Rechnung</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#86868b] mb-1">Abrechnung nach</label>
                <select value={basis} onChange={(e) => setBasis(e.target.value as RechnungsBasis)} disabled={schlussModus} className={inputCls}>
                  <option value="angebot">Angebotspreis</option>
                  <option value="aufmass">Aufmaß (Fläche × Preis/m²)</option>
                </select>
              </div>
            </div>

            {!schlussModus && basis === 'angebot' && !hatAngebotspreis && (
              <p className="text-xs text-red-600">Für diesen Auftrag ist kein berechnetes Angebot gespeichert. Bitte nach Aufmaß abrechnen oder zuerst im Aufmaß (Schritt 6) berechnen.</p>
            )}
            {art === 'schluss' && hatAbschnitte && (
              <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-2" data-testid="schluss-abschnitte">
                <label className="block text-xs font-semibold text-[#1d1d1f]">Teilschlussrechnung für Bauabschnitt
                  <select value={schlussAbschnitt} data-testid="schluss-abschnitt-wahl" className={inputCls + ' mt-1'} onChange={(e) => {
                    const ab = e.target.value; setSchlussAbschnitt(ab)
                    // Abschläge, mit denen die Zwischenaufmaße DIESES Abschnitts abgerechnet wurden, sind genau der Abzug: nur diese vorauswählen
                    const l = ab ? nurAbschnitt(zwischenaufmasse, ab) : []
                    const z = l.length ? l[l.length - 1] : null
                    const ids = z ? rechnungenAusAufmass(zwischenaufmasse, z.id) : new Set<string>()
                    setGewaehlteAbschlaege(new Set(abschlagKandidaten.filter((i) => ids.has(i.id) && abschlagAbzug(i).abziehbar).map((i) => i.id)))
                  }}>
                    <option value="">Bauabschnitt wählen …</option>
                    {abschnittsListe.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <p className="text-[11px] text-[#86868b]">Dieser Auftrag hat Bauabschnitte. Die Schlussrechnung wird je Bauabschnitt nach dessen letztem Zwischenaufmaß erstellt. Die anderen Abschnitte bleiben offen. Kran, Statik, Rabatt und Nachträge aus dem Angebot werden hier nicht automatisch eingetragen, damit sie nicht je Abschnitt doppelt berechnet werden; bei Bedarf unter „Weitere Positionen“ ergänzen.</p>
              </div>
            )}
            {art === 'schluss' && hatAbschnitte && schlussModus && schlussPos && (
              <div className="space-y-1" data-testid="schluss-aufmass-positionen">
                {schlussPos.fehler && <p className="text-xs text-red-600">{schlussPos.fehler}</p>}
                {schlussPos.positionen.map((p, i) => (
                  <p key={i} className="text-xs text-[#1d1d1f]">{p.bezeichnung.split(' – ')[0]}: {p.menge.toLocaleString('de-DE')} {p.einheit} × {eur(p.einzelpreis)} = <b>{eur(Math.round(p.menge * p.einzelpreis * 100) / 100)}</b></p>
                ))}
                {schlussPos.hinweise.map((h, i) => <p key={i} className="text-xs text-red-600">⚠️ {h}</p>)}
                {abzugAbweichung && <p className="text-xs text-red-600" data-testid="schluss-abzug-abweichung">⚠️ Nach Zwischenaufmaß sind bisher {eur(abzugAbweichung.bisher)} netto abgerechnet, als Abschläge werden {eur(abzugAbweichung.abzug)} abgezogen. Bitte die ausgewählten Abschläge prüfen.</p>}
              </div>
            )}
            {art === 'schluss' && letztesZA && !hatAbschnitte && (
              <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-2" data-testid="schluss-aufmass">
                <label className="flex items-start gap-2 text-xs cursor-pointer text-[#1d1d1f]">
                  <input type="checkbox" checked={schlussAufmass} onChange={(e) => {
                    const an = e.target.checked; setSchlussAufmass(an);
                    // Abschläge, mit denen die Zwischenaufmaße abgerechnet wurden, sind genau der Abzug: vorauswählen (bereits gewählte bleiben)
                    if (an && letztesZA) {
                      const ids = rechnungenAusAufmass(zwischenaufmasse, letztesZA.id);
                      setGewaehlteAbschlaege((prev) => { const s = new Set(prev); abschlagKandidaten.filter((i) => ids.has(i.id) && abschlagAbzug(i).abziehbar).forEach((i) => s.add(i.id)); return s; });
                    }
                  }} className="mt-0.5" />
                  <span>Leistung nach <b>Schlussaufmaß {zwischenaufmassNr(letztesZA)}</b> abrechnen (kumuliert je Position). Bereits abgerechnete Mengen werden über den Abzug der Abschläge verrechnet.</span>
                </label>
                {schlussModus && schlussPos && (
                  <div className="space-y-1" data-testid="schluss-aufmass-positionen">
                    {schlussPos.fehler && <p className="text-xs text-red-600">{schlussPos.fehler}</p>}
                    {schlussPos.positionen.map((p, i) => (
                      <p key={i} className="text-xs text-[#1d1d1f]">{p.bezeichnung.split(' – ')[0]}: {p.menge.toLocaleString('de-DE')} {p.einheit} × {eur(p.einzelpreis)} = <b>{eur(Math.round(p.menge * p.einzelpreis * 100) / 100)}</b></p>
                    ))}
                    {schlussPos.hinweise.map((h, i) => <p key={i} className="text-xs text-red-600">⚠️ {h}</p>)}
                    {abzugAbweichung && <p className="text-xs text-red-600" data-testid="schluss-abzug-abweichung">⚠️ Nach Zwischenaufmaß sind bisher {eur(abzugAbweichung.bisher)} netto abgerechnet, als Abschläge werden {eur(abzugAbweichung.abzug)} abgezogen. Bitte die ausgewählten Abschläge prüfen.</p>}
                  </div>
                )}
              </div>
            )}
            {!schlussModus && basis === 'aufmass' && (
              <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-2">
                {aufmassMoeglich ? (
                  <p className="text-xs text-[#1d1d1f]">Aufgemessene Fläche (laut Aufmaßblatt, inkl. Mindestlänge): <b>{aufmassM2.toLocaleString('de-DE')} m²</b></p>
                ) : (
                  <p className="text-xs text-red-600">Für diesen Auftrag sind keine Maße (Länge × Höhe) gespeichert – Abrechnung nach Aufmaß nicht möglich.</p>
                )}
                <div>
                  <label className="block text-[11px] text-[#86868b] mb-1">Preis je m² (netto, €){firmenPreisM2 ? ` – Firmenstandard ${firmenPreisM2.replace('.', ',')} €` : ''}</label>
                  <input value={preisM2} onChange={(e) => setPreisM2(e.target.value)} inputMode="decimal" placeholder="z. B. 12,50" className={inputCls} />
                </div>
              </div>
            )}

            {art === 'abschlag' && (
              <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-2">
                {(zwischenaufmasse.length > 0 || bauphasen.length > 0) && (
                  <div>
                    <label className="block text-[11px] text-[#86868b] mb-1">Berechnung</label>
                    <select value={abschlagModus} onChange={(e) => setAbschlagModus(e.target.value as 'betrag' | 'zwischenaufmass' | 'bauphase')} className={inputCls}>
                      <option value="betrag">Betrag oder Prozent</option>
                      {zwischenaufmasse.length > 0 && <option value="zwischenaufmass">Nach Zwischenaufmaß (nur neue Menge)</option>}
                      {bauphasen.length > 0 && <option value="bauphase">Nach Bauphase (Aufbau / Abbau / Teilrückbau)</option>}
                    </select>
                  </div>
                )}
                {bpModus ? (
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] text-[#86868b] mb-1">Bauphase</label>
                      <select value={gewaehltePhase} onChange={(e) => setGewaehltePhase(e.target.value)} className={inputCls}>
                        {bpErgebnis.phasen.map((e) => {
                          const ph = bauphasen.find((x) => x.id === e.id);
                          return <option key={e.id} value={e.id} disabled={!!ph?.rechnungId}>{e.art === 'aufbau' ? 'Aufbau' : 'Abbau'} · {new Date(e.datum + 'T12:00:00').toLocaleDateString('de-DE')} · {e.flaecheM2.toLocaleString('de-DE')} m² · {eur(e.betrag)}{ph?.rechnungId ? ` · schon abgerechnet (${ph.rechnungNr || ''})` : ''}</option>;
                        })}
                      </select>
                    </div>
                    {bpPosition.fehler && <p className="text-xs text-red-600">{bpPosition.fehler}</p>}
                    {bpPosition.position && <p className="text-xs text-[#1d1d1f]">{bpPosition.position.bezeichnung} = <b>{eur(abschlagNetto)}</b> netto</p>}
                    <p className="text-[11px] text-[#86868b]">Beträge, Prozentsätze und Mengen stellst du beim Auftrag unter „Bauphasen“ ein.</p>
                  </div>
                ) : zaModus ? (
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] text-[#86868b] mb-1">Zwischenaufmaß</label>
                      <select value={gewaehltesZA} onChange={(e) => setGewaehltesZA(e.target.value)} className={inputCls}>
                        {zwischenaufmasse.map((z) => (
                          <option key={z.id} value={z.id} disabled={!!z.rechnungId}>
                            {zwischenaufmassNr(z)}{abschnittVon(z) ? ` · ${abschnittVon(z)}` : ''} · {new Date(z.stichtag + 'T12:00:00').toLocaleDateString('de-DE')} · {z.flaecheM2.toLocaleString('de-DE')} m² kumuliert{z.rechnungId ? ` · schon abgerechnet (${z.rechnungNr || ''})` : ` · neu ${neueMengeM2(z, zwischenaufmasse).toLocaleString('de-DE')} m²`}
                          </option>
                        ))}
                      </select>
                    </div>
                    {zaJePosition && (
                      <label className="flex items-start gap-2 text-xs text-[#1d1d1f]">
                        <input type="checkbox" data-testid="za-kumuliert" checked={zaKumuliert} onChange={(e) => setZaKumuliert(e.target.checked)} className="mt-0.5" />
                        <span>Gesamtleistung bis zum Stichtag ausweisen und die bisherigen Abschläge abziehen (statt nur die neue Menge). Der Zahlbetrag ist gleich, wenn die früheren Rechnungen genau nach Menge × Preis gestellt wurden.</span>
                      </label>
                    )}
                    {kumuliert && kumResult ? (
                      <div className="space-y-1" data-testid="za-kumuliert-positionen">
                        {kumResult.fehler && <p className="text-xs text-red-600">{kumResult.fehler}</p>}
                        {kumResult.fehlend.length > 0 && <p className="text-xs text-red-600">⚠️ Eine frühere Abschlagsrechnung dieses Aufmaßes wurde nicht gefunden (storniert oder gelöscht?). Bitte die Darstellung „nur neue Menge“ wählen oder die Rechnungen prüfen.</p>}
                        {kumResult.positionen.map((p, i) => (
                          <p key={i} className="text-xs text-[#1d1d1f]">{p.bezeichnung.split(' – ')[0]}: {p.menge.toLocaleString('de-DE')} {p.einheit} × {eur(p.einzelpreis)} = <b>{eur(Math.round(p.menge * p.einzelpreis * 100) / 100)}</b></p>
                        ))}
                        {kumResult.abzugsPositionen.map((p, i) => (
                          <p key={`a${i}`} className="text-xs text-[#1d1d1f]">{p.bezeichnung.split(' (netto')[0]}: <b>{eur(p.einzelpreis)}</b></p>
                        ))}
                        {kumResult.hinweise.map((h, i) => <p key={`h${i}`} className="text-xs text-red-600">⚠️ {h}</p>)}
                        {!kumResult.fehler && <p className="text-xs text-[#1d1d1f]">Zahlbetrag netto <b>{eur(abschlagNetto)}</b></p>}
                      </div>
                    ) : zaJePosition ? (
                      <div className="space-y-1" data-testid="za-dialog-positionen">
                        {teilleistungen.fehler && <p className="text-xs text-red-600">{teilleistungen.fehler}</p>}
                        {teilleistungen.positionen.map((p, i) => (
                          <p key={i} className="text-xs text-[#1d1d1f]">{p.bezeichnung.split(' – ')[0]}: {p.menge.toLocaleString('de-DE')} {p.einheit} × {eur(p.einzelpreis)} = <b>{eur(Math.round(p.menge * p.einzelpreis * 100) / 100)}</b></p>
                        ))}
                        {teilleistungen.hinweise.map((h, i) => <p key={i} className="text-xs text-red-600">⚠️ {h}</p>)}
                        {teilleistungen.positionen.length > 0 && <p className="text-xs text-[#1d1d1f]">Summe netto <b>{eur(abschlagNetto)}</b></p>}
                      </div>
                    ) : (<>
                    <div>
                      <label className="block text-[11px] text-[#86868b] mb-1">Preis je m² netto (€)</label>
                      <input value={preisM2} onChange={(e) => setPreisM2(e.target.value)} inputMode="decimal" placeholder="z. B. 8,50" className={inputCls} />
                    </div>
                    {teilleistung.fehler && <p className="text-xs text-red-600">{teilleistung.fehler}</p>}
                    {teilleistung.position && (
                      <p className="text-xs text-[#1d1d1f]">{teilleistung.position.menge.toLocaleString('de-DE')} m² × {eur(teilleistung.position.einzelpreis)} = <b>{eur(abschlagNetto)}</b> netto</p>
                    )}
                    </>)}
                  </div>
                ) : (<>
                <p className="text-[11px] text-[#86868b]">Eine Abschlagsrechnung gehört zu diesem Auftrag. In der Schlussrechnung wird sie später automatisch netto abgezogen (§ 14 Abs. 5 UStG). Gib entweder einen Betrag oder Prozent der Gesamtleistung an.</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[#86868b] mb-1">Betrag netto (€)</label>
                    <input value={abschlagBetrag} onChange={(e) => setAbschlagBetrag(e.target.value)} inputMode="decimal" placeholder="z. B. 3000" className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#86868b] mb-1">oder Prozent der Gesamtleistung</label>
                    <input value={abschlagProzent} onChange={(e) => setAbschlagProzent(e.target.value)} inputMode="decimal" placeholder="z. B. 30" disabled={zahl(abschlagBetrag) > 0} className={inputCls + (zahl(abschlagBetrag) > 0 ? ' opacity-50' : '')} />
                  </div>
                </div>
                {zahl(abschlagBetrag) <= 0 && zahl(abschlagProzent) > 0 && (
                  prozentAbschlag.mieteGetrennt
                    ? <p className="text-xs text-[#1d1d1f]">Leistung ohne Miete {eur(prozentAbschlag.leistungNetto)} × {zahl(abschlagProzent).toLocaleString('de-DE')} % + Miete {eur(prozentAbschlag.mieteNetto)} (100 %) = <b>{eur(abschlagNetto)}</b> netto</p>
                    : <p className="text-xs text-[#1d1d1f]">Gesamtleistung netto {eur(gesamtNetto)} × {zahl(abschlagProzent).toLocaleString('de-DE')} % = <b>{eur(abschlagNetto)}</b> netto</p>
                )}
                {zahl(abschlagBetrag) <= 0 && prozentAbschlag.mieteNetto > 0 && (
                  <label className="flex items-center gap-2 text-xs text-[#1d1d1f]" data-testid="abschlag-miete-voll">
                    <input type="checkbox" checked={mieteVoll} onChange={(e) => setMieteVoll(e.target.checked)} />
                    Miete zu 100 % abrechnen (der Prozentsatz gilt nur für die Leistung ohne Miete)
                  </label>
                )}
                {abschlagZuHoch && (
                  <p className="text-xs text-red-600">Der Abschlag ist höher als die Gesamtleistung (netto {eur(gesamtNetto)}). Bitte Betrag oder Prozent prüfen.</p>
                )}
                </>)}
              </div>
            )}

            <div>
              <p className="text-xs font-semibold text-[#1d1d1f] mb-1">Bestätigte Nachträge</p>
              {nachtraege.length === 0 ? (
                <p className="text-[11px] text-[#86868b]">Keine vom Kunden bestätigten Nachträge vorhanden. (Offene Nachträge werden nicht berechnet.)</p>
              ) : (
                <ul className="space-y-1">
                  {nachtraege.map((n) => (
                    <li key={n.id}>
                      <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <input type="checkbox" checked={gewaehlteNachtraege.has(n.id)}
                          onChange={() => setGewaehlteNachtraege((prev) => { const s = new Set(prev); s.has(n.id) ? s.delete(n.id) : s.add(n.id); return s; })} />
                        <span>{nachtragNummer(n)} · {n.titel}</span>
                        {nachtraegeAufmass.has(n.id) && <span className="text-[11px] text-amber-700" data-testid={`nachtrag-ueber-aufmass-${n.nr}`}>wird über das Aufmaß abgerechnet{gewaehlteNachtraege.has(n.id) ? ' – nicht zusätzlich berechnen, sonst doppelt!' : ''}</span>}
                        <span className="ml-auto font-medium">{eur(n.betrag)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {art === 'schluss' && abschlagKandidaten.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-[#1d1d1f] mb-1">Abschlagsrechnungen abziehen</p>
                <p className="text-[11px] text-[#86868b] mb-1">Abgezogen wird netto, die Umsatzsteuer wird nur auf den Restbetrag berechnet (§ 14 Abs. 5 UStG). Vorausgewählt sind bezahlte Abschläge.</p>
                <ul className="space-y-1">
                  {abschlagKandidaten.map((i) => {
                    const a = abschlagAbzug(i);
                    const ohneAuftrag = i.project_id !== projectId;
                    return (
                      <li key={i.id}>
                        <label className={`flex items-center gap-2 text-xs ${a.abziehbar ? 'cursor-pointer' : 'opacity-60'}`}>
                          <input type="checkbox" disabled={!a.abziehbar} checked={gewaehlteAbschlaege.has(i.id)}
                            onChange={() => setGewaehlteAbschlaege((prev) => { const s = new Set(prev); s.has(i.id) ? s.delete(i.id) : s.add(i.id); return s; })} />
                          <span>
                            {i.invoice_number} · {a.teilweise ? 'teilweise bezahlt' : a.gezahlt ? 'bezahlt' : 'noch nicht bezahlt'}
                            {ohneAuftrag ? ' · ohne Auftragszuordnung, bitte prüfen' : ''}
                            {!a.abziehbar ? ' · anderer Steuersatz, nicht abziehbar' : ''}
                          </span>
                          <span className="ml-auto font-medium">− {eur(a.netto)} netto</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {abzuege.some((a) => !a.gezahlt) && (
                  <p className="text-[11px] text-red-600 mt-1">Ein ausgewählter Abschlag ist noch nicht bezahlt. Nach § 14 Abs. 5 UStG werden vereinnahmte Beträge abgezogen. Bitte mit dem Steuerberater klären.</p>
                )}
              </div>
            )}

            <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-2">
              <p className="text-xs font-semibold text-[#1d1d1f]">Kopfdaten der Rechnung</p>
              <p className="text-[11px] text-[#86868b]">Die Rechnungsnummer wird beim Anlegen automatisch vergeben.</p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[#86868b] mb-1">Gerüst-Nr. (ID zur eindeutigen Zuordnung)</label>
                  <input value={geruestNr} onChange={(e) => setGeruestNr(e.target.value)} maxLength={60} placeholder="z. B. G-2026-014" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-[#86868b] mb-1">{leistungVon ? 'Leistungszeitraum bis' : 'Leistungsdatum'}</label>
                  <input type="date" value={leistungsdatum} onChange={(e) => setLeistungsdatum(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-[#86868b] mb-1">Leistungszeitraum von (optional)</label>
                  <input type="date" data-testid="leistung-von" value={leistungVon} max={leistungsdatum || undefined} onChange={(e) => setLeistungVon(e.target.value)} className={inputCls} />
                  {leistungVon && !leistungsdatum && <p className="text-[11px] text-red-600 mt-1">Bitte auch das Ende des Zeitraums eintragen, sonst wird nur das Leistungsdatum verwendet.</p>}
                  {leistungVon && leistungsdatum && leistungVon >= leistungsdatum && <p className="text-[11px] text-red-600 mt-1">Der Beginn muss vor dem Ende liegen.</p>}
                </div>
              </div>
              {onAnhaengeHinzufuegen && (
                <label className="flex items-center gap-2 text-xs text-[#1d1d1f]">
                  <input type="checkbox" checked={danachAnhaenge} onChange={(e) => setDanachAnhaenge(e.target.checked)} />
                  Nach dem Anlegen Dokumente hinzufügen (Bilder, PDF, Excel, E-Mails zu Zusatzvereinbarungen)
                </label>
              )}
              <div>
                <label className="block text-[11px] text-[#86868b] mb-1">Bemerkungen (zusätzliche Vereinbarungen, erscheinen auf der Rechnung)</label>
                <textarea value={bemerkung} onChange={(e) => setBemerkung(e.target.value)} rows={3} maxLength={1500} placeholder="z. B. Schultertransport aus Grund X, war nicht vorgesehen. Alu-Podesttreppe unter 5 m aus sicherheitstechnischen Gründen vereinbart." className={inputCls} />
              </div>
            </div>

            {art !== 'abschlag' && (
              <RegieUebernahme projectId={projectId} uebernommen={regieIds}
                onUebernehmen={(neu, ids) => { setExtra((prev) => [...prev, ...neu.map((n) => ({ bezeichnung: n.bezeichnung, menge: n.menge, einheit: n.einheit, einzelpreis: n.einzelpreis }))]); setRegieIds((prev) => [...new Set([...prev, ...ids])]); }} />
            )}
            {art === 'abschlag' && <p className="text-[11px] text-[#86868b]">Regieberichte lassen sich in einer Abschlagsrechnung unter Rechnungen → Neue Rechnung → Abschlagsrechnung mit ihren Positionen übernehmen.</p>}

            <div className="rounded-lg bg-[#f5f5f7] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#1d1d1f]">Weitere Einzelpositionen</p>
                <div className="flex items-center gap-3">
                  {katalog.some((k) => k.artikelnummer) && (
                    <label className="flex items-center gap-1 text-xs text-[#6e6e73]">
                      <input type="checkbox" checked={artikelnummerUebernehmen} onChange={(e) => setArtikelnummerUebernehmen(e.target.checked)} data-testid="artikelnummer-uebernehmen" />
                      Art.-Nr. übernehmen
                    </label>
                  )}
                  {katalog.length > 0 && (
                    <select value="" onChange={(e) => { const k = katalog.find((x) => x.id === e.target.value); if (k) setExtra([...extra, katalogAlsPosition(k, 1, artikelnummerUebernehmen)]) }} aria-label="Aus Leistungskatalog" className="text-xs rounded border border-black/10 bg-white px-1 py-0.5 max-w-[14rem]">
                      <option value="">Aus Leistungskatalog …</option>
                      {katalog.map((k) => <option key={k.id} value={k.id}>{k.bezeichnung} ({k.einheit}{k.preis !== null ? `, ${k.preis.toFixed(2).replace('.', ',')} €` : ''})</option>)}
                    </select>
                  )}
                  <button type="button" onClick={() => setExtra([...extra, { bezeichnung: '', menge: 1, einheit: 'Stk.', einzelpreis: 0 }])} className="text-xs text-[#e8590c] font-semibold hover:underline">+ Position</button>
                </div>
              </div>
              <p className="text-[11px] text-[#86868b]">Zusätzlich zur Hauptleistung, z. B. Gerüst/Modul mit Maßen, zusätzliche Arbeitslage, Rollgerüst, Hängegerüst, Gitterträger, Konsolen, Plane oder Zelt. Unter „Details" wählst du die Art und trägst Maße ein.</p>
              <datalist id="geruest-ids-dialog">
                {Array.from(new Set(extra.map((x) => x.geruestId).filter((x): x is string => !!x))).map((g) => <option key={g} value={g} />)}
              </datalist>
              {extra.map((p, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-center">
                  <input value={p.bezeichnung} onChange={(e) => setExtra(extra.map((x, n) => (n === i ? aktualisierePosition(x, 'bezeichnung', e.target.value) : x)))} placeholder="Bezeichnung" className={`${inputCls} col-span-12`} />
                  <input value={String(p.menge)} onChange={(e) => setExtra(extra.map((x, n) => (n === i ? aktualisierePosition(x, 'menge', e.target.value) : x)))} aria-label="Menge" className={`${inputCls} col-span-3 text-right`} />
                  <input value={p.einheit} onChange={(e) => setExtra(extra.map((x, n) => (n === i ? aktualisierePosition(x, 'einheit', e.target.value) : x)))} aria-label="Einheit" className={`${inputCls} col-span-3`} />
                  <input value={String(p.einzelpreis)} onChange={(e) => setExtra(extra.map((x, n) => (n === i ? aktualisierePosition(x, 'einzelpreis', e.target.value) : x)))} aria-label="Einzelpreis netto" className={`${inputCls} col-span-4 text-right`} />
                  <button type="button" onClick={() => setExtra(extra.filter((_, n) => n !== i))} className="col-span-2 text-xs text-red-600 hover:underline">Entfernen</button>
                  {(p as KatalogPosition).freitext && (
                    <input value={p.bemerkung ?? ''} onChange={(e) => setExtra(extra.map((x, n) => (n === i ? aktualisierePosition(x, 'bemerkung', e.target.value) : x)))} placeholder="Freitext ausfüllen (z. B. Straße, Zeitraum)" aria-label="Freitext" data-testid="position-freitext" className={`${inputCls} col-span-12 ${(p.bemerkung ?? '').trim() ? '' : 'border-amber-400'}`} />
                  )}
                  <div className="col-span-12">
                    <button type="button" onClick={() => setExtraDetail((d) => ({ ...d, [i]: !d[i] }))} className="text-xs text-blue-600 hover:underline">{extraDetail[i] ? 'Details ausblenden' : 'Details (Art.-Nr., Art, Maße L × B × H, Gerüst-ID, Faktor, Bemerkung)'}</button>
                  </div>
                  {extraDetail[i] && (
                    <PositionDetails p={p} geruestListeId="geruest-ids-dialog"
                      onFeld={(f, w) => setExtra(extra.map((x, n) => (n === i ? aktualisierePosition(x, f, w) : x)))}
                      onMenge={(menge, einheit) => setExtra(extra.map((x, n) => (n === i ? { ...x, menge, einheit } : x)))} />
                  )}
                </div>
              ))}
              {extra.some((e) => e.bezeichnung.trim() && e.menge > 0 && !(e.einzelpreis > 0)) && <p className="text-[11px] text-amber-700" data-testid="extra-preis-fehlt">Bei {extra.filter((e) => e.bezeichnung.trim() && e.menge > 0 && !(e.einzelpreis > 0)).length === 1 ? 'einer Position fehlt' : 'mehreren Positionen fehlen'} noch der Preis (Einzelpreis netto). Bitte eintragen, sonst steht 0,00 € auf der Rechnung.</p>}
              {art !== 'abschlag' && extra.some((e) => e.bezeichnung.trim() && !(e.menge > 0)) && <p className="text-[11px] text-red-600">Eine Position ohne Menge wird nicht auf die Rechnung übernommen.</p>}
              {art === 'abschlag' && extraGueltig.length > 0 && <p className="text-[11px] text-[#86868b]">Bei einer Abschlagsrechnung zählen die Einzelpositionen zur Gesamtleistung, auf die sich der Prozentwert bezieht. Die Rechnung selbst zeigt nur die Abschlagszahlung.</p>}
            </div>

            <div>
              <p className="text-xs font-semibold text-[#1d1d1f] mb-1">Positionen der Rechnung</p>
              <ul className="divide-y divide-black/5 rounded-lg border border-black/10 text-xs">
                {positionen.map((p, i) => (
                  <li key={i} className="flex items-start gap-2 px-3 py-2">
                    <span className="flex-1">{p.bezeichnung}</span>
                    <span className="whitespace-nowrap font-medium">{eur((Number(p.menge) || 0) * (Number(p.einzelpreis) || 0))}</span>
                  </li>
                ))}
                {abzuege.length > 0 && (
                  <li className="flex items-center gap-2 px-3 py-2 text-[#86868b]">
                    <span className="flex-1">Gesamtleistung netto {eur(gesamtNetto)}, abzüglich Abschläge netto {eur(abzugNetto)}</span>
                  </li>
                )}
                <li className="flex items-center gap-2 px-3 py-2 bg-[#f5f5f7] font-semibold">
                  <span className="flex-1">Summe netto (zzgl. MwSt.)</span>
                  <span>{eur(netto)}</span>
                </li>
                {(abzuege.length > 0 || art === 'abschlag') && (
                  <>
                    <li className="flex items-center gap-2 px-3 py-2"><span className="flex-1">{art === 'abschlag' ? 'zzgl. 19 % USt' : 'zzgl. 19 % USt auf den Restbetrag'}</span><span>{eur(ustRest)}</span></li>
                    <li className="flex items-center gap-2 px-3 py-2 font-semibold"><span className="flex-1">{art === 'abschlag' ? 'Abschlag brutto' : 'Restbetrag brutto'}</span><span>{eur(Math.round((netto + ustRest) * 100) / 100)}</span></li>
                  </>
                )}
              </ul>
              {istAbzugZuHoch(gesamtNetto, abzuege) && (
                <p className="text-xs text-red-600 mt-1">Der Abzug ist so hoch wie oder höher als die Gesamtleistung. Bitte Auswahl prüfen (bei Überzahlung wäre eine Gutschrift nötig).</p>
              )}
              {projektDaten && daten === undefined && (
                <p className="text-[10px] text-[#86868b] mt-1">Grundlage: gespeicherter Stand des Auftrags.</p>
              )}
            </div>

            {abwFrage && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2" data-testid="abw-frage">
                <p className="text-[11px] text-amber-900 whitespace-pre-line">{abwFrage.text}</p>
                <input value={abwGrund} onChange={(e) => setAbwGrund(e.target.value)} placeholder={`Begründung für die Freigabe (mind. ${MIN_GRUND_LAENGE} Zeichen)`} className={inputCls} data-testid="abw-grund" />
                <div className="flex gap-2">
                  <button onClick={() => abwFrage.antwort(abwGrund.trim())} disabled={abwGrund.trim().length < MIN_GRUND_LAENGE} className="rounded-lg bg-[#e8590c] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">Mit Begründung freigeben</button>
                  <button onClick={() => abwFrage.antwort(null)} className="rounded-lg bg-black/10 px-3 py-1.5 text-xs text-[#1d1d1f]">Nicht anlegen</button>
                </div>
              </div>
            )}

            {brauchtBegruendung && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
                <p className="text-[11px] text-amber-900">{brauchtBegruendung}</p>
                <input value={begruendung} onChange={(e) => setBegruendung(e.target.value)} placeholder="Begründung für die Überschreibung" className={inputCls} />
                <button onClick={() => begruendung.trim() && anlegen(begruendung.trim())} disabled={laeuft || !begruendung.trim()} className="rounded-lg bg-[#e8590c] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">Mit Begründung anlegen</button>
              </div>
            )}

            {hinweis && <p className="text-xs text-[#1d1d1f]" data-testid="abw-hinweis">{hinweis}</p>}
            {fehler && <p className="text-xs text-red-600">❌ {fehler}</p>}
            <div className="flex gap-2">
              <button onClick={() => anlegen()} disabled={!kannAnlegen || !!brauchtBegruendung} className="flex-1 rounded-lg bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-50 py-2 text-sm font-semibold text-white">
                {laeuft ? 'Legt an …' : `${art === 'schluss' ? 'Schlussrechnung' : art === 'abschlag' ? 'Abschlagsrechnung' : 'Rechnung'} anlegen`}
              </button>
              <button onClick={onClose} className="rounded-lg bg-black/10 hover:bg-black/20 px-3 py-2 text-sm text-[#1d1d1f]">Abbrechen</button>
            </div>
            <p className="text-[10px] text-[#86868b]">Die Rechnung wird nur angelegt, nicht versendet. Versand bleibt ein eigener Schritt.</p>
          </>
        )}
      </div>
    </div>
  );
}
