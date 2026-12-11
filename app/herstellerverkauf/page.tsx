'use client';

import MaterialverkaufTab from '@/components/lager/MaterialverkaufTab';

// ============================================================
// SCAFFOLD OS – Herstellerverkauf (Abrechnung & Finanzen): Material direkt vom Hersteller verkaufen.
// Ablauf: Angebot erstellen (Herstellerangebot einlesen, Nachlass) -> versenden -> Kunde nimmt an -> Rechnung. Hat nichts mit dem Lager zu tun.
// ============================================================
export default function HerstellerverkaufSeite() {
  return (
    <main className="mx-auto max-w-6xl p-4 text-slate-900">
      <MaterialverkaufTab art="hersteller" />
    </main>
  );
}
