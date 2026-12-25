// What browser tabs and search engines are told about the page. The Worker answers with the same for the page asked for
// first (worker/pages.ts); this keeps up with where the viewer goes from there.
import { HOME_DESCRIPTION, HOME_TITLE, tabTitle, type PageText } from './pageText'

export const SITE = 'https://assetviewer.prometheusreengineer.ing'

/** `path` is the address without what is searched or filtered on the page. */
export function describePage(path: string, text?: PageText) {
  document.title = text ? tabTitle(text.title) : HOME_TITLE
  document.querySelector('meta[name="description"]')?.setAttribute('content', text?.description ?? HOME_DESCRIPTION)
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'canonical'
    document.head.append(link)
  }
  link.href = SITE + path
}
