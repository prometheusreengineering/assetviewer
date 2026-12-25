// A light blade that is empty in its texture takes the colour of its cap.
import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial } from 'three'
import { expect, it } from 'vitest'
import { fillBeam } from '../../src/providers/badlion/model'
import { createTexture } from '../../src/three/geoModel'

it('fills the empty faces of a beam and leaves the rest alone', async () => {
  // left texel: hilt, middle: empty, right: cap
  const c = new OffscreenCanvas(3, 1)
  const g = c.getContext('2d')!
  g.fillRect(0, 0, 1, 1)
  g.fillStyle = '#00f'
  g.fillRect(2, 0, 1, 1)
  const faces = [[0, 0.1], [0.2, 0.15], [1, 0.5], [2, 0.5], [3, 0.9]] // height, u
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(new Float32Array(faces.flatMap(([y]) => [0, y!, 0, 1, y!, 0, 0, y!, 1])), 3))
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(faces.flatMap(([, u]) => [u!, 0.5, u!, 0.5, u!, 0.5])), 2))
  fillBeam(new Mesh(geo, new MeshLambertMaterial({ map: createTexture(await createImageBitmap(c)) })))
  const us = faces.map((_, f) => +geo.attributes.uv!.getX(f * 3).toFixed(2))
  expect(us).toEqual([0.1, 0.15, 0.9, 0.9, 0.9])
})
