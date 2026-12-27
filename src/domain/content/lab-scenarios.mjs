// Public keys are independent of the translated labels. Their order matches the engine inputs.
export const scenarios = {
  'progressive-disclosure': { keys: ['local', 'wrong-first', 'missing-diff'], challenge: 'missing-diff' },
  'coyote-time': { keys: ['late', 'new-target', 'revoked'], challenge: 'revoked' },
  liveness: { keys: ['restart', 'approval', 'lost-receipt'], challenge: 'restart' },
  'vacuous-truth': { keys: ['empty', 'missing', 'full'], challenge: 'missing' },
  hysteresis: { keys: ['oscillation', 'slow-recovery', 'crossing'], challenge: 'slow-recovery' },
};

export const version = '1';

export function challengeQuery(id) {
  return '?' + new URLSearchParams({ v: version, scene: scenarios[id].challenge });
}

export function readScene(id, params) {
  const { keys } = scenarios[id];
  const index = keys.indexOf(params.get('scene'));
  if (!params.has('scene') && !params.has('v')) return { index: 0, valid: true };
  const valid = params.get('v') === version && index >= 0 &&
    [...params.keys()].every(key => params.getAll(key).length === 1);
  return { index: valid ? index : 0, valid };
}

// Only scene-owned numeric controls and the explicitly declared local state can be replayed.
export function readLocal(params, defaults) {
  const state = { ...defaults };
  for (const key of Object.keys(defaults)) {
    if (!params.has(key)) continue;
    const value = params.get(key);
    if (key === 'order') {
      if (!/^[012]{0,3}$/.test(value) || new Set(value).size !== value.length) return null;
      state.order = value;
    } else {
      const [min, max] = key === 'step' ? [0, 5] : key === 'picked' ? [1, 10] : [0, 1];
      const n = Number(value);
      if (!Number.isInteger(n) || String(n) !== value || n < min || n > max) return null;
      state[key] = n;
    }
  }
  return state;
}
