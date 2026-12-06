// ============================================================
// SCAFFOLD OS – CAD: Auswahl-Engine (Paket 1)
// Zuordnung Klick → Bauteil-ID, ohne Raten:
//  - Jede gezeichnete Instanz ist über einen Schnappschuss (Index → ID) EINDEUTIG mit ihrer Bauteil-ID verbunden.
//    Der Schnappschuss wird im selben Schritt wie die Matrizen gesetzt: Was gezeichnet ist, ist auch das, was angeklickt wird.
//  - Ungültige Indizes ergeben KEINE Auswahl (kein Fallback auf „irgendein“ Bauteil).
//  - Mehrere Treffer entlang des Strahls: der nächste Treffer gewinnt; Hüllen (Planen, Netze, Schutzdach) kommen zuletzt,
//    damit eine davorliegende Plane nicht das Gerüstteil dahinter verdeckt. Nur mit Alt+Klick wird zum nächsten
//    darunterliegenden Bauteil durchgeschaltet; ein normaler Klick wählt immer das vorderste getroffene Teil.
// ============================================================

/** Flächige Hüllen: liegen vor dem Gerüst und würden sonst jeden Klick „schlucken“. */
export const HUELL_TYPEN: ReadonlySet<string> = new Set(['sheeting', 'net', 'safety_net', 'protection_roof'])

export interface Treffer { id: string; typ: string; abstand: number }

/** Index → ID, genau so wie die Matrizen gesetzt wurden. */
export function baueInstanzIds(items: readonly { id: string }[]): string[] {
  return items.map((i) => i.id)
}

/** Liefert die ID zum Instanz-Index – oder null, wenn der Index nicht (mehr) zu einer gezeichneten Instanz gehört. */
export function loeseInstanz(ids: readonly string[] | null | undefined, index: number | undefined | null): string | null {
  if (!ids || index === undefined || index === null) return null
  if (!Number.isInteger(index) || index < 0 || index >= ids.length) return null
  return ids[index] ?? null
}

/** IDs, die mehrfach vorkommen. Doppelte IDs machen eine eindeutige Auswahl unmöglich. */
export function findeDoppelteIds(items: readonly { id: string }[]): string[] {
  const gesehen = new Set<string>(), doppelt = new Set<string>()
  for (const i of items) { if (gesehen.has(i.id)) doppelt.add(i.id); else gesehen.add(i.id) }
  return [...doppelt]
}

/** Sortiert die Treffer: Gerüstteile nach Abstand, danach die Hüllen nach Abstand; jede ID nur einmal. */
export function ordneTreffer(treffer: readonly Treffer[], huellenZuletzt = true): Treffer[] {
  const beste = new Map<string, Treffer>()
  for (const t of treffer) { const alt = beste.get(t.id); if (!alt || t.abstand < alt.abstand) beste.set(t.id, t) }
  const liste = [...beste.values()]
  const rang = (t: Treffer) => (huellenZuletzt && HUELL_TYPEN.has(t.typ) ? 1 : 0)
  return liste.sort((a, b) => rang(a) - rang(b) || a.abstand - b.abstand || a.id.localeCompare(b.id))
}

/** Wählt aus den Treffern genau ein Bauteil. `weiter` = zum nächsten darunterliegenden Treffer wechseln. */
export function waehleTreffer(treffer: readonly Treffer[], opt: { aktuell?: string | null; weiter?: boolean; huellenZuletzt?: boolean } = {}): string | null {
  const o = ordneTreffer(treffer, opt.huellenZuletzt ?? true)
  if (o.length === 0) return null
  if (opt.weiter && opt.aktuell) {
    const i = o.findIndex((t) => t.id === opt.aktuell)
    if (i >= 0) return o[(i + 1) % o.length].id
  }
  return o[0].id
}

/** Entfernt Treffer, die hinter einem Verdecker (z. B. der Gebäudewand) liegen. `grenze` = Abstand des nächsten Verdeckers. */
export function nurSichtbare(treffer: readonly Treffer[], grenze: number): Treffer[] {
  return treffer.filter((t) => t.abstand < grenze)
}

/**
 * Fangbereich beim Klicken: Versätze in Bildschirmpixeln rund um den Mauszeiger, von innen nach außen.
 * Dünne Teile (Rohre, Geländer, Treppenwangen) sind im Bild oft nur ein bis zwei Pixel breit; trifft der Strahl unter dem Zeiger nichts,
 * werden diese Punkte der Reihe nach geprüft. Fünf Ringe mit je acht Richtungen, der innere Ring zuerst.
 */
/** Fangradius in Gerätepixeln (physische Bildpunkte). */
export const FANG_RADIUS_GERAETE_PX = 14
/**
 * Fangradius in den Pixeln, in denen der Browser die Mausposition meldet. Ist die Seite im Browser verkleinert (z. B. 50 %), ist ein gemeldeter
 * Pixel auf dem Bildschirm nur halb so groß; der Radius wächst dann entsprechend, damit der Fangbereich auf dem Bildschirm gleich groß bleibt.
 */
export function fangRadiusPx(devicePixelRatio: number | undefined): number {
  const dpr = devicePixelRatio && devicePixelRatio > 0 ? devicePixelRatio : 1
  return Math.min(40, Math.max(4, FANG_RADIUS_GERAETE_PX / dpr))
}
/** Anzahl der Ringe: je feiner, desto eher gewinnt das Teil, das dem Mauszeiger am nächsten liegt (und nicht das vorderste im Umkreis). */
export const FANG_RINGE = 5
export function fangVersaetze(radiusPx: number): { dx: number; dy: number; ring: number }[] {
  const out: { dx: number; dy: number; ring: number }[] = []
  for (let ring = 0; ring < FANG_RINGE; ring++) {
    const r = (radiusPx * (ring + 1)) / FANG_RINGE
    for (let i = 0; i < 8; i++) {
      const w = (i * Math.PI) / 4 + (ring % 2 ? Math.PI / 8 : 0)
      out.push({ dx: Math.round(Math.cos(w) * r * 100) / 100, dy: Math.round(Math.sin(w) * r * 100) / 100, ring })
    }
  }
  return out
}

/**
 * Abstand des ersten Bauteils auf einem Strahl, das nicht hinter einem Verdecker (Gebäudewand) liegt; sonst undefined.
 * Die Treffer müssen nicht sortiert sein.
 */
export function ersterSichtbarerBauteilAbstand(treffer: readonly { abstand: number; bauteil: boolean; verdecker: boolean }[]): number | undefined {
  for (const t of [...treffer].sort((a, b) => a.abstand - b.abstand)) {
    if (t.verdecker) return undefined
    if (t.bauteil) return t.abstand
  }
  return undefined
}
