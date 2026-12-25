// What search engines and browser tabs are told about the page. index.html has the same for the home page, except the
// canonical address: the server sends that file for every page, and each has its own.
const SITE = 'https://assetviewer.prometheusreengineer.ing'
const meta = () => document.querySelector('meta[name="description"]')
const HOME = { title: document.title, description: meta()?.getAttribute('content') ?? '' }

/** `path` is the address without what is searched, filtered or opened on the page. */
export function describePage(path: string, { title, description } = HOME) {
  document.title = title
  meta()?.setAttribute('content', description)
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'canonical'
    document.head.append(link)
  }
  link.href = SITE + path
}
