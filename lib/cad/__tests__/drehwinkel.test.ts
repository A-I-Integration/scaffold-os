import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { hochachsenWinkelGrad } from '../drehwinkel'

const gedreht = (grad: number) => { const o = new THREE.Object3D(); o.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (grad * Math.PI) / 180); return o }

describe('Drehwinkel des Dreh-Griffs', () => {
  it('der Euler-Winkel y ist jenseits von 90° falsch – deshalb wird er nicht verwendet', () => {
    const o = gedreht(135)
    expect((o.rotation.y * 180) / Math.PI).toBeCloseTo(45, 4)
    expect(hochachsenWinkelGrad(o.quaternion)).toBe(135)
  })
  it('liefert den Winkel über den ganzen Kreis', () => {
    for (const g of [0, 15, 45, 90, 105, 135, 165, 180, -15, -90, -105, -165]) expect(hochachsenWinkelGrad(gedreht(g).quaternion), String(g)).toBe(g)
  })
  it('mehr als eine halbe Drehung wird auf den kurzen Weg gebracht', () => {
    expect(hochachsenWinkelGrad(gedreht(270).quaternion)).toBe(-90)
    expect(hochachsenWinkelGrad(gedreht(-270).quaternion)).toBe(90)
    expect(hochachsenWinkelGrad(gedreht(360).quaternion)).toBe(0)
    expect(hochachsenWinkelGrad(gedreht(-180).quaternion)).toBe(180)
  })
  it('ungedreht: 0, auch bei negativem w', () => {
    expect(hochachsenWinkelGrad({ x: 0, y: 0, z: 0, w: 1 })).toBe(0)
    expect(hochachsenWinkelGrad({ x: 0, y: 0, z: 0, w: -1 })).toBe(0)
  })
})
