import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';

const MATH_PROBLEMS = [
  { id: 1, prompt: '4 + 3', answer: 7 },
  { id: 2, prompt: '9 - 2', answer: 7 },
  { id: 3, prompt: '6 + 5', answer: 11 },
  { id: 4, prompt: '12 - 4', answer: 8 },
  { id: 5, prompt: '7 + 8', answer: 15 },
  { id: 6, prompt: '15 - 6', answer: 9 },
  { id: 7, prompt: '8 + 4', answer: 12 },
  { id: 8, prompt: '14 - 5', answer: 9 },
  { id: 9, prompt: '9 + 6', answer: 15 },
  { id: 10, prompt: '11 - 3', answer: 8 }
];

function shuffleProblems(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Simple shuffled addition/subtraction human verification widget for login forms.
 */
export default function HumanCheck({ onVerifiedChange, resetSignal = 0 }) {
  const [deck, setDeck] = useState(() => shuffleProblems(MATH_PROBLEMS));
  const [index, setIndex] = useState(0);
  const [userInput, setUserInput] = useState('');

  const current = deck[index] || MATH_PROBLEMS[0];
  const parsed = Number(userInput.trim());
  const isMatch = userInput.trim() !== '' && Number.isFinite(parsed) && parsed === current.answer;

  const handleShuffleNext = () => {
    if (index + 1 < deck.length) {
      setIndex(index + 1);
    } else {
      setDeck(shuffleProblems(MATH_PROBLEMS));
      setIndex(0);
    }
    setUserInput('');
  };

  useEffect(() => {
    if (resetSignal > 0) {
      setDeck(shuffleProblems(MATH_PROBLEMS));
      setIndex(0);
      setUserInput('');
    }
  }, [resetSignal]);

  useEffect(() => {
    if (onVerifiedChange) {
      onVerifiedChange(isMatch);
    }
  }, [isMatch, onVerifiedChange]);

  return (
    <div
      style={{
        padding: '0.85rem 1rem',
        borderRadius: 'var(--radius-md)',
        border: `1px solid ${isMatch ? 'var(--diu-success-border)' : 'var(--diu-border)'}`,
        background: isMatch ? 'var(--diu-success-subtle)' : '#F8FAFC',
        marginBottom: '1rem',
        transition: 'border-color 180ms ease, background-color 180ms ease'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.55rem' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', fontWeight: 700, color: isMatch ? 'var(--diu-success-text)' : 'var(--diu-navy)' }}>
          <ShieldCheck size={15} color={isMatch ? 'var(--diu-success)' : 'var(--diu-primary)'} />
          Digital Human Check
        </span>
        <button
          type="button"
          onClick={handleShuffleNext}
          title="Shuffle new question"
          aria-label="Shuffle new math question"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            fontSize: '0.74rem',
            fontWeight: 600,
            color: 'var(--diu-text-muted)',
            padding: '0.15rem 0.4rem',
            borderRadius: 'var(--radius-sm)'
          }}
        >
          <RefreshCw size={13} />
          New Question
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
        <div
          style={{
            padding: '0.5rem 0.85rem',
            borderRadius: 'var(--radius-sm)',
            background: '#FFFFFF',
            border: '1px solid var(--diu-border)',
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            fontSize: '0.95rem',
            color: '#0F172A',
            whiteSpace: 'nowrap',
            userSelect: 'none'
          }}
        >
          {current.prompt} = ?
        </div>
        <input
          type="text"
          inputMode="numeric"
          className="form-control"
          placeholder="Answer"
          aria-label={`Solve ${current.prompt}`}
          value={userInput}
          onChange={(e) => setUserInput(e.target.value)}
          style={{ flex: 1 }}
          required
        />
      </div>
    </div>
  );
}
