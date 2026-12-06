import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { generateCADModel, BuildingParams, ScaffoldComponent3D } from '@/lib/calculations/cad-engine'
import { baueInstanzIds, loeseInstanz, findeDoppelteIds, ordneTreffer, waehleTreffer, nurSichtbare, HUELL_TYPEN } from '../auswahl'
import { instanzMatrix, isTube } from '../instanz-matrix'

// Paket 1 – Auswahl-Engine. Die Tests benutzen den ECHTEN three-Raycaster gegen echte InstancedMeshes,
// die mit derselben Matrix-Funktion gebaut werden wie im Viewer (lib/cad/instanz-matrix.ts).

function baueGruppen(items: ScaffoldComponent3D[], doubleSide = true) {
  const gruppen = new Map<string, ScaffoldComponent3D[]>()
  for (const c of items) { const k = c.type; if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k)!.push(c) }
  const meshes: THREE.InstancedMesh[] = []
  const dummy = new THREE.Object3D()
  for (const [typ, liste] of gruppen) {
    const tube = isTube(typ, 'default')
    const geo = tube ? new THREE.CylinderGeometry(0.5, 0.5, 1, 10) : new THREE.BoxGeometry(1, 1, 1)
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: doubleSide ? THREE.DoubleSide : THREE.FrontSide }), liste.length)
    liste.forEach((c, i) => mesh.setMatrixAt(i, instanzMatrix(c, typ, tube, dummy)))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere(); mesh.computeBoundingBox()
    mesh.userData.instanzIds = baueInstanzIds(liste)
    mesh.userData.bauteilTyp = typ
    mesh.updateMatrixWorld(true)
    meshes.push(mesh)
  }
  return meshes
}

function schiesse(meshes: THREE.InstancedMesh[], ursprung: THREE.Vector3, richtung: THREE.Vector3) {
  const rc = new THREE.Raycaster(ursprung, richtung.clone().normalize())
  return rc.intersectObjects(meshes, false).map((h) => ({ id: loeseInstanz(h.object.userData.instanzIds, h.instanceId), typ: String(h.object.userData.bauteilTyp), abstand: h.distance })).filter((t): t is { id: string; typ: string; abstand: number } => !!t.id)
}

const box = (id: string, typ: string, pos: [number, number, number], scale: [number, number, number] = [0.08, 0.08, 0.08]): ScaffoldComponent3D => ({ id, type: typ, articleNumber: 'X', name: id, position: pos, rotation: [0, 0, 0], scale, color: '#fff' } as unknown as ScaffoldComponent3D)

describe('Auswahl-Engine: reine Regeln', () => {
  it('ungültiger Instanz-Index ergibt keine Auswahl (kein Raten)', () => {
    const ids = ['a', 'b', 'c']
    expect(loeseInstanz(ids, 1)).toBe('b')
    for (const i of [-1, 3, 1.5, NaN, undefined, null]) expect(loeseInstanz(ids, i as never)).toBeNull()
    expect(loeseInstanz(undefined, 0)).toBeNull()
  })
  it('erkennt doppelte IDs', () => {
    expect(findeDoppelteIds([{ id: 'a' }, { id: 'b' }, { id: 'a' }])).toEqual(['a'])
    expect(findeDoppelteIds([{ id: 'a' }, { id: 'b' }])).toEqual([])
  })
  it('nächster Treffer gewinnt; Hüllen kommen zuletzt; durchschalten wandert tiefer und beginnt wieder oben', () => {
    const t = [{ id: 'plane', typ: 'sheeting', abstand: 1 }, { id: 'riegel', typ: 'railing', abstand: 2 }, { id: 'rahmen', typ: 'frame', abstand: 3 }]
    expect(waehleTreffer(t)).toBe('riegel')
    expect(waehleTreffer(t, { huellenZuletzt: false })).toBe('plane')
    expect(waehleTreffer(t, { aktuell: 'riegel', weiter: true })).toBe('rahmen')
    expect(waehleTreffer(t, { aktuell: 'rahmen', weiter: true })).toBe('plane')
    expect(waehleTreffer(t, { aktuell: 'plane', weiter: true })).toBe('riegel')
    expect(waehleTreffer(t, { aktuell: 'riegel', weiter: false })).toBe('riegel')
    expect(waehleTreffer([])).toBeNull()
  })
  it('jede ID nur einmal (nächster Abstand)', () => {
    const o = ordneTreffer([{ id: 'a', typ: 'frame', abstand: 5 }, { id: 'a', typ: 'frame', abstand: 2 }, { id: 'b', typ: 'frame', abstand: 3 }])
    expect(o.map((x) => [x.id, x.abstand])).toEqual([['a', 2], ['b', 3]])
  })
  it('normaler Klick wählt immer das vorderste Teil, auch bei 50 Wiederholungen mit bereits gewählter Auswahl', () => {
    const t = [{ id: 'hinten', typ: 'frame', abstand: 9 }, { id: 'vorn', typ: 'deck', abstand: 3 }, { id: 'mitte', typ: 'frame', abstand: 5 }]
    let aktuell: string | null = null
    for (let k = 0; k < 50; k++) { aktuell = waehleTreffer(t, { aktuell }); expect(aktuell).toBe('vorn') }
  })
  it('Alt+Klick schaltet weiter und beginnt danach wieder oben; der nächste normale Klick springt zurück nach vorn', () => {
    const t = [{ id: 'a', typ: 'frame', abstand: 1 }, { id: 'b', typ: 'frame', abstand: 2 }, { id: 'c', typ: 'frame', abstand: 3 }]
    let a = waehleTreffer(t, { aktuell: null })
    expect(a).toBe('a')
    a = waehleTreffer(t, { aktuell: a, weiter: true }); expect(a).toBe('b')
    a = waehleTreffer(t, { aktuell: a, weiter: true }); expect(a).toBe('c')
    a = waehleTreffer(t, { aktuell: a, weiter: true }); expect(a).toBe('a')
    expect(waehleTreffer(t, { aktuell: 'c' })).toBe('a')
  })
  it('Hüll-Typen sind die flächigen Bauteile', () => { expect([...HUELL_TYPEN].sort()).toEqual(['net', 'protection_roof', 'safety_net', 'sheeting']) })
})

describe('Auswahl mit echtem Raycaster', () => {
  it('100 gezielte Klicks in dichter Anordnung (10×10 Raster, 3 Gruppen) treffen jedes Mal die richtige ID', () => {
    const items: ScaffoldComponent3D[] = []
    const typen = ['frame', 'deck', 'board']
    for (let x = 0; x < 10; x++) for (let y = 0; y < 10; y++) items.push(box(`b-${x}-${y}`, typen[(x + y) % 3], [x * 0.1, y * 0.1, 0], [0.09, 0.09, 0.09]))
    // Mischen, damit Array-Reihenfolge nicht der Raster-Reihenfolge entspricht
    items.sort((a, b) => (a.id < b.id ? 1 : -1))
    const meshes = baueGruppen(items)
    let richtig = 0
    for (const it of items) {
      const [px, py] = it.position
      const hits = schiesse(meshes, new THREE.Vector3(px, py, 5), new THREE.Vector3(0, 0, -1))
      if (waehleTreffer(hits) === it.id) richtig++
    }
    expect(richtig).toBe(100)
  })
  it('übereinanderliegend: vorderstes Bauteil zuerst, Alt/erneuter Klick schaltet durch alle', () => {
    const items = [box('hinten', 'frame', [0, 0, 0]), box('mitte', 'deck', [0, 0, 1]), box('vorne', 'board', [0, 0, 2])]
    const hits = schiesse(baueGruppen(items), new THREE.Vector3(0, 0, 9), new THREE.Vector3(0, 0, -1))
    expect(waehleTreffer(hits)).toBe('vorne')
    expect(waehleTreffer(hits, { aktuell: 'vorne', weiter: true })).toBe('mitte')
    expect(waehleTreffer(hits, { aktuell: 'mitte', weiter: true })).toBe('hinten')
  })
  it('Plane davor verdeckt das Gerüstteil dahinter nicht', () => {
    const items = [box('rahmen', 'frame', [0, 0, 0]), box('plane', 'sheeting', [0, 0, 1], [2, 2, 0.01])]
    const hits = schiesse(baueGruppen(items), new THREE.Vector3(0, 0, 9), new THREE.Vector3(0, 0, -1))
    expect(hits[0].id).toBe('plane') // physisch nächster Treffer
    expect(waehleTreffer(hits)).toBe('rahmen') // gewählt wird das Gerüstteil
    expect(waehleTreffer([hits[0]])).toBe('plane') // nur die Plane getroffen → Plane
  })
  it('echtes Modell: bei jedem Klick auf die Oberfläche gehört die gewählte ID zu dem Bauteil, dessen Geometrie wirklich getroffen wurde (mind. 100 Klicks)', () => {
    const b: BuildingParams = { lengthM: 24, widthM: 10, heightM: 14, eavesHeightM: 14, roofForm: 'satteldach', roofHeightM: 2, floors: 4, floorHeightsM: [3.5, 3.5, 3.5, 3.5], windowCount: 4, doorCount: 1, balconyCount: 0, overhangM: 0.3, setbackM: 0, sides: ['front', 'back', 'left', 'right'] }
    const alle = generateCADModel(b, 'mj-uniconnect').components3D.filter((c) => c.type !== 'elevator')
    expect(findeDoppelteIds(alle)).toEqual([])
    const meshes = baueGruppen(alle)
    const nachId = new Map(alle.map((c) => [c.id, c]))
    const enthaelt = (c: ScaffoldComponent3D, p: THREE.Vector3) => {
      const inv = instanzMatrix(c, c.type, isTube(c.type, 'default'), new THREE.Object3D()).clone().invert()
      const l = p.clone().applyMatrix4(inv)
      return Math.abs(l.x) <= 0.5 + 1e-3 && Math.abs(l.y) <= 0.5 + 1e-3 && Math.abs(l.z) <= 0.5 + 1e-3
    }
    const richtungen = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((r) => new THREE.Vector3(...r))
    const falsch: string[] = []
    let geprueft = 0
    for (const c of alle) {
      const mitte = new THREE.Vector3(...c.position)
      for (const r of richtungen) {
        const hits = new THREE.Raycaster(mitte.clone().addScaledVector(r, 4), r.clone().negate()).intersectObjects(meshes, false)
        if (!hits.length) continue
        const h = hits[0]
        const id = loeseInstanz(h.object.userData.instanzIds, h.instanceId)
        geprueft++
        if (!id || !nachId.has(id) || !enthaelt(nachId.get(id)!, h.point)) falsch.push(`${c.id} (${r.toArray().join(',')}) → ${id}`)
        const gewaehlt = waehleTreffer([{ id: id!, typ: String(h.object.userData.bauteilTyp), abstand: h.distance }])
        if (gewaehlt !== id) falsch.push(`${c.id}: Engine ${gewaehlt} ≠ ${id}`)
      }
    }
    expect(geprueft).toBeGreaterThanOrEqual(100)
    expect(falsch).toEqual([])
  })

  it('Gebäudewand verdeckt: Klick durch die Wand wählt kein Teil auf der abgewandten Seite, Teile davor bleiben wählbar', () => {
    const mk = (id: string, x: number): ScaffoldComponent3D => ({ id, type: 'frame', articleNumber: 'X', name: id, position: [x, 1, 0], rotation: [0, 0, 0], scale: [0.2, 2, 0.2] } as unknown as ScaffoldComponent3D)
    const vorn = mk('vorn', 2), hinten = mk('hinten', -6)
    const meshes = baueGruppen([vorn, hinten])
    const wand = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4, 4), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    wand.position.set(-2, 1, 0)
    wand.userData.verdecker = true
    const alle = [...meshes, wand]
    // Strahl von x=8 Richtung -x: zuerst "vorn" (x=2), dann die Wand (x=-2), dann "hinten" (x=-6)
    const hits = new THREE.Raycaster(new THREE.Vector3(8, 1, 0), new THREE.Vector3(-1, 0, 0)).intersectObjects(alle, false)
    const wandAb = Math.min(...hits.filter((h) => h.object.userData.verdecker).map((h) => h.distance))
    const treffer = hits.filter((h) => !h.object.userData.verdecker).map((h) => ({ id: loeseInstanz(h.object.userData.instanzIds, h.instanceId)!, typ: 'frame', abstand: h.distance }))
    expect([...new Set(treffer.map((t) => t.id))].sort()).toEqual(['hinten', 'vorn'])
    expect([...new Set(nurSichtbare(treffer, wandAb).map((t) => t.id))]).toEqual(['vorn'])
    // Strahl, der nur die Wand und dahinter "hinten" trifft (Klick auf die Wand zwischen den Rohren):
    const hits2 = new THREE.Raycaster(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).intersectObjects(alle, false)
    const wand2 = Math.min(...hits2.filter((h) => h.object.userData.verdecker).map((h) => h.distance))
    const t2 = hits2.filter((h) => !h.object.userData.verdecker).map((h) => ({ id: loeseInstanz(h.object.userData.instanzIds, h.instanceId)!, typ: 'frame', abstand: h.distance }))
    expect(nurSichtbare(t2, wand2)).toEqual([])
    expect([...new Set(nurSichtbare(t2, Infinity).map((t) => t.id))]).toEqual(['hinten'])
  })

  it('mehrere überlappende Bauteile: von 6 Kamerapositionen aus ist ohne Alt der vorderste Treffer stabil, mit Alt die Reihenfolge nach Abstand', () => {
    const mk = (id: string, z: number): ScaffoldComponent3D => ({ id, type: 'deck', articleNumber: 'X', name: id, position: [0, 1, z], rotation: [0, 0, 0], scale: [1, 1, 0.2] } as unknown as ScaffoldComponent3D)
    const meshes = baueGruppen([mk('z0', 0), mk('z1', 1), mk('z2', 2)])
    const kameras: [number, number][] = [[10, 0.2], [-10, -0.2], [6, 0.4], [-6, 0.1], [14, -0.3], [-14, 0.3]]
    for (const [kz, ky] of kameras) {
      const o = new THREE.Vector3(0.1, 1 + ky, kz), r = new THREE.Vector3(0, -ky / Math.abs(kz) * 0.2, -Math.sign(kz)).normalize()
      const hits = new THREE.Raycaster(o, r).intersectObjects(meshes, false)
      const treffer = hits.map((h) => ({ id: loeseInstanz(h.object.userData.instanzIds, h.instanceId)!, typ: 'deck', abstand: h.distance }))
      const erwartet = [...new Set(treffer.map((t) => t.id))].sort((a, b) => treffer.find((t) => t.id === a)!.abstand - treffer.find((t) => t.id === b)!.abstand)
      expect(erwartet.length).toBe(3)
      const vorn = waehleTreffer(treffer, { aktuell: null })
      for (let k = 0; k < 10; k++) expect(waehleTreffer(treffer, { aktuell: vorn })).toBe(vorn)
      expect(vorn).toBe(erwartet[0])
      expect(waehleTreffer(treffer, { aktuell: vorn, weiter: true })).toBe(erwartet[1])
    }
  })
})

describe('Zeiger → NDC (zoomunabhängig)', () => {
  it('Mitte, Ecken und unabhängig vom Canvas-Versatz (ohne Zoom: Rahmen = Layout)', async () => {
    const { zeigerZuNdc } = await import('@/components/cad/Scaffold3D')
    const rect = { left: 230, top: 120, width: 1000, height: 600 }
    expect(zeigerZuNdc(730, 420, rect)).toMatchObject({ x: 0 })
    expect(zeigerZuNdc(230, 120, rect)).toEqual({ x: -1, y: 1 })
    expect(zeigerZuNdc(1230, 720, rect)).toEqual({ x: 1, y: -1 })
    expect(zeigerZuNdc(0, 0, { ...rect, width: 0 })).toBeNull()
  })

  it('Mit CSS-Zoom 1,15: maßgeblich ist der Rahmen der Zeichenfläche, nicht ihre Layoutgröße', async () => {
    const { zeigerZuNdc } = await import('@/components/cad/Scaffold3D')
    // Im Browser gemessen (Chrome, .os-shell zoom 1,15): Rahmen 2410×1090 ab (378|481), Layoutgröße 2096×948.
    const rect = { left: 378, top: 481, width: 2410, height: 1090 }
    // Mitte und Ecken des Rahmens
    expect(zeigerZuNdc(378 + 1205, 481 + 545, rect)).toMatchObject({ x: 0 })
    expect(zeigerZuNdc(378, 481, rect)).toEqual({ x: -1, y: 1 })
    expect(zeigerZuNdc(378 + 2410, 481 + 1090, rect)).toEqual({ x: 1, y: -1 })
    // Klick auf die Treppe bei (1548|968): mit der Layoutbreite 2096 wäre x = +0,116 herausgekommen, der Strahl lief rechts unten am Teil vorbei
    const n = zeigerZuNdc(1548, 968, rect)!
    expect(n.x).toBeCloseTo(-0.029, 2)
    expect(n.y).toBeCloseTo(0.106, 2)
  })
})

describe('Fangbereich beim Klicken', () => {
  it('fünf Ringe mit je acht Richtungen, innen zuerst, nie weiter als der Radius', async () => {
    const { fangVersaetze, FANG_RINGE } = await import('@/lib/cad/auswahl')
    const v = fangVersaetze(15)
    expect(FANG_RINGE).toBe(5)
    expect(v).toHaveLength(40)
    expect(v.map((x) => x.ring)).toEqual(Array.from({ length: 40 }, (_, i) => Math.floor(i / 8)))
    for (const x of v) expect(Math.hypot(x.dx, x.dy)).toBeLessThanOrEqual(15.01)
    // Ringe im gleichen Abstand: 3, 6, 9, 12, 15 → ein Teil in 4 px Entfernung gewinnt gegen eines in 8 px
    for (let r = 0; r < 5; r++) for (const x of v.slice(r * 8, r * 8 + 8)) expect(Math.hypot(x.dx, x.dy)).toBeCloseTo(3 * (r + 1), 1)
  })
  it('der Radius bleibt auf dem Bildschirm gleich groß: bei verkleinerter Seite mehr gemeldete Pixel', async () => {
    const { fangRadiusPx } = await import('@/lib/cad/auswahl')
    expect(fangRadiusPx(1)).toBe(14)
    expect(fangRadiusPx(2)).toBe(7)
    expect(fangRadiusPx(0.5)).toBe(28)
    expect(fangRadiusPx(undefined)).toBe(14)
    expect(fangRadiusPx(0.1)).toBe(40)
    expect(fangRadiusPx(8)).toBe(4)
  })
})

describe('Fangbereich: nur sichtbare Bauteile zählen als Treffer', () => {
  it('Bauteil vor der Wand zählt, Bauteil hinter der Wand nicht', async () => {
    const { ersterSichtbarerBauteilAbstand } = await import('@/lib/cad/auswahl')
    const wand = (abstand: number) => ({ abstand, bauteil: false, verdecker: true })
    const teil = (abstand: number) => ({ abstand, bauteil: true, verdecker: false })
    const boden = (abstand: number) => ({ abstand, bauteil: false, verdecker: false })
    expect(ersterSichtbarerBauteilAbstand([teil(40), wand(45)])).toBe(40)
    // Klick knapp neben die Treppe: der Strahl trifft die Wand und dahinter das Gerüst der Rückseite → kein Treffer, der Fangbereich greift
    expect(ersterSichtbarerBauteilAbstand([wand(45), teil(60)])).toBeUndefined()
    expect(ersterSichtbarerBauteilAbstand([teil(60), wand(45)])).toBeUndefined()
    expect(ersterSichtbarerBauteilAbstand([boden(30), teil(40)])).toBe(40)
    expect(ersterSichtbarerBauteilAbstand([])).toBeUndefined()
  })
})
