export function testDb() {
  const documents = new Map();
  let queue = Promise.resolve();
  const read = (path) => ({ data: () => structuredClone(documents.get(path)) });
  return {
    documents,
    doc(path) {
      return { path, get: async () => read(path) };
    },
    runTransaction(operation) {
      const result = queue.then(async () => {
        const changes = [];
        const tx = {
          get: async ({ path }) => read(path),
          set: ({ path }, value, options) => changes.push(() =>
            documents.set(path, options?.merge ? { ...documents.get(path), ...value } : value)),
          update: ({ path }, value) => tx.set({ path }, value, { merge: true }),
          delete: ({ path }) => changes.push(() => documents.delete(path)),
        };
        const value = await operation(tx);
        changes.forEach((change) => change());
        return value;
      });
      queue = result.catch(() => {});
      return result;
    },
  };
}
