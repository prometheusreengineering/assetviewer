import { badlionProvider } from './badlion'
import { dawnProvider } from './dawn'
import { essentialProvider } from './essential'
import { labyProvider } from './laby'
import { lunarProvider } from './lunar'
import { polyplusProvider } from './polyplus'
import type { CosmeticProvider } from './types'

export const providers: Record<string, CosmeticProvider> = {
  lunar: lunarProvider,
  dawn: dawnProvider,
  essential: essentialProvider,
  polyplus: polyplusProvider,
  laby: labyProvider,
  badlion: badlionProvider,
}
