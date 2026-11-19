import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { api } from '../lib/api.js';
import { getDeviceId, getEventCode, KEYS, local } from '../lib/storage.js';
import Wheel from '../components/Wheel.jsx';
import ResultDialog from '../components/ResultDialog.jsx';

const CLOSED = { emoji: '⏳', title: 'The wheel is closed', body: 'Spinning is paused right now. Check back soon.' };

export default function SpinPage() {
  const [screen, setScreen] = useState('loading'); // loading | scan | message | register | wheel
  const [message, setMessage] = useState(CLOSED);
  const [churches, setChurches] = useState([]);
  const [gifts, setGifts] = useState([]);
  const [player, setPlayer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [spinError, setSpinError] = useState('');
  const [result, setResult] = useState(null);
  const wheelRef = useRef(null);
  const ids = useRef({ device: null, code: null });

  // ---------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    ids.current = { device: getDeviceId(), code: getEventCode() };

    (async () => {
      let config;
      try {
        const [cfg, ch, gf] = await Promise.all([api.getPublicConfig(), api.listChurches(), api.listGifts()]);
        if (cancelled) return;
        config = cfg;
        setChurches(ch);
        setGifts(gf);
      } catch (ex) {
        if (cancelled) return;
        setMessage({ emoji: '📶', title: "Can't reach the wheel",
          body: `Check your internet connection and reload the page. (${ex.message})` });
        setScreen('message');
        return;
      }

      // Returning on the same phone? Pick up where they left off.
      const savedId = local.get(KEYS.player);
      if (savedId) {
        try {
          const p = await api.getPlayer(savedId, ids.current.device);
          if (cancelled) return;
          if (p) {
            if (!config.is_open && !p.gift) { setMessage(CLOSED); setScreen('message'); return; }
            setPlayer(p);
            setScreen('wheel');
            return;
          }
        } catch { /* fall through to registration */ }
        local.del(KEYS.player);
      }

      if (cancelled) return;
      if (!config.is_open) { setMessage(CLOSED); setScreen('message'); }
      else if (config.code_required && !ids.current.code) setScreen('scan');
      else setScreen('register');
    })();

    return () => { cancelled = true; };
  }, []);

  // ---------------------------------------------------------------
  function onRegistered(p) {
    local.set(KEYS.player, p.id);
    setPlayer(p);
    setScreen('wheel');
  }

  async function spin() {
    if (busy || !player) return;
    setResult(null);
    setSpinError('');
    setBusy(true);
    try {
      const res = await api.spin(player.id, ids.current.device);
      if (res.result === 'gift') await wheelRef.current.spinTo((s) => s.type === 'gift' && s.id === res.gift_id);
      if (res.result === 'spin_again') await wheelRef.current.spinTo((s) => s.type === 'again');
      setPlayer(res.player);
      setResult(res);
      if (res.result === 'gift') celebrate();
      // Refresh stock so prizes others have won show as greyed out.
      api.listGifts().then(setGifts).catch(() => {});
    } catch (ex) {
      setSpinError(ex.message);
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------------------
  return (
    <>
      <div className="bg-glow" aria-hidden="true" />
      {api.isDemo && (
        <div className="demo-banner">Demo mode — add your Supabase keys in <code>.env.local</code></div>
      )}

      <main className="app">
        <header className="brand">
          <p className="eyebrow">Envoys</p>
          <h1>Spin <span>&amp;</span> Win</h1>
        </header>

        {screen === 'loading' && (
          <section className="card center">
            <div className="spinner" aria-hidden="true" />
            <p>Getting the wheel ready…</p>
          </section>
        )}

        {screen === 'scan' && (
          <section className="card center">
            <div className="big-emoji" aria-hidden="true">📱</div>
            <h2>Scan to play</h2>
            <p>Please scan the QR code at the venue to join the draw.</p>
            {api.isDemo && (
              <p className="hint">Demo: open this page with <code>?code=ENVOYS2026</code> on the end of the address.</p>
            )}
          </section>
        )}

        {screen === 'message' && (
          <section className="card center">
            <div className="big-emoji" aria-hidden="true">{message.emoji}</div>
            <h2>{message.title}</h2>
            <p>{message.body}</p>
          </section>
        )}

        {screen === 'register' && (
          <RegisterForm churches={churches} ids={ids.current} onRegistered={onRegistered} />
        )}

        {screen === 'wheel' && player && (
          <WheelScreen
            player={player}
            gifts={gifts}
            busy={busy}
            spinError={spinError}
            wheelRef={wheelRef}
            onSpin={spin}
          />
        )}
      </main>

      <ResultDialog result={result} onClose={() => setResult(null)} onSpinAgain={spin} />
    </>
  );
}

// -----------------------------------------------------------------
function RegisterForm({ churches, ids, onRegistered }) {
  const [name, setName] = useState('');
  const [churchId, setChurchId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('Please enter your name.');
    if (!churchId) return setError('Please select your church.');
    setSaving(true);
    try {
      onRegistered(await api.register(name.trim(), Number(churchId), ids.device, ids.code));
    } catch (ex) {
      setError(ex.message);
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <h2>Join the draw</h2>
      <p className="muted">Enter your name and pick your church to get your spins.</p>
      <form onSubmit={submit} noValidate>
        <label htmlFor="nameInput">Your name</label>
        <input id="nameInput" type="text" autoComplete="name" maxLength={60} placeholder="e.g. Grace Adeyemi"
          value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="churchSelect">Your church</label>
        <div className="select-wrap">
          <select id="churchSelect" value={churchId} onChange={(e) => setChurchId(e.target.value)}>
            <option value="" disabled>Select your church</option>
            {churches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" type="submit" disabled={saving}>
          {saving ? 'Joining…' : "Let's spin"}
        </button>
      </form>
    </section>
  );
}

// -----------------------------------------------------------------
function WheelScreen({ player, gifts, busy, spinError, wheelRef, onSpin }) {
  const left = gifts.reduce((n, g) => n + Math.max(g.quantity - g.given, 0), 0);
  const won = !!player.gift;
  const out = !won && player.spins_left <= 0;
  const canSpin = !won && !out && left > 0 && !busy;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  return (
    <section>
      <div className="player-bar">
        <div>
          <p className="player-name">Hi, {player.name}</p>
          <p className="player-church">{player.church}</p>
        </div>
        <div className="pill">{won ? 'Winner 🎉' : `${plural(player.spins_left, 'spin')} left`}</div>
      </div>

      <Wheel ref={wheelRef} gifts={gifts} onSpin={onSpin} disabled={!canSpin} />

      <p className="prizes-left">
        {left > 0 ? `${plural(left, 'prize')} left on the wheel` : 'All prizes have been won'}
      </p>
      {spinError && <p className="error center-text" role="alert">{spinError}</p>}

      {!won && !out && (
        <button className="btn btn-primary btn-big" type="button" onClick={onSpin} disabled={!canSpin}>
          {busy ? 'Spinning…' : player.spins_used > 0 ? 'Spin again' : 'Spin the wheel'}
        </button>
      )}

      {won && (
        <div className="card win-card">
          <p className="eyebrow">You won</p>
          <p className="win-gift">{player.gift.name}</p>
          <p className="muted">Show this screen at the prize desk to collect.</p>
          <div className="claim">Claim code <strong>{player.claim_code}</strong></div>
        </div>
      )}

      {out && (
        <div className="card center done-card">
          <h3>Thanks for playing!</h3>
          <p className="muted">No win this time — God bless you.</p>
        </div>
      )}
    </section>
  );
}

function celebrate() {
  const end = Date.now() + 1600;
  (function frame() {
    confetti({ particleCount: 6, angle: 60, spread: 70, origin: { x: 0 } });
    confetti({ particleCount: 6, angle: 120, spread: 70, origin: { x: 1 } });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
}
