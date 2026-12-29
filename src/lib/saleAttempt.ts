// Failed requests retain their key. Only a confirmed checkout consumes it.
export function createSaleAttemptTracker(makeId: () => string = () => crypto.randomUUID()) {
  const attempts = new Map<string, string>();
  return {
    keyFor(request: unknown) {
      const signature = JSON.stringify(request);
      let key = attempts.get(signature);
      if (!key) {
        key = makeId();
        attempts.set(signature, key);
      }
      return key;
    },
    confirm(request: unknown) {
      attempts.delete(JSON.stringify(request));
    }
  };
}
