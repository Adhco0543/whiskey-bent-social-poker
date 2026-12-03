'use client';
import { useEffect, useState } from 'react';

const SUIT: Record<string, { g: string; two: string; four: string; name: string }> = {
  s: { g: '♠', two: '#1b1410', four: '#1b1410', name: 'spades' },
  h: { g: '♥', two: '#c0261b', four: '#c0261b', name: 'hearts' },
  d: { g: '♦', two: '#c0261b', four: '#1f5fbf', name: 'diamonds' },
  c: { g: '♣', two: '#1b1410', four: '#1d7a3a', name: 'clubs' },
};
const RANK_NAME: Record<string, string> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10' };

const SIZES = {
  xs: 'w-[26px] h-[36px] text-[11px]',
  sm: 'w-[34px] h-[48px] text-[13px] sm:w-[38px] sm:h-[54px] sm:text-[14px]',
  md: 'w-[44px] h-[62px] text-[16px] sm:w-[58px] sm:h-[82px] sm:text-[20px]',
  lg: 'w-[50px] h-[70px] text-[18px] sm:w-[60px] sm:h-[84px] sm:text-[21px]',
};

export function useFourColor() {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(localStorage.getItem('wb4c') === '1'); const f = () => setOn(localStorage.getItem('wb4c') === '1'); window.addEventListener('wb4c', f); return () => window.removeEventListener('wb4c', f); }, []);
  const toggle = () => { localStorage.setItem('wb4c', on ? '0' : '1'); window.dispatchEvent(new Event('wb4c')); };
  return [on, toggle] as const;
}

export function PlayingCard({ card, size = 'md', fourColor = false, dim = false, animate = true }: { card?: string | null; size?: keyof typeof SIZES; fourColor?: boolean; dim?: boolean; animate?: boolean }) {
  if (!card) return <span className={`pcard back ${SIZES[size]} ${animate ? 'deal-in' : ''}`} aria-label="Face-down card" />;
  const s = SUIT[card[1]];
  const r = card[0] === 'T' ? '10' : card[0];
  return (
    <span className={`pcard ${SIZES[size]} ${animate ? 'deal-in' : ''} ${dim ? 'opacity-45' : ''}`} style={{ color: fourColor ? s.four : s.two }} aria-label={`${RANK_NAME[card[0]] ?? card[0]} of ${s.name}`} role="img">
      <span className="absolute left-[0.22em] top-[0.08em] leading-none tracking-tighter">{r}</span>
      <span className="absolute left-[0.24em] top-[1.05em] leading-none text-[0.8em]">{s.g}</span>
      <span className="absolute right-[0.14em] bottom-[0.02em] leading-none text-[1.45em]">{s.g}</span>
    </span>
  );
}
