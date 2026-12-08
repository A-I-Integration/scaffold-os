'use client';

import SicherheitFormular, { LEERES_FORM_S4, type FormS4 } from '@/components/aufmaß/SicherheitFormular';
import WizardKopf from '@/components/aufmaß/WizardKopf';
import { ShieldCheck } from 'lucide-react';
import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { setzeMarkierung, leseSchrittGeladenesProjekt, setzeSchrittGeladenesProjekt, aufmassSchrittZiel, istBrueckeLokal } from '@/lib/aufmass-projekt-session';
import { speichereEntwurf } from '@/lib/aufmass-entwurf';
import { speichereSchrittAuto } from '@/lib/aufmass-autosave';


function Schritt4Content() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = searchParams.get('id');
  const [step1Data, setStep1Data] = useState<any>(null);

  const [form, setForm] = useState<FormS4>({ ...LEERES_FORM_S4 });

  useEffect(() => {
    // FIX (Bug-Report: "über Dashboard -> Schritt 1 -> Schritt 2 bleibt
    // Schritt 2 leer" – dasselbe Muster betrifft auch Schritt 4): siehe
    // ausführlicher Kommentar in Schritt 3. Projektgenauer, nur von
    // Schritt 4 selbst beschriebener Ladestand statt der geteilten,
    // nicht-schrittspezifischen Markierung allein.
    if (leseSchrittGeladenesProjekt(4) !== projectId) {
        setzeMarkierung(projectId!);
        setForm({ ...LEERES_FORM_S4 });
        (async () => {
          try {
            const res = await fetch('/api/projects?id=' + projectId);
            const json = await res.json();
            const d = json.project?.data;
            if (json.success) setzeSchrittGeladenesProjekt(4, projectId!);
            if (json.success && d?.step1) { localStorage.setItem('scaffold_step1', JSON.stringify(d.step1)); setStep1Data(d.step1); }
            if (json.success && d?.step4) { localStorage.setItem('scaffold_step4', JSON.stringify(d.step4)); setForm(d.step4); }
          } catch { /* ignore */ }
        })();
        return;
      }
    const saved = localStorage.getItem('scaffold_step1');
    if (saved) setStep1Data(JSON.parse(saved));
    const saved4 = localStorage.getItem('scaffold_step4');
    if (saved4) setForm(JSON.parse(saved4));
  }, [projectId]);

  function sichereStill() {
    try { localStorage.setItem('scaffold_step4', JSON.stringify(form)); } catch { /* ignore */ }
    if (projectId) void speichereSchrittAuto(projectId, 'step4', form); else void speichereEntwurf();
  }

  function handleWeiter() {
    localStorage.setItem('scaffold_step4', JSON.stringify(form));
    if (!projectId) void speichereEntwurf(); else void speichereSchrittAuto(projectId, 'step4', form);
    router.push(aufmassSchrittZiel(5, projectId, { bruecke: istBrueckeLokal() }));
  }

  function zurueck() {
    router.push(aufmassSchrittZiel(3, projectId, { bruecke: istBrueckeLokal() }));
  }

  return (
    <div className="min-h-screen bg-white text-[#1d1d1f] p-6">
      <div className="max-w-2xl mx-auto">
        <button onClick={zurueck} className="text-[#86868b] hover:text-[#1d1d1f] text-sm mb-2">← Zurück</button>
        <WizardKopf schritt={4} titel="Sicherheit & Umgebung" icon={ShieldCheck} vorWechsel={sichereStill} />
        {step1Data && (
          <div className="bg-black/5 rounded-xl p-3 mb-6 text-sm text-[#86868b]">
            <span className="text-[#424245] font-medium">{step1Data.name}</span> · {step1Data.adresse}
          </div>
        )}

        <div className="bg-[#f5f5f7] rounded-xl p-6 space-y-6">

          <SicherheitFormular form={form} setForm={setForm} />

          {/* Buttons */}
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
export default function Schritt4Page() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white p-8 text-[#86868b]">Lädt…</div>}>
      <Schritt4Content />
    </Suspense>
  );
}
