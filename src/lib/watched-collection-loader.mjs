import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const events = ['add', 'change', 'unlink', 'addDir', 'unlinkDir'];

/** readRecords must validate the complete input before returning a snapshot. */
export function watchedCollectionLoader({ name, directory, readRecords }) {
  const root = resolve(directory instanceof URL ? fileURLToPath(directory) : directory).replaceAll('\\', '/');
  let generation = 0;
  let stopWatching;

  return {
    name,
    async load(context) {
      stopWatching?.();
      stopWatching = undefined;
      const current = ++generation;
      async function sync() {
        if (current !== generation) return;
        const records = await readRecords(directory);
        const snapshot = await Promise.all(records.map(async (record) => {
          const data = await context.parseData(record);
          return { id: record.id, data, digest: context.generateDigest(data) };
        }));
        // A new load can take ownership while the previous read or parse awaits.
        if (current !== generation) return;
        context.store.clear();
        for (const record of snapshot) context.store.set(record);
      }

      await sync();
      const { watcher } = context;
      if (!watcher || current !== generation) return;
      let pending = Promise.resolve();
      const reload = (path) => {
        const changed = path.replaceAll('\\', '/');
        if (changed !== root && !changed.startsWith(`${root}/`)) return;
        // Serialize changes, including the first valid edit after an invalid one.
        pending = pending.then(sync, sync);
        void pending.catch((error) => {
          if (current === generation) context.logger.error(error.message);
        });
      };
      for (const event of events) watcher.on(event, reload);
      watcher.add(root);
      stopWatching = () => { for (const event of events) watcher.off(event, reload); };
    },
  };
}
