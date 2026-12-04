"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

// ============================================================
// SCAFFOLD OS – Dashboard: Gerüststatus (Warnungen und Statusänderungen der letzten 7 Tage)
// Warnungen kommen aus unseren Daten: gesperrte Abschnitte und Gerüst nach dem Baustellenende, das noch nicht im Abbau ist.
// Blendet sich aus, wenn es keine Berechtigung gibt oder die Tabellen noch fehlen.
// ============================================================

interface Warnung { art: string; customer_id: string | null; project_id: string; baustelle: string; abschnitt: string; text: string }
interface Aenderung { id: string; project_id: string; baustelle: string; abschnitt: string; label: string; ton: "gruen" | "orange" | "rot" | "grau"; durch: string | null; zeit: string }
const FARBE = { gruen: "#1a7f3c", orange: "#c25e00", rot: "#b00020", grau: "#6e6e73" } as const;
const zeit = (iso: string) => new Date(iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + " Uhr";

export default function GeruestStatusCard() {
  const [w, setW] = useState<Warnung[]>([]);
  const [a, setA] = useState<Aenderung[]>([]);
  const [da, setDa] = useState(false);

  useEffect(() => {
    let aktiv = true;
    fetch("/api/geruest-status", { cache: "no-store" }).then((r) => r.json()).then((j) => {
      if (!aktiv || !j.success || j.tabelleFehlt) return;
      setW(j.warnungen || []); setA(j.aenderungen || []); setDa(true);
    }).catch(() => {});
    return () => { aktiv = false; };
  }, []);

  if (!da || (w.length === 0 && a.length === 0)) return null;
  return (
    <section className="bg-white border border-black/10 rounded-xl p-4 space-y-4" data-testid="geruest-status-card">
      <div>
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-[#6e6e73] mb-2">Warnungen · Gerüst</h2>
        {w.length === 0
          ? <p className="text-sm text-[#6e6e73]">Keine Warnungen.</p>
          : <ul className="space-y-1.5">{w.map((x, i) => (
              <li key={i} className="text-sm rounded-lg bg-red-50 text-red-900 px-3 py-2">
                {x.customer_id ? <Link href={`/kunden/${x.customer_id}?baustelle=${x.project_id}`} className="font-semibold underline">{x.baustelle}</Link> : <b>{x.baustelle}</b>} · {x.abschnitt}: {x.text}
              </li>))}</ul>}
      </div>
      <div>
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-[#6e6e73] mb-2">Statusänderungen · letzte 7 Tage</h2>
        {a.length === 0
          ? <p className="text-sm text-[#6e6e73]">Keine Änderungen.</p>
          : <table className="w-full text-sm"><thead><tr className="text-left text-[#6e6e73] text-xs"><th className="py-1">Baustelle</th><th>Abschnitt</th><th>Neuer Status</th><th>Durch</th><th>Zeit</th></tr></thead>
              <tbody>{a.map((x) => (
                <tr key={x.id} className="border-t border-black/5">
                  <td className="py-1.5">{x.baustelle}</td><td>{x.abschnitt}</td>
                  <td><span className="rounded px-2 py-0.5 text-white text-xs font-semibold" style={{ background: FARBE[x.ton] }}>{x.label}</span></td>
                  <td>{x.durch ?? ""}</td><td className="whitespace-nowrap">{zeit(x.zeit)}</td>
                </tr>))}</tbody></table>}
      </div>
    </section>
  );
}
