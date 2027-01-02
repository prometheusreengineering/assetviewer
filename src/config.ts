// Base URL of the asset CDN (CORS *, so the browser fetches it directly).
export const CDN_BASE = 'https://textures.lunarclientcdn.com'

// Root indexes of the Lunar Client CDN (text files: `path sha1 size mtime` per line): every file, then the few the
// launcher downloads before the game starts. Update with `node scripts/update-indexes.mjs`.
export const LUNAR_INDEXES: string[] = [
  'f7fbbf4456b73f9cd25120b387fc04674d57cbb0',
  'd86aa58be5f8ba313a1f5020f690569dbf03759e',
]
