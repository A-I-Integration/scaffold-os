'use client';

import MaterialFormular, { LEERES_FORM_S5, mitVorschlaegen, type FormS5 } from '@/components/aufmaß/MaterialFormular';
import WizardKopf from '@/components/aufmaß/WizardKopf';
import { Package } from 'lucide-react';
import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { setzeMarkierung, leseSchrittGeladenesProjekt, setzeSchrittGeladenesProjekt, aufmassSchrittZiel, istBrueckeLokal } from '@/lib/aufmass-projekt-session';
import { speichereEntwurf } from '@/lib/aufmass-entwurf';
import { speichereSchrittAuto } from '@/lib/aufmass-autosave';


function Schritt5Content() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = searchParams.get('id');
  const [step1Data, setStep1Data] = useState<any>(null);
  const [step2Data, setStep2Data] = useState<any>(null);
  const [step4Data, setStep4Data] = useState<any>(null);

  const [form, setForm] = useState<FormS5>({ ...LEERES_FORM_S5 });

  useEffect(() => {
    // FIX (Bug-Report: "über Dashboard -> Schritt 1 -> Schritt 2 bleibt
    // Schritt 2 leer" – dasselbe Muster betrifft auch Schritt 5): siehe
    // ausführlicher Kommentar in Schritt 3. Projektgenauer, nur von
    // Schritt 5 selbst beschriebener Ladestand statt der geteilten,
    // nicht-schrittspezifischen Markierung allein.
    if (leseSchrittGeladenesProjekt(5) !== projectId) {
        setzeMarkierung(projectId!);
        setForm({ ...LEERES_FORM_S5 });
        (async () => {
          try {
            const res = await fetch('/api/projects?id=' + projectId);
            const json = await res.json();
            const d = json.project?.data;
            if (json.success) setzeSchrittGeladenesProjekt(5, projectId!);
            if (json.success && d?.step1) { localStorage.setItem('scaffold_step1', JSON.stringify(d.step1)); setStep1Data(d.step1); }
            if (json.success && d?.step2) { localStorage.setItem('scaffold_step2', JSON.stringify(d.step2)); setStep2Data(d.step2); }
            if (json.success && d?.step4) { localStorage.setItem('scaffold_step4', JSON.stringify(d.step4)); setStep4Data(d.step4); }
            if (json.success && d?.step5) { localStorage.setItem('scaffold_step5', JSON.stringify(d.step5)); }
            // FIX: mit Schritt 1 (Termine), Schritt 4 (KI-Mengen) und
            // Schritt 2 (Schätzung) verknüpfen – nur leere Felder füllen.
            if (json.success && d) setForm(mitVorschlaegen(d.step5 || null, d.step1 || null, d.step2 || null, d.step4 || null));
          } catch { /* ignore */ }
        })();
        return;
      }
    const s1 = localStorage.getItem('scaffold_step1');
    const s2 = localStorage.getItem('scaffold_step2');
    const s4 = localStorage.getItem('scaffold_step4');
    if (s1) setStep1Data(JSON.parse(s1));
    if (s2) setStep2Data(JSON.parse(s2));
    if (s4) setStep4Data(JSON.parse(s4));
    const s5 = localStorage.getItem('scaffold_step5');
    // FIX: auch aus dem Zwischenspeicher mit Vorschlägen verknüpfen
    try { setForm(mitVorschlaegen(s5 ? JSON.parse(s5) : null, s1 ? JSON.parse(s1) : null, s2 ? JSON.parse(s2) : null, s4 ? JSON.parse(s4) : null)); } catch { }
  }, [projectId]);

  function sichereStill() {
    try { localStorage.setItem('scaffold_step5', JSON.stringify(form)); } catch { /* ignore */ }
    if (projectId) void speichereSchrittAuto(projectId, 'step5', form); else void speichereEntwurf();
  }

  function handleWeiter() {
    localStorage.setItem('scaffold_step5', JSON.stringify(form));
    if (!projectId) void speichereEntwurf(); else void speichereSchrittAuto(projectId, 'step5', form);
    router.push(aufmassSchrittZiel(6, projectId, { bruecke: istBrueckeLokal() }));
  }

  function zurueck() {
    router.push(aufmassSchrittZiel(4, projectId, { bruecke: istBrueckeLokal() }));
  }

  // Automatische Schätzung basierend auf Schritt 2
  const geschLaenge = step2Data?.laenge ? parseFloat(step2Data.laenge) : 0;
  const geschHoehe = step2Data?.hoehe ? parseFloat(step2Data.hoehe) : 0;

  return (
    <div className="min-h-screen bg-white text-[#1d1d1f] p-6">
      <div className="max-w-2xl mx-auto">
        <button onClick={zurueck} className="text-[#86868b] hover:text-[#1d1d1f] text-sm mb-2">← Zurück</button>
        <WizardKopf schritt={5} titel="Material & Termine" icon={Package} vorWechsel={sichereStill} />
        {step1Data && (
          <div className="bg-black/5 rounded-xl p-3 mb-6 text-sm text-[#86868b]">
            <span className="text-[#424245] font-medium">{step1Data.name}</span> · {step1Data.adresse}
          </div>
        )}

        {/* Automatische Schätzung */}
        {geschLaenge > 0 && geschHoehe > 0 && (
          <div className="bg-blue-50 border border-blue-500/50 rounded-xl p-4 mb-6">
            <div className="text-blue-600 font-semibold text-sm mb-1">Automatische Schätzung</div>
            <div className="text-blue-700 text-sm">
              Bei {geschLaenge} m Länge × {geschHoehe} m Höhe ca. <strong>{Math.ceil(geschLaenge * geschHoehe / 3)} Felder</strong> erforderlich
            </div>
          </div>
        )}

        <div className="bg-[#f5f5f7] rounded-xl p-6 space-y-4">

          <MaterialFormular form={form} setForm={setForm} />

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
export default function Schritt5Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white p-8 text-[#86868b]">Lädt…</div>}>
      <Schritt5Content />
    </Suspense>
  );
}
