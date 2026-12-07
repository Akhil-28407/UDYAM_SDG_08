import { useEffect, useRef, useState } from "react";

const WORD = "udyam";

/**
 * Post-sign-in intro: the UDYAM mark draws itself, the wordmark types in with a greeting,
 * then a circular window opens from the logo to reveal the workspace underneath.
 * Click, Enter, Space or Escape skips it; reduced-motion users get a short fade.
 */
export function LogoReveal({ greeting, onReveal, onDone }: { greeting: string; onReveal?: () => void; onDone: () => void }) {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [phase, setPhase] = useState<"play" | "reveal">("play");
  const done = useRef(false);

  // Tell the shell the moment the window starts opening, so the workspace can rise into it.
  useEffect(() => { if (phase === "reveal") onReveal?.(); }, [phase, onReveal]);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };

  useEffect(() => {
    const revealAt = reduced ? 350 : 2100;
    const endAt = reduced ? 700 : 3000;
    const t1 = window.setTimeout(() => setPhase("reveal"), revealAt);
    const t2 = window.setTimeout(finish, endAt);
    const onKey = (e: KeyboardEvent) => { if (["Escape", "Enter", " "].includes(e.key)) { setPhase("reveal"); window.setTimeout(finish, 650); } };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); window.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const skip = () => { setPhase("reveal"); window.setTimeout(finish, 650); };

  return (
    <div className={`intro ${phase} ${reduced ? "reduced" : ""}`} role="status" aria-live="polite" onClick={skip}>
      <span className="sr-only">{greeting}</span>
      <div className="intro-grid" aria-hidden="true" />
      <div className="intro-center" aria-hidden="true">
        <div className="intro-mark">
          <svg viewBox="0 0 120 120">
            <defs>
              <linearGradient id="intro-g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--brand-500)" />
                <stop offset="1" stopColor="var(--brand-800)" />
              </linearGradient>
            </defs>
            <circle className="intro-ring" cx="60" cy="60" r="56" />
            <circle className="intro-fill" cx="60" cy="60" r="50" fill="url(#intro-g)" />
            <path className="intro-u" d="M40 34v26a20 20 0 0 0 40 0V34" />
            <path className="intro-stem" d="M60 60v24" />
            <circle className="intro-dot" cx="94" cy="94" r="7" />
          </svg>
          <span className="intro-pulse" />
        </div>
        <div className="intro-word">
          {WORD.split("").map((ch, i) => <span key={i} style={{ animationDelay: `${1.05 + i * 0.07}s` }}>{ch}</span>)}
          <span className="intro-word-dot" style={{ animationDelay: `${1.05 + WORD.length * 0.07}s` }}>.</span>
        </div>
        <p className="intro-greet">{greeting}</p>
        <div className="intro-bar"><i /></div>
      </div>
      <button type="button" className="intro-skip" onClick={e => { e.stopPropagation(); skip(); }}>Skip</button>
    </div>
  );
}
