import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { buildSegments, drawWheel, rotationFor } from '../lib/wheel.js';

// The wheel only animates. The server picks the result; the page then calls
// ref.spinTo(match) to land on a slice that matches it.
const Wheel = forwardRef(function Wheel({ gifts, onSpin, disabled }, ref) {
  const canvasRef = useRef(null);
  const rotation = useRef(0);
  const segments = useMemo(() => buildSegments(gifts), [gifts]);

  useEffect(() => {
    const draw = () => drawWheel(canvasRef.current, segments);
    draw();
    window.addEventListener('resize', draw);
    document.fonts?.ready.then(draw);
    return () => window.removeEventListener('resize', draw);
  }, [segments]);

  useImperativeHandle(ref, () => ({
    spinTo(match) {
      const options = segments.map((s, i) => (match(s) ? i : -1)).filter((i) => i >= 0);
      if (!options.length) return Promise.resolve();
      const index = options[Math.floor(Math.random() * options.length)];
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const ms = reduced ? 1200 : 5600;
      const turns = reduced ? 1 : 6 + Math.floor(Math.random() * 2);
      rotation.current = rotationFor(index, segments.length, rotation.current, turns);
      const canvas = canvasRef.current;
      canvas.style.transition = `transform ${ms}ms cubic-bezier(0.12, 0.72, 0.08, 1)`;
      canvas.style.transform = `rotate(${rotation.current}deg)`;
      return new Promise((resolve) => setTimeout(resolve, ms + 80));
    },
  }), [segments]);

  return (
    <div className="wheel-wrap">
      <div className="pointer" aria-hidden="true" />
      <div className="wheel-clip">
        <canvas ref={canvasRef} className="wheel" role="img" aria-label="Prize wheel" />
      </div>
      <button className="hub" type="button" onClick={onSpin} disabled={disabled} aria-label="Spin the wheel">
        SPIN
      </button>
    </div>
  );
});

export default Wheel;
