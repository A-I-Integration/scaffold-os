'use client';

import type { CSSProperties, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { fakturaUrl, type FakturaBereich } from '@/lib/faktura-bereiche';
import { WIN } from '@/components/win/Win';
import type { AnzeigeStatus } from '@/lib/faktura-kennzahlen';

export const STATUS_STIL: Record<AnzeigeStatus, { label: string; bg: string; fg: string }> = {
  offen: { label: 'Offen', bg: '#fff4e5', fg: '#a65300' },
  ueberfaellig: { label: 'Überfällig', bg: '#fde8e8', fg: '#b42318' },
  teilbezahlt: { label: 'Teilbezahlt', bg: '#eef4ff', fg: '#1d4ed8' },
  bezahlt: { label: 'Bezahlt', bg: '#e7f6ec', fg: '#1a7f37' },
  storniert: { label: 'Storniert', bg: '#eeeeee', fg: '#605e5c' },
  gutschrift: { label: 'Gutschrift', bg: '#f3e8ff', fg: '#7e22ce' },
  ausgeglichen: { label: 'Ausgeglichen', bg: '#e7f6ec', fg: '#1a7f37' },
  teilausgeglichen: { label: 'Teilweise gutgeschrieben', bg: '#eef4ff', fg: '#1d4ed8' },
};
export const ART_LABEL: Record<string, string> = { standard: 'Rechnung', abschlag: 'Abschlag', schluss: 'Schlussrechnung', gutschrift: 'Gutschrift' };
export const knopf = 'inline-flex items-center gap-1.5 rounded-sm border px-3 py-1 text-[12.5px] font-medium hover:bg-black/5';
export const kopfZeile = 'text-left text-[12px] uppercase tracking-wide border-y';

// Flache Kennzahl: kleine Beschriftung, große Zahl, Zusatzzeile; ein dünner Farbstreifen links statt bunter Symbolfläche.
// `icon` bleibt als Parameter erhalten, damit bestehende Aufrufe unverändert laufen, wird aber nicht mehr gezeigt.
export function Kachel({ titel, wert, unten, ton }: { icon?: ReactNode; titel: string; wert: string; unten?: ReactNode; ton: string }) {
  return (
    <div className="rounded-sm border bg-white px-3 py-2" style={{ borderColor: WIN.rand, borderLeft: `3px solid ${ton}` }}>
      <p className="text-[12px]" style={{ color: WIN.textGedaempft }}>{titel}</p>
      <p className="text-[18px] leading-tight font-bold tabular-nums" style={{ color: WIN.text }}>{wert}</p>
      {unten && <p className="text-[12px] tabular-nums" style={{ color: WIN.textGedaempft }}>{unten}</p>}
    </div>
  );
}

export function Karte({ titel, icon, children, className = '' }: { titel: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-sm border bg-white ${className}`} style={{ borderColor: WIN.rand }}>
      <p className="px-3 py-1.5 text-[12.5px] font-semibold flex items-center gap-2 border-b" style={{ color: WIN.text, background: '#e9ecef', borderColor: WIN.rand }}>{icon}{titel}</p>
      <div className="p-3">{children}</div>
    </div>
  );
}

// Sprung zu einem anderen Bereich: auf der eigenen Seite als Link, im Kundenordner als Knopf (dort gibt es keine eigene Adresse je Bereich).
export type BereichSprung = (bereich: FakturaBereich, extra?: Record<string, string>) => void;
export function BereichLink({ bereich, extra, onBereich, className, style, children }: {
  bereich: FakturaBereich; extra?: Record<string, string>; onBereich?: BereichSprung; className?: string; style?: CSSProperties; children: ReactNode;
}) {
  if (onBereich) return <button type="button" onClick={() => onBereich(bereich, extra)} className={className} style={style}>{children}</button>;
  return <Link href={fakturaUrl(bereich, extra)} className={className} style={style}>{children}</Link>;
}

// Aufklappbarer Themenbereich: Oberbegriff mit kurzer Zusammenfassung; darunter öffnet sich der Inhalt.
// Einmal geöffnet, bleibt der Inhalt im Hintergrund erhalten (verborgen), damit angefangene Eingaben nicht verloren gehen.
export function FakturaThema({ id, titel, untertitel, icon, badge, offen, besucht, onToggle, children }: {
  id: string; titel: string; untertitel?: string; icon?: ReactNode; badge?: number | null; offen: boolean; besucht: boolean; onToggle: () => void; children: ReactNode;
}) {
  return (
    <section id={id} className="rounded-sm border bg-white overflow-hidden scroll-mt-24" style={{ borderColor: WIN.rand }}>
      <button type="button" onClick={onToggle} aria-expanded={offen} aria-controls={`${id}-inhalt`}
        className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-black/[0.03]">
        <span style={{ color: WIN.akzent }}>{icon}</span>
        <span className="font-semibold text-[13.5px]" style={{ color: WIN.text }}>{titel}</span>
        {badge ? <span className="rounded-sm px-1.5 py-0.5 text-[12px] font-semibold text-white" style={{ background: WIN.akzent }}>{badge}</span> : null}
        {untertitel && <span className="text-[12.5px] truncate" style={{ color: WIN.textGedaempft }}>{untertitel}</span>}
        <ChevronDown className={`ml-auto h-4 w-4 shrink-0 transition-transform ${offen ? 'rotate-180' : ''}`} style={{ color: WIN.textGedaempft }} />
      </button>
      {(offen || besucht) && (
        <div id={`${id}-inhalt`} hidden={!offen} className="px-3 pb-3 pt-2 border-t" style={{ borderColor: WIN.randHell }}>{children}</div>
      )}
    </section>
  );
}
