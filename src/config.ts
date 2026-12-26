// Base URL of the asset CDN (CORS *, so the browser fetches it directly).
export const CDN_BASE = 'https://textures.lunarclientcdn.com'

// Root indexes of the Lunar Client CDN (text files: `path sha1 size mtime` per line): every file, then the few the
// launcher downloads before the game starts. Update with `node scripts/update-indexes.mjs`.
export const LUNAR_INDEXES: string[] = [
  '469f984ddd50a732bc28e4462e88700c90f690b6',
  '07f70abcccb9c91108867ea20e6e77059d3a3f69',
]
