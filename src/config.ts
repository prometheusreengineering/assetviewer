// Base URL of the asset CDN (CORS *, so the browser fetches it directly).
export const CDN_BASE = 'https://textures.lunarclientcdn.com'

// Root indexes of the Lunar Client CDN (text files: `path sha1 size mtime` per line): every file, then the few the
// launcher downloads before the game starts. Update with `node scripts/update-indexes.mjs`.
export const LUNAR_INDEXES: string[] = [
  '57a0a848244ba72dbee6be44256cf4723a6c3226',
  '47729a339c034cda597fae8d8ead2a5cb4473486',
]
