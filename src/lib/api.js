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

  return {
    isDemo: false,
    getPublicConfig: () => rpc('get_public_config'),
    async listChurches() {
      const { data, error } = await client.from('churches').select('id,name,sort').order('sort').order('id');
      if (error) throw new Error(error.message);
      return data;
    },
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
const CHURCHES = ['HQ', 'Ikeja', 'VI', 'Yaba', 'Igando', 'Ajah', 'Sango', 'Abule-Egba', 'Oja-Oba', 'Iju-Ishaga',
  'Ikorodu', 'Lotto', 'Capetown'].map((b) => `Envoys ${b}`);
const CODES = 'I001 N001 T001 E001 R001 P001 H001 A001 Z001 E002 C001 O001 M001 M002 U001 N002 I002 T002 Y001'.split(' ');

function demoApi() {
  const KEY = 'phazewheel.demo-db.v3';
  const seed = () => ({
    settings: { is_open: true, max_spins: 3, win_chance: 0.3, guarantee_each_church: true, event_code: 'ENVOYS2026', admin_pin: 'change-me' },
    churches: CHURCHES.map((name, i) => ({ id: i + 1, name, sort: i + 1 })),
    codes: CODES.map((code, i) => ({ seq: i + 1, code, player_id: null, won_at: null })),
    players: [],
    spins: 0,
  });
  let mem = null;
  const load = () => { try { return JSON.parse(local.get(KEY)) || mem || seed(); } catch { return mem || seed(); } };
  const save = (db) => { mem = db; local.set(KEY, JSON.stringify(db)); };
  const ok = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 150));
  const fail = (msg) => Promise.reject(new Error(msg));
  const prizesLeft = (db) => db.codes.filter((c) => !c.player_id).length;
  const codeOf = (db, pid) => db.codes.find((c) => c.player_id === pid);
  const churchHasWinner = (db, cid) =>
    db.codes.some((c) => c.player_id && db.players.find((p) => p.id === c.player_id)?.church_id === cid);

  function state(db, p) {
    const cc = codeOf(db, p.id);
    return {
      id: p.id, name: p.name, church_id: p.church_id,
      church: db.churches.find((c) => c.id === p.church_id).name,
      spins_used: p.spins_used, max_spins: db.settings.max_spins,
      spins_left: Math.max(db.settings.max_spins - p.spins_used, 0),
      won: !!cc, claim_code: cc ? cc.code : null, won_at: cc ? cc.won_at : null,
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
      const db = load(), s = db.settings;
      return ok({ is_open: s.is_open, max_spins: s.max_spins, code_required: !!s.event_code, prizes_left: prizesLeft(db) });
    },
    listChurches: () => ok(load().churches),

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
        p = { id: crypto.randomUUID(), name, church_id: churchId, device_id: deviceId, spins_used: 0, collected: false };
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
      const reply = (result, extra = {}) => ok({ result, prizes_left: prizesLeft(db), player: state(db, p), ...extra });
      if (codeOf(db, p.id)) return reply('already_won');
      if (p.spins_used >= s.max_spins) return reply('no_spins');
      const remaining = prizesLeft(db);
      if (remaining <= 0) return reply('sold_out');

      const needing = db.churches.filter((c) => !churchHasWinner(db, c.id)).length;
      const last = p.spins_used + 1 >= s.max_spins;
      let win;
      if (s.guarantee_each_church && !churchHasWinner(db, p.church_id)) win = last || Math.random() < s.win_chance;
      else if (s.guarantee_each_church && remaining <= needing) win = false;
      else win = Math.random() < s.win_chance;

      p.spins_used++;
      db.spins++;
      if (win) {
        const cc = db.codes.find((c) => !c.player_id);
        cc.player_id = p.id;
        cc.won_at = new Date().toISOString();
        save(db);
        return reply('win', { claim_code: cc.code });
      }
      save(db);
      return reply('spin_again');
    },

    adminDashboard: (pin) => admin(pin, (db) => {
      const s = db.settings;
      return {
        settings: { is_open: s.is_open, max_spins: s.max_spins, win_chance: s.win_chance,
          guarantee_each_church: s.guarantee_each_church, event_code: s.event_code },
        churches: db.churches.map((c) => {
          const ps = db.players.filter((p) => p.church_id === c.id);
          return { ...c, players: ps.length, winners: ps.filter((p) => codeOf(db, p.id)).length };
        }),
        codes: db.codes.map((cc) => {
          const p = db.players.find((x) => x.id === cc.player_id);
          return { seq: cc.seq, code: cc.code, player_id: p?.id ?? null, name: p?.name ?? null,
            church: p ? db.churches.find((c) => c.id === p.church_id).name : null,
            won_at: cc.won_at, collected: !!p?.collected };
        }),
        totals: { players: db.players.length, spins: db.spins,
          winners: db.codes.filter((c) => c.player_id).length, prizes_left: prizesLeft(db) },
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
      save(fresh);
    }),
  };
}

export const api = isDemo ? demoApi() : supabaseApi();
