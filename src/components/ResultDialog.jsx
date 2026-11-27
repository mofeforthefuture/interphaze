import { useEffect, useRef } from 'react';

// Pop-up shown after each spin. `result` is what the server's spin() returned.
export default function ResultDialog({ result, onClose, onSpinAgain }) {
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (result && !d.open) d.showModal();
    if (!result && d.open) d.close();
  }, [result]);

  const content = result ? describe(result) : null;

  return (
    <dialog ref={ref} className="result-dialog" onClose={onClose}>
      {content && (
        <div className="result-inner">
          <div className="big-emoji" aria-hidden="true">{content.emoji}</div>
          <h2>{content.title}</h2>
          <p>{content.body}</p>
          {content.code && <p className="claim">Claim code <strong>{content.code}</strong></p>}
          <button
            className="btn btn-primary"
            type="button"
            onClick={content.again ? onSpinAgain : onClose}
          >
            {content.button}
          </button>
        </div>
      )}
    </dialog>
  );
}

function describe({ result, player: p }) {
  if (result === 'win' || result === 'already_won') {
    return {
      emoji: '🎁',
      title: 'Congratulations!',
      body: `Congratulations ${p.name}, you have just won a mystery box. Show this screen at the prize desk to collect it.`,
      code: p.claim_code,
      button: 'Yay!',
    };
  }
  if (result === 'spin_again' && p.spins_left > 0) {
    return {
      emoji: '🔄',
      title: 'Spin again!',
      body: `So close! You have ${p.spins_left} more spin${p.spins_left === 1 ? '' : 's'}.`,
      button: 'Spin again',
      again: true,
    };
  }
  if (result === 'sold_out') {
    return { emoji: '🎉', title: 'All boxes are gone', body: 'Every mystery box has been won. Thank you for joining in!', button: 'OK' };
  }
  return {
    emoji: '🙏',
    title: 'Not this time',
    body: "You've used all your spins. Thanks for playing — God bless you!",
    button: 'OK',
  };
}
