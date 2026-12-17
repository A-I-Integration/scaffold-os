'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Upload } from 'lucide-react';
import { ABLAGE_MAX_BYTE, endungVon, type Richtung } from '@/lib/mail-ablegen';
import OutlookMailsPanel from '@/components/OutlookMailsPanel';
import type { AuftragsKontext } from '@/lib/outlook-mails';

// ============================================================
// SCAFFOLD OS – Mail ablegen: eine außerhalb der App geschriebene oder empfangene Mail
// (z. B. Anfrage an einen Nachunternehmer aus Outlook) am Auftrag festhalten.
// Weg 1: Mail aus Outlook in das Feld ziehen (Datei .eml) – Betreff, Absender, Datum und Text werden gelesen.
// Weg 2: von Hand eintragen / Text einfügen.
// ============================================================

interface Nu { id: string; firma: string; email: string | null }
interface Verm { id: string; name: string; art: string; email: string | null; ansprechpartner: string | null }
const VERM_ART: Record<string, string> = { architekt: 'Architekt', behoerde: 'Behörde', planer: 'Planer', generalunternehmer: 'Generalunternehmer', sonstige: 'Sonstige' };

const dateiZuBase64 = (f: File) => new Promise<string>((ok, nein) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] || '');
  r.onerror = () => nein(new Error('Die Datei konnte nicht gelesen werden.'));
  r.readAsDataURL(f);
});

const lokalesDatumZeit = (iso: string | Date) => {
  const d = new Date(iso);
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};

export default function MailAblegenDialog({ projectId, customerId, kontext, onClose, onGespeichert }: {
  projectId: string; customerId?: string | null; kontext?: AuftragsKontext; onClose: () => void; onGespeichert: () => void;
}) {
  const [richtung, setRichtung] = useState<Richtung>('gesendet');
  const [gegenseite, setGegenseite] = useState('');
  const [adresse, setAdresse] = useState('');
  const [betreff, setBetreff] = useState('');
  const [text, setText] = useState('');
  const [datum, setDatum] = useState(lokalesDatumZeit(new Date()));
  const [datei, setDatei] = useState<File | null>(null);
  const [nus, setNus] = useState<Nu[]>([]);
  const [verm, setVerm] = useState<Verm[]>([]);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [liest, setLiest] = useState(false);
  const [speichert, setSpeichert] = useState(false);
  const [ueber, setUeber] = useState(false);
  const eingabe = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/nachunternehmer').then((r) => r.json()).then((j) => {
      if (j?.success) setNus((j.nachunternehmer || []).filter((n: any) => n.is_active !== false).map((n: any) => ({ id: n.id, firma: n.firma, email: n.email })));
    }).catch(() => undefined);
    fetch('/api/vermittler').then((r) => r.json()).then((j) => { if (j?.success) setVerm((j.vermittler || []).map((v: any) => ({ id: v.id, name: v.name, art: v.art, email: v.email, ansprechpartner: v.ansprechpartner }))); }).catch(() => undefined);
  }, []);

  async function dateiWaehlen(f: File | undefined | null) {
    if (!f) return;
    setMeldung(null);
    const endung = endungVon(f.name);
    if (!endung) { setMeldung({ ok: false, text: 'Dieser Dateityp ist nicht erlaubt (erlaubt: eml, msg, pdf, png, jpg, docx, xlsx, txt).' }); return; }
    if (f.size > ABLAGE_MAX_BYTE) { setMeldung({ ok: false, text: 'Die Datei ist zu groß (höchstens 10 MB).' }); return; }
    setDatei(f);
    if (endung !== 'eml') return;
    setLiest(true);
    try {
      const res = await fetch('/api/email-log/eml-lesen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ emlBase64: await dateiZuBase64(f) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) throw new Error(j.error || 'Die Mail konnte nicht gelesen werden.');
      if (j.betreff) setBetreff(j.betreff);
      if (j.datum) setDatum(lokalesDatumZeit(j.datum));
      if (j.text) setText(j.text);
      // Die Gegenseite ist bei „Gesendet“ der Empfänger, bei „Erhalten“ der Absender – wir raten über die eigene Richtung nicht, sondern bieten beides an
      const empfaenger = j.an?.[0];
      const absender = j.von;
      const gegen = richtung === 'gesendet' ? empfaenger : absender;
      if (gegen) { setAdresse(gegen.adresse || ''); if (!gegenseite) setGegenseite(gegen.name || ''); }
      setMeldung({ ok: true, text: `Mail gelesen${j.anhaenge?.length ? ` (${j.anhaenge.length} Anhang/Anhänge sind in der Datei enthalten)` : ''}. Bitte kurz prüfen, ob „Gesendet/Erhalten“ stimmt.` });
    } catch (e: any) {
      setMeldung({ ok: false, text: e?.message || 'Die Mail konnte nicht gelesen werden.' });
    } finally { setLiest(false); }
  }

  function gegenseiteWaehlen(wert: string) {
    const [art, id] = wert.split(':');
    if (art === 'nu') { const n = nus.find((x) => x.id === id); if (n) { setGegenseite(n.firma); if (n.email) setAdresse(n.email); } }
    if (art === 'v') { const v = verm.find((x) => x.id === id); if (v) { setGegenseite(v.name); if (v.email) setAdresse(v.email); } }
  }

  async function speichern() {
    setSpeichert(true); setMeldung(null);
    try {
      const res = await fetch('/api/email-log', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId, customer_id: customerId || null, richtung, gegenseite, adresse, betreff, text,
          datum: datum ? new Date(datum).toISOString() : null,
          dateiName: datei?.name, dateiBase64: datei ? await dateiZuBase64(datei) : undefined,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) throw new Error(j.error || 'Speichern fehlgeschlagen');
      onGespeichert(); onClose();
    } catch (e: any) {
      setMeldung({ ok: false, text: e?.message || 'Speichern fehlgeschlagen' });
    } finally { setSpeichert(false); }
  }

  const feld = 'w-full rounded-lg border border-black/10 px-3 py-2 text-sm';
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-3" onClick={(e) => e.stopPropagation()} data-testid="mail-ablegen">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#1d1d1f]">Mail ablegen</h3>
          <button onClick={onClose} aria-label="Schließen" className="p-1 rounded-lg hover:bg-black/5"><X className="h-4 w-4" /></button>
        </div>
        <p className="text-xs text-[#86868b]">Hält eine Mail fest, die du außerhalb der App geschrieben oder bekommen hast, zum Beispiel die Anfrage an einen Nachunternehmer. Sie steht dann bei diesem Auftrag im E-Mail-Verlauf.</p>

        {kontext && <OutlookMailsPanel projectId={projectId} customerId={customerId} kontext={kontext} onAbgelegt={onGespeichert} />}

        <div
          onDragOver={(e) => { e.preventDefault(); setUeber(true); }}
          onDragLeave={() => setUeber(false)}
          onDrop={(e) => { e.preventDefault(); setUeber(false); void dateiWaehlen(e.dataTransfer.files?.[0]); }}
          onClick={() => eingabe.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed px-3 py-4 text-center text-xs ${ueber ? 'border-[#e8590c] bg-orange-50' : 'border-black/15 bg-[#f5f5f7]'}`}
          data-testid="mail-ablegen-drop"
        >
          <Upload className="h-4 w-4 mx-auto mb-1 text-[#86868b]" />
          {liest ? 'Liest die Mail …' : datei ? <>Datei: <b>{datei.name}</b> – andere Datei? Hier klicken oder ziehen.</> : <>Mail aus Outlook hierher ziehen (Datei .eml) oder klicken, um eine Datei zu wählen. Auch PDF, Bild, Word oder Excel sind möglich.</>}
          <input ref={eingabe} type="file" className="hidden" accept=".eml,.msg,.pdf,.png,.jpg,.jpeg,.docx,.xlsx,.txt" onChange={(e) => void dateiWaehlen(e.target.files?.[0])} />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(['gesendet', 'erhalten'] as Richtung[]).map((r) => (
            <button key={r} type="button" onClick={() => setRichtung(r)} data-testid={`mail-richtung-${r}`}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold ${richtung === r ? 'border-[#e8590c] bg-orange-50 text-[#e8590c]' : 'border-black/10 text-[#424245]'}`}>
              {r === 'gesendet' ? '📤 Ich habe gesendet' : '📥 Ich habe erhalten'}
            </button>
          ))}
        </div>

        {(nus.length > 0 || verm.length > 0) && (
          <div>
            <label className="block text-xs text-[#86868b] mb-1">Gegenseite aus der Liste wählen (optional; einen Lieferanten bitte unten eintragen)</label>
            <select className={feld} defaultValue="" onChange={(e) => gegenseiteWaehlen(e.target.value)} data-testid="mail-nu">
              <option value="">– nicht gewählt –</option>
              {nus.length > 0 && <optgroup label="Nachunternehmer">{nus.map((n) => <option key={n.id} value={`nu:${n.id}`}>{n.firma}</option>)}</optgroup>}
              {verm.length > 0 && <optgroup label="Architekt, Behörde, Planer">{verm.map((v) => <option key={v.id} value={`v:${v.id}`}>{v.name} ({VERM_ART[v.art] || v.art})</option>)}</optgroup>}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs text-[#86868b] mb-1">Gegenseite (Name, z. B. Lieferant)</label>
            <input className={feld} value={gegenseite} onChange={(e) => setGegenseite(e.target.value)} data-testid="mail-gegenseite" />
          </div>
          <div>
            <label className="block text-xs text-[#86868b] mb-1">E-Mail-Adresse</label>
            <input className={feld} type="email" value={adresse} onChange={(e) => setAdresse(e.target.value)} data-testid="mail-adresse" />
          </div>
        </div>
        <div>
          <label className="block text-xs text-[#86868b] mb-1">Betreff</label>
          <input className={feld} value={betreff} onChange={(e) => setBetreff(e.target.value)} data-testid="mail-betreff" />
        </div>
        <div>
          <label className="block text-xs text-[#86868b] mb-1">Datum und Uhrzeit</label>
          <input className={feld} type="datetime-local" value={datum} onChange={(e) => setDatum(e.target.value)} />
        </div>
        <div>
          <label className="block text-xs text-[#86868b] mb-1">Text der Mail</label>
          <textarea className={`${feld} h-36`} value={text} onChange={(e) => setText(e.target.value)} data-testid="mail-text" />
        </div>

        {meldung && <p className={`text-xs ${meldung.ok ? 'text-emerald-600' : 'text-red-600'}`}>{meldung.text}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="rounded-lg border border-black/10 px-3 py-2 text-xs font-semibold">Abbrechen</button>
          <button onClick={speichern} disabled={speichert || liest} data-testid="mail-speichern" className="rounded-lg bg-[#e8590c] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">{speichert ? 'Speichert …' : 'Mail ablegen'}</button>
        </div>
      </div>
    </div>
  );
}
