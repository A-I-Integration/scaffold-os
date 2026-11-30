'use client';

import { useEffect, useRef, useState } from 'react';

// Direkter Kamerazugriff im Browser (Laptop-Webcam, Tablet, Handy). Das Foto bleibt im Browser, bis es zur Auswertung gesendet wird.
// Auf Handys öffnet zusätzlich das normale Datei-Feld mit capture die Kamera-App; diese Komponente ist für Rechner ohne Kamera-App.

export default function KameraAufnahme({ onFoto, disabled, label = '📸 Kamera öffnen' }: { onFoto: (f: File) => void; disabled?: boolean; label?: string }) {
  const [offen, setOffen] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const strom = useRef<MediaStream | null>(null);

  const stoppe = () => { strom.current?.getTracks().forEach((t) => t.stop()); strom.current = null; };

  useEffect(() => {
    if (!offen) return;
    let abgebrochen = false;
    setFehler(null);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Dieser Browser erlaubt keinen Kamerazugriff (nur über https).');
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (abgebrochen) { s.getTracks().forEach((t) => t.stop()); return; }
        strom.current = s;
        if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => undefined); }
      } catch (e) {
        const n = (e as Error).name;
        setFehler(n === 'NotAllowedError' ? 'Kamerazugriff wurde nicht erlaubt. Bitte im Browser freigeben oder ein Foto auswählen.' : n === 'NotFoundError' ? 'Keine Kamera gefunden. Bitte ein Foto auswählen.' : (e as Error).message || 'Kamera konnte nicht gestartet werden.');
      }
    })();
    return () => { abgebrochen = true; stoppe(); };
  }, [offen]);

  const aufnehmen = () => {
    const v = video.current;
    if (!v || !v.videoWidth) { setFehler('Die Kamera ist noch nicht bereit. Einen Moment bitte.'); return; }
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob((b) => {
      if (!b) { setFehler('Das Foto konnte nicht erstellt werden.'); return; }
      setOffen(false); stoppe();
      onFoto(new File([b], 'kamera.jpg', { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.9);
  };

  return (
    <>
      <button type="button" disabled={disabled} onClick={() => setOffen(true)} className="px-3 py-1.5 rounded-lg text-sm border border-gray-300 hover:bg-gray-50 disabled:opacity-50" data-testid="kamera-oeffnen">{label}</button>
      {offen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label="Kamera" onClick={() => { setOffen(false); stoppe(); }}>
          <div className="bg-white rounded-2xl p-4 max-w-lg w-full space-y-3" onClick={(e) => e.stopPropagation()}>
            {fehler ? <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3" role="alert">{fehler}</p>
              : <video ref={video} playsInline muted className="w-full rounded-xl bg-black" data-testid="kamera-video" />}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setOffen(false); stoppe(); }} className="px-4 py-2 text-sm rounded-xl border border-gray-300">Abbrechen</button>
              {!fehler && <button type="button" onClick={aufnehmen} className="px-4 py-2 text-sm rounded-xl bg-[#0071e3] text-white font-medium" data-testid="kamera-aufnehmen">Foto aufnehmen</button>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
