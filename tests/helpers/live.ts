/** Runs `job` over `items`, `size` at a time. */
export async function pool<T>(items: T[], size: number, job: (item: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: size }, async () => {
      for (let x = queue.shift(); x !== undefined; x = queue.shift()) await job(x)
    }),
  )
}

/** A few tries with pauses: these servers now and then drop a connection or ask to slow down. */
export async function retry<T>(get: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await get()
    } catch (e) {
      if (i >= tries) throw e
      await new Promise((r) => setTimeout(r, 500 * 2 ** i))
    }
  }
}
