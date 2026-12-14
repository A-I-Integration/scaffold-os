'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// SCAFFOLD OS – Punktwolken-Analyse (Worker-Version)
// Identische Algorithmik wie app/api/lidar-upload/route.ts:
// Parser (PLY ASCII + binär, LAS/LAZ, E57, PTX, XYZ/PTS/TXT/CSV, OBJ, GLB) + Ausreißer-Filter + Achsen-/Einheiten-
// Erkennung + iterative RANSAC-Ebenen-Erkennung + Abstands-Analyse.
// ─────────────────────────────────────────────────────────────────────────────

const { parseLasGross, parseLaz } = require('./las-laz');
const { istBinaerPly, parsePlyBinary } = require('./ply-binary');
const { parseXyz, parseE57, parsePtx } = require('./xyz-e57');

const MAX_POINTS = 120000;
const TRIM_LO = 0.02, TRIM_HI = 0.98;
// Gesamtmaße: nur 0,5 Prozent je Seite abschneiden (Streupunkte), damit der First nicht mit abgeschnitten wird.
// Die Achsen-Erkennung bleibt bei 2 Prozent.
const EXTENT_TRIM_LO = 0.005, EXTENT_TRIM_HI = 0.995;
// Fester Startwert statt Math.random: dieselbe Datei ergibt dieselben Ebenen.
function zufall(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const MAX_EBENEN = 4; // vier Fassadenseiten

// ─── Parser ───
function parseOBJ(text) {
  const pts = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) {
      const p = line.trim().split(/\s+/);
      const x = parseFloat(p[1]), y = parseFloat(p[2]), z = parseFloat(p[3]);
      if (!isNaN(x) && !isNaN(y) && !isNaN(z)) pts.push(x, y, z);
    }
  }
  return pts;
}

function parsePLY(text) {
  const pts = [];
  let inHeader = true, vertexTarget = 0, vertexIndex = 0;
  for (const line of text.split('\n')) {
    if (inHeader) {
      if (line.startsWith('format binary')) throw new Error('Binäres PLY nicht unterstützt – bitte PLY (ASCII) oder LAS exportieren');
      if (line.startsWith('element vertex')) vertexTarget = parseInt(line.split(/\s+/)[2]);
      else if (line.trim() === 'end_header') inHeader = false;
      continue;
    }
    if (vertexIndex >= vertexTarget) break;
    const p = line.trim().split(/\s+/);
    const x = parseFloat(p[0]), y = parseFloat(p[1]), z = parseFloat(p[2]);
    if (!isNaN(x) && !isNaN(y) && !isNaN(z)) pts.push(x, y, z);
    vertexIndex++;
  }
  return pts;
}

function parseLAS(buf) {
  if (buf.length < 227 || buf.toString('ascii', 0, 4) !== 'LASF') throw new Error('Keine gültige LAS-Datei');
  const pointDataOffset = buf.readUInt32LE(96);
  const pointFormat = buf.readUInt8(104) & 0x3f;
  if (pointFormat > 3) throw new Error(`LAS-Punktformat ${pointFormat} nicht unterstützt`);
  const recordLen = buf.readUInt16LE(105);
  let count = buf.readUInt32LE(107);
  if (buf.length >= 375) { const ext = Number(buf.readUInt32LE(247) + buf.readUInt32LE(251) * 4294967296); if (ext > 0) count = ext; }
  const sX = buf.readDoubleLE(131), sY = buf.readDoubleLE(139), sZ = buf.readDoubleLE(147);
  const oX = buf.readDoubleLE(155), oY = buf.readDoubleLE(163), oZ = buf.readDoubleLE(171);
  const n = Math.min(count, Math.floor((buf.length - pointDataOffset) / recordLen));
  if (n <= 0) throw new Error('LAS: keine Punkte');
  const pts = [];
  for (let i = 0; i < n; i++) {
    const o = pointDataOffset + i * recordLen;
    pts.push(buf.readInt32LE(o) * sX + oX, buf.readInt32LE(o + 4) * sY + oY, buf.readInt32LE(o + 8) * sZ + oZ);
  }
  return pts;
}

function parseGLB(buf) {
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) throw new Error('Keine gültige GLB-Datei');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf-8', 20, 20 + jsonLen));
  const binStart = 20 + jsonLen + 8;
  if (binStart > buf.length) throw new Error('GLB: BIN-Chunk fehlt');
  const pts = [];
  const posAcc = new Set();
  for (const mesh of json.meshes || [])
    for (const prim of mesh.primitives || [])
      if (prim.attributes && prim.attributes.POSITION !== undefined) posAcc.add(prim.attributes.POSITION);
  for (const accIdx of posAcc) {
    const acc = json.accessors[accIdx];
    if (!acc || acc.componentType !== 5126 || acc.type !== 'VEC3') continue;
    const bv = json.bufferViews[acc.bufferView];
    const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || 12;
    for (let i = 0; i < acc.count; i++) {
      const o = base + i * stride;
      if (o + 12 > buf.length) break;
      pts.push(buf.readFloatLE(o), buf.readFloatLE(o + 4), buf.readFloatLE(o + 8));
    }
  }
  return pts;
}

function parsePoints(buffer, ext) {
  let pts;
  if (ext === 'las') pts = parseLasGross(buffer);
  else if (ext === 'glb') pts = parseGLB(buffer);
  else if (ext === 'e57') pts = parseE57(buffer);
  else if (ext === 'ptx') pts = parsePtx(buffer);
  else if (['xyz', 'pts', 'txt', 'csv'].includes(ext)) pts = parseXyz(buffer);
  else if (ext === 'ply' && istBinaerPly(buffer)) pts = parsePlyBinary(buffer);
  else {
    const text = buffer.toString('utf-8');
    pts = ext === 'obj' ? parseOBJ(text) : parsePLY(text);
  }
  if (pts.length < 9) throw new Error('Zu wenige Punkte gefunden');
  return pts;
}

// ─── Achsen, Einheiten, Ausdehnung ───
// PLY: sagt der Datei-Kopf eindeutig, welche Achse oben ist (Kommentar z. B. „Y oben“ oder „Z up“), gilt diese Angabe.
// Gleiche Logik wie lib/ply-achse.ts in der App. 0 = x, 1 = y, 2 = z, null = keine eindeutige Angabe.
function achseAusPlyKopf(buffer) {
  const text = buffer.subarray(0, 4096).toString('latin1');
  const ende = text.indexOf('end_header');
  const kopf = ende >= 0 ? text.slice(0, ende) : text;
  const treffer = new Set();
  for (const zeile of kopf.split(/\r?\n/)) {
    if (!/^\s*comment\b/i.test(zeile)) continue;
    for (const m of zeile.matchAll(/\b([xyz])\s*[-–]?\s*(?:oben|up)\b/gi)) treffer.add('xyz'.indexOf(m[1].toLowerCase()));
  }
  return treffer.size === 1 ? [...treffer][0] : null;
}

function detectVerticalAxis(pts) {
  let best = 1, bestScore = -1;
  for (const a of [0, 1, 2]) {
    const vals = [];
    for (let i = a; i < pts.length; i += 3) vals.push(pts[i]);
    vals.sort((p, q) => p - q);
    const n = vals.length;
    const min = vals[Math.floor(n * TRIM_LO)];
    const max = vals[Math.min(n - 1, Math.floor(n * TRIM_HI))];
    const range = max - min || 1;
    const bEdge = min + range * 0.02;
    let bottom = 0;
    for (const v of vals) { if (v >= min && v <= bEdge) bottom++; }
    const score = bottom / n;
    if (score > bestScore) { bestScore = score; best = a; }
  }
  return best;
}

function robustExtents(pts) {
  const ext = [];
  for (let a = 0; a < 3; a++) {
    const vals = [];
    for (let i = a; i < pts.length; i += 3) vals.push(pts[i]);
    vals.sort((p, q) => p - q);
    const lo = vals[Math.floor(vals.length * EXTENT_TRIM_LO)];
    const hi = vals[Math.min(vals.length - 1, Math.floor(vals.length * EXTENT_TRIM_HI))];
    ext.push(hi - lo);
  }
  return ext;
}

function detectUnitScale(heightRaw) {
  if (heightRaw > 1000) return 0.001;
  if (heightRaw > 100) return 0.01;
  if (heightRaw < 0.3) return 39.3701;
  return 1;
}

// ─── RANSAC ───
function findFacadePlane(pts, vertAxis, unitScale) {
  const n = pts.length / 3;
  if (n < 200) return null;
  const threshold = 0.06 / unitScale; // 6 cm
  // Wände stehen senkrecht: im Grundriss (2D) ist jede Wand eine Gerade.
  // 2 statt 3 Stichprobenpunkte → Treffer ~10x wahrscheinlicher (Gerüst-/Gebäude-
  // Scans: nur ~10 % der Punkte liegen auf einer Wand; mit 3 Punkten und 400
  // Durchläufen wurden Wände zufällig verpasst). Bewertet wird an einer Teilmenge
  // (schnell), die endgültigen Inlier an allen Punkten.
  const h = [0, 1, 2].filter((ax) => ax !== vertAxis);
  const SCORE_N = 20000;
  const step = Math.max(1, Math.floor(n / SCORE_N));
  const samp = [];
  for (let i = 0; i < n; i += step) samp.push(i);
  const ITER = 1500;
  const MIN_ABSTAND = 0.5 / unitScale; // Stichprobenpunkte nicht zu nah beieinander
  let bestCount = 0, bestA = 0, bestB = 0, bestD = 0;
  const rnd = zufall(20260101);
  for (let it = 0; it < ITER; it++) {
    const i1 = samp[Math.floor(rnd() * samp.length)];
    const i2 = samp[Math.floor(rnd() * samp.length)];
    const x1 = pts[i1 * 3 + h[0]], y1 = pts[i1 * 3 + h[1]];
    const dx = pts[i2 * 3 + h[0]] - x1, dy = pts[i2 * 3 + h[1]] - y1;
    const len = Math.hypot(dx, dy);
    if (len < MIN_ABSTAND) continue;
    const a2 = -dy / len, b2 = dx / len, d2 = -(a2 * x1 + b2 * y1);
    let count = 0;
    for (let k = 0; k < samp.length; k++) {
      const i = samp[k];
      if (Math.abs(a2 * pts[i * 3 + h[0]] + b2 * pts[i * 3 + h[1]] + d2) < threshold) count++;
    }
    if (count > bestCount) { bestCount = count; bestA = a2; bestB = b2; bestD = d2; }
  }
  if (bestCount === 0) return null;
  const bestN = [0, 0, 0]; bestN[h[0]] = bestA; bestN[h[1]] = bestB;
  const bestInliers = new Set();
  for (let i = 0; i < n; i++) {
    if (Math.abs(bestA * pts[i * 3 + h[0]] + bestB * pts[i * 3 + h[1]] + bestD) < threshold) bestInliers.add(i);
  }
  if (bestInliers.size < Math.max(100, n * 0.03)) return null;

  const ev = [0, 0, 0]; ev[vertAxis] = 1;
  const dir = [
    bestN[1] * ev[2] - bestN[2] * ev[1],
    bestN[2] * ev[0] - bestN[0] * ev[2],
    bestN[0] * ev[1] - bestN[1] * ev[0],
  ];
  const dLen = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  dir[0] /= dLen; dir[1] /= dLen; dir[2] /= dLen;

  const hVals = [], vVals = [];
  for (const i of bestInliers) {
    const p = [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
    hVals.push(p[0] * dir[0] + p[1] * dir[1] + p[2] * dir[2]);
    vVals.push(p[vertAxis]);
  }
  hVals.sort((x, y) => x - y); vVals.sort((x, y) => x - y);
  const trim = (arr) => {
    const lo = arr[Math.floor(arr.length * 0.01)];
    const hi = arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.99))];
    return hi - lo;
  };
  const breiteM = trim(hVals) * unitScale;
  const hoeheM = trim(vVals) * unitScale;

  let sumDist = 0;
  for (const i of bestInliers) {
    sumDist += Math.abs(bestN[0] * pts[i * 3] + bestN[1] * pts[i * 3 + 1] + bestN[2] * pts[i * 3 + 2] + bestD);
  }
  const genauigkeitCm = (sumDist / bestInliers.size) * unitScale * 100;

  return {
    ebene: { breiteM, hoeheM, flaecheM2: breiteM * hoeheM, punkte: bestInliers.size, genauigkeitCm },
    inlierIdx: bestInliers, normal: bestN, d: bestD,
  };
}

function analyzeDistances(pts, hits, vertAxis, unitScale) {
  const abstaende = [];
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const dot = Math.abs(
        hits[i].normal[0] * hits[j].normal[0] +
        hits[i].normal[1] * hits[j].normal[1] +
        hits[i].normal[2] * hits[j].normal[2]);
      if (dot > 0.9) {
        const dist = Math.abs(hits[i].d - hits[j].d) * unitScale;
        if (dist > 0.3) abstaende.push({ von: i + 1, bis: j + 1, abstandM: dist, typ: 'ebene_ebene' });
      }
    }
  }
  if (hits.length > 0) {
    const allInliers = new Set();
    for (const h of hits) for (const i of h.globalInliers) allInliers.add(i);
    const h0 = hits[0];
    const vVals = [];
    for (const i of h0.inlierIdx) vVals.push(pts[i * 3 + vertAxis]);
    vVals.sort((a, b) => a - b);
    const vMin = vVals[0], vMax = vVals[vVals.length - 1];
    const vSchwelle = vMin + (vMax - vMin) * 0.1;
    const dists = [];
    for (let i = 0; i < pts.length / 3; i++) {
      if (allInliers.has(i)) continue;
      if (pts[i * 3 + vertAxis] < vSchwelle) continue;
      const p = [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]];
      dists.push(Math.abs(h0.normal[0] * p[0] + h0.normal[1] * p[1] + h0.normal[2] * p[2] + h0.d));
    }
    dists.sort((a, b) => a - b);
    const kandidaten = dists.filter((d) => d * unitScale > 0.3);
    if (kandidaten.length > 50) {
      const naechstes = kandidaten[Math.floor(kandidaten.length * 0.05)] * unitScale;
      if (naechstes < 30) abstaende.push({ von: 0, bis: 1, abstandM: naechstes, typ: 'hindernis' });
    }
  }
  return abstaende;
}

// Gebäudeteile brauchen mehr Punkte als die Ebenen (kleine Bauteile wie Garagen): bis 300 000 Punkte
function ptsFuerTeile(voll) {
  const n = voll.length / 3;
  const MAX_TEILE = 300000;
  if (n <= MAX_TEILE) return voll;
  const stride = Math.ceil(n / MAX_TEILE), out = [];
  for (let i = 0; i < voll.length; i += stride * 3) out.push(voll[i], voll[i + 1], voll[i + 2]);
  return out;
}

// ─── Hauptfunktion: Buffer + Endung rein, measurements raus ───
function analysiere(buffer, ext, vorgelesen) {
  let pts = vorgelesen || parsePoints(buffer, ext);
  const ptsVoll = pts; // für die Gebäudeteile: feinere Abtastung als für die Ebenen
  const totalCount = pts.length / 3;

  if (totalCount > MAX_POINTS) {
    const stride = Math.ceil(totalCount / MAX_POINTS);
    const sampled = [];
    for (let i = 0; i < pts.length; i += stride * 3) sampled.push(pts[i], pts[i + 1], pts[i + 2]);
    pts = sampled;
  }
  const workCount = pts.length / 3;

  const achseKopf = ext === 'ply' ? achseAusPlyKopf(buffer) : null;
  const vertAxis = achseKopf !== null ? achseKopf : detectVerticalAxis(pts);
  const axExt = robustExtents(pts);
  const unitScale = detectUnitScale(axExt[vertAxis]);
  const horiz = [0, 1, 2].filter((a) => a !== vertAxis).sort((a, b) => axExt[b] - axExt[a]);

  const measurements = {
    lengthM: axExt[horiz[0]] * unitScale,
    widthM: axExt[horiz[1]] * unitScale,
    heightM: axExt[vertAxis] * unitScale,
    vertexCount: totalCount,
    robustVertexCount: workCount,
    verticalAxis: ['x', 'y', 'z'][vertAxis],
    unitScale,
    fileType: ext,
  };

  const hits = [];
  let rest = pts;
  // WICHTIG: globale Index-Mappe mitführen – inlierIdx aus Runde n bezieht
  // sich auf das reduzierte Array, analyzeDistances arbeitet aber auf pts.
  let restIdx = Array.from({ length: workCount }, (_, i) => i);
  for (let runde = 0; runde < MAX_EBENEN; runde++) {
    const hit = findFacadePlane(rest, vertAxis, unitScale);
    if (!hit) break;
    if (runde > 0 && hit.inlierIdx.size < workCount * 0.05) break;
    hit.globalInliers = new Set([...hit.inlierIdx].map((i) => restIdx[i]));
    hits.push(hit);
    const naechste = [], naechsteIdx = [];
    for (let i = 0; i < rest.length / 3; i++) {
      if (!hit.inlierIdx.has(i)) {
        naechste.push(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
        naechsteIdx.push(restIdx[i]);
      }
    }
    rest = naechste;
    restIdx = naechsteIdx;
    if (rest.length / 3 < 200) break;
  }

  if (hits.length > 0) {
    measurements.ebenen = hits.map((h) => h.ebene);
    measurements.fassade = hits[0].ebene;
    measurements.nebenfassade = hits[1]
      ? { breiteM: hits[1].ebene.breiteM, hoeheM: hits[1].ebene.hoeheM, punkte: hits[1].ebene.punkte }
      : null;
    measurements.abstaende = analyzeDistances(pts, hits, vertAxis, unitScale);
  } else {
    measurements.ebenen = [];
    measurements.fassade = null;
  }
  // Gebäudeteile (Haus, Garage …) mit Traufhöhe, Dachform, Versatz – gleiche Erkennung wie im Browser; Fehler dürfen die Maße nie verhindern
  try {
    const t = require('./teile.js').teileAusLidarPunkten(ptsFuerTeile(ptsVoll), vertAxis, unitScale);
    if (t) { measurements.teile = t.teile; measurements.mehrteilig = t.mehrteilig; }
  } catch (e) { /* ohne Teile weiter */ }
  return measurements;
}

/** Wie analysiere, liest aber auch LAZ (die Dekompression ist asynchron). */
async function analysiereAsync(buffer, ext) {
  if (ext === 'laz') {
    const pts = await parseLaz(buffer);
    return analysiere(buffer, 'las', pts);
  }
  return analysiere(buffer, ext);
}

module.exports = { analysiereAsync, analysiere, parsePoints, achseAusPlyKopf };
