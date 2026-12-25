import { Mesh } from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { describe, expect, it } from 'vitest'
import { parseObj } from '../../src/three/objParser'

/** What three's own loader makes of it. */
const byThree = (text: string) =>
  new OBJLoader().parse(text).children.map((m) => {
    const { position, normal, uv } = (m as Mesh).geometry.attributes
    return { name: m.name, position: position!.array, normal: normal!.array, uv: uv?.array }
  })

const V = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0.5\n'
const UV = 'vt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\n'

describe('parseObj makes the triangles OBJLoader makes', () => {
  it.each([
    ['a quad with textures and normals', `${V}${UV}vn 0 0 1\nvn 0 1 0\nf 1/1/1 2/2/1 3/3/2 4/4/2\n`],
    ['flat normals where there are none', `${V}${UV}f 1/1 2/2 3/3 4/4\n`],
    ['no texture coordinates', `${V}vn 0 0 1\nf 1//1 2//1 3//1\nf 1 2 3\n`],
    ['indexes counted from the end', `${V}${UV}f -4/-4 -3/-3 -2/-2\nv 2 2 2\nf -1/-1 -2/-2 -3/-3\n`],
    ['several objects, one of them empty', `# made up\r\nmtllib a.mtl\r\n${V}o one\r\ng empty\r\ng two parts\r\nusemtl x\r\ns off\r\nf 1 2 3\r\no last\r\nf  2  3  4 \r\n`],
  ])('%s', (_, text) => expect(parseObj(text)).toEqual(byThree(text)))
})
