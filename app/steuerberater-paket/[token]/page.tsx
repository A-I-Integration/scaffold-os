'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

// Öffentliche Abrufseite für den Steuerberater (ohne Login). Der Token im Link ist der Zugang.
export default function SteuerberaterPaketSeite() {
  const { token } = useParams<{ token: string }>();
  const [d, setD] = useState<{ monat: string; gueltigBis: string; dateien: { name: string; zeilen: number }[] } | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/public/steuerberater-paket?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then((r) => r.json()).then((j) => { if (j.success) setD(j); else setFehler(j.error || 'Nicht verfügbar.'); })
      .catch(() => setFehler('Keine Verbindung.'));
  }, [token]);

  const [y, m] = (d?.monat || '').split('-');
  return (
    <main className="mx-auto max-w-xl p-6 text-[#1d1d1f]">
      <h1 className="text-2xl font-semibold">Unterlagen {d ? `${m}/${y}` : ''}</h1>
      {fehler && <p className="mt-4 rounded-lg border border-black/10 bg-white p-4 text-red-700" data-testid="sb-fehler">{fehler}</p>}
      {d && (
        <div className="mt-4 space-y-3" data-testid="sb-dateien">
          {d.dateien.map((f) => (
            <a key={f.name} href={`/api/public/steuerberater-paket?token=${encodeURIComponent(token)}&datei=${encodeURIComponent(f.name)}`} className="flex items-center justify-between rounded-xl border border-black/10 bg-white p-4 hover:border-[#e8590c]">
              <span>{f.name}</span><span className="text-sm text-[#86868b]">{f.zeilen} Zeilen · Herunterladen</span>
            </a>
          ))}
          <p className="text-sm text-[#86868b]">Gültig bis {new Date(d.gueltigBis).toLocaleDateString('de-DE')}. Die Dateien enthalten personenbezogene Daten; bitte vertraulich behandeln. Semikolon-getrennte CSV-Dateien (UTF-8), in Excel über Daten → Aus Text/CSV öffnen.</p>
        </div>
      )}
    </main>
  );
}
