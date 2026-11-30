// "unknown" selects rows whose creation decade could not be verified.
const defaults = Object.freeze({
  featureBounds: null,
  artistCode: null,
  techniqueCode: null,
  period: null,
  includeRepeats: true,
});

export function createDashboardState() {
  let current = defaults;
  const listeners = new Set();

  function set(patch) {
    const next = { ...current, ...patch };
    if (patch.featureBounds) {
      next.featureBounds = Object.freeze({ ...patch.featureBounds });
    }
    if (Object.keys(defaults).every(key => {
      if (key !== "featureBounds") return current[key] === next[key];
      const a = current.featureBounds;
      const b = next.featureBounds;
      return a === b || (a && b && Object.keys(a).every(bound => a[bound] === b[bound]));
    })) return;

    current = Object.freeze(next);
    for (const listener of listeners) listener(current);
  }

  return {
    get: () => current,
    set,
    reset: () => set(defaults),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
