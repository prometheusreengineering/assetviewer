// Base URL of the asset CDN (CORS *, so the browser fetches it directly).
export const CDN_BASE = 'https://textures.lunarclientcdn.com'

// Root indexes of the Lunar Client CDN (text files: `path sha1 size mtime` per line): every file, then the few the
// launcher downloads before the game starts. Update with `node scripts/update-indexes.mjs`.
export const LUNAR_INDEXES: string[] = [
  '8d7bfde311afd116503c17b518e0965c4eaa92f9',
  'b0256e4526e171e99fd5c33dcaef943c59d94efb',
]
