"use client";

import { useEffect, useRef, type ReactNode } from "react";

const SPEED_PX_PER_S = 24;
const RESUME_AFTER_MS = 4000;

// A horizontally scrollable row that glides on its own (homepage category row on phones).
// The items are rendered twice so the loop is seamless: past the first copy, it jumps back by
// exactly one copy's width, which looks continuous. The second copy is aria-hidden and inert,
// so screen readers and keyboard users meet each category once. It pauses while touched or
// focused and for a few seconds after, when off screen or in a background tab, and never moves
// for visitors who ask their device to reduce motion. Swiping by hand works as before.
export function AutoScrollRow({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    const copy = copyRef.current;
    if (!el || !copy) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let pausedUntil = 0;
    let held = false;
    let visible = true;
    let last = performance.now();
    let pos = el.scrollLeft;
    let raf = 0;
    // One loop = distance from the first item to its copy (gaps included). The copy wrapper is
    // display: contents, so its children are measured, not the wrapper.
    const period = () => {
      const a = el.firstElementChild as HTMLElement | null;
      const b = copy.firstElementChild as HTMLElement | null;
      return a && b ? b.getBoundingClientRect().left - a.getBoundingClientRect().left : 0;
    };

    const pause = () => {
      held = true;
    };
    const release = () => {
      held = false;
      pausedUntil = performance.now() + RESUME_AFTER_MS;
      pos = el.scrollLeft;
    };
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      if (!held && visible && !document.hidden && now > pausedUntil) {
        const loop = period();
        pos += (SPEED_PX_PER_S * dt) / 1000;
        if (loop > 0 && pos >= loop) pos -= loop;
        el.scrollLeft = pos;
      } else if (held || now <= pausedUntil) {
        // Keep the loop seamless after a manual swipe into the second copy.
        const loop = period();
        if (!held && loop > 0 && el.scrollLeft >= loop) el.scrollLeft -= loop;
        pos = el.scrollLeft;
      }
      raf = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(el);
    el.addEventListener("pointerdown", pause);
    el.addEventListener("touchstart", pause, { passive: true });
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("touchend", release);
    el.addEventListener("wheel", release, { passive: true });
    el.addEventListener("focusin", pause);
    el.addEventListener("focusout", release);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      el.removeEventListener("pointerdown", pause);
      el.removeEventListener("touchstart", pause);
      el.removeEventListener("pointerup", release);
      el.removeEventListener("pointercancel", release);
      el.removeEventListener("touchend", release);
      el.removeEventListener("wheel", release);
      el.removeEventListener("focusin", pause);
      el.removeEventListener("focusout", release);
    };
  }, []);

  return (
    <div ref={ref} data-testid="auto-scroll-row" className={className}>
      {children}
      <div ref={copyRef} aria-hidden inert className="contents">
        {children}
      </div>
    </div>
  );
}
