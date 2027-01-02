'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fotoVerkleinern } from '@/components/RegieberichtBlock';
import { MAX_FOTOS } from '@/lib/regiebericht';
import { istFeiertag, type BundeslandCode } from '@/lib/feiertage';
import { fuegeBausteinEin } from '@/lib/textbausteine';
import { befehleFuer, merkeBefehl, istNetzFehler, NACHSENDEN_EREIGNIS } from '@/lib/offline/nachsenden';
import { WETTER, deDatum, fehlendeWerktage, kurztext, leer, normAnwesende, wochentag, type BautagebuchEintrag } from '@/lib/bautagebuch';

// ============================================================
// SCAFFOLD OS – Bautagebuch einer Baustelle (ein Eintrag je Tag)
// Oben das Wichtige (Datum, Wetter, Anwesende, Tätigkeiten), Seltenes unter „Weitere Angaben“.
// ============================================================

interface ListeEintrag { id: string; datum: string; wetter: string | null; temperatur: number | null; anwesende: string[]; taetigkeiten: string | null; foto_anzahl: number }
const eingabe = 'w-full px-2 py-1.5 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]';
const knopf = 'px-3 py-1.5 rounded-lg border border-black/15 bg-white text-xs text-[#1d1d1f] hover:bg-black/5 disabled:opacity-50';
const knopfHaupt = 'px-3 py-1.5 rounded-lg bg-[#e8590c] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50';
const heute = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

export default function BautagebuchBlock({ projectId }: { projectId: string }) {
  const [liste, setListe] = useState<ListeEintrag[]>([]);
  const [laedt, setLaedt] = useState(true);
  const [fehlt, setFehlt] = useState(false);
  const [loeschen, setLoeschen] = useState(false);
  const [ed, setEd] = useState<(BautagebuchEintrag & { temperaturText: string }) | null>(null);
  const [vorhanden, setVorhanden] = useState<string | null>(null); // id des gespeicherten Eintrags
  const [neuerName, setNeuerName] = useState('');
  const [meldung, setMeldung] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const wartendRef = useRef(0);
  const [mitFotos, setMitFotos] = useState(false);
  const [bausteine, setBausteine] = useState<{ id: string; titel: string; text: string }[]>([]);
  const [land, setLand] = useState<{ code: BundeslandCode; name: string; plz: string; quelle?: 'manuell' | 'plz' } | null>(null);

  const lade = useCallback(async () => {
    setLaedt(true);
    try {
      const j = await fetch(`/api/bautagebuch?project_id=${projectId}`, { cache: 'no-store' }).then((r) => r.json());
      if (!j.success) throw new Error(j.error || 'Das Bautagebuch konnte nicht geladen werden.');
      setListe(j.eintraege || []); setFehlt(!!j.tabelleFehlt); setLoeschen(!!j.darfLoeschen); setLand(j.bundesland ?? null);
    } catch (e) { setMeldung(e instanceof Error ? e.message : 'Das Bautagebuch konnte nicht geladen werden.'); } finally { setLaedt(false); }
  }, [projectId]);
  useEffect(() => { let a = true; fetch('/api/textbausteine?bereich=bautagebuch', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (a && j?.success) setBausteine(j.bausteine || []); }).catch(() => undefined); return () => { a = false; }; }, []);
  useEffect(() => { void lade(); }, [lade]);
  // Offline gemerkte Tage dieser Baustelle: Anzahl anzeigen und nach dem Nachsenden die Liste neu laden
  const [wartend, setWartend] = useState(0);
  useEffect(() => {
    const los = () => { const vorher = wartendRef.current; const n = befehleFuer('bautagebuch', projectId).length; wartendRef.current = n; setWartend(n); if (n < vorher) void lade(); };
    los(); window.addEventListener(NACHSENDEN_EREIGNIS, los);
    return () => window.removeEventListener(NACHSENDEN_EREIGNIS, los);
  }, [projectId, lade]);

  const bausteinWahl = (feld: 'taetigkeiten' | 'besonderheiten' | 'behinderungen') => bausteine.length === 0 || !ed ? null : (
    <select data-testid={`bautagebuch-baustein-${feld}`} className={`${eingabe} text-xs`} value="" onChange={(e) => { const b = bausteine.find((x) => x.id === e.target.value); if (b && ed) setEd({ ...ed, [feld]: fuegeBausteinEin(ed[feld], b.text) }); }} aria-label="Textbaustein einfügen">
      <option value="">Textbaustein einfügen …</option>
      {bausteine.map((b) => <option key={b.id} value={b.id}>{b.titel}</option>)}
    </select>
  );
  const luecken = useMemo(() => fehlendeWerktage(liste.map((e) => e.datum), heute(), (d) => istFeiertag(d, land?.code ?? null)).reverse(), [liste, land]);

  async function oeffne(datum: string) {
    setMeldung('');
    // Ein offline gemerkter Tag hat Vorrang: genau das wurde zuletzt auf diesem Gerät geschrieben
    const gemerkt = befehleFuer('bautagebuch', projectId).find((b) => (b.daten as { datum?: string })?.datum === datum);
    if (gemerkt) {
      const d = gemerkt.daten as Record<string, unknown>;
      const t = d.temperatur === null || d.temperatur === undefined ? '' : String(d.temperatur);
      setVorhanden(null);
      setEd({ ...leer(datum), wetter: (d.wetter as BautagebuchEintrag['wetter']) ?? null, temperatur: null, temperaturText: t, anwesende: Array.isArray(d.anwesende) ? (d.anwesende as string[]) : [], taetigkeiten: String(d.taetigkeiten ?? ''), besonderheiten: String(d.besonderheiten ?? ''), behinderungen: String(d.behinderungen ?? ''), fotos: Array.isArray(d.fotos) ? (d.fotos as string[]) : [] });
      setMeldung('Dieser Tag wartet noch auf das Senden (kein Netz beim Speichern).');
      return;
    }
    try {
      const j = await fetch(`/api/bautagebuch?project_id=${projectId}&datum=${datum}`, { cache: 'no-store' }).then((r) => r.json());
      if (!j.success) throw new Error(j.error || 'Der Eintrag konnte nicht geladen werden.');
      const e = j.eintrag;
      setVorhanden(e?.id ?? null);
      setEd(e
        ? { datum, wetter: e.wetter ?? null, temperatur: e.temperatur ?? null, temperaturText: e.temperatur === null || e.temperatur === undefined ? '' : String(e.temperatur).replace('.', ','), anwesende: e.anwesende || [], taetigkeiten: e.taetigkeiten || '', besonderheiten: e.besonderheiten || '', behinderungen: e.behinderungen || '', fotos: e.fotos || [] }
        : { ...leer(datum), temperaturText: '' });
    } catch (err) {
      // Kein Netz und keine gemerkte Kopie: nur ein NEUER Tag (steht nicht in der Liste) darf leer geöffnet werden – sonst würde ein vorhandener Eintrag überschrieben
      if (istNetzFehler(err) && !liste.some((e) => e.datum === datum)) { setVorhanden(null); setEd({ ...leer(datum), temperaturText: '' }); setMeldung('Kein Netz – du kannst den Tag trotzdem eintragen, er wird gesendet, sobald wieder Verbindung da ist.'); return; }
      setMeldung(istNetzFehler(err) ? 'Kein Netz – dieser Tag wurde noch nicht geladen und kann offline nicht geöffnet werden.' : err instanceof Error ? err.message : 'Der Eintrag konnte nicht geladen werden.');
    }
  }

  async function uebernehmeLetzte() {
    const letzter = liste.find((e) => e.datum < (ed?.datum || '9999') && e.anwesende.length);
    if (!letzter || !ed) { setMeldung('Es gibt noch keinen früheren Eintrag mit Anwesenden.'); return; }
    setEd({ ...ed, anwesende: normAnwesende([...ed.anwesende, ...letzter.anwesende]) });
    setMeldung('');
  }

  function nameDazu() {
    if (!ed) return;
    setEd({ ...ed, anwesende: normAnwesende([...ed.anwesende, ...neuerName.split(/[,;\n]/)]) });
    setNeuerName('');
  }

  async function speichern() {
    if (!ed) return;
    setLaeuft(true); setMeldung('');
    try {
      const anwesende = normAnwesende([...ed.anwesende, ...neuerName.split(/[,;\n]/)]);
      const nutzlast = { project_id: projectId, datum: ed.datum, wetter: ed.wetter, temperatur: ed.temperaturText, anwesende, taetigkeiten: ed.taetigkeiten, besonderheiten: ed.besonderheiten, behinderungen: ed.behinderungen, fotos: ed.fotos };
      let r: Response;
      try { r = await fetch('/api/bautagebuch', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nutzlast) }); }
      catch (netz) {
        if (!istNetzFehler(netz)) throw netz;
        if (!merkeBefehl('bautagebuch', projectId, nutzlast, `Bautagebuch ${deDatum(ed.datum)}`)) throw new Error('Kein Netz und kein Speicherplatz auf dem Gerät – nicht gemerkt. Bitte mit weniger Fotos oder mit Netz erneut speichern.');
        const tag = ed.datum;
        setEd(null); setVorhanden(null); setNeuerName('');
        setMeldung(`Kein Netz – der Eintrag vom ${deDatum(tag)} ist auf diesem Gerät gemerkt und wird gesendet, sobald wieder Verbindung da ist.`);
        return;
      }
      const j = await r.json();
      if (!j.success) throw new Error(j.error || 'Speichern nicht möglich.');
      setEd(null); setVorhanden(null); setNeuerName('');
      await lade();
      setMeldung(`Eintrag vom ${deDatum(ed.datum)} gespeichert.`);
    } catch (err) { setMeldung(err instanceof Error ? err.message : 'Speichern nicht möglich.'); } finally { setLaeuft(false); }
  }

  async function loescheEintrag() {
    if (!vorhanden || !ed) return;
    if (!window.confirm(`Eintrag vom ${deDatum(ed.datum)} wirklich löschen?`)) return;
    setLaeuft(true);
    try {
      const j = await fetch(`/api/bautagebuch?id=${vorhanden}`, { method: 'DELETE' }).then((r) => r.json());
      if (!j.success) throw new Error(j.error || 'Löschen nicht möglich.');
      setEd(null); setVorhanden(null); await lade(); setMeldung('Eintrag gelöscht.');
    } catch (err) { setMeldung(err instanceof Error ? err.message : 'Löschen nicht möglich.'); } finally { setLaeuft(false); }
  }

  async function fotosWaehlen(dateien: FileList | null) {
    if (!dateien || !ed) return;
    const neue: string[] = [];
    for (const f of Array.from(dateien)) {
      if (ed.fotos.length + neue.length >= MAX_FOTOS) { setMeldung(`Höchstens ${MAX_FOTOS} Fotos je Tag.`); break; }
      try { neue.push(await fotoVerkleinern(f)); } catch { setMeldung('Ein Foto konnte nicht verarbeitet werden.'); }
    }
    setEd((e) => (e ? { ...e, fotos: [...e.fotos, ...neue] } : e));
  }

  const pdfLink = `/api/bautagebuch/pdf?project_id=${projectId}${mitFotos ? '&fotos=1' : ''}`;

  return (
    <section className="bg-white border border-black/5 rounded-2xl p-4 space-y-3" data-testid="bautagebuch">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold text-[#1d1d1f] mr-auto">Bautagebuch</h2>
        <button data-testid="bautagebuch-neu" className={knopfHaupt} onClick={() => void oeffne(heute())}>Heute eintragen</button>
        <label className="text-xs text-[#424245] flex items-center gap-1">Anderer Tag
          <input data-testid="bautagebuch-anderer-tag" type="date" className="px-2 py-1 border border-black/10 rounded-lg text-xs bg-white" max={heute()} value="" onChange={(e) => e.target.value && void oeffne(e.target.value)} />
        </label>
        <a data-testid="bautagebuch-pdf" href={pdfLink} target="_blank" rel="noreferrer" className={knopf}>PDF</a>
        {wartend > 0 && <span data-testid="bautagebuch-wartend" className="text-xs text-[#b45309] basis-full">{wartend === 1 ? '1 Tag wartet' : `${wartend} Tage warten`} auf das Senden (kein Netz beim Speichern).</span>}
        <label className="text-xs text-[#424245] flex items-center gap-1"><input data-testid="bautagebuch-pdf-fotos" type="checkbox" checked={mitFotos} onChange={(e) => setMitFotos(e.target.checked)} /> mit Fotos (höchstens 25 Tage)</label>
      </div>
      {meldung && <p data-testid="bautagebuch-meldung" className="text-sm text-[#424245]">{meldung}</p>}
      {fehlt && <p className="text-sm bg-amber-50 text-amber-900 rounded-lg p-2" data-testid="bautagebuch-migration">Bitte einmal <code>supabase/phase-250-bautagebuch.sql</code> im SQL-Editor ausführen.</p>}

      {ed && (
        <div className="border border-[#e8590c]/40 rounded-xl p-3 space-y-3" data-testid="bautagebuch-editor">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <label className="text-xs">Datum
              <input data-testid="bautagebuch-datum" type="date" className={eingabe} value={ed.datum} max={heute()} disabled={!!vorhanden} onChange={(e) => e.target.value && void oeffne(e.target.value)} />
            </label>
            <label className="text-xs">Wetter
              <select data-testid="bautagebuch-wetter" className={eingabe} value={ed.wetter ?? ''} onChange={(e) => setEd({ ...ed, wetter: (e.target.value || null) as BautagebuchEintrag['wetter'] })}>
                <option value="">–</option>
                {WETTER.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </label>
            <label className="text-xs">Temperatur °C
              <input data-testid="bautagebuch-temperatur" inputMode="decimal" className={eingabe} value={ed.temperaturText} onChange={(e) => setEd({ ...ed, temperaturText: e.target.value })} placeholder="z. B. 7,5" />
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold mb-1">Anwesende ({ed.anwesende.length})</p>
            <div className="flex flex-wrap gap-1 mb-1">
              {ed.anwesende.map((n) => (
                <span key={n} className="inline-flex items-center gap-1 bg-black/5 rounded-full px-2 py-0.5 text-xs">{n}
                  <button aria-label={`${n} entfernen`} onClick={() => setEd({ ...ed, anwesende: ed.anwesende.filter((x) => x !== n) })}>✕</button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input data-testid="bautagebuch-anwesend-neu" className={eingabe} placeholder="Name eintragen (mehrere mit Komma)" value={neuerName} onChange={(e) => setNeuerName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); nameDazu(); } }} />
              <button data-testid="bautagebuch-anwesend-add" className={knopf} onClick={nameDazu}>Dazu</button>
              <button data-testid="bautagebuch-uebernehmen" className={knopf} onClick={() => void uebernehmeLetzte()}>Vom letzten Eintrag</button>
            </div>
          </div>

          <label className="text-xs block">Ausgeführte Arbeiten
            <textarea data-testid="bautagebuch-taetigkeiten" className={`${eingabe} min-h-[90px]`} maxLength={4000} value={ed.taetigkeiten} onChange={(e) => setEd({ ...ed, taetigkeiten: e.target.value })} placeholder="Was wurde heute gemacht?" />
          </label>
          {bausteinWahl('taetigkeiten')}

          <details data-testid="bautagebuch-weitere">
            <summary className="text-xs font-semibold cursor-pointer">Weitere Angaben (Besonderheiten, Behinderungen, Fotos)</summary>
            <div className="space-y-3 mt-2">
              <label className="text-xs block">Besonderheiten
                <textarea data-testid="bautagebuch-besonderheiten" className={`${eingabe} min-h-[60px]`} maxLength={4000} value={ed.besonderheiten} onChange={(e) => setEd({ ...ed, besonderheiten: e.target.value })} />
              </label>
              {bausteinWahl('besonderheiten')}
              <label className="text-xs block">Behinderungen / Unterbrechungen
                <textarea data-testid="bautagebuch-behinderungen" className={`${eingabe} min-h-[60px]`} maxLength={4000} value={ed.behinderungen} onChange={(e) => setEd({ ...ed, behinderungen: e.target.value })} />
              </label>
              {bausteinWahl('behinderungen')}
              <div>
                <p className="text-xs font-semibold mb-1">Fotos ({ed.fotos.length}/{MAX_FOTOS})</p>
                <div className="flex flex-wrap gap-2 mb-1">
                  {ed.fotos.map((f, i) => (
                    <span key={i} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={f} alt={`Foto ${i + 1}`} className="h-16 w-16 object-cover rounded-lg border border-black/10" />
                      <button aria-label="Foto entfernen" className="absolute -top-1 -right-1 bg-white border rounded-full w-5 h-5 text-xs" onClick={() => setEd({ ...ed, fotos: ed.fotos.filter((_, j) => j !== i) })}>✕</button>
                    </span>
                  ))}
                </div>
                <input data-testid="bautagebuch-fotos" type="file" accept="image/*" multiple capture="environment" className="text-xs" onChange={(e) => { void fotosWaehlen(e.target.files); e.target.value = ''; }} />
              </div>
            </div>
          </details>

          <div className="flex flex-wrap gap-2">
            <button data-testid="bautagebuch-speichern" className={knopfHaupt} disabled={laeuft} onClick={() => void speichern()}>{laeuft ? 'Speichert …' : 'Speichern'}</button>
            <button className={knopf} onClick={() => { setEd(null); setVorhanden(null); setNeuerName(''); setMeldung(''); }}>Abbrechen</button>
            {vorhanden && loeschen && <button data-testid="bautagebuch-loeschen" className={`${knopf} text-red-700 ml-auto`} disabled={laeuft} onClick={() => void loescheEintrag()}>Löschen</button>}
          </div>
        </div>
      )}

      {!laedt && liste.length > 0 && (
        <p className="text-xs text-[#86868b]" data-testid="bautagebuch-feiertage">
          {land ? `Feiertage für ${land.name} berücksichtigt (${land.quelle === 'manuell' ? 'im Firmenprofil eingestellt' : `nach PLZ ${land.plz} der Firmendaten`}).` : 'Bundesland nicht erkannt: es gelten nur die bundesweiten Feiertage. Die PLZ steht im Firmenprofil, die Erkennung braucht den Dienst „OpenStreetMap“.'}
        </p>
      )}

      {luecken.length > 0 && !ed && (
        <p className="text-xs bg-amber-50 text-amber-900 rounded-lg p-2" data-testid="bautagebuch-luecken">
          Es fehlen Einträge für {luecken.length} Werktag(e), zuletzt: {luecken.slice(0, 5).map((d) => (
            <button key={d} className="underline mx-1" onClick={() => void oeffne(d)}>{wochentag(d)} {deDatum(d).slice(0, 6)}</button>
          ))}
        </p>
      )}

      {laedt ? <p className="text-sm text-[#86868b]">Wird geladen …</p> : liste.length === 0 && !fehlt ? <p className="text-sm text-[#86868b]">Noch keine Einträge.</p> : (
        <ul className="divide-y divide-black/5" data-testid="bautagebuch-liste">
          {liste.map((e) => (
            <li key={e.id}>
              <button data-testid={`bautagebuch-zeile-${e.datum}`} className="w-full text-left py-2 hover:bg-black/[0.03] rounded-lg px-1" onClick={() => void oeffne(e.datum)}>
                <span className="text-sm font-semibold">{wochentag(e.datum)}, {deDatum(e.datum)}</span>
                <span className="text-xs text-[#424245]"> · {[e.wetter, e.temperatur !== null && e.temperatur !== undefined ? `${String(e.temperatur).replace('.', ',')} °C` : ''].filter(Boolean).join(' ') || 'kein Wetter'} · {e.anwesende.length} anwesend{e.foto_anzahl ? ` · ${e.foto_anzahl} Foto(s)` : ''}</span>
                {kurztext(e) && <span className="block text-xs text-[#86868b] truncate">{kurztext(e)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
