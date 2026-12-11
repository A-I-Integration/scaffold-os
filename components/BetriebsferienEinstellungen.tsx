'use client';

// ============================================================
// SCAFFOLD OS – Einstellungen: Betriebsferien (nur Chef)
// 1) Zeitraum eintragen, Texte vorschlagen lassen und anpassen.
// 2) Rundmail: eine eigene Mail an jeden Kunden mit laufenden Aufträgen, erst nach Vorschau und Bestätigung.
// 3) Abwesenheitsnotiz: fertiger Text zum Einfügen in Outlook (die App liest keine eingehenden Mails mit).
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import { CalendarOff, Copy, Save, Send, Sparkles } from 'lucide-react';

interface Empf { kundeId: string; name: string; email: string; auftraege: number }
interface Daten { betriebsferien: { von: string; bis: string; wieder_ab: string; rundmail_betreff: string; rundmail_text: string; abwesenheit_text: string; versendet_am: string | null; versendet_anzahl: number | null } | null; empfaenger: Empf[]; ohneEmail: string[]; versandMoeglich: boolean }
const feld = 'w-full border border-gray-300 rounded-md px-3 py-2 text-sm';
const datumDe = (iso: string) => { const [j, m, t] = iso.split('-'); return `${t}.${m}.${j}`; };

export default function BetriebsferienEinstellungen() {
  const [d, setD] = useState<Daten | null>(null);
  const [f, setF] = useState({ von: '', bis: '', wieder_ab: '', rundmail_betreff: '', rundmail_text: '', abwesenheit_text: '' });
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [liste, setListe] = useState(false);

  const lade = useCallback(async () => {
    try {
      const r = await fetch('/api/betriebsferien', { cache: 'no-store' });
      const j = await r.json();
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Die Betriebsferien konnten nicht geladen werden.' }); return; }
      setD(j);
      if (j.betriebsferien) { const b = j.betriebsferien; setF({ von: b.von, bis: b.bis, wieder_ab: b.wieder_ab, rundmail_betreff: b.rundmail_betreff, rundmail_text: b.rundmail_text, abwesenheit_text: b.abwesenheit_text }); }
    } catch { setMeldung({ ok: false, text: 'Die Betriebsferien konnten nicht geladen werden.' }); }
  }, []);
  useEffect(() => { void lade(); }, [lade]);

  async function senden(body: Record<string, unknown>) {
    setLaeuft(true); setMeldung(null);
    try {
      const r = await fetch('/api/betriebsferien', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return await r.json().catch(() => ({ success: false, error: 'Anfrage fehlgeschlagen.' }));
    } finally { setLaeuft(false); }
  }

  async function vorschlag() {
    const j = await senden({ typ: 'vorschlag', von: f.von, bis: f.bis, wieder_ab: f.wieder_ab });
    if (!j.success) { setMeldung({ ok: false, text: j.error }); return; }
    setF(x => ({ ...x, rundmail_betreff: j.betreff, rundmail_text: j.rundmail, abwesenheit_text: j.abwesenheit }));
    setMeldung({ ok: true, text: 'Texte vorgeschlagen. Bitte lesen, anpassen und speichern.' });
  }
  async function speichern() {
    const j = await senden({ typ: 'speichern', ...f });
    if (!j.success) { setMeldung({ ok: false, text: j.error }); return; }
    setMeldung({ ok: true, text: 'Betriebsferien gespeichert.' });
    await lade();
  }
  async function rundmail(erneut: boolean) {
    if (!d) return;
    if (!window.confirm(`Die Rundmail „${f.rundmail_betreff}“ jetzt an ${d.empfaenger.length} Kunden senden? Jeder Kunde bekommt eine eigene Mail. Das lässt sich nicht zurücknehmen.`)) return;
    const j = await senden({ typ: 'senden', bestaetigt: true, erneut });
    if (!j.success) { setMeldung({ ok: false, text: j.error }); return; }
    const fehl = (j.gescheitert || []) as { name: string; grund: string }[];
    setMeldung({ ok: fehl.length === 0, text: `${j.gesendet} Mails gesendet.${fehl.length ? ` Nicht gesendet: ${fehl.map(x => `${x.name} (${x.grund})`).join('; ')}` : ''}` });
    await lade();
  }
  async function kopieren() {
    try { await navigator.clipboard.writeText(f.abwesenheit_text); setMeldung({ ok: true, text: 'Text kopiert.' }); } catch { setMeldung({ ok: false, text: 'Kopieren hat nicht geklappt. Bitte den Text markieren und von Hand kopieren.' }); }
  }

  const gespeichert = d?.betriebsferien;
  const ungespeichert = !gespeichert || ['von', 'bis', 'wieder_ab', 'rundmail_betreff', 'rundmail_text', 'abwesenheit_text'].some(k => (gespeichert as unknown as Record<string, string>)[k] !== (f as Record<string, string>)[k]);
  return (
    <section className="bg-white rounded-xl border border-black/10 p-6 space-y-4" data-testid="betriebsferien">
      <div className="flex items-center gap-2"><CalendarOff className="h-5 w-5 text-[#e8590c]" /><h2 className="text-lg font-bold text-[#1d1d1f]">Betriebsferien</h2></div>
      <p className="text-sm text-[#6e6e73]">Rundmail an alle Kunden mit laufenden Aufträgen und Text für die automatische Antwort in Outlook.</p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label className="text-xs text-[#86868b]">Betrieb geschlossen ab<input type="date" value={f.von} onChange={e => setF({ ...f, von: e.target.value })} className={feld} data-testid="bf-von" /></label>
        <label className="text-xs text-[#86868b]">Betrieb geschlossen bis (einschließlich)<input type="date" value={f.bis} onChange={e => setF({ ...f, bis: e.target.value })} className={feld} data-testid="bf-bis" /></label>
        <label className="text-xs text-[#86868b]">Wieder erreichbar ab<input type="date" value={f.wieder_ab} onChange={e => setF({ ...f, wieder_ab: e.target.value })} className={feld} data-testid="bf-wieder" /></label>
      </div>
      <button onClick={vorschlag} disabled={laeuft || !f.von || !f.bis || !f.wieder_ab} className="inline-flex items-center gap-1.5 rounded-lg bg-black/5 hover:bg-black/10 px-3 py-2 text-sm font-medium disabled:opacity-50" data-testid="bf-vorschlag"><Sparkles className="h-4 w-4" /> Texte vorschlagen</button>

      <div className="space-y-3">
        <label className="block text-xs text-[#86868b]">Rundmail: Betreff<input value={f.rundmail_betreff} onChange={e => setF({ ...f, rundmail_betreff: e.target.value })} className={feld} data-testid="bf-betreff" /></label>
        <label className="block text-xs text-[#86868b]">Rundmail: Text<textarea rows={8} value={f.rundmail_text} onChange={e => setF({ ...f, rundmail_text: e.target.value })} className={feld} data-testid="bf-text" /></label>
        <label className="block text-xs text-[#86868b]">Text für die automatische Antwort in Outlook<textarea rows={6} value={f.abwesenheit_text} onChange={e => setF({ ...f, abwesenheit_text: e.target.value })} className={feld} data-testid="bf-abwesenheit" /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={speichern} disabled={laeuft} className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8590c] text-white px-4 py-2 text-sm font-medium disabled:opacity-50" data-testid="bf-speichern"><Save className="h-4 w-4" /> Speichern</button>
        <button onClick={kopieren} disabled={!f.abwesenheit_text.trim()} className="inline-flex items-center gap-1.5 rounded-lg bg-black/5 hover:bg-black/10 px-3 py-2 text-sm font-medium disabled:opacity-50"><Copy className="h-4 w-4" /> Outlook-Text kopieren</button>
      </div>
      <p className="text-xs text-[#86868b]">Outlook-Text einfügen: in Outlook die „Automatischen Antworten“ öffnen (je nach Version unter Datei oder in den Einstellungen), den Zeitraum der Betriebsferien einstellen und den kopierten Text einfügen. Die App antwortet nicht selbst auf eingehende Mails.</p>

      {d && (
        <div className="rounded-xl border border-black/10 p-4 space-y-2" data-testid="bf-empfaenger">
          <h3 className="font-semibold text-sm">Rundmail an Kunden mit laufenden Aufträgen</h3>
          <p className="text-sm">{d.empfaenger.length} Empfänger{d.ohneEmail.length ? `, ${d.ohneEmail.length} Kunden mit laufendem Auftrag ohne E-Mail-Adresse` : ''}. <button type="button" className="text-[#e8590c] hover:underline" onClick={() => setListe(!liste)}>{liste ? 'Liste ausblenden' : 'Liste anzeigen'}</button></p>
          {liste && (
            <ul className="text-xs text-[#424245] max-h-56 overflow-auto divide-y divide-black/5 rounded-lg border border-black/10">
              {d.empfaenger.map(e => <li key={e.kundeId} className="px-3 py-1.5">{e.name} · {e.email} <span className="text-[#86868b]">({e.auftraege} Auftrag{e.auftraege === 1 ? '' : 'e'})</span></li>)}
              {d.ohneEmail.map(n => <li key={n} className="px-3 py-1.5 text-red-600">{n} · keine E-Mail-Adresse hinterlegt</li>)}
            </ul>
          )}
          {gespeichert?.versendet_am && <p className="text-xs text-green-700">Schon gesendet am {new Date(gespeichert.versendet_am).toLocaleDateString('de-DE')} an {gespeichert.versendet_anzahl} Kunden.</p>}
          {!d.versandMoeglich && <p className="text-xs text-red-600">Es ist noch kein E-Mail-Versand eingerichtet.</p>}
          {ungespeichert && <p className="text-xs text-amber-700">Bitte zuerst speichern. Gesendet wird immer der gespeicherte Text.</p>}
          <button onClick={() => rundmail(!!gespeichert?.versendet_am)} disabled={laeuft || ungespeichert || !d.versandMoeglich || d.empfaenger.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#e8590c] text-white px-4 py-2 text-sm font-medium disabled:opacity-50" data-testid="bf-senden"><Send className="h-4 w-4" /> {gespeichert?.versendet_am ? 'Rundmail erneut senden' : `Rundmail an ${d.empfaenger.length} Kunden senden`}</button>
        </div>
      )}
      {meldung && <p className={`text-sm ${meldung.ok ? 'text-green-700' : 'text-red-600'}`} role="status" data-testid="bf-meldung">{meldung.text}</p>}
    </section>
  );
}
