import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { drawWheel, rotationFor, SLICES } from '../lib/wheel.js';

// The wheel only animates. The server picks the result; the page then calls
// ref.spinTo(win) to land on a winning or a "Spin Again" slice.
const Wheel = forwardRef(function Wheel({ onSpin, disabled }, ref) {
  const canvasRef = useRef(null);
  const rotation = useRef(0);

  useEffect(() => {
    const draw = () => drawWheel(canvasRef.current, SLICES);
    draw();
    window.addEventListener('resize', draw);
    document.fonts?.ready.then(draw);
    return () => window.removeEventListener('resize', draw);
  }, []);

  useImperativeHandle(ref, () => ({
    spinTo(win) {
      const options = SLICES.map((s, i) => (s.win === win ? i : -1)).filter((i) => i >= 0);
      const index = options[Math.floor(Math.random() * options.length)];
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const ms = reduced ? 1200 : 5600;
      const turns = reduced ? 1 : 6 + Math.floor(Math.random() * 2);
      rotation.current = rotationFor(index, SLICES.length, rotation.current, turns);
      const canvas = canvasRef.current;
      canvas.style.transition = `transform ${ms}ms cubic-bezier(0.12, 0.72, 0.08, 1)`;
      canvas.style.transform = `rotate(${rotation.current}deg)`;
      return new Promise((resolve) => setTimeout(resolve, ms + 80));
    },
  }), []);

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
