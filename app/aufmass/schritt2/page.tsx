'use client';

import SymbolIcon from '@/components/aufmaß/SymbolIcon';
import WizardKopf from '@/components/aufmaß/WizardKopf';
import { Building2, Waypoints } from 'lucide-react';
import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { setzeMarkierung, leseSchrittGeladenesProjekt, setzeSchrittGeladenesProjekt, leiteStepsAusKiResultAb, aufmassSchrittZiel, istBrueckeLokal } from '@/lib/aufmass-projekt-session';
import { leseLidarFuerProjekt } from '@/lib/aufmass-eigentuemer';
import { speichereEntwurf } from '@/lib/aufmass-entwurf';
import { speichereSchrittAuto } from '@/lib/aufmass-autosave';
import { teileVorbelegung } from '@/lib/lidar-teile-vorbelegung';
import { ebenenZuVorschlaegen, ebenenSignatur, flaecheM2, type EbenenVorschlag } from '@/lib/lidar-ebenen';
import { planHinweiseFuerAufmass, type PlanImport } from '@/lib/cad/plan-import';
import KIWarnings from '@/components/aufmaß/KIWarnings';
import { useKIValidation } from '@/hooks/useKIValidation';
import { PartialScaffoldInput } from '@/types/scaffold';
import { LASTKLASSEN, BREITENKLASSEN, breitenklasseText, vorschlagLastklasse } from '@/lib/geruestklassen';
import { gewerkeVonStep1 } from '@/lib/aufmass-projekt-session';

function Schritt2Content() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = searchParams.get('id');
  // NEU: eindeutiges Signal zwischen den beiden Lade-Effekten (siehe unten) –
  // ob GERADE FRISCH von der Datenbank geladen wurde oder nicht.
  const istFrischGeladenRef = useRef(false);
  // FIX (Bug-Report: "kommt nichts bei Schritt 2 an" – neuer LiDAR-Scan
  // für ein BESTEHENDES Projekt): signalisiert, wann der Datenbank-Ladeeffekt
  // unten fertig ist (egal ob er wirklich geladen hat oder – weil dieselbe
  // Sitzung – gar nicht musste). Der zweite Effekt (LiDAR-/Grundriss-
  // Übernahme) wartet darauf, bevor er bei einem bestehenden Projekt
  // überhaupt anfängt – sonst könnte die asynchrone DB-Antwort SPÄTER
  // ankommen und frisch übernommene Scan-Werte wieder überschreiben.
  const [dbLadungAbgeschlossen, setDbLadungAbgeschlossen] = useState(false);
  const [step1Data, setStep1Data] = useState<any>(null);
  const [lidarUebernommen, setLidarUebernommen] = useState(false);
  const [teileHinweis, setTeileHinweis] = useState('');
  const [kiUebernommen, setKiUebernommen] = useState(false);
  const [grundrissUebernommen, setGrundrissUebernommen] = useState(false);
  const [hoeheGeschaetzt, setHoeheGeschaetzt] = useState(false);
  const [planHinweise, setPlanHinweise] = useState<string[]>([]);
  const [planGelesen, setPlanGelesen] = useState(false);
  // NEU: Vorschläge für weitere Abschnitte aus LiDAR-Ebenen mit deutlich
  // abweichender Höhe (z.B. Anbau) – wird NICHT automatisch übernommen,
  // nur vorgeschlagen. Einfache Wände desselben Gebäudes (gleiche Höhe)
  // würden sonst fälschlich als eigene Abschnitte gezählt und das Gerüst
  // für mehrere Gebäude statt eines berechnen.
  const [abschnittVorschlaege, setAbschnittVorschlaege] = useState<{ bezeichnung: string; laenge: string; hoehe: string }[]>([]);
  // NEU: Alle weiteren vom Scan erkannten Wände (auch gleich hohe) erscheinen als
  // Auswahlliste – erst nach Klick werden sie zu Abschnitten. Scans mit Gerüst
  // oder gegenüberliegenden Wänden würden sonst die Fläche vervielfachen.
  const [ebenenVorschlag, setEbenenVorschlag] = useState<EbenenVorschlag[]>([]);
  const ebenenSigRef = useRef('');

function leeresFormS2() {
  return {
    laenge: '',
    hoehe: '',
    breite: '',
    traufhoehe: '',
    abschnitte: [] as { bezeichnung: string; laenge: string; hoehe: string }[],
    // Balkone: abschnitt '0' = Abschnitt 1 (Hauptfassade), '1' = erster weiterer Abschnitt usw.
    balkone: [] as { abschnitt: string; bezeichnung: string; breite: string; anzahl: string; auskragung: string; modus: 'durchlaufend' | 'ausgespart'; abzug: boolean }[],
    bruecke: {
      spannweiten: [{ bezeichnung: 'Feld 1', spannweiteM: '', breiteM: '' }] as { bezeichnung: string; spannweiteM: string; breiteM: string }[],
      hoeheUeberGrundM: '',
      aufhaengung: 'bodenstehend' as 'haengend' | 'bodenstehend',
      untergrundArt: 'strasse' as 'strasse' | 'schiene' | 'gewaesser' | 'gelaende',
      verkehrEinschraenkungNoetig: false,
    },
    dachform: '',
    dachueberstand: '',
    fassade: '',
    lastklasse: 3 as number,
    breitenklasse: '' as string,
    lkVonS1: null as number | null,
    bkVonS1: '' as string,
    garagen: false,
    fluchtwege: false,
    werbeanlagen: false,
    hauseingaenge: '',
    hindernisse: [] as string[],
    durchfahrt: false,
  };
}

  const [form, setForm] = useState(leeresFormS2());

  const hindernisListe = ['Erker', 'Balkon', 'Wintergarten', 'Kamin', 'Gaube', 'Markise'];
  const dachformen = ['Satteldach', 'Flachdach', 'Pultdach', 'Walmdach', 'Mansarddach', 'Zeltdach'];
  const fassaden = ['Klinker', 'WDVS', 'Beton', 'Naturstein', 'Glas', 'Holz', 'Putz', 'Denkmalschutz'];

  // ==========================================================
  // KI-MAPPING: Dein Form-State → KI-Engine Format
  // ==========================================================
  function mapFormToKIInput(): PartialScaffoldInput {
    // Fassade mappen
    const fassadeMap: Record<string, any> = {
      'Klinker': 'mauerwerk',
      'WDVS': 'wdvs',
      'Beton': 'beton',
      'Naturstein': 'mauerwerk',
      'Glas': 'glas',
      'Holz': 'holz',
      'Putz': 'mauerwerk',
      'Denkmalschutz': 'denkmal',
    };

    // Dachform mappen
    const dachMap: Record<string, any> = {
      'Satteldach': 'satteldach',
      'Flachdach': 'flachdach',
      'Pultdach': 'pultdach',
      'Walmdach': 'walmdach',
      'Mansarddach': 'mansardendach',
      'Zeltdach': 'satteldach',
    };

    // Hindernisse mappen (deine Strings → KI-Obstacle-Format)
    const hindernisMap: Record<string, any> = {
      'Erker': 'erker',
      'Balkon': 'balkon',
      'Wintergarten': 'sonstiges',
      'Kamin': 'schornstein',
      'Gaube': 'gaube',
      'Markise': 'sonstiges',
    };

    const obstacles = form.hindernisse.map(h => ({
      type: hindernisMap[h] || 'sonstiges',
      count: 1,
      notes: h,
    }));

    // Zusätzliche Hindernisse aus Toggle-Buttons
    if (form.werbeanlagen) {
      obstacles.push({ type: 'werbeanlage', count: 1, notes: 'Werbeanlage' });
    }
    if (form.garagen) {
      obstacles.push({ type: 'sonstiges', count: 1, notes: 'Garage/Nebengebäude' });
    }

    return {
      lengthM: parseFloat(form.laenge) || 0,
      heightM: parseFloat(form.hoehe) || 0,
      widthM: parseFloat(form.breite) || 0,
      eavesHeightM: parseFloat(form.traufhoehe) || 0,
      roofForm: dachMap[form.dachform] || 'flachdach',
      roofOverhangM: parseFloat(form.dachueberstand) || 0,
      facadeType: fassadeMap[form.fassade] || 'mauerwerk',
      obstacles,
      lastklasse: form.lastklasse ?? 3,
      // Defaults für Felder, die erst in späteren Schritten kommen
      projectDurationDays: 30,
      scaffoldType: 'rahmen',
      deckingType: 'stahl',
      fieldLengthM: 2.07,
      groundType: 'beton',
      anchorType: 'fassadenanker',
      groundCondition: 'beton',
      hasSlope: false,
      hasLightShafts: false,
      hasBasement: false,
      needsLoadDistribution: false,
      environment: {
        hasPowerLines: false,
        hasVegetation: false,
        hasNeighborProperty: false,
        hasPublicTraffic: form.durchfahrt,
        needsNoParkingZone: false,
        needsSpecialUse: false,
        hasStorageArea: false,
        hasTruckAccess: false,
        needsCrane: false,
        needsProtectionRoof: false,
        needsSafetyNet: false,
      },
      windZone: 1,
      hazards: form.fassade === 'Denkmalschutz' ? ['denkmalschutz'] : [],
      additionalNotes: form.fluchtwege ? 'Fluchtwege beachten' : '',
    };
  }

  // ⭐ KI-VALIDIERUNG: Läuft bei JEDER Form-Änderung automatisch
  const kiResult = useKIValidation(mapFormToKIInput());

  // NEU (Bug-Fix): Bei geöffnetem, bestehendem Projekt (?id=...) die
  // ECHTEN, gespeicherten Daten aus der Datenbank laden – nicht den
  // projektunabhängigen Zwischenspeicher. Läuft VOR dem bestehenden
  // Ladeeffekt unten und überschreibt den Zwischenspeicher, damit dieser
  // beim eigenen Lesen bereits die richtigen Werte vorfindet.
  //
  // FIX (zweite Runde): "istFrischGeladenRef" markiert eindeutig, OB dieser
  // Effekt gerade frisch von der Datenbank geladen hat oder nicht – der
  // Effekt darunter braucht dieses eindeutige Signal, um zu wissen, ob ER
  // den Zwischenspeicher lesen muss. Die vorherige Fassung prüfte dort nur
  // "ist überhaupt eine ID da", was bei einem Rückkehr-Besuch (gleiche
  // Sitzung) fälschlich dazu führte, dass GAR KEINE Datenquelle gelesen
  // wurde – Höhe/Breite/etc. blieben leer.
  useEffect(() => {
    // FIX (Bug-Report: "über Dashboard -> Schritt 1 -> Schritt 2 bleibt
    // Schritt 2 leer"): sollFrischGeladenWerden allein prüft nur die
    // geteilte Markierung ("irgendein Schritt hat dieses Projekt diese
    // Sitzung schon angefasst") – wird sie z.B. von Schritt 1 gesetzt
    // (Öffnen über Dashboard -> Schritt 1 -> "Weiter" zu Schritt 2), hielt
    // sich Schritt 2 fälschlich für schon geladen, obwohl er selbst nie
    // etwas geladen hatte und scaffold_step2 im Zwischenspeicher noch
    // fehlte – die Seite blieb komplett leer. Jetzt: projektgenauer, nur
    // von Schritt 2 selbst beschriebener Ladestand (siehe
    // lib/aufmass-projekt-session.ts) statt der geteilten Markierung allein.
    istFrischGeladenRef.current = leseSchrittGeladenesProjekt(2) !== projectId;
    if (!istFrischGeladenRef.current) { setDbLadungAbgeschlossen(true); return; }
    setzeMarkierung(projectId!);
    // FIX (systematische Prüfung): sofort zurücksetzen, bevor der Abruf
    // startet – sonst könnten kurzzeitig oder bei einem fehlschlagenden
    // Abruf dauerhaft die Werte eines ANDEREN Projekts sichtbar bleiben.
    setForm(leeresFormS2());
    setStep1Data(null);
    (async () => {
      try {
        const res = await fetch('/api/projects?id=' + projectId);
        const json = await res.json();
        const d = json.project?.data;
        // Erst NACH erfolgreicher Antwort vermerken – bei einem Fehler
        // (siehe catch unten) soll ein erneuter Versuch weiterhin frisch
        // laden.
        if (json.success) setzeSchrittGeladenesProjekt(2, projectId!);
        if (json.success && d?.step1) localStorage.setItem('scaffold_step1', JSON.stringify(d.step1));
        // FIX (Bug-Report: "Schritt 2 alle Daten raus" / "CAD-Datei komplett
        // raus"): ältere, über den CAD-Planer erzeugte Projekte speichern
        // kein step2 – nur kiResult.building. Bisher blieb Schritt 2 dann
        // komplett leer (nur der Lastklasse-3-Default aus leeresFormS2()
        // war noch zu sehen). Jetzt: wie in Schritt 6 daraus ableiten.
        const step2Quelle = d?.step2 || leiteStepsAusKiResultAb({ step2: d?.step2 }, d?.kiResult).step2;
        if (json.success && step2Quelle) {
          localStorage.setItem('scaffold_step2', JSON.stringify(step2Quelle));
          setStep1Data(d.step1 || {});
          setForm((prev) => ({
            ...prev, ...step2Quelle,
            abschnitte: Array.isArray(step2Quelle.abschnitte) ? step2Quelle.abschnitte : [],
            balkone: Array.isArray(step2Quelle.balkone) ? step2Quelle.balkone : [],
            bruecke: step2Quelle.bruecke && Array.isArray(step2Quelle.bruecke.spannweiten) ? step2Quelle.bruecke : prev.bruecke,
          }));
        }
      } catch { /* Fallback-Effekt unten greift, wenn dieser fehlschlägt */
        istFrischGeladenRef.current = false;
      } finally {
        setDbLadungAbgeschlossen(true);
      }
    })();
  }, [projectId]);

  useEffect(() => {
    // Nur überspringen, wenn der Effekt oben GERADE FRISCH von der
    // Datenbank geladen hat (eindeutig per Ref, nicht nur "ID vorhanden") –
    // bei einem Rückkehr-Besuch in derselben Sitzung MUSS hier gelesen
    // werden, sonst bleiben die Felder leer.
    if (!istFrischGeladenRef.current) {
    const saved = localStorage.getItem('scaffold_step1');
    if (saved) setStep1Data(JSON.parse(saved));
    const saved2 = localStorage.getItem('scaffold_step2');
    if (saved2) {
      const geladen = JSON.parse(saved2);
      // Fix: ältere gespeicherte Aufmaße (vor "mehrere Abschnitte"/"Brücke") haben
      // kein abschnitte- bzw. bruecke-Feld – ohne diesen Fallback stürzt die Seite
      // beim Rendern ab.
      setForm((prev) => ({
        ...prev,
        ...geladen,
        abschnitte: Array.isArray(geladen.abschnitte) ? geladen.abschnitte : [],
        balkone: Array.isArray(geladen.balkone) ? geladen.balkone : [],
        bruecke: geladen.bruecke && Array.isArray(geladen.bruecke.spannweiten) ? geladen.bruecke : prev.bruecke,
      }));
    }
    }

    // FIX (ursprünglicher Fehler): Diese komplette LiDAR-/Grundriss-Übernahme
    // lief früher UNBEDINGT, auch beim Bearbeiten eines bestehenden,
    // bereits gespeicherten Projekts – dabei konnte veraltetes, längst
    // vergessenes Scan-/Grundriss-Material aus dem Browser-Speicher (von
    // einer ganz anderen, früheren Sitzung) mit dem asynchronen Datenbank-
    // Laden oben in einen Wettlauf geraten und frisch geladene Höhe/
    // Breite/etc. wieder überschreiben. Deshalb wurde sie komplett auf
    // "kein ?id=" beschränkt.
    //
    // FIX (Bug-Report: "kommt nichts bei Schritt 2 an"): Das ging zu weit –
    // lädt man in Schritt 1 eines BESTEHENDEN Projekts einen NEUEN LiDAR-
    // Scan oder Grundriss hoch, kam das Ergebnis dadurch nie in Schritt 2
    // an (die Übernahme lief ja nur bei "kein Projekt"). Jetzt: bei einem
    // bestehenden Projekt erst starten, wenn der Datenbank-Ladeeffekt oben
    // fertig ist (dbLadungAbgeschlossen – verhindert den ursprünglichen
    // Wettlauf), UND nur dann übernehmen, wenn der jeweilige "frisch"-
    // Marker aus Schritt 1 wirklich gesetzt ist – uraltes, unzusammen-
    // hängendes Material ohne diesen Marker bleibt weiterhin außen vor.
    const projektExistiertBereits = !!projectId;
    if (projektExistiertBereits && !dbLadungAbgeschlossen) return;
    const lidarFrisch = localStorage.getItem('scaffold_lidar_fresh') === '1';
    const grundrissFrisch = localStorage.getItem('scaffold_grundriss_fresh') === '1';

    let lidarIntervall: ReturnType<typeof setInterval> | undefined;
    if (!projektExistiertBereits || lidarFrisch) {
    // LiDAR-Maße aus Schritt 1 übernehmen (nur leere Felder, nichts überschreiben).
    // Fix: War bisher nur EIN einmaliger Check beim Laden – falls die Analyse beim
    // Wechsel zu Schritt 2 noch beim Worker lief, kam das Ergebnis nie an. Jetzt
    // wird bis zu 2 Minuten lang alle paar Sekunden nachgeschaut, ob es fertig ist.
    const versucheLidarUebernahme = () => {
      const lidarRaw = leseLidarFuerProjekt('scaffold_lidar_measurements', projectId);
      if (!lidarRaw) return false;
      try {
        const m = JSON.parse(lidarRaw);
        const fresh = localStorage.getItem('scaffold_lidar_fresh') === '1';
        // NEU: Erkennt der Scan mehrere Ebenen (Hauptfassade, Ebene 2, ...),
        // werden diese jetzt als "Abschnitte" übernommen – Hauptfassade wird
        // Abschnitt 1 (die Länge/Höhe-Felder oben), alle weiteren Ebenen
        // werden zusätzliche Abschnitte. Vorher gingen diese Detail-Werte
        // verloren, es wurde nur die grobe Gesamt-Bounding-Box übernommen.
        const ebenenListe: { breiteM: number; hoeheM: number }[] = Array.isArray(m.ebenen) ? m.ebenen : [];
        const hauptEbene = ebenenListe[0];
        const weitereEbenen = ebenenListe.slice(1);
        // Hat der Nutzer die Wand-Auswahl zu GENAU diesem Scan schon getroffen
        // (Zurück/Vor), bleiben seine Abschnitte unangetastet.
        const signatur = ebenenSignatur(m.ebenen);
        ebenenSigRef.current = signatur;
        let scanEntschieden = false;
        try { scanEntschieden = !!signatur && localStorage.getItem('scaffold_lidar_ebenen_entschieden') === signatur; } catch { /* ignore */ }

        // Gebäudeteile aus dem Scan (Haus, Garage …) → Traufhöhe, Dachform, Garage als Vorschlag
        const tv = teileVorbelegung(m.teile);
        setTeileHinweis(tv ? tv.hinweis : '');
        setForm((prev) => {
          const next = {
            ...prev,
            traufhoehe: tv ? (fresh ? tv.traufhoehe : (prev.traufhoehe || tv.traufhoehe)) : prev.traufhoehe,
            dachform: tv && tv.dachform ? (fresh ? tv.dachform : (prev.dachform || tv.dachform)) : prev.dachform,
            garagen: tv ? (prev.garagen || tv.garagen) : prev.garagen,
            laenge: tv && tv.laenge ? (fresh ? tv.laenge : (prev.laenge || tv.laenge)) : fresh
              ? (hauptEbene?.breiteM ? hauptEbene.breiteM.toFixed(2) : (m.lengthM ? m.lengthM.toFixed(2) : prev.laenge))
              : (prev.laenge || (hauptEbene?.breiteM ? hauptEbene.breiteM.toFixed(2) : (m.lengthM ? m.lengthM.toFixed(2) : ''))),
            breite: tv && tv.breite ? (fresh ? tv.breite : (prev.breite || tv.breite)) : fresh ? (m.widthM ? m.widthM.toFixed(2) : prev.breite) : (prev.breite || (m.widthM ? m.widthM.toFixed(2) : '')),
            hoehe: tv && tv.hoehe ? (fresh ? tv.hoehe : (prev.hoehe || tv.hoehe)) : fresh
              ? (hauptEbene?.hoeheM ? hauptEbene.hoeheM.toFixed(2) : (m.heightM ? m.heightM.toFixed(2) : prev.hoehe))
              : (prev.hoehe || (hauptEbene?.hoeheM ? hauptEbene.hoeheM.toFixed(2) : (m.heightM ? m.heightM.toFixed(2) : ''))),
            // Weitere Wände werden nicht mehr automatisch eingetragen, sondern
            // unten zur Auswahl angeboten (siehe ebenenVorschlag).
            abschnitte: fresh && weitereEbenen.length > 0 && !scanEntschieden ? [] : prev.abschnitte,
          };
          // Fix: sofort sichern, nicht erst bei "Weiter" – sonst gehen die
          // übernommenen Werte verloren, wenn man zwischendurch zu Schritt 1
          // zurückgeht und wieder vor (Komponente wird neu gemountet, der
          // "frisch"-Marker ist dann schon verbraucht und würde sonst nichts
          // mehr übernehmen, weil die alten, ungespeicherten Werte fehlen).
          try { localStorage.setItem('scaffold_step2', JSON.stringify(next)); } catch { /* ignore */ }
          return next;
        });
        // Fix: den "frisch"-Marker NICHT hier löschen. Das Löschen direkt
        // nach dem ersten Anwenden führte dazu, dass er beim nächsten
        // Zurück->Vor-Springen schon "verbraucht" war und die Werte dann
        // nicht mehr übernommen wurden. Er wird jetzt erst gelöscht, wenn
        // wirklich auf "Weiter" geklickt wird (siehe handleWeiter unten).
        // Abschnitts-Vorschläge: nur Ebenen mit deutlich (>0.5 m) abweichender
        // Höhe zur Hauptfassade – reine Seitenwände mit gleicher Höhe werden
        // NICHT vorgeschlagen (wären fälschlich zusätzliche Gebäude).
        // Auswahlliste für weitere Wände (ersetzt die frühere Höhen-Heuristik).
        if (fresh && !scanEntschieden) setEbenenVorschlag((alt) => (alt.length ? alt : ebenenZuVorschlaegen(m.ebenen, !tv)));
        else setEbenenVorschlag([]);
        setLidarUebernommen(true);
        return true;
      } catch {
        return false;
      }
    };
    // Fix: Der Polling-Aufbau darf NICHT vorzeitig aus dem Effekt zurückkehren –
    // sonst werden die Grundriss- und Foto-Übernahme weiter unten (siehe unten)
    // komplett übersprungen, und zwar IMMER, wenn beim allerersten Check noch
    // keine LiDAR-Daten vorlagen (also im Normalfall, wenn gar kein LiDAR-Scan
    // gemacht wurde). Das war der Bug: „Daten wurden nicht in Schritt 2
    // übernommen" betraf dadurch nicht nur LiDAR, sondern auch Grundriss/Foto.
    if (!versucheLidarUebernahme()) {
      let versuche = 0;
      lidarIntervall = setInterval(() => {
        versuche++;
        if (versucheLidarUebernahme() || versuche >= 24) clearInterval(lidarIntervall); // 24 × 5s = 2 Min.
      }, 5000);
    }
    } // Ende: if (!projektExistiertBereits || lidarFrisch) – LiDAR-Übernahme

    // KI-Grundriss-Analyse aus Schritt 1 übernehmen.
    // Frisch analysiert (Flag aus Schritt 1)? Dann gewinnen die Grundriss-Werte
    // und ersetzen Alt-Eingaben komplett. Beim späteren Wiederaufruf (Zurück-
    // Navigation) bleibt es beim alten Verhalten: nur leere Felder füllen.
    // Bei bestehendem Projekt nur übernehmen, wenn in Schritt 1 gerade neu
    // analysiert wurde (grundrissFrisch) – sonst bleibt es bei den aus der
    // Datenbank geladenen Werten (siehe Kommentar oben bei lidarFrisch).
    if (!projektExistiertBereits || grundrissFrisch) {
    const grundrissRaw = localStorage.getItem('scaffold_grundriss_daten');
    if (grundrissRaw) {
      try {
        const g = JSON.parse(grundrissRaw);
        const fresh = localStorage.getItem('scaffold_grundriss_fresh') === '1';
        const gHoehe = g.hoehe ? String(g.hoehe) : (g.hoehe_geschaetzt ? String(g.hoehe_geschaetzt) : '');
        if (fresh) {
          setForm((prev) => {
            const next = {
              ...prev,
              laenge: g.laenge ? String(g.laenge) : prev.laenge,
              breite: g.breite ? String(g.breite) : prev.breite,
              hoehe: gHoehe || prev.hoehe,
              traufhoehe: g.traufhoehe ? String(g.traufhoehe) : prev.traufhoehe,
              dachform: dachformen.includes(g.dachform) ? g.dachform : prev.dachform,
              hauseingaenge: g.hauseingaenge ? String(g.hauseingaenge) : prev.hauseingaenge,
              hindernisse: Array.isArray(g.hindernisse)
                ? g.hindernisse.filter((h: string) => hindernisListe.includes(h))
                : prev.hindernisse,
              garagen: g.garagen === true,
              durchfahrt: g.durchfahrt === true,
            };
            // Fix: sofort sichern (gleiches Problem wie bei LiDAR – sonst gehen
            // die Werte bei Zurück->Vor-Navigation verloren, weil der
            // "frisch"-Marker nur einmal gilt).
            try { localStorage.setItem('scaffold_step2', JSON.stringify(next)); } catch { /* ignore */ }
            return next;
          });
          if (!g.hoehe && g.hoehe_geschaetzt) setHoeheGeschaetzt(true);
          // Fix: siehe Kommentar bei versucheLidarUebernahme – wird erst bei
          // "Weiter" gelöscht, nicht schon hier.
        } else {
          setForm((prev) => ({
            ...prev,
            laenge: prev.laenge || (g.laenge ? String(g.laenge) : ''),
            breite: prev.breite || (g.breite ? String(g.breite) : ''),
            hoehe: prev.hoehe || gHoehe,
            traufhoehe: prev.traufhoehe || (g.traufhoehe ? String(g.traufhoehe) : ''),
            dachform: prev.dachform || (dachformen.includes(g.dachform) ? g.dachform : ''),
            hauseingaenge: prev.hauseingaenge || (g.hauseingaenge ? String(g.hauseingaenge) : ''),
            hindernisse: Array.from(new Set([
              ...prev.hindernisse,
              ...(Array.isArray(g.hindernisse) ? g.hindernisse.filter((h: string) => hindernisListe.includes(h)) : []),
            ])),
            garagen: prev.garagen || g.garagen === true,
            durchfahrt: prev.durchfahrt || g.durchfahrt === true,
          }));
          // Schätz-Hinweis nur, wenn die Schätzung auch wirklich landet:
          // weder gespeicherter Stand noch LiDAR haben bereits eine Höhe.
          let vorhandeneHoehe = '';
          try { vorhandeneHoehe = JSON.parse(localStorage.getItem('scaffold_step2') || '{}')?.hoehe || ''; } catch { /* ignore */ }
          try { const lm = JSON.parse(leseLidarFuerProjekt('scaffold_lidar_measurements', projectId) || '{}'); if (!vorhandeneHoehe && lm.heightM) vorhandeneHoehe = String(lm.heightM); } catch { /* ignore */ }
          if (!vorhandeneHoehe && !g.hoehe && g.hoehe_geschaetzt) setHoeheGeschaetzt(true);
        }
        setGrundrissUebernommen(true);
        try {
          const pl: PlanImport | null = JSON.parse(localStorage.getItem('scaffold_plan_import') || 'null');
          setPlanHinweise(pl ? planHinweiseFuerAufmass(pl) : []);
          setPlanGelesen(!!pl);
        } catch { setPlanHinweise([]); }
      } catch {
        // ignore
      }
    }
    } // Ende: if (!projektExistiertBereits || grundrissFrisch) – Grundriss-Übernahme

    // KI-Foto-Analyse aus Schritt 1 übernehmen (nur leere Felder / neue Werte).
    // scaffold_foto_daten wird aktuell an keiner Stelle geschrieben (toter Code) –
    // bewusst unverändert bei "nur neues Aufmaß" belassen (nicht Teil dieses Bugs).
    if (!projektExistiertBereits) {
    const fotoRaw = localStorage.getItem('scaffold_foto_daten');
    if (fotoRaw) {
      try {
        const k = JSON.parse(fotoRaw);
        setForm((prev) => ({
          ...prev,
          fassade: prev.fassade || (fassaden.includes(k.fassade) ? k.fassade : ''),
          dachform: prev.dachform || (dachformen.includes(k.dachform) ? k.dachform : ''),
          hauseingaenge: prev.hauseingaenge || (k.hauseingaenge ? String(k.hauseingaenge) : ''),
          hindernisse: Array.from(new Set([
            ...prev.hindernisse,
            ...(Array.isArray(k.hindernisse) ? k.hindernisse.filter((h: string) => hindernisListe.includes(h)) : []),
          ])),
          garagen: prev.garagen || k.garagen === true,
          werbeanlagen: prev.werbeanlagen || k.werbeanlagen === true,
          durchfahrt: prev.durchfahrt || k.durchfahrt === true,
        }));
        setKiUebernommen(true);
      } catch {
        // ignore
      }
    }
    } // Ende: if (!projektExistiertBereits) – Foto-Übernahme

    return () => { if (lidarIntervall) clearInterval(lidarIntervall); };
  }, [dbLadungAbgeschlossen]);

  function toggleHindernis(h: string) {
    setForm(prev => ({
      ...prev,
      hindernisse: prev.hindernisse.includes(h)
        ? prev.hindernisse.filter(x => x !== h)
        : [...prev.hindernisse, h]
    }));
  }

  // Auswahl aus Schritt 1 übernehmen, sobald sie neu oder geändert ist (spätere Änderung hier bleibt erhalten,
  // bis Schritt 1 wieder etwas anderes wählt).
  useEffect(() => {
    if (!step1Data) return;
    const lk = typeof step1Data.lastklasse === 'number' ? step1Data.lastklasse : null;
    const bk = typeof step1Data.breitenklasse === 'string' ? step1Data.breitenklasse : '';
    setForm((prev) => {
      let n = prev; let geaendert = false;
      if (lk !== null && prev.lkVonS1 !== lk) { n = { ...n, lastklasse: lk, lkVonS1: lk }; geaendert = true; }
      if (bk && prev.bkVonS1 !== bk) { n = { ...n, breitenklasse: bk, bkVonS1: bk }; geaendert = true; }
      return geaendert ? n : prev;
    });
  }, [step1Data]);

  const istBruecke = step1Data?.projektart === 'bruecke';

  function bruecke() { return form.bruecke; }
  function setBruecke(patch: Partial<typeof form.bruecke>) {
    setForm(prev => ({ ...prev, bruecke: { ...prev.bruecke, ...patch } }));
  }
  function updateSpannweite(idx: number, patch: Partial<{ bezeichnung: string; spannweiteM: string; breiteM: string }>) {
    setForm(prev => {
      const neu = [...prev.bruecke.spannweiten];
      neu[idx] = { ...neu[idx], ...patch };
      return { ...prev, bruecke: { ...prev.bruecke, spannweiten: neu } };
    });
  }

  function brueckeGueltig() {
    return form.bruecke.spannweiten.some(s => parseFloat(s.spannweiteM) > 0) && parseFloat(form.bruecke.hoeheUeberGrundM) >= 0;
  }

  function sichereStill() {
    try { localStorage.setItem('scaffold_step2', JSON.stringify(form)); } catch { /* ignore */ }
    if (projectId) void speichereSchrittAuto(projectId, 'step2', form);
    else if (istBruecke ? brueckeGueltig() : (form.laenge && form.hoehe)) void speichereEntwurf();
  }

  function handleWeiter() {
    if (istBruecke) {
      if (!brueckeGueltig()) { alert('Bitte mindestens eine Spannweite und die Höhe über Grund/Gewässer eingeben!'); return; }
      localStorage.setItem('scaffold_step2', JSON.stringify(form));
      if (!projectId) void speichereEntwurf(); else void speichereSchrittAuto(projectId, 'step2', form);
      router.push(aufmassSchrittZiel(3, projectId, { bruecke: istBrueckeLokal() }));
      return;
    }
    if (!form.laenge || !form.hoehe) {
      alert('Bitte gib mindestens Länge und Höhe ein!');
      return;
    }
    localStorage.setItem('scaffold_step2', JSON.stringify(form));
    // Fix: "frisch"-Marker erst hier verbrauchen – die Werte wurden jetzt
    // bewusst bestätigt (weitergegangen), erst ab jetzt darf ein späteres
    // Zurückkommen sie nicht mehr zwingend überschreiben.
    localStorage.removeItem('scaffold_lidar_fresh');
    localStorage.removeItem('scaffold_grundriss_fresh');
    if (!projectId) void speichereEntwurf(); else void speichereSchrittAuto(projectId, 'step2', form);
    router.push(aufmassSchrittZiel(3, projectId, { bruecke: istBrueckeLokal() }));
  }

  // Schnellweg nach KI-Grundriss-Analyse: direkt zur Zusammenfassung/Angebot.
  // Schritte 3–5 nutzen dann ihre Standardwerte (in Schritt 6 jederzeit änderbar
  // über Zurück-Navigation).
  function handleDirektAngebot() {
    if (istBruecke) {
      if (!brueckeGueltig()) { alert('Bitte mindestens eine Spannweite und die Höhe über Grund/Gewässer eingeben!'); return; }
      localStorage.setItem('scaffold_step2', JSON.stringify(form));
      if (!projectId) void speichereEntwurf(); else void speichereSchrittAuto(projectId, 'step2', form);
      router.push(aufmassSchrittZiel(6, projectId, { bruecke: istBrueckeLokal() }));
      return;
    }
    if (!form.laenge || !form.hoehe) {
      alert('Bitte gib mindestens Länge und Höhe ein!');
      return;
    }
    localStorage.setItem('scaffold_step2', JSON.stringify(form));
    localStorage.removeItem('scaffold_lidar_fresh');
    localStorage.removeItem('scaffold_grundriss_fresh');
    if (!projectId) void speichereEntwurf(); else void speichereSchrittAuto(projectId, 'step2', form);
    router.push(aufmassSchrittZiel(6, projectId, { bruecke: istBrueckeLokal() }));
  }

  function zurueck() {
    router.push(aufmassSchrittZiel(1, projectId, { bruecke: istBrueckeLokal() }));
  }

  // ═══════════ BRÜCKEN-AUFMASS (eigener, kürzerer Zweig) ═══════════
  if (istBruecke) {
    return (
      <div className="min-h-screen bg-white text-[#1d1d1f] p-6">
        <div className="max-w-2xl mx-auto">
          <button onClick={zurueck} className="text-[#86868b] hover:text-[#1d1d1f] text-sm mb-2">← Zurück</button>
          <WizardKopf schritt={2} titel="Brücke & Spannweiten" icon={Waypoints} vorWechsel={sichereStill} />
          {step1Data && (
            <div className="bg-black/5 rounded-xl p-3 mb-6 text-sm text-[#86868b]">
              <span className="text-[#424245] font-medium">{step1Data.name}</span> · {step1Data.adresse}
            </div>
          )}

          <div className="bg-[#f5f5f7] rounded-xl p-6 space-y-6">
            <div>
              <h3 className="text-[#e8590c] text-xs font-bold uppercase tracking-wider mb-3">Spannweite(n)</h3>
              <p className="text-xs text-[#86868b] mb-3">Bei mehreren Feldern (z. B. mehrfeldrige Brücke) je Feld eine Zeile hinzufügen.</p>
              <div className="space-y-2">
                {form.bruecke.spannweiten.map((s, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_auto_auto_auto] gap-2 items-center">
                    <input value={s.bezeichnung} onChange={e => updateSpannweite(idx, { bezeichnung: e.target.value })}
                      placeholder={`Feld ${idx + 1}`} className="bg-black/10 border border-black/10 rounded-xl px-3 py-2 text-sm" />
                    <input type="number" value={s.spannweiteM} onChange={e => updateSpannweite(idx, { spannweiteM: e.target.value })}
                      placeholder="Spannweite m" className="w-28 bg-black/10 border border-black/10 rounded-xl px-3 py-2 text-sm" />
                    <input type="number" value={s.breiteM} onChange={e => updateSpannweite(idx, { breiteM: e.target.value })}
                      placeholder="Breite m" className="w-24 bg-black/10 border border-black/10 rounded-xl px-3 py-2 text-sm" />
                    {form.bruecke.spannweiten.length > 1 && (
                      <button type="button" onClick={() => setBruecke({ spannweiten: form.bruecke.spannweiten.filter((_, i) => i !== idx) })} className="text-red-600 text-sm px-2">✕</button>
                    )}
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => setBruecke({ spannweiten: [...form.bruecke.spannweiten, { bezeichnung: `Feld ${form.bruecke.spannweiten.length + 1}`, spannweiteM: '', breiteM: '' }] })}
                className="mt-2 text-sm text-[#e8590c] font-semibold hover:underline">+ Weiteres Feld hinzufügen</button>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2 text-[#424245]">Höhe über Grund / Gewässer (m) *</label>
              <input type="number" value={form.bruecke.hoeheUeberGrundM} onChange={e => setBruecke({ hoeheUeberGrundM: e.target.value })}
                className="w-full bg-black/10 border border-black/10 rounded-xl px-4 py-3" placeholder="z.B. 6.5" />
              <p className="text-xs text-[#86868b] mt-1">Lichte Höhe von der Arbeitsebene bis zum Boden bzw. Wasserspiegel darunter.</p>
            </div>

            <div>
              <h3 className="text-[#e8590c] text-xs font-bold uppercase tracking-wider mb-3">Aufhängungsart</h3>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setBruecke({ aufhaengung: 'bodenstehend' })}
                  className={`rounded-xl border-2 p-4 text-left transition ${form.bruecke.aufhaengung === 'bodenstehend' ? 'border-[#e8590c] bg-[#e8590c]/10' : 'border-black/10 bg-black/5'}`}>
                  <div className="font-semibold flex items-center gap-2"><SymbolIcon e="⚒️" />Traggerüst (bodenstehend)</div>
                  <div className="text-xs text-[#86868b] mt-0.5">Stützt sich am Boden/Gewässergrund ab</div>
                </button>
                <button type="button" onClick={() => setBruecke({ aufhaengung: 'haengend' })}
                  className={`rounded-xl border-2 p-4 text-left transition ${form.bruecke.aufhaengung === 'haengend' ? 'border-[#e8590c] bg-[#e8590c]/10' : 'border-black/10 bg-black/5'}`}>
                  <div className="font-semibold flex items-center gap-2"><SymbolIcon e="⛓️" />Hängegerüst</div>
                  <div className="text-xs text-[#86868b] mt-0.5">Hängt am Brückenbauwerk, kein Bodenkontakt</div>
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-[#e8590c] text-xs font-bold uppercase tracking-wider mb-3">Was befindet sich darunter?</h3>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: 'strasse', label: 'Straße' },
                  { id: 'schiene', label: 'Schiene' },
                  { id: 'gewaesser', label: 'Gewässer' },
                  { id: 'gelaende', label: 'Gelände' },
                ] as const).map(opt => (
                  <button key={opt.id} type="button" onClick={() => setBruecke({ untergrundArt: opt.id })}
                    className={`rounded-xl border-2 p-3 text-sm text-left transition ${form.bruecke.untergrundArt === opt.id ? 'border-[#e8590c] bg-[#e8590c]/10' : 'border-black/10 bg-black/5'}`}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm bg-amber-50 border border-amber-200 rounded-xl p-3">
              <input type="checkbox" checked={form.bruecke.verkehrEinschraenkungNoetig} onChange={e => setBruecke({ verkehrEinschraenkungNoetig: e.target.checked })} />
              Verkehrseinschränkung/-sperrung für Auf-/Abbau nötig (löst Hinweis auf Genehmigung/Verkehrssicherung aus)
            </label>

            <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-blue-800">
              ℹ️ Dieses Aufmaß liefert die Geometrie für die Material-/Kostenkalkulation. Die Tragwerksplanung für Hängegerüste
              (Aufhängepunkte, zulässige Lasten am Bauwerk) ist eine eigenständige statische Nachweisführung durch einen
              Fachplaner/Prüfingenieur und wird hier nicht ersetzt.
            </div>
          </div>

          <div className="flex gap-3 mt-6">
            <button onClick={handleWeiter} className="flex-1 bg-[#e8590c] hover:bg-[#d9480f] text-white font-semibold py-3 rounded-xl transition">
              Weiter zu Schritt 3 →
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen p-3 text-[#1d1d1f] sm:p-4">
      <div className="mx-auto max-w-[1560px]" data-testid="aufmass-gebaeude">
        <WizardKopf schritt={2} titel="Gebäude & Abmessungen" icon={Building2} vorWechsel={sichereStill} breit />

        {step1Data && (
          <div className="mb-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-[#86868b]">
            <span className="text-[#424245] font-medium">{step1Data.name}</span> · {step1Data.adresse}
          </div>
        )}

        <div className="columns-1 gap-3 lg:columns-2 xl:columns-3 [&>*]:mb-3 [&>*]:break-inside-avoid [&>div:not([class])]:rounded-2xl [&>div:not([class])]:border [&>div:not([class])]:border-slate-200 [&>div:not([class])]:bg-white [&>div:not([class])]:p-4">

          {lidarUebernommen && (
            <div className="rounded-xl bg-purple-50 border border-purple-200 p-3 text-sm text-purple-700">
              Maße wurden aus dem LiDAR-Scan übernommen – bitte prüfen und bei Bedarf anpassen.
              {form.abschnitte.length > 0 && ` Der Scan hat ${form.abschnitte.length + 1} Ebenen erkannt – als Abschnitte weiter unten eingetragen.`}
              {teileHinweis && ` ${teileHinweis}`}
              {ebenenVorschlag.length > 0 && ` Der Scan hat ${ebenenVorschlag.length + 1} Ebenen erkannt – bitte unten auswählen, welche als Abschnitte übernommen werden.`}
            </div>
          )}

          {grundrissUebernommen && (
            <div className="rounded-xl bg-teal-50 border border-teal-200 p-3 text-sm text-teal-700">
              {planGelesen ? 'Werte wurden aus den Zeichenlinien des Plans übernommen – bitte prüfen und bei Bedarf anpassen.' : 'Werte wurden aus der KI-Grundriss-Analyse übernommen – bitte prüfen und bei Bedarf anpassen.'}
            </div>
          )}

          {grundrissUebernommen && planHinweise.length > 0 && (
            <div className="rounded-xl bg-violet-50 border border-violet-200 p-3 text-sm text-violet-800 space-y-1">
              {planHinweise.map((t) => <p key={t}>{t}</p>)}
            </div>
          )}

          {grundrissUebernommen && hoeheGeschaetzt && (
            <div className="rounded-xl bg-orange-50 border border-[#e8590c]/30 p-3 text-sm text-[#e8590c]">
              Die Höhe wurde aus der Geschosszahl geschätzt (3,00 m pro Geschoss) – Grundrisse enthalten meist keine Höhenangabe. Bitte prüfen und korrigieren.
            </div>
          )}

          {grundrissUebernommen && !form.hoehe && (
            <div className="rounded-xl bg-orange-50 border border-[#e8590c]/30 p-3 text-sm text-[#e8590c]">
              Die Gebäudehöhe fehlt (im Grundriss nicht vermaßt) – bitte manuell eintragen, sie ist Pflicht für die Berechnung.
            </div>
          )}

          {kiUebernommen && (
            <div className="rounded-xl bg-blue-900/20 border border-blue-500/30 p-3 text-sm text-blue-700">
              Fassade, Dachform und Hindernisse wurden aus der KI-Foto-Analyse vorbefüllt – bitte prüfen, die KI kann sich irren.
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div>
              <label className="block text-sm font-medium mb-2 text-[#424245]">Länge (m) *</label>
              <input type="number" value={form.laenge}
                onChange={(e) => setForm({...form, laenge: e.target.value})}
                className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]"
                placeholder="z.B. 18" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-[#424245]">Höhe (m) *</label>
              <input type="number" value={form.hoehe}
                onChange={(e) => setForm({...form, hoehe: e.target.value})}
                className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]"
                placeholder="z.B. 10" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-[#424245]">Breite (m)</label>
              <input type="number" value={form.breite}
                onChange={(e) => setForm({...form, breite: e.target.value})}
                className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]"
                placeholder="z.B. 8" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-2 text-[#424245]">Traufhöhe (m)</label>
              <input type="number" value={form.traufhoehe}
                onChange={(e) => setForm({...form, traufhoehe: e.target.value})}
                className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]"
                placeholder="z.B. 8.5" />
            </div>
          </div>

          {ebenenVorschlag.length > 0 && (
            <div className="rounded-xl bg-purple-50 border border-purple-200 p-4 space-y-3">
              <p className="text-sm font-medium text-purple-800">
                Der Scan hat {ebenenVorschlag.length} weitere Wand/Wände erkannt. Wähle aus, welche als Abschnitte übernommen werden.
              </p>
              {ebenenVorschlag.map((v, i) => (
                <label key={i} className="flex items-center justify-between gap-3 bg-white rounded-lg px-3 py-2 text-sm cursor-pointer">
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={v.aktiv}
                      onChange={() => setEbenenVorschlag(ebenenVorschlag.map((x, j) => (j === i ? { ...x, aktiv: !x.aktiv } : x)))}
                    />
                    {v.bezeichnung}: {v.laenge} m breit × {v.hoehe} m hoch
                  </span>
                  <span className="text-xs text-purple-700 shrink-0">{flaecheM2(v.laenge, v.hoehe).toFixed(1)} m²</span>
                </label>
              ))}
              <p className="text-xs text-purple-900">
                Fläche gesamt: Hauptfassade {flaecheM2(form.laenge, form.hoehe).toFixed(1)} m² + ausgewählt{' '}
                {ebenenVorschlag.filter((x) => x.aktiv).reduce((sum, x) => sum + flaecheM2(x.laenge, x.hoehe), 0).toFixed(1)} m² ={' '}
                {(flaecheM2(form.laenge, form.hoehe) + ebenenVorschlag.filter((x) => x.aktiv).reduce((sum, x) => sum + flaecheM2(x.laenge, x.hoehe), 0)).toFixed(1)} m²
              </p>
              <p className="text-[11px] text-purple-700">
                Gegenüberliegende oder doppelte Wände sowie Gerüstteile im Scan nur übernehmen, wenn sie wirklich zum Aufmaß gehören.
                Ohne Klick auf „Übernehmen“ werden diese Wände nicht berechnet.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const gewaehlt = ebenenVorschlag.filter((x) => x.aktiv).map(({ bezeichnung, laenge, hoehe }) => ({ bezeichnung, laenge, hoehe }));
                    const neu = { ...form, abschnitte: [...form.abschnitte, ...gewaehlt] };
                    setForm(neu);
                    try {
                      localStorage.setItem('scaffold_step2', JSON.stringify(neu));
                      localStorage.setItem('scaffold_lidar_ebenen_entschieden', ebenenSigRef.current);
                    } catch { /* ignore */ }
                    setEbenenVorschlag([]);
                  }}
                  className="rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-800 transition"
                >
                  Ausgewählte übernehmen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try { localStorage.setItem('scaffold_lidar_ebenen_entschieden', ebenenSigRef.current); } catch { /* ignore */ }
                    setEbenenVorschlag([]);
                  }}
                  className="rounded-lg border border-purple-300 bg-white px-3 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-100 transition"
                >
                  Keine übernehmen
                </button>
              </div>
            </div>
          )}

          {/* NEU: Vorschläge aus LiDAR-Ebenen mit abweichender Höhe – bewusst
              nur ein Vorschlag mit Bestätigung, keine automatische Übernahme
              (siehe Begründung im Code-Kommentar). */}
          {abschnittVorschlaege.length > 0 && (
            <div className="rounded-xl bg-purple-50 border border-purple-200 p-4 space-y-2">
              <p className="text-sm font-medium text-purple-800">
                LiDAR hat {abschnittVorschlaege.length} weitere Fläche(n) mit deutlich abweichender Höhe erkannt – vermutlich ein Anbau oder Gebäudeteil mit anderer Höhe, nicht nur eine andere Wand.
              </p>
              {abschnittVorschlaege.map((v, i) => (
                <div key={i} className="flex items-center justify-between bg-white rounded-lg px-3 py-2 text-sm">
                  <span>{v.bezeichnung}: {v.laenge} m breit × {v.hoehe} m hoch</span>
                  <button
                    type="button"
                    onClick={() => {
                      setForm({ ...form, abschnitte: [...form.abschnitte, v] });
                      setAbschnittVorschlaege(abschnittVorschlaege.filter((_, j) => j !== i));
                    }}
                    className="text-purple-700 text-xs font-semibold hover:underline shrink-0 ml-2"
                  >
                    + Als Abschnitt übernehmen
                  </button>
                </div>
              ))}
              <p className="text-[11px] text-purple-700">Bitte vor Ort prüfen, ob es sich wirklich um einen eigenen Gebäudeteil handelt.</p>
            </div>
          )}

          {/* NEU: weitere Abschnitte (unterschiedliche Höhen / ums Eck) */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <p className="text-sm font-medium text-[#424245]">
              Gebäude mit mehreren Höhen oder das um eine Ecke geht? Weitere Abschnitte hinzufügen – Länge/Höhe oben ist „Abschnitt 1".
            </p>
            {(form.abschnitte || []).map((a, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_auto_auto_auto] gap-2 items-center">
                <input value={a.bezeichnung}
                  onChange={(e) => { const neu = [...form.abschnitte]; neu[idx] = { ...neu[idx], bezeichnung: e.target.value }; setForm({ ...form, abschnitte: neu }); }}
                  placeholder={`Bezeichnung Abschnitt ${idx + 2}, z.B. "Anbau links"`}
                  className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
                <input type="number" value={a.laenge}
                  onChange={(e) => { const neu = [...form.abschnitte]; neu[idx] = { ...neu[idx], laenge: e.target.value }; setForm({ ...form, abschnitte: neu }); }}
                  placeholder="Länge m" className="w-24 bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
                <input type="number" value={a.hoehe}
                  onChange={(e) => { const neu = [...form.abschnitte]; neu[idx] = { ...neu[idx], hoehe: e.target.value }; setForm({ ...form, abschnitte: neu }); }}
                  placeholder="Höhe m" className="w-24 bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
                <button type="button" onClick={() => setForm({
                  ...form,
                  abschnitte: form.abschnitte.filter((_, i) => i !== idx),
                  // Balkone des gelöschten Abschnitts entfernen, spätere rücken nach
                  balkone: (form.balkone || [])
                    .filter((b) => parseInt(b.abschnitt, 10) !== idx + 1)
                    .map((b) => (parseInt(b.abschnitt, 10) > idx + 1 ? { ...b, abschnitt: String(parseInt(b.abschnitt, 10) - 1) } : b)),
                })}
                  className="text-red-600 text-sm px-2">✕</button>
              </div>
            ))}
            <button type="button"
              onClick={() => setForm({ ...form, abschnitte: [...form.abschnitte, { bezeichnung: '', laenge: '', hoehe: '' }] })}
              className="text-sm text-[#e8590c] font-semibold hover:underline">
              + Weiteren Abschnitt hinzufügen
            </button>
          </div>

          {/* NEU: Balkone je Abschnitt */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <p className="text-sm font-medium text-[#424245]">
              Balkone an der Fassade? Hier erfassen, damit Material und Aufmaß-Fläche stimmen. Ein Eintrag gilt für
              Balkone gleicher Breite, die als Stapel über die ganze Abschnittshöhe angenommen werden.
            </p>
            {(form.balkone || []).map((b, idx) => {
              const set = (patch: Partial<typeof b>) => { const neu = [...form.balkone]; neu[idx] = { ...neu[idx], ...patch }; setForm({ ...form, balkone: neu }); };
              return (
                <div key={idx} className="rounded-xl border border-black/10 bg-white/60 p-3 space-y-2">
                  <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                    <select value={b.abschnitt} onChange={(e) => set({ abschnitt: e.target.value })}
                      className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]">
                      <option value="0">Abschnitt 1 (Hauptfassade)</option>
                      {(form.abschnitte || []).map((a, i) => (
                        <option key={i} value={String(i + 1)}>{a.bezeichnung || `Abschnitt ${i + 2}`}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => setForm({ ...form, balkone: form.balkone.filter((_, i) => i !== idx) })}
                      className="text-red-600 text-sm px-2">✕</button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input type="number" value={b.anzahl} onChange={(e) => set({ anzahl: e.target.value })} placeholder="Anzahl"
                      className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
                    <input type="number" value={b.breite} onChange={(e) => set({ breite: e.target.value })} placeholder="Breite m"
                      className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
                    <input type="number" value={b.auskragung} onChange={(e) => set({ auskragung: e.target.value })} placeholder="Auskragung m"
                      className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]" />
                  </div>
                  <select value={b.modus} onChange={(e) => set({ modus: e.target.value as 'durchlaufend' | 'ausgespart' })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#1d1d1f]">
                    <option value="durchlaufend">Gerüst läuft davor durch (mit Konsolen)</option>
                    <option value="ausgespart">Balkon wird ausgespart (kein Gerüstfeld davor)</option>
                  </select>
                  {b.modus === 'durchlaufend' ? (
                    <label className="flex items-center gap-2 text-sm text-[#424245]">
                      <input type="checkbox" checked={b.abzug} onChange={(e) => set({ abzug: e.target.checked })} />
                      Balkonfläche im Aufmaß abziehen
                    </label>
                  ) : (
                    <p className="text-xs text-[#86868b]">Ausgesparte Balkone werden im Aufmaß immer abgezogen.</p>
                  )}
                </div>
              );
            })}
            <button type="button"
              onClick={() => setForm({ ...form, balkone: [...(form.balkone || []), { abschnitt: '0', bezeichnung: '', breite: '', anzahl: '1', auskragung: '', modus: 'durchlaufend', abzug: false }] })}
              className="text-sm text-[#e8590c] font-semibold hover:underline">
              + Balkon hinzufügen
            </button>
          </div>

          <div>
            <label className="block text-sm font-medium mb-3 text-[#424245]">Dachform</label>
            <div className="grid grid-cols-3 gap-3">
              {dachformen.map(d => (
                <button key={d} onClick={() => setForm({...form, dachform: d})}
                  className={`p-3 rounded-xl border text-sm transition ${form.dachform === d ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2 text-[#424245]">Dachüberstand (m)</label>
            <input type="number" value={form.dachueberstand}
              onChange={(e) => setForm({...form, dachueberstand: e.target.value})}
              className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]"
              placeholder="z.B. 0.5" />
          </div>

          <div>
            <label className="block text-sm font-medium mb-3 text-[#424245]">Fassadenmaterial</label>
            <div className="grid grid-cols-2 gap-3">
              {fassaden.map(f => (
                <button key={f} onClick={() => setForm({...form, fassade: f})}
                  className={`p-3 rounded-xl border text-sm transition ${form.fassade === f ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-[#424245]">Lastklasse (DIN EN 12811-1)</label>
            {(() => {
              const v = vorschlagLastklasse(gewerkeVonStep1(step1Data));
              return v.grund && (form.lastklasse ?? 3) !== v.klasse ? (
                <p className="text-[11px] text-[#86868b] mb-2">
                  Vorschlag für {v.grund}: Lastklasse {v.klasse}.{' '}
                  <button type="button" onClick={() => setForm({ ...form, lastklasse: v.klasse })} className="text-[#e8590c] font-medium underline">LK {v.klasse} übernehmen</button>
                </p>
              ) : null;
            })()}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {LASTKLASSEN.map((l) => (
                <button key={l.klasse} type="button" onClick={() => setForm({ ...form, lastklasse: l.klasse })}
                  className={`p-2 rounded-xl border text-sm transition ${(form.lastklasse ?? 3) === l.klasse ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c] font-semibold' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
                  <div>LK {l.klasse}</div>
                  <div className="text-[10px] text-[#86868b]">{l.q1KnM2.toLocaleString('de-DE')} kN/m²</div>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#86868b] mt-1">Du wählst die Lastklasse selbst. Der Vorschlag richtet sich nur nach dem Gewerk (Dacharbeiten meist LK 4, Putz/Fassade meist LK 3, Maler meist LK 2).</p>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-[#424245]">Breitenklasse (DIN EN 12811-1)</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BREITENKLASSEN.map((b) => (
                <button key={b.klasse} type="button" onClick={() => setForm({ ...form, breitenklasse: form.breitenklasse === b.klasse ? '' : b.klasse })}
                  className={`p-2 rounded-xl border text-sm transition ${form.breitenklasse === b.klasse ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c] font-semibold' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
                  <div>{b.klasse}</div>
                  <div className="text-[10px] text-[#86868b]">{breitenklasseText(b).replace(b.klasse + ' ', '')}</div>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#86868b] mt-1">Optional. Nochmal klicken hebt die Auswahl auf. Gilt für die Belagbreite der Arbeitsebene.</p>
          </div>

          <div>
            <label className="block text-sm font-medium mb-3 text-[#424245]">Hindernisse an der Fassade</label>
            <div className="grid grid-cols-2 gap-3">
              {hindernisListe.map(h => (
                <button key={h} onClick={() => toggleHindernis(h)}
                  className={`p-3 rounded-xl border text-left transition ${form.hindernisse.includes(h) ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10 text-[#424245]'}`}>
                  {h}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <button onClick={() => setForm({...form, garagen: !form.garagen})}
              className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.garagen ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
              <SymbolIcon e="🚗" />
              <div><div className="font-semibold text-sm">Garagen / Nebengebäude vorhanden</div></div>
            </button>

            <button onClick={() => setForm({...form, fluchtwege: !form.fluchtwege})}
              className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.fluchtwege ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
              <SymbolIcon e="🚪" />
              <div><div className="font-semibold text-sm">Fluchtwege beachten</div></div>
            </button>

            <button onClick={() => setForm({...form, werbeanlagen: !form.werbeanlagen})}
              className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.werbeanlagen ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
              <SymbolIcon e="📢" />
              <div><div className="font-semibold text-sm">Werbeanlagen vorhanden</div><div className="text-xs opacity-70">Müssen berücksichtigt werden</div></div>
            </button>

            <button onClick={() => setForm({...form, durchfahrt: !form.durchfahrt})}
              className={`w-full p-3 rounded-xl border text-left transition flex items-center gap-3 ${form.durchfahrt ? 'bg-[#e8590c]/10 border-[#e8590c] text-[#e8590c]' : 'bg-black/10 border-black/10'}`}>
              <SymbolIcon e="🛣️" />
              <div><div className="font-semibold text-sm">Durchfahrt / Eingang freizuhalten</div><div className="text-xs opacity-70">Gitterträger erforderlich</div></div>
            </button>
          </div>

          <div>
            <label className="block text-sm font-medium mb-2 text-[#424245]">Anzahl Hauseingänge</label>
            <input type="number" value={form.hauseingaenge}
              onChange={(e) => setForm({...form, hauseingaenge: e.target.value})}
              className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2 text-[#1d1d1f]"
              placeholder="z.B. 2" />
          </div>

          {/* ⭐ KI-WARNUNGEN: Erscheinen automatisch bei relevanten Eingaben */}
          <KIWarnings ruleset={kiResult} />

        </div>

        <footer className="z-10 mt-3 rounded-2xl border border-slate-200 bg-white/95 shadow-[0_4px_16px_rgba(15,23,42,0.10)] backdrop-blur lg:sticky lg:bottom-2">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <button onClick={zurueck} className="h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50">Zurück</button>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={handleDirektAngebot} className="h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50">Direkt zum Angebot (Schritte 3–5 mit Standardwerten)</button>
              <button onClick={handleWeiter} className="h-11 rounded-lg bg-[#e8590c] px-5 text-sm font-semibold text-white hover:bg-[#d9480f]" data-testid="gebaeude-weiter">Speichern und weiter</button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
// useSearchParams braucht in Next eine Suspense-Grenze (Prerendering)
export default function Schritt2Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white p-8 text-[#86868b]">Lädt…</div>}>
      <Schritt2Content />
    </Suspense>
  );
}
