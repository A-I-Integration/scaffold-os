'use client';

import { useEffect, useState } from 'react';
import { Mail, Unplug } from 'lucide-react';

// ============================================================
// SCAFFOLD OS – Firmenpostfach mit Microsoft (Outlook / Microsoft 365)
//
// Ein Klick, Anmeldung bei Microsoft, fertig: Rechnungen, Mahnungen,
// Regieberichte usw. gehen dann von der echten Firmenadresse raus und
// liegen im Ordner „Gesendet". Kein Passwort, keine DNS-Umstellung.
// Es können mehrere gemeinsame Microsoft-Postfächer verbunden sein (nur Admin darf sie ändern).
// ============================================================

interface Konto { id: string; email_address: string; provider?: string }

export default function MicrosoftPostfach() {
  const [konten, setKonten] = useState<Konto[]>([]);
  const [laden, setLaden] = useState(true);
  const [arbeitet, setArbeitet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  // Lesezugriff (Outlook-Mails in Aufträgen): null = wird geprüft
  const [lesen, setLesen] = useState<{ erteilt: boolean; adresse: string | null } | null>(null);
  const [pruefe, setPruefe] = useState(false);

  async function ladeKonto() {
    try {
      const res = await fetch('/api/email-accounts');
      const json = await res.json();
      if (json.success) setKonten((json.gemeinsame || []).filter((k: Konto) => k.provider === 'microsoft'));
    } catch { /* Anzeige bleibt "nicht verbunden" */ } finally { setLaden(false); }
  }

  async function lesenPruefen() {
    setPruefe(true);
    try {
      const res = await fetch('/api/outlook/mails?status=1');
      const json = await res.json();
      setLesen(json.success && json.verbunden ? { erteilt: !!json.lesen, adresse: json.adresse || null } : { erteilt: false, adresse: null });
    } catch { setLesen({ erteilt: false, adresse: null }); } finally { setPruefe(false); }
  }

  useEffect(() => {
    ladeKonto();
    Promise.resolve().then(lesenPruefen);
    const q = new URLSearchParams(window.location.search);
    const m = q.get('microsoft');
    if (m === 'ok') setMeldung('Microsoft-Postfach verbunden. Ab jetzt gehen Mails aus SCAFFOLD OS von dieser Adresse raus.');
    if (m === 'abgebrochen') setFehler('Die Anmeldung wurde abgebrochen' + (q.get('grund') ? `: ${q.get('grund')}` : '.'));
    if (m === 'fehler') setFehler(q.get('grund') || 'Die Verbindung mit Microsoft hat nicht geklappt.');
  }, []);

  async function verbinden(lesen = false) {
    setFehler(null); setMeldung(null); setArbeitet(true);
    try {
      const res = await fetch(`/api/microsoft/start?geteilt=1&json=1${lesen ? '&lesen=1' : ''}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Start fehlgeschlagen');
      window.location.href = json.url;
    } catch (e: any) {
      setFehler(e.message); setArbeitet(false);
    }
  }

  async function trennen(konto: Konto) {
    setFehler(null); setMeldung(null); setArbeitet(true);
    try {
      const res = await fetch(`/api/email-accounts?id=${konto.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Trennen fehlgeschlagen');
      setKonten((alt) => alt.filter((k) => k.id !== konto.id));
      setMeldung(`Verbindung zu ${konto.email_address} getrennt.`);
    } catch (e: any) {
      setFehler(e.message);
    } finally { setArbeitet(false); }
  }

  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-sky-500/30 space-y-4" data-testid="microsoft-postfach">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f] flex items-center gap-2">
          <Mail className="h-5 w-5" /> Firmenpostfach mit Microsoft verbinden
        </h2>
        <p className="text-sm text-[#86868b]">
          Für Outlook und Microsoft 365: Mails aus SCAFFOLD OS (Rechnungen, Mahnungen, Regieberichte …) kommen dann von deiner
          Firmenadresse und liegen im Ordner „Gesendet“. Es können mehrere Adressen verbunden werden. Kein Passwort nötig, du meldest dich bei Microsoft an.
        </p>
      </div>

      {laden ? (
        <p className="text-sm text-[#86868b]">Lädt…</p>
      ) : (
        <div className="space-y-3">
          {konten.length > 0 && (
            <ul className="space-y-2" data-testid="microsoft-konten">
              {konten.map((k) => (
                <li key={k.id} className="rounded-xl bg-black/5 p-3 text-sm text-[#1d1d1f] flex flex-wrap items-center justify-between gap-2" data-testid="microsoft-konto-zeile">
                  <div>
                    <div className="font-semibold" data-testid="microsoft-adresse">{k.email_address}</div>
                    <div className="text-xs text-[#86868b]">Verbunden über Microsoft · Versand von dieser Adresse</div>
                  </div>
                  <button onClick={() => trennen(k)} disabled={arbeitet} className="rounded-xl border border-red-500/40 text-red-600 hover:bg-red-500/10 disabled:opacity-50 px-3 py-1.5 text-sm font-semibold flex items-center gap-2">
                    <Unplug className="h-4 w-4" /> Trennen
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button onClick={() => verbinden()} disabled={arbeitet} className={konten.length > 0
            ? 'rounded-xl border border-sky-600/40 text-sky-700 hover:bg-sky-500/10 disabled:opacity-50 px-4 py-2 text-sm font-semibold'
            : 'w-full rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 py-3 font-bold text-white transition-colors'} data-testid="microsoft-verbinden">
            {arbeitet ? 'Weiter zu Microsoft…' : konten.length > 0 ? 'Weiteres Microsoft-Postfach verbinden' : 'Mit Microsoft verbinden (Outlook / Microsoft 365)'}
          </button>
          {konten.length > 0 && (
            <div className="rounded-xl border border-sky-500/30 p-3 space-y-2" data-testid="microsoft-lesen-block">
              <p className="text-sm font-semibold text-[#1d1d1f]">Outlook-Mails in Aufträgen anzeigen</p>
              <p className="text-xs text-[#86868b]">Mit dieser zusätzlichen Freigabe schlägt SCAFFOLD OS bei einem Auftrag passende Mails aus dem Postfach vor. Du legst jede Mail mit einem Klick selbst ab, nichts passiert automatisch. Abgelegte Mails werden in Outlook mit der Kategorie „In SCAFFOLD OS abgelegt“ gekennzeichnet. Dafür fragt Microsoft nach dem Recht „Mails lesen und schreiben“. Dieselbe Adresse dazu bitte noch einmal verbinden.</p>
              <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="microsoft-lesen-status">
                {lesen === null || pruefe ? (
                  <span className="text-[#86868b]">Lesezugriff wird geprüft…</span>
                ) : lesen.erteilt ? (
                  <span className="rounded-full bg-green-500/15 text-green-700 px-3 py-1 font-semibold" data-testid="microsoft-lesen-erteilt">✓ Lesezugriff erteilt{lesen.adresse ? ` (${lesen.adresse})` : ''}</span>
                ) : (
                  <span className="rounded-full bg-amber-500/15 text-amber-700 px-3 py-1 font-semibold" data-testid="microsoft-lesen-offen">Lesezugriff noch nicht erteilt</span>
                )}
                <button onClick={lesenPruefen} disabled={pruefe} className="text-xs text-sky-700 underline disabled:opacity-50" data-testid="microsoft-lesen-pruefen">Status neu prüfen</button>
              </div>
              <button onClick={() => verbinden(true)} disabled={arbeitet} className="rounded-xl border border-sky-600/40 text-sky-700 hover:bg-sky-500/10 disabled:opacity-50 px-4 py-2 text-sm font-semibold" data-testid="microsoft-lesen-erlauben">{lesen?.erteilt ? 'Lesezugriff erneuern (neu verbinden)' : 'Lesezugriff erlauben (neu verbinden)'}</button>
            </div>
          )}
          {konten.length > 0 && (
            <p className="text-[11px] text-[#86868b]">Zum Erneuern einer Verbindung dieselbe Adresse noch einmal verbinden, sie wird dabei ersetzt. Bei der Microsoft-Anmeldung das gewünschte Konto auswählen.</p>
          )}
        </div>
      )}

      {fehler && <p className="text-sm text-red-600" data-testid="microsoft-fehler">{fehler}</p>}
      {meldung && <p className="text-sm text-green-700">{meldung}</p>}
      <p className="text-[11px] text-[#86868b]">
        Standardmäßig werden nur die Rechte zum Senden und zum Lesen des Profilnamens angefragt, ohne Zugriff auf vorhandene Mails. Der Zugriff auf Mails gilt nur, wenn er oben ausdrücklich erlaubt wird.
        Verbinden und Trennen darf nur ein Admin.
      </p>
    </div>
  );
}
