'use client';

import GeruestFormular, { LEERES_FORM_S3, type AbschnittS3, type FormS3 } from '@/components/aufmaß/GeruestFormular';
import WizardKopf from '@/components/aufmaß/WizardKopf';
import { Construction } from 'lucide-react';
import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { setzeMarkierung, leseSchrittGeladenesProjekt, setzeSchrittGeladenesProjekt, leiteStepsAusKiResultAb, aufmassSchrittZiel, istBrueckeLokal } from '@/lib/aufmass-projekt-session';
import { speichereEntwurf } from '@/lib/aufmass-entwurf';
import { speichereSchrittAuto } from '@/lib/aufmass-autosave';
import { sichtbareGeruesttypen, leseAngeboteneTypen } from '@/lib/geruesttypen';


function Schritt3Content() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = searchParams.get('id');
  const [step1Data, setStep1Data] = useState<any>(null);
  // NEU: Abschnitte aus Schritt 2 – erlaubt einen eigenen Gerüsttyp je
  // Abschnitt (z.B. Fassadengerüst am Hauptgebäude, Dachgerüst am Anbau).
  const [abschnitte, setAbschnitte] = useState<AbschnittS3[]>([])
  
  const [form, setForm] = useState<FormS3>({ ...LEERES_FORM_S3 });

  // Nur die Gerüsttypen, die der Betrieb im Firmenprofil als Angebot
  // ausgewählt hat (ohne Auswahl: alle). Bereits gewählte Typen bleiben sichtbar.
  const [angeboten, setAngeboten] = useState<string[] | null>(null);
  const geruestTypen = sichtbareGeruesttypen(
    angeboten,
    [form.geruesttyp, ...abschnitte.map((a) => a.geruesttyp || '')],
  );

  useEffect(() => {
    // FIX (Bug-Report: "über Dashboard -> Schritt 1 -> Schritt 2 bleibt
    // Schritt 2 leer" – dasselbe Muster betrifft auch Schritt 3): die
    // geteilte Markierung (sollFrischGeladenWerden) sagt nur "irgendein
    // Schritt hat dieses Projekt diese Sitzung schon angefasst" – nicht
    // "Schritt 3 hat seine eigenen Daten für GENAU dieses Projekt schon
    // geladen". Wurde die Markierung von einem ANDEREN Schritt gesetzt
    // (z.B. Schritt 1), hielt sich Schritt 3 fälschlich für schon geladen,
    // obwohl scaffold_step3 im Zwischenspeicher noch fehlte oder zu einem
    // anderen Projekt gehörte. Jetzt: projektgenauer, nur von Schritt 3
    // selbst beschriebener Ladestand (siehe lib/aufmass-projekt-session.ts).
    if (leseSchrittGeladenesProjekt(3) !== projectId) {
        setzeMarkierung(projectId!);
        // FIX (systematische Prüfung): sofort zurücksetzen, bevor der
        // Abruf startet – sonst könnten kurzzeitig oder bei einem
        // fehlschlagenden Abruf dauerhaft die Werte eines ANDEREN
        // Projekts sichtbar bleiben.
        setForm({ ...LEERES_FORM_S3 });
        (async () => {
          try {
            const res = await fetch('/api/projects?id=' + projectId);
            const json = await res.json();
            const d = json.project?.data;
            // Erst NACH erfolgreicher Antwort vermerken – bei einem Fehler
            // (siehe catch unten) soll ein erneuter Versuch weiterhin
            // frisch laden.
            if (json.success) setzeSchrittGeladenesProjekt(3, projectId!);
            if (json.success && d?.step1) { localStorage.setItem('scaffold_step1', JSON.stringify(d.step1)); setStep1Data(d.step1); }
            if (json.success && d?.step2?.abschnitte) { setAbschnitte(d.step2.abschnitte); }
            // FIX (Bug-Report: "CAD-Datei komplett raus"): ältere, über den
            // CAD-Planer erzeugte Projekte speichern kein step3 – nur
            // kiResult.systemId. Bisher blieb Schritt 3 dann leer. Jetzt:
            // wie in Schritt 6 daraus ableiten.
            const step3Quelle = d?.step3 || leiteStepsAusKiResultAb({ step3: d?.step3 }, d?.kiResult).step3;
            if (json.success && step3Quelle) { localStorage.setItem('scaffold_step3', JSON.stringify(step3Quelle)); setForm(step3Quelle); }
          } catch { /* ignore, unten bleibt der bisherige Stand */ }
        })();
        return;
      }
    const saved = localStorage.getItem('scaffold_step1');
    if (saved) setStep1Data(JSON.parse(saved));
    const saved2 = localStorage.getItem('scaffold_step2');
    if (saved2) { try { const p = JSON.parse(saved2); if (Array.isArray(p.abschnitte)) setAbschnitte(p.abschnitte); } catch { /* ignore */ } }
    const saved3 = localStorage.getItem('scaffold_step3');
    if (saved3) setForm(JSON.parse(saved3));
  }, [projectId]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/company');
        const json = await res.json();
        if (json?.success) setAngeboten(leseAngeboteneTypen(json.company?.angebotene_geruesttypen));
      } catch { /* Fehler: alle Typen anzeigen */ }
    })();
  }, []);

  // Gerüsttyp eines einzelnen Abschnitts ändern – wird zurück in
  // scaffold_step2 gespeichert, damit Schritt 6 es beim Zusammenbauen
  // der Berechnung findet (ScaffoldSection.scaffoldType).
  function abschnittTypAendern(index: number, typ: string) {
    setAbschnitte((prev) => {
      const neu = prev.map((a, i) => i === index ? { ...a, geruesttyp: typ } : a)
      try {
        const bestehend = JSON.parse(localStorage.getItem('scaffold_step2') || '{}')
        localStorage.setItem('scaffold_step2', JSON.stringify({ ...bestehend, abschnitte: neu }))
      } catch { /* ignore */ }
      return neu
    })
  }

  function sichereStill() {
    try { localStorage.setItem('scaffold_step3', JSON.stringify(form)); } catch { /* ignore */ }
    if (projectId) void speichereSchrittAuto(projectId, 'step3', form);
    else if (form.geruesttyp) void speichereEntwurf();
  }

  function handleWeiter() {
    if (!form.geruesttyp) {
      alert('Bitte wähle einen Gerüsttyp aus!');
      return;
    }
    localStorage.setItem('scaffold_step3', JSON.stringify(form));
    if (!projectId) void speichereEntwurf(); else void speichereSchrittAuto(projectId, 'step3', form);
    router.push(aufmassSchrittZiel(4, projectId, { bruecke: istBrueckeLokal() }));
  }

  function zurueck() {
    router.push(aufmassSchrittZiel(2, projectId, { bruecke: istBrueckeLokal() }));
  }

  return (
    <div className="min-h-screen bg-white text-[#1d1d1f] p-6">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-2">
          <button onClick={zurueck} className="text-[#86868b] hover:text-[#1d1d1f] text-sm">← Zurück</button>
        </div>
        <WizardKopf schritt={3} titel="Gerüsttyp & Aufbau" icon={Construction} vorWechsel={sichereStill} />
        
        {step1Data && (
          <div className="bg-black/5 rounded-xl p-3 mb-6 text-sm text-[#86868b]">
            <span className="text-[#424245] font-medium">{step1Data.name}</span> · {step1Data.adresse}
          </div>
        )}

        <div className="bg-[#f5f5f7] rounded-xl p-6 space-y-6">

          <GeruestFormular form={form} setForm={setForm} abschnitte={abschnitte} abschnittTypAendern={abschnittTypAendern} geruestTypen={geruestTypen} />

          <div className="flex gap-3 pt-4">
            <button onClick={zurueck} className="flex-1 bg-black/10 hover:bg-black/15 text-[#1d1d1f] font-semibold py-3 px-4 rounded-xl">← Zurück</button>
            <button onClick={handleWeiter} className="flex-1 bg-[#e8590c] hover:bg-[#d9480f] text-white font-semibold py-3 px-4 rounded-xl">Weiter →</button>
          </div>

        </div>
      </div>
    </div>
  );
}
// useSearchParams braucht in Next eine Suspense-Grenze (Prerendering)
export default function Schritt3Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white p-8 text-[#86868b]">Lädt…</div>}>
      <Schritt3Content />
    </Suspense>
  );
}
