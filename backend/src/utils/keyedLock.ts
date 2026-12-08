/**
 * Runs tasks that share a key one after another. A session document is loaded, changed and saved,
 * so two requests doing that at once would overwrite each other. One server process runs the app,
 * which is why an in-memory queue is enough.
 */
const tails = new Map<string, Promise<unknown>>();

export const withLock = <T>(key: string, task: () => Promise<T>): Promise<T> => {
  const previous = tails.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.catch(() => undefined);
  tails.set(key, tail);
  tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
};

export const withSessionLock = <T>(sessionId: unknown, task: () => Promise<T>): Promise<T> =>
  withLock(`session:${String(sessionId).toLowerCase()}`, task);
