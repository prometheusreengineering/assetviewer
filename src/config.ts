// Base URL of the asset CDN (CORS *, so the browser fetches it directly).
export const CDN_BASE = 'https://textures.lunarclientcdn.com'

// Root indexes of the Lunar Client CDN (text files: `path sha1 size mtime` per line): every file, then the few the
// launcher downloads before the game starts. Update with `node scripts/update-indexes.mjs`.
export const LUNAR_INDEXES: string[] = [
  '348226312142dcf81dee7c01e6e286f65cc98d72',
  '94a07faf61ee7ee102d92c141e7eca0bb63167f5',
]
