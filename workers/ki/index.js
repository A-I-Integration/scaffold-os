// ============================================================
// SCAFFOLD OS – KI-Queue-Worker (Phase 65) — läuft auf Hetzner
//
// Polli alle Tenants (gleiches TENANTS-Format wie punktwolke),
// holt queued ki_jobs, verarbeitet sie SERIELL pro Instanz
// (1 Job nach dem anderen → kein Rate-Limit-Problem bei Mistral),
// schreibt Ergebnis oder Fehler zurück.
//
// Architektur-Entscheidung (CTO): SERIELL statt parallel.
// 15.000 Dateien = 15.000 Jobs in der Queue, der Worker ackert
// sie Schritt für Schritt ab. Lieber dauert ein Batch 2 Stunden,
// als dass wir bei Mistral 429er fahren und nichts fertig wird.
// Parallelität kommt später horizontal (2. Worker-Container).
//
// Phase 89: Jobtyp cad-import (IFC → glTF/Draco + Properties-JSON) in ifc-import.js, ifc-lesen.js, ifc-rahmen.js.
//
// Env (auf Hetzner, pro Container):
//   TENANTS=[{"name":"kunde1","supabaseUrl":"https://….supabase.co","serviceKey":"eyJ…"}]
//   KI_BASE_URL=https://api.mistral.ai/v1
//   KI_API_KEY=…
//   KI_MODEL=mistral-large-latest
//   POLL_INTERVAL_S=15
//   VISION_MODEL=mistral-medium-latest
//   Optional eigene Bild-Auswertung (Text und OCR bleiben bei KI_BASE_URL), z. B. Kimi von Moonshot (OpenAI-kompatibel):
//   VISION_BASE_URL=https://api.moonshot.ai/v1
//   VISION_API_KEY=…
//   VISION_MODEL=kimi-k3
//   ANTHROPIC_API_KEY=…   (nur nötig, wenn ein Modellname mit "claude-" eingestellt ist, z. B. claude-sonnet-5-5)
//   VISION_TEMPERATURE=-        („-“ lässt die Temperatur weg, falls das Modell nur den Standardwert erlaubt; leer = 0,2)
// ============================================================

// ─── Claude (Anthropic) als Bildmodell: Modellname "claude-…" → Messages-API (siehe lib/ki-claude.ts) ───
(function claudeShim() {
  const echtesFetch = globalThis.fetch;
  const teil = (t) => {
    if (typeof t === 'string') return { type: 'text', text: t };
    if (!t || typeof t !== 'object') return null;
    if (t.type === 'text' && typeof t.text === 'string') return { type: 'text', text: t.text };
    if (t.type === 'image_url' && t.image_url && typeof t.image_url.url === 'string') {
      const u = t.image_url.url;
      const d = u.match(/^data:([^;]+);base64,([\s\S]*)$/);
      return d ? { type: 'image', source: { type: 'base64', media_type: d[1], data: d[2] } } : { type: 'image', source: { type: 'url', url: u } };
    }
    return null;
  };
  globalThis.fetch = async function (url, init) {
    if (typeof url === 'string' && url.endsWith('/chat/completions') && init && typeof init.body === 'string') {
      let b = null;
      try { b = JSON.parse(init.body); } catch { b = null; }
      if (b && typeof b.model === 'string' && b.model.startsWith('claude-')) {
        const key = process.env.ANTHROPIC_API_KEY;
        if (!key) throw new Error('ANTHROPIC_API_KEY fehlt in ~/ki.env');
        const system = [];
        const messages = [];
        for (const m of Array.isArray(b.messages) ? b.messages : []) {
          if (!m) continue;
          if (m.role === 'system') { system.push(typeof m.content === 'string' ? m.content : ''); continue; }
          messages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: typeof m.content === 'string' ? m.content : (Array.isArray(m.content) ? m.content.map(teil).filter(Boolean) : '') });
        }
        const json = b.response_format && b.response_format.type === 'json_object';
        if (json) system.push('Antworte ausschließlich mit einem gültigen JSON-Objekt, ohne Text davor oder danach und ohne Markdown-Codeblock.');
        const body = { model: b.model, max_tokens: typeof b.max_tokens === 'number' ? b.max_tokens : 4096, messages };
        if (system.length) body.system = system.join('\n\n');
        const res = await echtesFetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify(body),
        });
        if (!res.ok) return res;
        const a = await res.json();
        let text = (Array.isArray(a.content) ? a.content : []).filter((t) => t && t.type === 'text' && typeof t.text === 'string').map((t) => t.text).join('');
        if (json) { const v = text.indexOf('{'); const e = text.lastIndexOf('}'); if (v >= 0 && e > v) text = text.slice(v, e + 1); }
        return new Response(JSON.stringify({
          model: a.model,
          choices: [{ index: 0, finish_reason: a.stop_reason === 'max_tokens' ? 'length' : 'stop', message: { role: 'assistant', content: text } }],
          usage: a.usage ? { prompt_tokens: a.usage.input_tokens, completion_tokens: a.usage.output_tokens } : undefined,
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
    }
    return echtesFetch(url, init);
  };
})();

// Phase 66b: Tenant-Format-Normalisierung. Der punktwolke-Worker nutzt
// url/key, dieser Worker supabaseUrl/serviceKey — wir akzeptieren BEIDE,
// damit dieselbe TENANTS-Env-Variable für alle Worker gilt.
const TENANTS = JSON.parse(process.env.TENANTS || '[]').map((t) => ({
  name: t.name,
  supabaseUrl: t.supabaseUrl || t.url,
  serviceKey: t.serviceKey || t.key,
}));
const KI_BASE_URL = process.env.KI_BASE_URL || 'https://api.mistral.ai/v1';
const KI_API_KEY = process.env.KI_API_KEY || '';
const KI_MODEL = process.env.KI_MODEL || 'mistral-large-latest';
const VISION_MODEL = process.env.VISION_MODEL || 'mistral-medium-latest';
const VISION_BASE_URL = process.env.VISION_BASE_URL || KI_BASE_URL;
const VISION_API_KEY = process.env.VISION_API_KEY || KI_API_KEY;
const VISION_EXTERN = VISION_BASE_URL !== KI_BASE_URL; // eigener Anbieter für Bilder: nur Base64-Bilder, keine Links
const VISION_TEMPERATURE = process.env.VISION_TEMPERATURE === '-' ? null : (process.env.VISION_TEMPERATURE ? parseFloat(process.env.VISION_TEMPERATURE) : 0.2);

// Text aus message.content: ein Text oder eine Liste von Teilen [{ type: 'text', text }] (siehe lib/ki-antwort.ts).
function kiText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((t) => (typeof t === 'string' ? t : (t && typeof t.text === 'string' ? t.text : ''))).join('');
  return '';
}

// Manche Anbieter (z. B. Moonshot/Kimi) nehmen Bilder nur als Base64, nicht als Link.
async function bildFuerVision(url) {
  if (!VISION_EXTERN || url.startsWith('data:')) return url;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Bild nicht ladbar (${r.status})`);
  const typ = (r.headers.get('content-type') || 'image/png').split(';')[0];
  return `data:${typ};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
}
const POLL_INTERVAL_S = parseInt(process.env.POLL_INTERVAL_S || '15', 10);
const OCR_MODEL = process.env.KI_OCR_MODEL || 'mistral-ocr-latest';

// ============================================================
// Phase 68-M: CAD-Analyse-Pipeline (Ports aus lib/grundriss-parsing.ts,
// identische Logik wie auf Vercel). Laeuft komplett im Worker:
// kein Tesseract in Serverless (war der 3-Minuten-Haenger), keine
// Vercel-Timeouts, Backoff 5/20/60 s bei 429.
// ============================================================
function parsePlanNumber(s) {
  const n = parseFloat(String(s).trim().replace(',', '.'));
  return isNaN(n) ? null : n;
}
function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function valueInText(v, text) {
  const candidates = new Set();
  candidates.add(v.toFixed(2).replace('.', ','));
  candidates.add(v.toFixed(1).replace('.', ','));
  candidates.add(String(v));
  for (const c of candidates) {
    if (new RegExp(`(?<![\\d.,])${escapeRegExp(c)}(?![\\d])`).test(text)) return true;
  }
  return false;
}
function deterministicFromText(text) {
  const found = {};
  const hm = text.match(/(?:haus(?:ma[ßs])?|aussenma[ßs]|außenma[ßs]|gebaeude(?:ma[ßs])?|gebäude(?:ma[ßs])?|grundriss)\s*:?\s*(\d{1,3}[.,]\d{1,2})\s*[mx×*]\s*(\d{1,3}[.,]\d{1,2})/i);
  if (hm) { found.laenge = parsePlanNumber(hm[1]); found.breite = parsePlanNumber(hm[2]); }
  const trauf = text.match(/traufh(?:[oö]|oe)he[^\d]{0,15}(\d{1,2}[.,]\d{1,2})/i);
  if (trauf) found.traufhoehe = parsePlanNumber(trauf[1]);
  const first = text.match(/firsth(?:[oö]|oe)he[^\d]{0,15}(\d{1,2}[.,]\d{1,2})/i);
  if (first && !found.hoehe) found.hoehe = parsePlanNumber(first[1]);
  // Nur wenn der Text genau EINE Dachform nennt. Pläne nennen oft mehrere
  // (Hauptdach, Garage, Vordach) - dann ist der Text nicht eindeutig und die
  // Zeichnung entscheidet.
  const dachWoerter = new Set((text.match(/\b(Satteldach|Flachdach|Pultdach|Walmdach|Mansarddach|Zeltdach)\b/gi) || []).map((w) => w.toLowerCase()));
  if (dachWoerter.size === 1) { const w = [...dachWoerter][0]; found.dachform = w[0].toUpperCase() + w.slice(1); }
  // Phase 78: Geschosszahl ('2 Geschosse', 'Geschosse: 3')
  const ges = text.match(/(\d{1,2})\s*geschoss/i) || text.match(/geschoss(?:e|zahl)?\s*:?\s*(\d{1,2})/i);
  if (ges) found.geschosse = parseInt(ges[1], 10);
  // Phase 68-I: GERÜSTPLAN-/FASSADENZEICHNUNGS-Muster
  const gl = text.match(/ger(?:ü|ue)st(?:l(?:ä|ae)nge|breite)[^\d]{0,15}(\d{1,3}[.,]\d{1,2})/i)
    || text.match(/(\d{1,3}[.,]\d{1,2})\s*m\s+gesamt/i);
  if (gl && !found.laenge) { const v = parsePlanNumber(gl[1]); if (v !== null && v >= 5) found.laenge = v; }
  const gho = text.match(/ger(?:ü|ue)sth(?:o|oe)he[^\d]{0,15}(\d{1,2}[.,]\d{1,2})/i)
    || text.match(/gesamth(?:o|oe)he[^\d]{0,15}(\d{1,2}[.,]\d{1,2})/i);
  if (gho && !found.hoehe) found.hoehe = parsePlanNumber(gho[1]);
  return found;
}
function pruefeUndFiltere(structured, ocrText) {
  const verworfen = [];
  const r = (k, v, min, max) => { if (v == null) return null; v = Number(v); if (!isNaN(v) && v >= min && v <= max) return v; verworfen.push(`${k}: ${v} m (unplausibel, erlaubt ${min}-${max} m)`); return null; };
  for (const k of ['laenge', 'breite', 'hoehe', 'hoehe_geschaetzt', 'traufhoehe']) {
    if (structured[k] != null) {
      const v = k === 'traufhoehe' ? r('Traufhöhe', structured[k], 2, 30) : r(k === 'hoehe_geschaetzt' ? 'Höhe (geschätzt)' : k, structured[k], 2, k === 'laenge' || k === 'breite' ? 80 : 40);
      if (v != null) {
        if (ocrText && !valueInText(v, ocrText) && !(structured.belege && structured.belege[k] && String(structured.belege[k]).trim().length > 3)) verworfen.push(`${k}: ${v} m (unbelegt)`);
        else if (!ocrText && structured.belege && structured.belege[k] && String(structured.belege[k]).trim().length > 3) structured[k] = v;
        else if (ocrText) structured[k] = v;
      } else structured[k] = null;
    }
  }
  const dach = structured.dachform;
  if (dach != null && !/^(Satteldach|Flachdach|Pultdach|Walmdach|Mansarddach|Zeltdach)$/.test(dach)) { verworfen.push(`Dachform: ${dach}`); structured.dachform = null; }
  if (structured.geschosse != null) {
    const g = Number(structured.geschosse);
    if (!isNaN(g) && g >= 1 && g <= 15) structured.geschosse = g; else { verworfen.push(`Geschosse: ${structured.geschosse}`); structured.geschosse = null; }
  }
  if (ocrText) { const det = deterministicFromText(ocrText); for (const k of ['laenge', 'breite', 'hoehe', 'traufhoehe']) if (det[k] != null) structured[k] = det[k]; }
  return verworfen;
}
// Phase 73: DXF-Text extrahieren. DXF ist reine Text-Datei; die
// Beschriftungen stehen in TEXT-/MTEXT-Entitaeten (Group-Codes 1/3).
// Kein CAD-Parser noetig - unsere deterministischen Muster brauchen
// nur die Beschriftungs-Strings ("Geruestlaenge: 25.00 m" etc.).
function extrahiereDxfText(raw) {
  const lines = raw.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const code = lines[i].trim();
    if (code === '1' || code === '3') {
      out.push(lines[i + 1]);
      i++;
    }
  }
  return out
    .join('\n')
    .replace(/\\P/g, '\n')              // MTEXT-Zeilenumbruch
    .replace(/\{(\\[^;]+;)?|\}/g, '')   // MTEXT-Format-Klammern
    .replace(/%%[dDcC]/g, '\u00b0')        // DXF-Sonderzeichen
    .replace(/\s+/g, ' ')
    .trim();
}

// Stufen-Erkennung: Hoehenprofil entlang der laengeren Horizontalachse.
// Je 0,5-m-Streifen wird die Oberkante bestimmt (robust: mindestens 2 Punkte, bei dichter
// Wolke 5, innerhalb von 0,3 m), benachbarte Streifen mit aehnlicher Hoehe (Toleranz
// 1,0 m) werden zu Abschnitten zusammengefasst. Liefert null, wenn keine
// eindeutige Stufung erkennbar ist (1 Abschnitt oder mehr als 6).
// ACHTUNG: Gerueste in der Wolke werden NICHT herausgefiltert - ihre
// Oberkante (Gelaender) kann die Hoehe um ca. 1 m erhoehen.
function erkenneStufen(px, py, pz, d) {
  const n = pz.length;
  if (n < 50) return null;
  const alongX = d.spanX >= d.spanY;
  const s = alongX ? px : py;
  const sMin = alongX ? d.minX : d.minY;
  const span = alongX ? d.spanX : d.spanY;
  const quer = alongX ? d.spanY : d.spanX;
  if (!(span >= 4)) return null;
  const bin = Math.max(0.5, span / 200);
  const nb = Math.max(1, Math.ceil(span / bin));
  const zs = Array.from({ length: nb }, () => []);
  for (let i = 0; i < n; i++) {
    const b = Math.min(nb - 1, Math.max(0, Math.floor((s[i] - sMin) / bin)));
    zs[b].push(pz[i]);
  }
  let top = zs.map((a) => {
    if (a.length < 2) return null;
    a.sort((u, v) => v - u);
    const K = a.length >= 200 ? 5 : 2; // dichte Wolke: mehr Punkte verlangen (Rauschen/Ausreisser)
    for (let k = 0; k + K - 1 < a.length; k++) if (a[k] - a[k + K - 1] <= 0.3) return a[k];
    return a[0];
  });
  if (top.every((t) => t == null)) return null;
  const first = top.find((t) => t != null);
  for (let i = 0; i < nb; i++) { if (top[i] == null) top[i] = i > 0 ? top[i - 1] : first; }
  const hts = top.map((t) => t - d.minZ);
  const median = (a) => { const b = [...a].sort((u, v) => u - v); return b[Math.floor(b.length / 2)]; };
  // Spitzen (Turmhelm, Zeltdach): ein Gipfel mit stetig steigender und wieder fallender Flanke
  // (je Streifen 0,3-2,0 m Hoehenunterschied, mind. 3 m Anstieg, mind. 2 Streifen je Flanke).
  // Die Flanken wuerden sonst als viele kleine Stufen erkannt. Der Gipfelbereich wird auf die
  // Spitzenhoehe gesetzt; Schaft- und Spitzenhoehe werden fuer den Abschnitt gemerkt.
  const spitzenInfo = new Array(nb).fill(null);
  const STEIL = (a, b) => { const dz = b - a; return dz >= 0.3 && dz <= 2.0; };
  for (let pk = 1; pk < nb - 1; pk++) {
    if (!(hts[pk] >= hts[pk - 1] && hts[pk] >= hts[pk + 1])) continue;
    // Flanke ablaufen; direkt an der Spitze sind bis zu 2 gleich hohe Streifen erlaubt
    let l = pk, nullen = 0;
    while (l > 0) {
      const dz = hts[l] - hts[l - 1];
      if (STEIL(hts[l - 1], hts[l])) l--;
      else if (Math.abs(dz) < 0.3 && nullen < 2) { nullen++; l--; }
      else break;
    }
    let r = pk; nullen = 0;
    while (r < nb - 1) {
      const dz = hts[r] - hts[r + 1];
      if (STEIL(hts[r + 1], hts[r])) r++;
      else if (Math.abs(dz) < 0.3 && nullen < 2) { nullen++; r++; }
      else break;
    }
    const anstieg = hts[pk] - Math.max(hts[l], hts[r]);
    if (pk - l >= 2 && r - pk >= 2 && anstieg >= 3 && !spitzenInfo[pk]) {
      const info = { schaft: Math.min(hts[l], hts[r]), spitze: hts[pk] };
      for (let i = l; i <= r; i++) { spitzenInfo[i] = info; hts[i] = info.spitze; }
      pk = r;
    }
  }
  const segmentiere = (TOL) => {
    let segs = [];
    for (let i = 0; i < nb; i++) {
      const cur = segs[segs.length - 1];
      if (cur && Math.abs(hts[i] - median(cur.h)) <= TOL) { cur.h.push(hts[i]); cur.b.push(i); }
      else segs.push({ h: [hts[i]], b: [i] });
    }
    const minBins = Math.max(2, Math.ceil(1.0 / bin));
    for (let guard = 0; guard < 500; guard++) {
      let changed = false;
      // zu kurze Abschnitte in den aehnlicheren Nachbarn einschmelzen (kuerzester zuerst)
      let idx = -1;
      segs.forEach((g, i) => { if (g.h.length < minBins && (idx < 0 || g.h.length < segs[idx].h.length)) idx = i; });
      if (idx >= 0 && segs.length > 1) {
        const m = median(segs[idx].h);
        const l = idx > 0 ? Math.abs(median(segs[idx - 1].h) - m) : Infinity;
        const r = idx < segs.length - 1 ? Math.abs(median(segs[idx + 1].h) - m) : Infinity;
        const t = l <= r ? idx - 1 : idx + 1;
        const [a, b] = t < idx ? [t, idx] : [idx, t];
        segs.splice(a, 2, { h: segs[a].h.concat(segs[b].h), b: segs[a].b.concat(segs[b].b) });
        changed = true;
      }
      // benachbarte Abschnitte mit gleicher Hoehe verschmelzen
      for (let i = 0; i + 1 < segs.length; i++) {
        if (Math.abs(median(segs[i].h) - median(segs[i + 1].h)) <= TOL) {
          segs.splice(i, 2, { h: segs[i].h.concat(segs[i + 1].h), b: segs[i].b.concat(segs[i + 1].b) });
          changed = true; break;
        }
      }
      if (!changed) break;
    }
    return segs;
  };
  // Erst mit der engen Toleranz (bisheriges Verhalten). Nur wenn dabei zu viele Abschnitte
  // entstehen (z. B. spitzer Turmhelm: die Hoehe steigt und faellt in vielen kleinen Stufen),
  // wird die Toleranz schrittweise groeber.
  let segs = segmentiere(1.0);
  for (const tol of [2.0, 3.5, 6.0]) { if (segs.length <= 6) break; segs = segmentiere(tol); }
  if (segs.length < 2 || segs.length > 6) return null;
  const r1 = (v) => Math.round(v * 10) / 10;
  let used = 0;
  const abschnitte = segs.map((g, i) => {
    const len = i === segs.length - 1 ? span - used : g.h.length * bin;
    used += g.h.length * bin;
    // Spitze (z. B. Turmhelm): mehr als die Haelfte der Streifen gehoert zu einem erkannten Gipfel
    const sp = g.b.map((bi) => spitzenInfo[bi]).filter(Boolean);
    if (sp.length > g.b.length / 2) {
      const schaft = Math.min(...sp.map((x) => x.schaft)), spitze = Math.max(...sp.map((x) => x.spitze));
      return { laengeM: r1(len), hoeheM: r1(spitze), schaftM: r1(schaft), spitzeM: r1(spitze) };
    }
    return { laengeM: r1(len), hoeheM: r1(median(g.h)) };
  });
  return { achse: alongX ? 'x' : 'y', abschnitte, laenge: span, tiefe: quer };
}

// Phase 90: Geruest-Seiten in der Punktwolke erkennen.
// Ein Geruest ist an einer Aussenseite eine Schicht mit Tiefe (Stiele, Belaege,
// Gelaender in mehreren Abstaenden), eine blanke Wand ist praktisch eine
// Ebene (wenige 10-cm-Scheiben). Je Seite werden die belegten 10-cm-Scheiben
// in den ersten 2,0 m ab dem aeussersten Punkt gezaehlt (Mittelbereich der
// Seite, Ecken ausgenommen). >= 8 belegte Scheiben (= mind. 0,8 m Tiefe)
// -> Geruest auf dieser Seite. Zuordnung (Annahme): y-min = vorne, y-max =
// hinten, x-min = links, x-max = rechts. Liefert null, wenn keine Seite
// eindeutig ist. ACHTUNG: nur an synthetischen Dateien geprueft.
function erkenneGeruestSeiten(px, py, d, pz) {
  const n = px.length;
  if (n < 500 || !(d.spanX > 3) || !(d.spanY > 3)) return null;
  const SCHEIBE = 0.1, TIEFE = 2.0, MIN_SCHEIBEN = 8;
  const minPunkte = Math.max(5, Math.round(n * 0.0002));
  const aussen = (alongX, fromMin) => {
    const a = alongX ? px : py;      // Koordinate entlang der Seite
    const b = alongX ? py : px;      // Koordinate senkrecht zur Seite
    const aMin = alongX ? d.minX : d.minY, aSpan = alongX ? d.spanX : d.spanY;
    const bMin = alongX ? d.minY : d.minX, bSpan = alongX ? d.spanY : d.spanX;
    const lo = aMin + aSpan * 0.25, hi = aMin + aSpan * 0.75;
    const bins = new Array(Math.ceil(TIEFE / SCHEIBE) + 1).fill(0);
    // Hoehenbereich je Scheibe: Gerueststiele laufen ueber viele Meter und stehen am Boden;
    // ein schraeges Dach belegt je Scheibe nur ein Hoehenband weit ueber dem Boden. Ohne
    // diese Pruefung gilt jede geneigte Dachflaeche faelschlich als Geruest.
    const zMn = new Array(bins.length).fill(Infinity), zMx = new Array(bins.length).fill(-Infinity);
    for (let i = 0; i < n; i++) {
      if (a[i] < lo || a[i] > hi) continue;
      const t = fromMin ? b[i] - bMin : bMin + bSpan - b[i];
      if (t < 0 || t > TIEFE) continue;
      const k = Math.floor(t / SCHEIBE);
      bins[k]++;
      if (pz) { if (pz[i] < zMn[k]) zMn[k] = pz[i]; if (pz[i] > zMx[k]) zMx[k] = pz[i]; }
    }
    const minHoehe = pz && d.spanZ > 0 ? Math.min(3, d.spanZ * 0.5) : 0;
    return bins.filter((c, k) => c >= minPunkte && (!pz || (zMx[k] - zMn[k] >= minHoehe && zMn[k] - d.minZ <= Math.max(1, d.spanZ * 0.15)))).length >= MIN_SCHEIBEN;
  };
  const seiten = [];
  if (aussen(true, true)) seiten.push('front');
  if (aussen(true, false)) seiten.push('back');
  if (aussen(false, true)) seiten.push('left');
  if (aussen(false, false)) seiten.push('right');
  return seiten.length ? seiten : null;
}

// Phase 91: Tiefe der Geruestschicht je erkannter Seite. Von der Aussenkante
// nach innen werden 5-cm-Scheiben (Mittelbereich der Seite) gezaehlt; die
// Schicht endet bei einer Luecke > 1,2 m (Staenderlinien liegen ca. 0,7-1,1 m auseinander). Ergebnis = Abstand Aussenkante ->
// Innenkante der zusammenhaengenden Schicht. Annahme: dort beginnt das
// Gebaeude. Zuordnung wie in erkenneGeruestSeiten. ACHTUNG: nur an
// synthetischen Dateien geprueft.
function geruestSchichtTiefen(px, py, d, seiten) {
  const n = px.length;
  const SCHEIBE = 0.05, LUECKE = 1.2, MAXT = 4.0;
  const minPunkte = Math.max(3, Math.round(n * 0.0001));
  const cfg = { front: [true, true], back: [true, false], left: [false, true], right: [false, false] };
  const out = {};
  for (const s of seiten) {
    const [alongX, fromMin] = cfg[s];
    const a = alongX ? px : py;
    const b = alongX ? py : px;
    const aMin = alongX ? d.minX : d.minY, aSpan = alongX ? d.spanX : d.spanY;
    const bMin = alongX ? d.minY : d.minX, bSpan = alongX ? d.spanY : d.spanX;
    const lo = aMin + aSpan * 0.25, hi = aMin + aSpan * 0.75;
    const bins = new Array(Math.ceil(MAXT / SCHEIBE) + 1).fill(0);
    for (let i = 0; i < n; i++) {
      if (a[i] < lo || a[i] > hi) continue;
      const t = fromMin ? b[i] - bMin : bMin + bSpan - b[i];
      if (t < 0 || t > MAXT) continue;
      bins[Math.floor(t / SCHEIBE)]++;
    }
    let last = -1, gap = 0;
    for (let i = 0; i < bins.length; i++) {
      if (bins[i] >= minPunkte) { last = i; gap = 0; }
      else if (++gap > LUECKE / SCHEIBE) break;
    }
    out[s] = last >= 0 ? (last + 1) * SCHEIBE : null;
  }
  return out;
}

// Phase 73: PLY-Punktwolke (z. B. aus dem LiDAR-Aufmass) einlesen und
// die Begrenzungsbox der Punkte als Laenge x Breite x Hoehe liefern.
// ASCII-PLY; Binary wird mit klarer Meldung abgelehnt.
function parsePly(buf) {
  const headerEnd = buf.indexOf('end_header');
  if (headerEnd < 0) throw new Error('PLY: ungueltiger Header (end_header fehlt)');
  const headerStr = buf.subarray(0, headerEnd).toString('latin1');
  // Phase 83: Veralteten ASCII-Guard entfernt. Der urspruengliche Check
  // warf fuer Binary-Dateien, BEVOR die Phase-76-Binary-Logik unten
  // greifen konnte -> Binary-PLY scheiterte trotz vorhandenem Support.
  // Die Format-Pruefung macht der Phase-76-Code selbst (isAscii/isBinLE/isBinBE).
  const vc = headerStr.match(/element\s+vertex\s+(\d+)/);
  if (!vc) throw new Error('PLY: kein element vertex im Header');
  const vertexCount = parseInt(vc[1], 10);
  // Phase 84: Properties NUR aus dem vertex-Element lesen (z. B. die
  // FACE-Liste 'property list uchar int vertex_indices' verzerrte vorher
  // die Struktur) und als {type, name}-Paare speichern. Vorher standen
  // in 'props' nur NAMEN -> p.type war undefined -> sizeOf fiel auf 4
  // Bytes zurueck -> stride 20 statt 14 -> Versatz pro Datensatz -> die
  // absurd grossen Werte (6.79e+38) im Formular.
  const props = [];
  let inVertex = false;
  for (const rawLine of headerStr.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^element\s/.test(line)) { inVertex = /^element\s+vertex\b/.test(line); continue; }
    if (!inVertex) continue;
    const pm = line.match(/^property\s+(\S+)\s+(\S+)$/);
    if (!pm) continue;
    if (pm[1] === 'list') continue; // Listen in Vertex-Daten: nicht unterstuetzt
    props.push({ type: pm[1], name: pm[2] });
  }
  const ix = props.findIndex(p => p.name === 'x');
  const iy = props.findIndex(p => p.name === 'y');
  const iz = props.findIndex(p => p.name === 'z');
  if (ix < 0 || iy < 0 || iz < 0) throw new Error('PLY: x/y/z-Properties fehlen');
  const dataStart = buf.indexOf('\n', headerEnd) + 1;
  const isAscii = /format\s+ascii\s+1\.0/.test(headerStr);
  const isBinLE = /format\s+binary_little_endian\s+1\.0/.test(headerStr);
  const isBinBE = /format\s+binary_big_endian\s+1\.0/.test(headerStr);
  if (!isAscii && !isBinLE && !isBinBE) throw new Error('PLY: Format nicht unterstuetzt (weder ASCII noch Binary 1.0).');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let gelesen = 0;
  // Stichprobe der Punkte (max. ca. 300000) fuer die Stufen-Erkennung.
  const probeSchritt = Math.max(1, Math.ceil(vertexCount / 300000));
  const px = [], py = [], pz = [];
  if (isAscii) {
    const lines = buf.subarray(dataStart).toString('latin1').split('\n');
    for (let i = 0; i < lines.length && gelesen < vertexCount; i++) {
      const parts = lines[i].trim().split(/\s+/);
      if (parts.length < props.length) continue;
      const x = parseFloat(parts[ix]), y = parseFloat(parts[iy]), z = parseFloat(parts[iz]);
      if (isNaN(x) || isNaN(y) || isNaN(z)) continue;
      gelesen++;
      if (gelesen % probeSchritt === 0) { px.push(x); py.push(y); pz.push(z); }
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  } else {
    // Phase 76: Binary-PLY (little/big endian). Datensatz-Typen und
    // Byte-Offsets aus dem Header bestimmen - funktioniert mit
    // zusaetzlichen Properties (intensity, classification u.a.).
    const SIZES = { int8: 1, uint8: 1, char: 1, uchar: 1, int16: 2, uint16: 2, short: 2, ushort: 2, int32: 4, uint32: 4, int: 4, uint: 4, float32: 4, float: 4, float64: 8, double: 8 };
    const sizeOf = (t) => SIZES[t] || 4;
    const stride = props.reduce((s, p) => s + sizeOf(p.type), 0);
    const off = (idx) => props.slice(0, idx).reduce((s, p) => s + sizeOf(p.type), 0);
    const ox = off(ix), oy = off(iy), oz = off(iz);
    const read = isBinLE
      ? { f: (o) => buf.readFloatLE(o) }
      : { f: (o) => buf.readFloatBE(o) };
    for (let i = 0; i < vertexCount; i++) {
      const o = dataStart + i * stride;
      if (o + stride > buf.length) break;
      const x = read.f(o + ox), y = read.f(o + oy), z = read.f(o + oz);
      if (isNaN(x) || isNaN(y) || isNaN(z)) continue;
      gelesen++;
      if (gelesen % probeSchritt === 0) { px.push(x); py.push(y); pz.push(z); }
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  if (gelesen < Math.min(vertexCount, 10)) throw new Error('PLY: zu wenig Punkte lesbar');
  const r2 = (v) => Math.round(v * 100) / 100;
  // Phase 84: Plausibilitaets-Check. Versatz-Fehler erzeugen BBoxen im
  // e+38-Bereich - die duerfen nie das Formular erreichen.
  const spanX = maxX - minX, spanY = maxY - minY, spanZ = maxZ - minZ;
  if (!isFinite(spanX) || !isFinite(spanY) || !isFinite(spanZ) ||
      spanX > 10000 || spanY > 10000 || spanZ > 10000) {
    throw new Error(`PLY: unplausible Ausdehnung (${r2(spanX)} x ${r2(spanY)} x ${r2(spanZ)} m) - Datei-Struktur passt nicht zum Header.`);
  }
  let stufen = null;
  try { stufen = erkenneStufen(px, py, pz, { minX, minY, minZ, spanX, spanY }); } catch (e) { stufen = null; }
  let geruestSeiten = null;
  try { geruestSeiten = erkenneGeruestSeiten(px, py, { minX, minY, minZ, spanX, spanY, spanZ }, pz); } catch (e) { geruestSeiten = null; }
  // Phase 91: Masse um die Geruestschicht bereinigen - nur wenn jede erkannte
  // Seite eine plausible Schichttiefe (0,8-3,5 m) hat; sonst bleibt es bei
  // der Begrenzungsbox.
  let ohneGeruest = null;
  try {
    if (geruestSeiten) {
      const t = geruestSchichtTiefen(px, py, { minX, minY, spanX, spanY }, geruestSeiten);
      const ok = geruestSeiten.every((x) => t[x] != null && t[x] >= 0.8 && t[x] <= 3.5);
      if (ok) {
        const lx = spanX - (t.left || 0) - (t.right || 0);
        const ly = spanY - (t.front || 0) - (t.back || 0);
        if (lx >= 3 && ly >= 3) ohneGeruest = { laenge: r2(lx), breite: r2(ly), tiefen: t };
      }
    }
  } catch (e) { ohneGeruest = null; }
  // Gebaeudeteile (Schiff, Turm, Anbauten) mit Hoehe, Tiefe, Versatz - dieselbe Erkennung wie im Browser (teile.js,
  // gebuendelt aus lib/cad). Nur wenn kein Geruest erkannt wurde (sonst entstehen "Teile" aus Geruestschichten).
  let teile = null;
  try {
    if (!geruestSeiten) {
      const t = require('./teile.js').teileAusPunkten(px, py, pz);
      if (t && t.mehrteilig && t.teile.length >= 2) teile = t;
    }
  } catch (e) { teile = null; }
  return { laenge: r2(spanX), breite: r2(spanY), hoehe: r2(spanZ), punkte: gelesen, stufen, geruestSeiten, ohneGeruest, teile };
}

const CAD_PROMPT = (ocrText) => `Du bist ein erfahrener Gerüstbau-Planer. Analysiere diese Grundrisse/Baupläne${ocrText ? ' (Bilder und/oder per OCR extrahierter Plan-Text, siehe unten)' : ''}.

Antworte AUSSCHLIESSLICH als JSON-Objekt mit genau diesen Feldern:
{
  "laenge": <Außenmaß Gebäudelänge in Metern als Zahl – NUR das Gesamt-Außenmaß, sonst null>,
  "breite": <Außenmaß Gebäudebreite in Metern als Zahl – gleiche Regel wie laenge>,
  "hoehe": <Gebäudehöhe in Metern als Zahl – wenn vermaßt oder aus Achsen/Z-Werten direkt ablesbar, sonst null>,
  "hoehe_geschaetzt": <Gebäudehöhe in Metern – wenn NICHT vermaßt, aber aus Achsen, Z-Werten oder Ebenen-Beschriftungen eindeutig ableitbar, sonst null>,
  "first_neubau": <First-/Höchstpunkt-Kote des NEUBAUS in Metern (nur Neubau, niemals Abbruch/Bestand), sonst null>,
  "ignorierte_werte": [<alle Höhen-/Maßzahlen in Metern, die du als Abbruch, Bestand, Garage oder Vordach bewusst NICHT verwendest – oder leeres Array>],
  "traufhoehe": <Traufhöhe in Metern als Zahl – NUR wenn vermaßt, sonst null>,
  "geschosse": <Anzahl Geschosse als Zahl, wenn erkennbar, sonst null>,
  "dachform": "<Satteldach, Flachdach, Pultdach, Walmdach, Mansarddach, Zeltdach — oder null>",
  "belege": { "laenge": "<wörtliches Zitat aus dem Plan oder null>", "breite": "<...>", "hoehe": "<...>", "hoehe_geschaetzt": "<...>", "traufhoehe": "<...>", "dachform": "<...>" },
  "hinweise": ["<kurze Hinweise: was unklar ist, Abbruch/Bestand ignoriert, Hanglage – oder leeres Array>"],
  "zusammenfassung": "<2-3 Sätze: Gebäudeform, Maße, Besonderheiten>"
}

STRENGE REGELN:
1. JEDER Zahlenwert braucht einen Eintrag in "belege" (wörtliches Zitat), sonst null.
2. NIEMALS RECHNEN: keine Addition von Bemaßungsketten, keine Schätzung.
3. laenge/breite = Gesamt-Außenmaß, niemals Innenraum-Maße.
4. Kein Text außerhalb des JSON.
5. Wenn ein Wert im Plan NICHT steht: immer null liefern – niemals 0.
6. Achsenbeschriftungen, Z-Werte und Ebenen-Hinweise (z. B. "Dach (Z=9,0m)", "OG1 (Z=3,0m)") gelten ALS vermaßt – daraus darf "hoehe" direkt gelesen werden.
7. Der ENDWERT der Höhenachse (Z) ist die Gebäudehöhe – z. B. zeigt die Skala 0-12 eine Höhe von 12 m an. Ebenso: Der höchste beschriftete Z-Wert gilt als "hoehe".

8. NEUBAU, BESTAND, ABBRUCH: Gerüstet wird der NEUE Baukörper. Alles, was als
   "Abbruch", "Bestand", "bestehend" oder "abzubrechen" gekennzeichnet ist (auch
   Höhenkoten wie "+8,44 First Abbruch"), gehört NICHT zu den Maßen. Beziehe dich
   auf den Neubau.
9. DACH: Gib die Dachform des HAUPTBAUKÖRPERS an. Garage, Vordach, Anbau und
   Gaube zählen nicht (z. B. "extensiv begrüntes Flachdach" der Garage ist NICHT
   die Dachform des Hauses). Bei Pult-, Sattel- und Walmdach ist "hoehe" die
   First-Kote des Neubaus und "traufhoehe" die Trauf-Kote – wörtlich aus den
   Ansichten/Schnitten, auch wenn sie auf ±0,00 (Erdgeschoss-Fußboden) bezogen
   ist. Weise im Feld "hinweise" darauf hin, wenn das Gelände abfällt und die
   Gerüsthöhe dadurch größer ist als die Kote.
   Gelb umrandete oder gestrichelte Linien in Ansichten und Schnitten sind
   meist der ABBRUCH bzw. Bestand. Trage jede Zahl, die du deshalb weglässt, in
   "ignorierte_werte" ein. Prüfe vor der Antwort: Kommt dein Wert für "hoehe"
   oder "first_neubau" in "ignorierte_werte" vor, ist er falsch – dann nimm den
   Wert des Neubaus. Ein Dach mit EINER geneigten Fläche ist ein Pultdach, ein
   Dach mit zwei geneigten Flächen und mittigem First ein Satteldach.
10. Bei mehreren Bildern/Kacheln: sie zeigen verschiedene Plan-Ausschnitte.
    Lies Grundrisse (Länge/Breite), Ansichten und Schnitte (Höhen).
11. Maße, die du nicht eindeutig dem Neubau zuordnen kannst: null und im Feld
    "hinweise" begründen, statt zu raten.

SPEZIALFALL GERÜSTPLAN / FASSADENZEICHNUNG (Seitenansicht statt Grundriss):
- Horizontale Ausdehnung: "Gerüstlänge", "Gerüstbreite: X m", "X,XX m gesamt"
  -> laenge. Feldweite und Feldanzahl sind NUR Detailmaße – sie NICHT
  als laenge verwenden, außer der Gesamtwert ist vermaßt.
- Vertikale Ausdehnung: "Gerüsthöhe", "X,XX m Gesamthöhe" -> hoehe.
- Gebäudebreite/Tiefe ist in einer Fassadenansicht meist NICHT erkennbar:
  dann breite: null liefern (korrekt – nicht 0, nicht raten).${ocrText ? `\n\nEXTRAHIERTER PLAN-TEXT (OCR):${ocrText}` : ''}`;

// Plan-PDF als Bilder rendern (poppler im Container). Uebersicht je Seite (max. 4)
// plus Kacheln der groessten Seite, damit Zahlen auf A0-Plaenen lesbar bleiben.
// Faellt still auf [] zurueck, wenn poppler fehlt - dann bleibt es beim Text.
function seitenWahl(gesamt) {
  if (gesamt <= 8) return Array.from({ length: gesamt }, (_, i) => i + 1);
  return [1, 2, 3, 4, gesamt - 3, gesamt - 2, gesamt - 1, gesamt];
}

async function rendereAlsBilder(buffer) {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { execFile } = require('child_process');
  const run = (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args, { maxBuffer: 20 * 1024 * 1024, timeout: 60000 }, (e, out) => (e ? reject(e) : resolve(out))));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-'));
  const bilder = [];
  try {
    const pdf = path.join(dir, 'plan.pdf');
    fs.writeFileSync(pdf, buffer);
    // Bis 8 Seiten (das Bildlimit der KI): alle – Schnitte mit Koten und Maßketten stehen oft mitten im Satz (bei einem Musterplan-Satz
    // mit 8 Seiten lagen die Schnitte auf Seite 5 und 6 und wären mit "erste 4 + letzte 2" nie angesehen worden). Bei mehr Seiten die
    // ersten 4 und die letzten 4.
    const info0 = await run('pdfinfo', [pdf]);
    const gesamt = Number((info0.match(/Pages:\s+(\d+)/) || [])[1]) || 1;
    const gewaehlt = seitenWahl(gesamt);
    const info = await run('pdfinfo', ['-f', '1', '-l', String(Math.min(gesamt, 200)), '-box', pdf]);
    const alleSeiten = [...info.matchAll(/Page\s+(\d+)\s+size:\s+([\d.]+)\s+x\s+([\d.]+)\s+pts/g)].map((m) => ({ nr: Number(m[1]), w: Number(m[2]), h: Number(m[3]) }));
    const seiten = alleSeiten.filter((x) => gewaehlt.includes(x.nr));
    if (!seiten.length) { const m = info.match(/Page size:\s+([\d.]+)\s+x\s+([\d.]+)/); if (m) seiten.push({ nr: 1, w: Number(m[1]), h: Number(m[2]) }); }
    const lesen = (datei) => 'data:image/jpeg;base64,' + fs.readFileSync(datei).toString('base64');
    for (const sx of seiten) {
      const out = path.join(dir, `u${sx.nr}`);
      await run('pdftoppm', ['-jpeg', '-jpegopt', 'quality=80', '-scale-to', '1800', '-f', String(sx.nr), '-l', String(sx.nr), '-singlefile', pdf, out]);
      bilder.push(lesen(out + '.jpg'));
    }
    const gross = [...seiten].sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (gross) {
      const dpi = 100;
      const pxW = Math.round(gross.w * dpi / 72);
      const pxH = Math.round(gross.h * dpi / 72);
      if (pxW > 2400 || pxH > 2400) {
        const kachel = 1800;
        const cols = Math.min(2, Math.ceil(pxW / kachel));
        const rows = Math.min(2, Math.ceil(pxH / kachel));
        const kw = Math.ceil(pxW / cols);
        const kh = Math.ceil(pxH / rows);
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const out = path.join(dir, `k${gross.nr}_${r}_${c}`);
          await run('pdftoppm', ['-jpeg', '-jpegopt', 'quality=80', '-r', String(dpi), '-x', String(c * kw), '-y', String(r * kh), '-W', String(kw), '-H', String(kh), '-f', String(gross.nr), '-l', String(gross.nr), '-singlefile', pdf, out]);
          bilder.push(lesen(out + '.jpg'));
        }
      }
    }
  } catch (e) {
    console.warn('[ki-worker] PDF-Rendern nicht moeglich:', e.message);
    return [];
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  return bilder.slice(0, 8);
}

async function extrahierePdfText(buffer) {
  try {
    const pdfParse = require('pdf-parse');
    const data = await pdfParse(buffer);
    const text = (data.text || '').trim();
    return text.length >= 30 ? text : '';
  } catch { return ''; }
}

async function verarbeiteCadAnalyseJob(tenant, job) {
  const files = job.payload?.input?.files || [];
  let ocrText = '';
  const imageUrls = [];
  for (const f of files) {
    const url = `${tenant.supabaseUrl}/storage/v1/object/public/project-media/${f.storage_path}`;
    if ((f.file_type || '').includes('pdf')) {
      const dl = await fetch(url);
      if (dl.ok) {
        const buf = Buffer.from(await dl.arrayBuffer());
        let text = await extrahierePdfText(buf);
        if (!text) {
          // Gescannter PDF -> KI-OCR (Worker hat Zeit + Backoff)
          const ocrRes = await kiFetch(`${KI_BASE_URL}/ocr`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KI_API_KEY}` },
            body: JSON.stringify({ model: OCR_MODEL, document: { type: 'document_url', document_url: url } }),
          });
          const ocrJson = await ocrRes.json();
          text = (ocrJson.pages || []).map((p) => p.markdown || p.text || '').join('\n').trim();
        }
        if (text) ocrText += (ocrText ? '\n' : '') + text;
        for (const b of await rendereAlsBilder(buf)) imageUrls.push(b);
      }
    } else if (f.storage_path.toLowerCase().endsWith('.dxf')) {
      // Phase 73: DXF -> Beschriftungen extrahieren, dann derselbe Weg
      // wie OCR-Text (deterministisch + Prompt mit Fundament).
      const dl = await fetch(url);
      if (dl.ok) {
        const text = extrahiereDxfText(Buffer.from(await dl.arrayBuffer()).toString('latin1'));
        if (text) ocrText += (ocrText ? '\\n' : '') + text;
      }
    } else if (f.storage_path.toLowerCase().endsWith('.ply')) {
      // Phase 73: PLY-Punktwolke -> Begrenzungsbox = Masse. Direkte
      // Antwort, keine KI noetig.
      const dl = await fetch(url);
      if (dl.ok) {
        const dims = parsePly(Buffer.from(await dl.arrayBuffer()));
        // Phase 85: Geschoss-Fallback fehlte im PLY-Pfad (war nur in
        // DXF/Vision). Ohne Geschosse baut das CAD kein Modell -> kein
        // Bild, keine Stueckliste, keine Kunden-Anbindung. Mit bekannter
        // Hoehe ist 1 Geschoss die sichere Annahme.
        // Geschosse: aus der gemessenen Hoehe geschaetzt (Annahme 3,0 m je
        // Geschoss), mindestens 1. Nur ein Vorschlag - im Formular pruefen.
        // Phase 91: Bei erkanntem Geruest (plausible Schichttiefe) werden die
        // Hoehenstufen NICHT ausgewertet - sie entstehen sonst aus Geruest-Teilen
        // (Treppenturm, Gelaender) statt aus dem Gebaeude.
        const st = dims.ohneGeruest ? null : dims.stufen;
        const hoeheMax = st ? Math.max(...st.abschnitte.map((a) => a.hoeheM)) : dims.hoehe;
        const hinweise = ['Geschosszahl aus der Hoehe geschaetzt (3,0 m je Geschoss).',
          'Ein vorhandenes Geruest in der Punktwolke wird nicht herausgerechnet - Hoehen koennen dadurch ca. 1 m zu hoch sein.'];
        const gs = dims.geruestSeiten;
        if (gs) hinweise.unshift(`Geruest in der Punktwolke erkannt auf: ${gs.map((x) => ({ front: 'Vorne', back: 'Hinten', left: 'Links', right: 'Rechts' }[x])).join(', ')} (Zuordnung vorne/hinten/links/rechts ist eine Annahme - bitte pruefen). ${dims.ohneGeruest && !st ? 'Die Masse wurden um die erkannte Geruestschicht verringert (Annahme: das Gebaeude beginnt an der Innenkante der Geruestschicht) - bitte pruefen.' : 'Die Masse enthalten das Geruest und sind deshalb zu gross.'}`);
        if (dims.ohneGeruest && dims.stufen) hinweise.unshift('Hoehenstufen wurden bei erkanntem Geruest nicht ausgewertet (sie wuerden aus Geruestteilen entstehen) - Gebaeude als einheitlich hoch angenommen.');
        if (dims.teile) hinweise.unshift(`Gebaeudeteile erkannt: ${dims.teile.teile.length} Teile (Hoehe, Tiefe, Versatz je Teil) - bitte pruefen.`);
        if (st) hinweise.unshift(`Gestuftes Gebaeude erkannt: ${st.abschnitte.length} Abschnitte entlang einer Achse.`);
        const antwort = {
          laenge: st ? Math.round(st.laenge * 100) / 100 : (dims.ohneGeruest ? dims.ohneGeruest.laenge : dims.laenge),
          breite: st ? Math.round(st.tiefe * 100) / 100 : (dims.ohneGeruest ? dims.ohneGeruest.breite : dims.breite),
          hoehe: hoeheMax,
          hoeheGeschaetzt: false, traufhoehe: null, dachform: null,
          geschosse: hoeheMax > 0 ? Math.max(1, Math.round(hoeheMax / 3)) : null,
          geschosseGeschaetzt: hoeheMax > 0,
          abschnitte: st ? st.abschnitte : null,
          // additiv: Gebaeudeteile mit Tiefe/Versatz/Dach (null = nicht erkannt); aeltere Clients ignorieren das Feld
          teile: dims.teile ? dims.teile.teile : null,
          geruestSeiten: gs || null,
          hinweise,
          zusammenfassung: `Aus Punktwolke (PLY) berechnet: ${dims.laenge} x ${dims.breite} x ${dims.hoehe} m (Begrenzungsbox ueber ${dims.punkte} Punkten)${st ? `; ${st.abschnitte.length} Hoehenstufen erkannt` : ''}.`,
          verworfen: [], ohneKi: true,
        };
        await fetch(`${tenant.supabaseUrl}/rest/v1/ki_jobs?id=eq.${job.id}`, {
          method: 'PATCH', headers: { ...restHeaders(tenant.serviceKey), Prefer: 'return=minimal' },
          body: JSON.stringify({ status: 'done', result: { antwort }, versuche: job.versuche + 1, fertig_am: new Date().toISOString() }),
        });
        console.log(`[ki-worker] ${tenant.name}: Job ${job.id} (cad-analyse) fertig (PLY)`);
        return;
      }
    } else if ((f.file_type || '').startsWith('image/')) {
      // KEINE Tesseract-OCR mehr (war der 3-Minuten-Haenger): Die
      // Vision-KI liest das Bild direkt, Validierung laeuft ueber belege.
      imageUrls.push(url);
    }
  }

  // Deterministischer Schnellpfad (nur bei OCR-Text moeglich)
  if (ocrText) {
    const det = deterministicFromText(ocrText);
    if (det.laenge && det.breite) {
      const antwort = {
        laenge: det.laenge, breite: det.breite, hoehe: det.hoehe ?? null,
        hoeheGeschaetzt: false, traufhoehe: det.traufhoehe ?? null,
        dachform: det.dachform ?? null, geschosse: det.geschosse ?? (det.hoehe ? 1 : null), // Phase 78: mit Höhe mindestens 1 Geschoss, sonst baut das Modell nicht
        zusammenfassung: 'Direkt aus dem Plan-Text erkannt (ohne KI).',
        verworfen: [], ohneKi: true,
      };
      await fetch(`${tenant.supabaseUrl}/rest/v1/ki_jobs?id=eq.${job.id}`, {
        method: 'PATCH', headers: { ...restHeaders(tenant.serviceKey), Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'done', result: { antwort }, fertig_am: new Date().toISOString() }),
      });
      console.log(`[ki-worker] ${tenant.name}: Job ${job.id} (cad-analyse) fertig (deterministisch)`);
      return;
    }
  }

  // Vision-KI-Pfad
  const prompt = CAD_PROMPT(ocrText);
  const content = [{ type: 'text', text: prompt }];
  for (const url of imageUrls) content.push({ type: 'image_url', image_url: { url: await bildFuerVision(url) } });

  const res = await kiFetch(`${VISION_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${VISION_API_KEY}` },
    body: JSON.stringify({ model: VISION_MODEL, messages: [{ role: 'user', content }], ...(VISION_TEMPERATURE != null ? { temperature: VISION_TEMPERATURE } : {}), max_tokens: 6000, response_format: { type: 'json_object' } }),
  });
  const data = await res.json();
  const raw = kiText(data.choices?.[0]?.message?.content).trim();
  if (!raw) throw new Error('Vision-KI lieferte keine Antwort');
  let structured;
  try { structured = JSON.parse(raw); } catch { structured = { zusammenfassung: raw }; }
  if (structured.geschosse == null && (structured.hoehe != null || structured.hoehe_geschaetzt != null)) structured.geschosse = 1; // Phase 78
  const verworfen = pruefeUndFiltere(structured, ocrText);
  // Harte Pruefung: ein Wert, den die KI selbst als Abbruch/Bestand/Garage
  // benennt, darf nicht als Mass des Neubaus gelten. Stattdessen gilt die
  // First-Kote des Neubaus, falls geliefert und plausibel.
  const ignoriert = new Set((Array.isArray(structured.ignorierte_werte) ? structured.ignorierte_werte : []).map((x) => Number(String(x).replace(',', '.'))).filter((x) => !isNaN(x)));
  const wertHinweise = [];
  for (const k of ['hoehe', 'hoehe_geschaetzt', 'traufhoehe', 'laenge', 'breite']) {
    if (structured[k] != null && ignoriert.has(Number(structured[k]))) {
      wertHinweise.push(`${String(structured[k]).replace('.', ',')} m gehört laut Plan zu Abbruch/Bestand und wurde nicht übernommen.`);
      structured[k] = null;
    }
  }
  const firstNeu = structured.first_neubau != null ? Number(structured.first_neubau) : null;
  if (firstNeu != null && !isNaN(firstNeu) && firstNeu >= 2 && firstNeu <= 40 && !ignoriert.has(firstNeu) && (!ocrText || valueInText(firstNeu, ocrText))) {
    if (structured.hoehe == null) structured.hoehe = firstNeu;
  }
  const antwort = {
    laenge: structured.laenge ?? null, breite: structured.breite ?? null,
    hoehe: structured.hoehe ?? structured.hoehe_geschaetzt ?? null,
    hoeheGeschaetzt: structured.hoehe == null && structured.hoehe_geschaetzt != null,
    traufhoehe: structured.traufhoehe ?? null, dachform: structured.dachform ?? null,
    geschosse: structured.geschosse ?? null,
    zusammenfassung: structured.zusammenfassung || '',
    hinweise: [...wertHinweise, ...(Array.isArray(structured.hinweise) ? structured.hinweise.filter((h) => typeof h === 'string' && h.trim()).slice(0, 5) : [])],
    verworfen, ohneKi: false,
  };
  // Phase 71: Deterministischer Höhen-Fallback. Das Vision-Modell ist
  // nicht deterministisch - manche Läufe liefern hoehe, manche nicht
  // (bei gleichem Bild). Wenn die KI keine Höhe fand, aber die
  // Geschosszahl kennt, wird die Höhe als Geschosse x 3 m geschätzt
  // (3 m/Geschoss = üblicher Gerüstbau-Planungswert) und EINDEUTIG
  // als Schätzung markiert. Das Frontend zeigt das als
  // 'Höhe geschätzt aus Geschosszahl' an.
  if (antwort.hoehe == null && antwort.geschosse != null && antwort.geschosse >= 1 && antwort.geschosse <= 15) {
    antwort.hoehe = antwort.geschosse * 3;
    antwort.hoeheGeschaetzt = true;
    antwort.zusammenfassung = (antwort.zusammenfassung ? antwort.zusammenfassung + ' ' : '') + '(Höhe aus Geschosszahl × 3 m geschätzt - bitte prüfen.)';
  }
  await fetch(`${tenant.supabaseUrl}/rest/v1/ki_jobs?id=eq.${job.id}`, {
    method: 'PATCH', headers: { ...restHeaders(tenant.serviceKey), Prefer: 'return=minimal' },
    body: JSON.stringify({ status: 'done', result: { antwort }, versuche: job.versuche + 1, fertig_am: new Date().toISOString() }),
  });
  console.log(`[ki-worker] ${tenant.name}: Job ${job.id} (cad-analyse) fertig (Vision)`);
}

if (!TENANTS.length) { console.error('[ki-worker] TENANTS leer'); process.exit(1); }
if (!KI_API_KEY) { console.error('[ki-worker] KI_API_KEY fehlt'); process.exit(1); }

const restHeaders = (key) => ({
  'Content-Type': 'application/json',
  apikey: key,
  Authorization: `Bearer ${key}`,
});

// ─── KI-Aufruf mit Retry (429 + 5xx, Backoff 5/20/60 s) ───
async function kiFetch(url, init, versuche = 3) {
  let delay = 5000;
  for (let i = 1; ; i++) {
    const res = await fetch(url, init);
    if (res.ok) return res;
    if (res.status === 429 || res.status >= 500) {
      if (i >= versuche) throw new Error(`KI ${res.status} nach ${i} Versuchen`);
      console.log(`[ki-worker] ${res.status}, Retry in ${delay / 1000}s`);
      await new Promise((r) => setTimeout(r, delay));
      delay *= 4;
      continue;
    }
    throw new Error(`KI ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

// ─── Bilder einer Session aus dem Storage laden → Vision-Content ───
async function ladeBilder(tenant, bucket, pfade) {
  const teile = [];
  for (const pfad of pfade) {
    const res = await fetch(`${tenant.supabaseUrl}/storage/v1/object/${bucket}/${pfad}`);
    if (!res.ok) throw new Error(`Storage-Load fehlgeschlagen: ${pfad} (${res.status})`);
    const buf = Buffer.from(await res.arrayBuffer());
    teile.push({
      type: 'image_url',
      image_url: { url: `data:image/jpeg;base64,${buf.toString('base64')}` },
    });
  }
  return teile;
}

// ─── Jobtyp → Prompt + Modell ───
function jobConfig(job) {
  const input = job.payload?.input || {};
  // Phase 66+: Wenn die API-Route einen FERTIGEN Request abgelegt hat
  // (payload.request.messages), wird der 1:1 an die KI durchgereicht.
  // Prompt-Logik lebt damit weiterhin in den Routen, nicht hier.
  if (job.payload?.request && Array.isArray(job.payload.request.messages)) {
    return {
      model: job.payload.request.model || KI_MODEL,
      build: async () => job.payload.request.messages,
      requestExtras: job.payload.request,
    };
  }
  switch (job.type) {
    case 'foto-analyse':
      return {
        model: VISION_MODEL,
        build: async (tenant) => [{
          role: 'user',
          content: [
            { type: 'text', text: 'Analysiere diese Aufmaßfotos. Erstelle eine strukturierte Stückliste (Position, Menge, Einheit, Beschreibung) als JSON-Array.' },
            ...(await ladeBilder(tenant, input.bucket || 'project-media', input.files || [])),
          ],
        }],
      };
    case 'grundriss-analyse':
      return {
        model: VISION_MODEL,
        build: async (tenant) => [{
          role: 'user',
          content: [
            { type: 'text', text: 'Analysiere diesen Grundriss-Scan. Extrahiere Räume, Maße (m) und Wände als JSON.' },
            ...(await ladeBilder(tenant, input.bucket || 'project-media', input.files || [])),
          ],
        }],
      };
    case 'cad-analyse':
      return {
        model: KI_MODEL,
        build: async () => [{
          role: 'user',
          content: `Analysiere diese CAD-Struktur-Daten:\n${JSON.stringify(input.structure || {}).slice(0, 12000)}`,
        }],
      };
    default:
      throw new Error(`Unbekannter Jobtyp: ${job.type}`);
  }
}

async function verarbeiteJob(tenant, job) {
  // Phase 89: IFC-Import (web-ifc → glTF mit Draco + Properties-JSON) – eigene Pipeline, keine KI.
  if (job.type === 'cad-import') {
    return require('./ifc-import.js').verarbeiteCadImportJob(tenant, job, restHeaders);
  }
  // Phase 68-M: CAD-Analyse laeuft komplett im Worker (Download, OCR,
  // deterministisch, Vision, Validierung) - eigenes Ergebnisformat.
  if (job.type === 'cad-analyse' && job.payload?.input?.files && !job.payload?.request) {
    return verarbeiteCadAnalyseJob(tenant, job);
  }
  const cfg = jobConfig(job);
  const messages = await cfg.build(tenant);
  // requestExtras (temperature/response_format/max_tokens) aus dem
  // fertigen Request übernehmen, Defaults als Fallback.
  const extras = cfg.requestExtras || {};

  const istVision = cfg.model === VISION_MODEL && VISION_MODEL !== KI_MODEL
  const res = await kiFetch(`${istVision ? VISION_BASE_URL : KI_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${istVision ? VISION_API_KEY : KI_API_KEY}` },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      ...(istVision && VISION_TEMPERATURE === null ? {} : { temperature: extras.temperature ?? 0.3 }),
      max_tokens: extras.max_tokens ?? 4096,
      ...(extras.response_format ? { response_format: extras.response_format } : {}),
    }),
  });
  const data = await res.json();
  const text = kiText(data.choices?.[0]?.message?.content);

  const patch = await fetch(`${tenant.supabaseUrl}/rest/v1/ki_jobs?id=eq.${job.id}`, {
    method: 'PATCH',
    headers: { ...restHeaders(tenant.serviceKey), Prefer: 'return=minimal' },
    body: JSON.stringify({
      status: 'done',
      result: { text, model: cfg.model, tokens: data.usage || null },
      model: cfg.model,
      versuche: job.versuche + 1,
      fertig_am: new Date().toISOString(),
    }),
  });
  if (!patch.ok) throw new Error(`Patch done fehlgeschlagen: ${patch.status}`);
  console.log(`[ki-worker] ${tenant.name}: Job ${job.id} (${job.type}) fertig`);
}

async function markiereFehler(tenant, job, fehler) {
  const fertig = (job.versuche + 1) >= job.max_versuche;
  await fetch(`${tenant.supabaseUrl}/rest/v1/ki_jobs?id=eq.${job.id}`, {
    method: 'PATCH',
    headers: { ...restHeaders(tenant.serviceKey), Prefer: 'return=minimal' },
    body: JSON.stringify(fertig
      ? { status: 'error', error: String(fehler).slice(0, 1000), versuche: job.versuche + 1, fertig_am: new Date().toISOString() }
      : { status: 'queued', error: String(fehler).slice(0, 1000), versuche: job.versuche + 1 }),
  });
  console.error(`[ki-worker] ${tenant.name}: Job ${job.id} Versuch ${job.versuche + 1}/${job.max_versuche}: ${fehler}`);
}

// ─── Hauptloop: pro Tenant seriell nacheinander ───
async function run() {
  for (const tenant of TENANTS) {
    try {
      const res = await fetch(
        `${tenant.supabaseUrl}/rest/v1/ki_jobs?status=eq.queued&order=erstellt_am.asc&limit=1`,
        { headers: restHeaders(tenant.serviceKey) },
      );
      if (!res.ok) { console.error(`[ki-worker] ${tenant.name}: Poll ${res.status}`); continue; }
      const jobs = await res.json();
      if (!jobs.length) continue;

      const job = jobs[0];
      // Atomares Claim: nur wer queued→processing dreht, darf arbeiten
      const claim = await fetch(`${tenant.supabaseUrl}/rest/v1/ki_jobs?id=eq.${job.id}&status=eq.queued`, {
        method: 'PATCH',
        headers: { ...restHeaders(tenant.serviceKey), Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'processing', gestartet_am: new Date().toISOString() }),
      });
      if (!claim.ok || (await claim.text()) === '[]') continue; // wurde gerade woanders geclaimt

      try {
        await verarbeiteJob(tenant, job);
      } catch (fehler) {
        await markiereFehler(tenant, job, fehler);
      }
    } catch (fehler) {
      console.error(`[ki-worker] ${tenant.name}: ${fehler}`);
    }
  }
}

console.log(`[ki-worker] Start. ${TENANTS.length} Tenant(s), Poll alle ${POLL_INTERVAL_S}s, Modell ${KI_MODEL}`);
run();
setInterval(run, POLL_INTERVAL_S * 1000);
