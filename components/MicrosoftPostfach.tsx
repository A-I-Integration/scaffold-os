'use client';

import { useEffect, useState } from 'react';
import { Mail, Unplug } from 'lucide-react';

// ============================================================
// SCAFFOLD OS – Firmenpostfach mit Microsoft (Outlook / Microsoft 365)
//
// Ein Klick, Anmeldung bei Microsoft, fertig: Rechnungen, Mahnungen,
// Regieberichte usw. gehen dann von der echten Firmenadresse raus und
// liegen im Ordner „Gesendet". Kein Passwort, keine DNS-Umstellung.
// Die Verbindung ist ein gemeinsames Postfach (nur Admin darf sie ändern).
// ============================================================

interface Konto { id: string; email_address: string; provider?: string }

export default function MicrosoftPostfach() {
  const [konto, setKonto] = useState<Konto | null>(null);
  const [laden, setLaden] = useState(true);
  const [arbeitet, setArbeitet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);

  async function ladeKonto() {
    try {
      const res = await fetch('/api/email-accounts');
      const json = await res.json();
      if (json.success) setKonto((json.gemeinsame || []).find((k: Konto) => k.provider === 'microsoft') || null);
    } catch { /* Anzeige bleibt "nicht verbunden" */ } finally { setLaden(false); }
  }

  useEffect(() => {
    ladeKonto();
    const q = new URLSearchParams(window.location.search);
    const m = q.get('microsoft');
    if (m === 'ok') setMeldung('Microsoft-Postfach verbunden. Ab jetzt gehen Mails aus SCAFFOLD OS von dieser Adresse raus.');
    if (m === 'abgebrochen') setFehler('Die Anmeldung wurde abgebrochen' + (q.get('grund') ? `: ${q.get('grund')}` : '.'));
    if (m === 'fehler') setFehler(q.get('grund') || 'Die Verbindung mit Microsoft hat nicht geklappt.');
  }, []);

  async function verbinden() {
    setFehler(null); setMeldung(null); setArbeitet(true);
    try {
      const res = await fetch('/api/microsoft/start?geteilt=1&json=1');
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Start fehlgeschlagen');
      window.location.href = json.url;
    } catch (e: any) {
      setFehler(e.message); setArbeitet(false);
    }
  }

  async function trennen() {
    if (!konto) return;
    setFehler(null); setMeldung(null); setArbeitet(true);
    try {
      const res = await fetch(`/api/email-accounts?id=${konto.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Trennen fehlgeschlagen');
      setKonto(null);
      setMeldung('Verbindung getrennt. Mails gehen wieder über den Standard-Absender.');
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
          Firmenadresse und liegen im Ordner „Gesendet“. Kein Passwort nötig, du meldest dich bei Microsoft an.
        </p>
      </div>

      {laden ? (
        <p className="text-sm text-[#86868b]">Lädt…</p>
      ) : konto ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-black/5 p-3 text-sm text-[#1d1d1f]">
            <div className="font-semibold" data-testid="microsoft-adresse">{konto.email_address}</div>
            <div className="text-xs text-[#86868b]">Verbunden über Microsoft · Versand von dieser Adresse</div>
          </div>
          <div className="flex gap-2">
            <button onClick={verbinden} disabled={arbeitet} className="rounded-xl border border-sky-600/40 text-sky-700 hover:bg-sky-500/10 disabled:opacity-50 px-4 py-2 text-sm font-semibold">
              Neu verbinden
            </button>
            <button onClick={trennen} disabled={arbeitet} className="rounded-xl border border-red-500/40 text-red-600 hover:bg-red-500/10 disabled:opacity-50 px-4 py-2 text-sm font-semibold flex items-center gap-2">
              <Unplug className="h-4 w-4" /> Trennen
            </button>
          </div>
        </div>
      ) : (
        <button onClick={verbinden} disabled={arbeitet} className="w-full rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 py-3 font-bold text-white transition-colors">
          {arbeitet ? 'Weiter zu Microsoft…' : 'Mit Microsoft verbinden (Outlook / Microsoft 365)'}
        </button>
      )}

      {fehler && <p className="text-sm text-red-600" data-testid="microsoft-fehler">{fehler}</p>}
      {meldung && <p className="text-sm text-green-700">{meldung}</p>}
      <p className="text-[11px] text-[#86868b]">
        Es werden nur die Rechte zum Senden und zum Lesen des Profilnamens angefragt – kein Zugriff auf vorhandene Mails.
        Verbinden und Trennen darf nur ein Admin.
      </p>
    </div>
  );
}
