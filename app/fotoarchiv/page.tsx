'use client';

import { useCallback, useEffect, useState } from 'react';
import { QUELLEN, QUELLE_LABEL, type Foto, type FotoQuelle } from '@/lib/fotoarchiv';

// ============================================================
// SCAFFOLD OS – Fotoarchiv: alle Fotos der Baustellen an einem Ort, mit Filter nach Baustelle, Zeitraum und Herkunft.
// ============================================================

interface Projekt { id: string; name: string | null; adresse: string | null }
const eingabe = 'px-3 py-2 border border-black/10 rounded-lg text-sm bg-white';
const deDatum = (d: string) => d.split('-').reverse().join('.');

export default function FotoarchivSeite() {
  const [projekte, setProjekte] = useState<Projekt[]>([]);
  const [projekt, setProjekt] = useState('');
  const [von, setVon] = useState('');
  const [bis, setBis] = useState('');
  const [plaene, setPlaene] = useState(false);
  const [quelle, setQuelle] = useState<'' | FotoQuelle>('');
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [gesamt, setGesamt] = useState(0);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState('');

  useEffect(() => {
    fetch('/api/projects', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j?.success) setProjekte(j.projects || []); }).catch(() => undefined);
  }, []);

  const lade = useCallback(async () => {
    setLaedt(true); setFehler('');
    try {
      const q = new URLSearchParams();
      if (projekt) q.set('project_id', projekt);
      if (von) q.set('von', von);
      if (bis) q.set('bis', bis);
      if (quelle) q.set('quelle', quelle);
      if (plaene) q.set('plaene', '1');
      const j = await fetch(`/api/fotoarchiv?${q}`, { cache: 'no-store' }).then((r) => r.json());
      if (!j.success) throw new Error(j.error || 'Fotos konnten nicht geladen werden.');
      setFotos(j.fotos); setGesamt(j.gesamt);
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fotos konnten nicht geladen werden.'); } finally { setLaedt(false); }
  }, [projekt, von, bis, quelle, plaene]);
  useEffect(() => { void lade(); }, [lade]);

  return (
    <div className="max-w-5xl mx-auto p-4 space-y-4" data-testid="fotoarchiv">
      <h1 className="text-xl font-bold text-[#1d1d1f]">Fotoarchiv</h1>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <select aria-label="Baustelle" data-testid="fotoarchiv-baustelle" value={projekt} onChange={(e) => setProjekt(e.target.value)} className={`${eingabe} sm:col-span-2`}>
          <option value="">Alle Baustellen</option>
          {projekte.map((p) => <option key={p.id} value={p.id}>{p.name || 'Unbenannt'}{p.adresse ? ` · ${p.adresse}` : ''}</option>)}
        </select>
        <select aria-label="Herkunft" data-testid="fotoarchiv-quelle" value={quelle} onChange={(e) => setQuelle(e.target.value as '' | FotoQuelle)} className={`${eingabe} sm:col-span-2`}>
          <option value="">Alle Herkünfte</option>
          {QUELLEN.map((k) => <option key={k} value={k}>{QUELLE_LABEL[k]}</option>)}
        </select>
        <label className="text-xs">Von <input type="date" data-testid="fotoarchiv-von" value={von} onChange={(e) => setVon(e.target.value)} className={`${eingabe} w-full`} /></label>
        <label className="text-xs">Bis <input type="date" data-testid="fotoarchiv-bis" value={bis} onChange={(e) => setBis(e.target.value)} className={`${eingabe} w-full`} /></label>
        <label className="text-xs sm:col-span-2 flex items-center gap-2"><input type="checkbox" data-testid="fotoarchiv-plaene" checked={plaene} onChange={(e) => setPlaene(e.target.checked)} /> Pläne und Grundrisse mitzeigen</label>
      </div>
      {fehler && <p className="text-sm text-red-600" role="alert">{fehler}</p>}
      {laedt ? <p className="text-sm text-[#86868b]">Wird geladen …</p> : fotos.length === 0 ? (
        <p className="text-sm text-[#86868b]" data-testid="fotoarchiv-leer">Keine Fotos für diese Auswahl.</p>
      ) : (
        <>
          <p className="text-xs text-[#86868b]" data-testid="fotoarchiv-anzahl">{gesamt > fotos.length ? `Die neuesten ${fotos.length} von ${gesamt} Fotos. Grenze die Auswahl ein, um ältere zu sehen.` : `${fotos.length} ${fotos.length === 1 ? 'Foto' : 'Fotos'}`}</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {fotos.map((f) => (
              <a key={f.key} href={f.url} target="_blank" rel="noreferrer" className="block rounded-lg border border-black/10 overflow-hidden bg-white" data-testid="fotoarchiv-foto">
                <img src={f.url} alt={`${f.titel} · ${f.projekt}`} loading="lazy" className="w-full h-32 object-cover bg-[#f5f5f7]" />
                <div className="p-2 text-[11px] leading-tight">
                  <div className="font-semibold text-[#1d1d1f] truncate">{f.projekt}</div>
                  <div className="text-[#6e6e73]">{deDatum(f.datum)} · {f.quelle === 'dokumentation' ? f.titel : `${QUELLE_LABEL[f.quelle]}: ${f.titel}`}</div>
                </div>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
