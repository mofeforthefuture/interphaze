// Storage can throw in private mode or with blocked site data, so every
// access is wrapped and the app keeps working without it.
function wrap(getStore) {
  return {
    get(k) { try { return getStore().getItem(k); } catch { return null; } },
    set(k, v) { try { getStore().setItem(k, v); } catch { /* ignore */ } },
    del(k) { try { getStore().removeItem(k); } catch { /* ignore */ } },
  };
}

export const local = wrap(() => window.localStorage);
export const session = wrap(() => window.sessionStorage);

export const KEYS = {
  device: 'phazewheel.device',
  player: 'phazewheel.player',
  code: 'phazewheel.code',
  adminPin: 'phazewheel.admin-pin',
};

export function getDeviceId() {
  let id = local.get(KEYS.device);
  if (!id) {
    const rand = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    id = `${rand}-${Date.now().toString(36)}`;
    local.set(KEYS.device, id);
  }
  return id;
}

// The QR code links to /?code=XXXX. Remember the code so a reload still works.
export function getEventCode() {
  const fromUrl = new URLSearchParams(window.location.search).get('code');
  if (fromUrl) local.set(KEYS.code, fromUrl);
  return fromUrl || local.get(KEYS.code);
}
