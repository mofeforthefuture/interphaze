import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../lib/api.js';
import { KEYS, session } from '../lib/storage.js';
import '../styles/admin.css';

const REFRESH_MS = 8000;

export default function AdminPage() {
  const [pin, setPin] = useState(null);
  const [data, setData] = useState(null);
  const [gateError, setGateError] = useState('');

  const unlock = useCallback(async (p) => {
    const d = await api.adminDashboard(p);
    session.set(KEYS.adminPin, p);
    setData(d);
    setPin(p);
  }, []);

  const refresh = useCallback(async () => {
    if (!pin) return;
    try { setData(await api.adminDashboard(pin)); } catch { /* keep last data */ }
  }, [pin]);

  // Stay unlocked across reloads in this tab.
  useEffect(() => {
    const saved = session.get(KEYS.adminPin);
    if (saved) unlock(saved).catch(() => session.del(KEYS.adminPin));
  }, [unlock]);

  useEffect(() => {
    if (!pin) return undefined;
    const t = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(t);
  }, [pin, refresh]);

  function lock() {
    session.del(KEYS.adminPin);
    setPin(null);
    setData(null);
  }

  return (
    <>
      {api.isDemo && <div className="demo-banner">Demo mode — admin PIN is <code>change-me</code></div>}
      {!pin || !data
        ? <PinGate error={gateError} onSubmit={(p) => { setGateError(''); unlock(p).catch((ex) => setGateError(ex.message)); }} />
        : <Dashboard pin={pin} data={data} refresh={refresh} onLock={lock} />}
    </>
  );
}

// -----------------------------------------------------------------
function PinGate({ error, onSubmit }) {
  const [value, setValue] = useState('');
  return (
    <main className="app">
      <header className="brand">
        <p className="eyebrow">Envoys</p>
        <h1>Admin</h1>
      </header>
      <form className="card" onSubmit={(e) => { e.preventDefault(); onSubmit(value); }}>
        <label htmlFor="pinInput">Admin PIN</label>
        <input id="pinInput" type="password" autoComplete="current-password" value={value}
          onChange={(e) => setValue(e.target.value)} required />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" type="submit">Open dashboard</button>
      </form>
    </main>
  );
}

// -----------------------------------------------------------------
function Dashboard({ pin, data, refresh, onLock }) {
  const { settings, churches, gifts, winners, totals } = data;

  return (
    <main className="admin">
      <header className="admin-head">
        <div>
          <p className="eyebrow">Envoys · Spin &amp; Win</p>
          <h1 className="admin-title">Dashboard</h1>
        </div>
        <div className="head-actions">
          <span className={`status ${settings.is_open ? 'on' : 'off'}`}>{settings.is_open ? 'Open' : 'Closed'}</span>
          <button className="btn-ghost" type="button" onClick={onLock}>Lock</button>
        </div>
      </header>

      <section className="stats">
        <Stat value={totals.players} label="Players" />
        <Stat value={totals.spins} label="Spins" />
        <Stat value={winners.length} label="Winners" />
        <Stat value={totals.prizes_left} label="Prizes left" />
      </section>

      <div className="grid">
        <section className="panel">
          <h2>Churches</h2>
          <p className="muted small">Every church gets at least one winner while “guarantee” is on.</p>
          <table className="tbl">
            <thead><tr><th>Church</th><th className="num">Players</th><th className="num">Winners</th><th /></tr></thead>
            <tbody>
              {churches.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td className="num">{c.players}</td>
                  <td className="num">{c.winners}</td>
                  <td className="num">
                    {c.winners > 0 ? <span className="tag ok">✓ won</span>
                      : c.players > 0 ? <span className="tag wait">waiting</span>
                        : <span className="tag none">no players</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>Prizes</h2>
          <table className="tbl">
            <thead><tr><th>Gift</th><th className="num">Given</th><th className="num">Left</th></tr></thead>
            <tbody>
              {gifts.map((g) => (
                <tr key={g.id} className={g.quantity - g.given <= 0 ? 'gone' : ''}>
                  <td>{g.name}</td>
                  <td className="num">{g.given}</td>
                  <td className="num">{g.quantity - g.given}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <WinnersPanel pin={pin} winners={winners} refresh={refresh} />
        <SettingsPanel pin={pin} settings={settings} refresh={refresh} />
        <QrPanel eventCode={settings.event_code} />
        <ResetPanel pin={pin} refresh={refresh} />
      </div>
    </main>
  );
}

function Stat({ value, label }) {
  return <div className="stat"><span>{value}</span><small>{label}</small></div>;
}

// -----------------------------------------------------------------
function WinnersPanel({ pin, winners, refresh }) {
  const time = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

  async function toggle(w, checked) {
    try { await api.adminSetCollected(pin, w.id, checked); await refresh(); }
    catch (ex) { alert(ex.message); }
  }

  return (
    <section className="panel wide">
      <h2>Winners</h2>
      <p className="muted small">Tick “Collected” when the person picks up their prize. Match the claim code on their phone.</p>
      {winners.length === 0 ? <p className="muted small">No winners yet.</p> : (
        <div className="tbl-scroll">
          <table className="tbl">
            <thead><tr><th>Name</th><th>Church</th><th>Gift</th><th>Code</th><th>Time</th><th>Collected</th></tr></thead>
            <tbody>
              {winners.map((w) => (
                <tr key={w.id}>
                  <td>{w.name}</td>
                  <td>{w.church}</td>
                  <td>{w.gift}</td>
                  <td><code>{w.claim_code}</code></td>
                  <td>{time(w.won_at)}</td>
                  <td className="num">
                    <input type="checkbox" checked={w.collected} aria-label={`Collected by ${w.name}`}
                      onChange={(e) => toggle(w, e.target.checked)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// -----------------------------------------------------------------
function SettingsPanel({ pin, settings, refresh }) {
  const fromServer = () => ({
    is_open: settings.is_open,
    guarantee_each_church: settings.guarantee_each_church,
    max_spins: String(settings.max_spins),
    win_chance: String(Math.round(Number(settings.win_chance) * 100)),
    event_code: settings.event_code || '',
  });
  const [form, setForm] = useState(fromServer);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState({ text: '', ok: true });

  // Follow the server while the admin isn't editing.
  useEffect(() => { if (!dirty) setForm(fromServer()); }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => {
    setDirty(true);
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  };

  async function save(e) {
    e.preventDefault();
    const spins = parseInt(form.max_spins, 10);
    const chance = parseInt(form.win_chance, 10);
    if (!(spins >= 1 && spins <= 100) || !(chance >= 1 && chance <= 100)) {
      setMsg({ text: 'Spins must be 1–100 and win chance 1–100%.', ok: false });
      return;
    }
    try {
      await api.adminUpdateSettings(pin, {
        is_open: form.is_open,
        guarantee_each_church: form.guarantee_each_church,
        max_spins: spins,
        win_chance: chance / 100,
        event_code: form.event_code.trim(),
      });
      setDirty(false);
      setMsg({ text: 'Saved.', ok: true });
      await refresh();
    } catch (ex) {
      setMsg({ text: ex.message, ok: false });
    }
  }

  return (
    <section className="panel">
      <h2>Settings</h2>
      <form className="settings" onSubmit={save}>
        <label className="toggle">
          <input type="checkbox" checked={form.is_open} onChange={set('is_open')} />
          <span>Wheel is open for spinning</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={form.guarantee_each_church} onChange={set('guarantee_each_church')} />
          <span>Guarantee a winner from every church</span>
        </label>
        <label htmlFor="setSpins">Spins per person</label>
        <input id="setSpins" type="number" min="1" max="100" value={form.max_spins} onChange={set('max_spins')} />
        <label htmlFor="setChance">Win chance per spin (%)</label>
        <input id="setChance" type="number" min="1" max="100" value={form.win_chance} onChange={set('win_chance')} />
        <label htmlFor="setCode">Event code (in the QR link — leave empty to allow anyone with the link)</label>
        <input id="setCode" type="text" maxLength={40} value={form.event_code} onChange={set('event_code')} />
        {msg.text && <p className={`small ${msg.ok ? 'ok-text' : 'error'}`} role="status">{msg.text}</p>}
        <button className="btn btn-primary" type="submit">Save settings</button>
      </form>
    </section>
  );
}

// -----------------------------------------------------------------
function QrPanel({ eventCode }) {
  const [base, setBase] = useState(`${window.location.origin}/`);

  let url = base;
  try {
    const u = new URL(base);
    if (eventCode) u.searchParams.set('code', eventCode); else u.searchParams.delete('code');
    url = u.href;
  } catch { /* leave as typed */ }

  function print() {
    document.body.classList.add('print-qr');
    window.print();
    setTimeout(() => document.body.classList.remove('print-qr'), 500);
  }

  return (
    <section className="panel" id="qrPanel">
      <h2>QR code</h2>
      <p className="muted small">Print this and place it at the venue. Scanning opens the wheel with the event code.</p>
      <label htmlFor="qrBase">Wheel page address</label>
      <input id="qrBase" type="url" value={base} onChange={(e) => setBase(e.target.value)} />
      <div id="qrPoster" className="qr-poster">
        <p className="qr-eyebrow">Envoys</p>
        <p className="qr-title">Scan · Spin · Win</p>
        <div className="qr-box">
          <QRCodeSVG value={url} size={512} level="M" marginSize={0} />
        </div>
        <p className="qr-url">{url}</p>
      </div>
      <button className="btn btn-primary" type="button" onClick={print}>Print QR poster</button>
    </section>
  );
}

// -----------------------------------------------------------------
function ResetPanel({ pin, refresh }) {
  const [confirmText, setConfirmText] = useState('');

  async function reset() {
    if (confirmText.trim() !== 'RESET') { alert('Type RESET in the box to confirm.'); return; }
    if (!window.confirm('This deletes all players, spins and winners. Continue?')) return;
    try { await api.adminReset(pin, 'RESET'); setConfirmText(''); await refresh(); }
    catch (ex) { alert(ex.message); }
  }

  return (
    <section className="panel danger-zone">
      <h2>Reset</h2>
      <p className="muted small">Deletes every player and spin and puts all prizes back. Use it after a test run, before the real event.</p>
      <label htmlFor="resetConfirm">Type RESET to confirm</label>
      <input id="resetConfirm" type="text" autoComplete="off" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
      <button className="btn btn-danger" type="button" onClick={reset}>Reset everything</button>
    </section>
  );
}
