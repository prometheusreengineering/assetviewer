import { askConfirm } from './dialogs'

/**
 * A part of the app that is downloaded when first needed. A tab left open across a release asks for files that no
 * longer exist, so a failure offers a reload.
 */
export const lazy =
  <T>(load: () => Promise<T>) =>
  () =>
    load().catch((e) => {
      void askConfirm({
        title: 'Reload the page?',
        icon: 'pi pi-refresh',
        message: "Part of Asset Viewer couldn't be loaded. It may have been updated since you opened it, or the connection dropped.",
        confirmLabel: 'Reload',
      }).then((ok) => ok && location.reload())
      throw e
    })

/** Runs `task` once the page has nothing better to do. */
export function whenIdle(task: () => void) {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(task, { timeout: 4000 })
  else setTimeout(task, 1500)
}

/** The viewer asked their browser to go easy on data: download nothing ahead of time. */
export const saveData = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData
