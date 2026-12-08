'use client';

import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import Schrittleiste from '@/components/aufmaß/Schrittleiste';
import { COCKPIT_SCHRITTE, cockpitAus, type Cockpit } from '@/lib/aufmass-cockpit';
import { aufmassSchrittZiel, istBrueckeLokal } from '@/lib/aufmass-projekt-session';

// Gemeinsamer Kopf der Aufmaß-Schritte im Look des Cockpits: dunkler Projektkopf und klickbare runde Schrittleiste über alle sechs Schritte.
type Props = {
  schritt: number;
  titel: string;
  icon: LucideIcon;
  /** Sichert den aktuellen Stand still (ohne Pflichtfeld-Prüfung), bevor zu einem anderen Schritt gewechselt wird. */
  vorWechsel?: () => void;
  /** breite Seite im Raster des Cockpits: Schrittleiste in voller Größe */
  breit?: boolean;
};

const LEER = COCKPIT_SCHRITTE.map((name, i) => ({ nr: i + 1, name, fertig: false, stand: '' }));

export default function WizardKopf({ schritt, titel, icon: Icon, vorWechsel, breit }: Props) {
  const router = useRouter();
  const projectId = useSearchParams().get('id');
  const [stand, setStand] = useState<Cockpit | null>(null);

  // Stand der Schritte (Häkchen) und Projektname aus dem gespeicherten Aufmaß; ohne Speicherung bleibt die Leiste neutral.
  useEffect(() => {
    if (!projectId) return;
    let aktiv = true;
    fetch(`/api/projects?id=${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktiv && j?.success && j.project) setStand(cockpitAus(j.project)); }).catch(() => {});
    return () => { aktiv = false; };
  }, [projectId, schritt]);

  function gehe(nr: number) {
    if (nr === schritt) return;
    try { vorWechsel?.(); } catch { /* Sichern ist best-effort */ }
    if (!projectId && nr > schritt) {
      // Neues, noch nicht gespeichertes Aufmaß: vorwärts erst, wenn Kunde und Adresse in Schritt 1 stehen.
      let ok = false;
      try {
        const s1 = JSON.parse(localStorage.getItem('scaffold_step1') || '{}');
        ok = !!String(s1?.name || '').trim() && !!String(s1?.adresse || '').trim();
      } catch { /* ignore */ }
      if (!ok) { alert('Bitte zuerst in Schritt 1 Kunde und Adresse eingeben.'); return; }
    }
    router.push(aufmassSchrittZiel(nr, projectId, { bruecke: stand ? stand.art === 'bruecke' : istBrueckeLokal() }));
  }

  return (
    <div className="mb-3 space-y-3" data-testid="wizard-kopf">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-5 py-3 text-white">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 truncate text-lg font-semibold" style={{ color: '#ffffff' }}>
            <Icon className="h-5 w-5 shrink-0 text-[#e8590c]" aria-hidden="true" /> {titel}
          </h1>
          <p className="truncate text-sm" style={{ color: '#cbd5e1' }}>
            {projectId && stand?.projekt ? `${stand.projekt}${stand.adresse ? ` · ${stand.adresse}` : ''} · ` : ''}Schritt {schritt} von {COCKPIT_SCHRITTE.length}
          </p>
        </div>
        {projectId && (
          <button type="button" onClick={() => { try { vorWechsel?.(); } catch { /* Sichern ist best-effort */ } router.push(`/aufmass/cockpit/${projectId}`); }} className="h-10 rounded-lg border border-white/25 px-4 text-sm font-medium hover:bg-white/10" data-testid="wizard-zur-uebersicht">Zur Übersicht</button>
        )}
      </header>
      <Schrittleiste schritte={projectId && stand ? stand.schritte : LEER} hervor={schritt} onWahl={gehe} kompakt={!breit} />
    </div>
  );
}
