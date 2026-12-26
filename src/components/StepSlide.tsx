import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * One step of a page at a time (Quick Find; founder, 16 Dec: no pop-up when a page opens). The next step
 * slides in from the right and an earlier one from the left, like changing page with the menu. Phones that ask for less
 * motion get no slide (index.css). The slide's class comes off when it ends, so showing a hidden page again doesn't replay it.
 * Focus goes to the new step's heading, because the button just tapped is gone; that never opens the keyboard.
 */
export function StepSlide({ step, slideIn = false, className = '', children }: {
  /** A later step has a higher number. */
  step: number;
  /** Slide the first step in too, for a page that doesn't get the menu's own slide. */
  slideIn?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [at, setAt] = useState(step);
  const [slide, setSlide] = useState(slideIn ? 'animate-slide-right' : '');
  if (step !== at) {
    setAt(step);
    setSlide(step > at ? 'animate-slide-right' : 'animate-slide-left');
  }
  const box = useRef<HTMLDivElement>(null);
  const focused = useRef(slideIn ? null : step);
  useEffect(() => {
    if (focused.current === step) return;
    focused.current = step;
    const heading = box.current?.querySelector<HTMLElement>('h1') ?? box.current?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [step]);
  return <div key={step} ref={box} className={`${slide} ${className}`.trim()}
    onAnimationEnd={(e) => { if (e.target === e.currentTarget) setSlide(''); }}>{children}</div>;
}
