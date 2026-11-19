// Backend wrapper. Uses Supabase when .env.local has keys, otherwise a local
// demo backend that follows the same rules as supabase/schema.sql.
import { createClient } from '@supabase/supabase-js';
import { isDemo, SUPABASE_ANON_KEY, SUPABASE_URL } from './config.js';
import { local } from './storage.js';

// ---------------------------------------------------------------------
//  Supabase
// ---------------------------------------------------------------------
function supabaseApi() {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });

  async function rpc(fn, args = {}) {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(error.message || 'Something went wrong.');
    return data;
  }
  async function select(table, cols) {
    const { data, error } = await client.from(table).select(cols).order('sort').order('id');
    if (error) throw new Error(error.message);
    return data;
  }

  return {
    isDemo: false,
    getPublicConfig: () => rpc('get_public_config'),
    listChurches: () => select('churches', 'id,name,sort'),
    listGifts: () => select('gifts', 'id,name,quantity,given,sort'),
    register: (name, churchId, deviceId, code) =>
      rpc('register_player', { p_name: name, p_church_id: churchId, p_device_id: deviceId, p_event_code: code || null }),
    getPlayer: (id, deviceId) => rpc('get_player', { p_player_id: id, p_device_id: deviceId }),
    spin: (id, deviceId) => rpc('spin', { p_player_id: id, p_device_id: deviceId }),
    adminDashboard: (pin) => rpc('admin_dashboard', { p_pin: pin }),
    adminUpdateSettings: (pin, s) => rpc('admin_update_settings', { p_pin: pin, p_settings: s }),
    adminSetCollected: (pin, id, v) => rpc('admin_set_collected', { p_pin: pin, p_player_id: id, p_collected: v }),
    adminReset: (pin, confirm) => rpc('admin_reset', { p_pin: pin, p_confirm: confirm }),
  };
}

// ---------------------------------------------------------------------
//  Demo backend (localStorage). Mirrors supabase/schema.sql.
// ---------------------------------------------------------------------
const CHURCHES = ['Envoys HQ', 'Envoys Ikorodu', 'Envoys Sango', 'Envoys Abule Egba', 'Envoys Everywhere', 'Envoys Ketu'];
const GIFTS = ['Bluetooth Speaker', 'Wireless Earbuds', 'Power Bank', 'Smart Watch', 'Study Bible', 'Branded Hoodie',
  'Branded T-Shirt', 'Water Bottle', 'Coffee Mug', 'Journal & Pen', 'Phone Stand', 'Tote Bag', 'Gift Voucher',
  'Inspirational Book', 'Face Cap', 'Wall Clock', 'Desk Lamp', 'Perfume', 'Snack Hamper'];

function demoApi() {
  const KEY = 'phazewheel.demo-db';
  const seed = () => ({
    settings: { is_open: true, max_spins: 3, win_chance: 0.3, guarantee_each_church: true, event_code: 'ENVOYS2026', admin_pin: 'change-me' },
    churches: CHURCHES.map((name, i) => ({ id: i + 1, name, sort: i + 1 })),
    gifts: GIFTS.map((name, i) => ({ id: i + 1, name, quantity: 1, given: 0, sort: i + 1 })),
    players: [],
    spins: 0,
  });
  let mem = null;
  const load = () => { try { return JSON.parse(local.get(KEY)) || mem || seed(); } catch { return mem || seed(); } };
  const save = (db) => { mem = db; local.set(KEY, JSON.stringify(db)); };
  const ok = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 150));
  const fail = (msg) => Promise.reject(new Error(msg));
  const claimCode = (id) => id.replace(/-/g, '').slice(0, 6).toUpperCase();
  const churchName = (db, id) => db.churches.find((c) => c.id === id).name;

  function state(db, p) {
    const g = db.gifts.find((x) => x.id === p.gift_id);
    return {
      id: p.id, name: p.name, church_id: p.church_id, church: churchName(db, p.church_id),
      spins_used: p.spins_used, max_spins: db.settings.max_spins,
      spins_left: Math.max(db.settings.max_spins - p.spins_used, 0),
      gift: g ? { id: g.id, name: g.name } : null,
      won_at: p.won_at, claim_code: claimCode(p.id),
    };
  }
  // Runs fn with the db if the PIN is right; fn may return a value to resolve with.
  function admin(pin, fn) {
    const db = load();
    if (pin !== db.settings.admin_pin) return fail('Wrong admin PIN.');
    try { return ok(fn(db) ?? null); } catch (e) { return fail(e.message); }
  }

  return {
    isDemo: true,
    getPublicConfig() {
      const s = load().settings;
      return ok({ is_open: s.is_open, max_spins: s.max_spins, code_required: !!s.event_code });
    },
    listChurches: () => ok(load().churches),
    listGifts: () => ok(load().gifts),

    register(name, churchId, deviceId, code) {
      const db = load(), s = db.settings;
      name = String(name || '').replace(/\s+/g, ' ').trim();
      if (!s.is_open) return fail('The wheel is closed right now.');
      if (s.event_code && String(code || '').trim().toUpperCase() !== s.event_code.toUpperCase())
        return fail('Please scan the QR code at the venue to join.');
      if (name.length < 2 || name.length > 60) return fail('Please enter your name (2–60 characters).');
      if (!db.churches.some((c) => c.id === churchId)) return fail('Please select your church.');
      let p = db.players.find((x) => x.device_id === deviceId);
      if (!p) {
        p = { id: crypto.randomUUID(), name, church_id: churchId, device_id: deviceId, spins_used: 0,
          gift_id: null, won_at: null, collected: false };
        db.players.push(p);
        save(db);
      }
      return ok(state(db, p));
    },

    getPlayer(id, deviceId) {
      const db = load();
      const p = db.players.find((x) => x.id === id && x.device_id === deviceId);
      return ok(p ? state(db, p) : null);
    },

    spin(id, deviceId) {
      const db = load(), s = db.settings;
      if (!s.is_open) return fail('The wheel is closed right now.');
      const p = db.players.find((x) => x.id === id && x.device_id === deviceId);
      if (!p) return fail('Player not found. Please register again.');
      if (p.gift_id) return ok({ result: 'already_won', player: state(db, p) });
      if (p.spins_used >= s.max_spins) return ok({ result: 'no_spins', player: state(db, p) });
      const remaining = db.gifts.reduce((n, g) => n + g.quantity - g.given, 0);
      if (remaining <= 0) return ok({ result: 'sold_out', player: state(db, p) });

      const hasWinner = (cid) => db.players.some((w) => w.church_id === cid && w.gift_id);
      const needing = db.churches.filter((c) => !hasWinner(c.id)).length;
      const last = p.spins_used + 1 >= s.max_spins;
      let win;
      if (s.guarantee_each_church && !hasWinner(p.church_id)) win = last || Math.random() < s.win_chance;
      else if (s.guarantee_each_church && remaining <= needing) win = false;
      else win = Math.random() < s.win_chance;

      p.spins_used++;
      db.spins++;
      if (win) {
        const pool = db.gifts.filter((g) => g.quantity > g.given);
        let pick = Math.random() * pool.reduce((n, g) => n + g.quantity - g.given, 0);
        const g = pool.find((x) => (pick -= x.quantity - x.given) < 0) || pool[0];
        g.given++;
        p.gift_id = g.id;
        p.won_at = new Date().toISOString();
        save(db);
        return ok({ result: 'gift', gift_id: g.id, gift_name: g.name, player: state(db, p) });
      }
      save(db);
      return ok({ result: 'spin_again', player: state(db, p) });
    },

    adminDashboard: (pin) => admin(pin, (db) => {
      const s = db.settings;
      return {
        settings: { is_open: s.is_open, max_spins: s.max_spins, win_chance: s.win_chance,
          guarantee_each_church: s.guarantee_each_church, event_code: s.event_code },
        churches: db.churches.map((c) => ({ ...c,
          players: db.players.filter((p) => p.church_id === c.id).length,
          winners: db.players.filter((p) => p.church_id === c.id && p.gift_id).length })),
        gifts: db.gifts,
        winners: db.players.filter((p) => p.gift_id).sort((a, b) => b.won_at.localeCompare(a.won_at)).map((p) => ({
          id: p.id, name: p.name, church: churchName(db, p.church_id),
          gift: db.gifts.find((g) => g.id === p.gift_id).name, won_at: p.won_at,
          collected: p.collected, claim_code: claimCode(p.id) })),
        totals: { players: db.players.length, spins: db.spins,
          prizes_left: db.gifts.reduce((n, g) => n + g.quantity - g.given, 0) },
      };
    }),

    adminUpdateSettings: (pin, upd) => admin(pin, (db) => {
      for (const k of ['is_open', 'max_spins', 'win_chance', 'guarantee_each_church'])
        if (upd[k] !== undefined && upd[k] !== null) db.settings[k] = upd[k];
      if ('event_code' in upd) db.settings.event_code = String(upd.event_code || '').trim() || null;
      save(db);
    }),

    adminSetCollected: (pin, id, v) => admin(pin, (db) => {
      const p = db.players.find((x) => x.id === id);
      if (p) p.collected = v;
      save(db);
    }),

    adminReset: (pin, confirm) => admin(pin, (db) => {
      if (confirm !== 'RESET') throw new Error('Type RESET to confirm.');
      const fresh = seed();
      fresh.settings = db.settings;
      fresh.gifts = db.gifts.map((g) => ({ ...g, given: 0 }));
      save(fresh);
    }),
  };
}

export const api = isDemo ? demoApi() : supabaseApi();
