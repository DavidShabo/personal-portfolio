"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MIN_DRAW } from "./gesture";
import type { IntroHandle, Phase } from "./scene";

const SEEN_KEY = "intro-seen";
export const REPLAY_EVENT = "intro:replay";

interface Props {
  name: string;
  tagline: string;
}

/**
 * Full-screen intro shown on a first visit. Whether it plays is decided
 * before first paint by the inline script in app/layout.tsx, which sets
 * <html data-intro="play"> (or "skip"); the CSS shows or hides this
 * overlay from that attribute, so returning visitors never see a flicker.
 */
export default function Intro({ name, tagline }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const meterRef = useRef<HTMLSpanElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("greet");
  const [drawn, setDrawn] = useState(false);
  const [run, setRun] = useState(0);
  const finishRef = useRef<(withFlash: boolean) => void>(() => {});

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.intro !== "play") return;
    const canvas = canvasRef.current;
    const flash = flashRef.current;
    if (!canvas || !flash) return;

    let handle: IntroHandle | null = null;
    let cancelled = false;
    let finished = false;

    const finish = (withFlash: boolean) => {
      if (finished) return;
      finished = true;
      try {
        localStorage.setItem(SEEN_KEY, "1");
      } catch {}
      window.scrollTo(0, 0);
      if (withFlash) {
        flash.style.transition = "none";
        flash.style.opacity = "1";
      }
      root.dataset.intro = "done";
      // next frame: let the flash melt away over the portfolio
      requestAnimationFrame(() => {
        flash.style.transition = "opacity 1.6s ease-out";
        flash.style.opacity = "0";
        handle?.dispose();
        handle = null;
      });
    };
    finishRef.current = finish;

    flash.style.transition = "none";
    flash.style.opacity = "0";

    import("./scene")
      .then(({ createIntro }) => {
        if (cancelled || finished) return;
        handle = createIntro(canvas, {
          onPhase: (p) => setPhase(p),
          onDraw: (amount) => {
            if (meterRef.current) {
              meterRef.current.style.transform = `scaleX(${amount.toFixed(3)})`;
            }
            setDrawn(amount >= MIN_DRAW);
          },
          onFlash: (amount) => {
            flash.style.opacity = amount.toFixed(3);
          },
          onDone: () => finish(true),
          onNudge: (kind) => {
            const hint = hintRef.current;
            if (!hint?.animate) return;
            const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            if (kind === "short" && !calm) {
              // a short shake: that draw was too small to shoot
              hint.animate(
                [{ translate: "0" }, { translate: "-7px" }, { translate: "6px" }, { translate: "-3px" }, { translate: "0" }],
                { duration: 380, easing: "ease-out" },
              );
            } else {
              // a slow pulse: here is what to do
              hint.animate([{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }], {
                duration: 1800,
                easing: "ease-in-out",
              });
            }
          },
        });
        root.dataset.introReady = "1";
      })
      .catch((err) => {
        // no WebGL, or the scene failed to build: go straight to the portfolio
        if (process.env.NODE_ENV !== "production") console.error("Intro failed to start", err);
        finish(false);
      });

    return () => {
      cancelled = true;
      handle?.dispose();
      delete root.dataset.introReady;
    };
  }, [run]);

  useEffect(() => {
    const replay = () => {
      window.scrollTo(0, 0);
      document.documentElement.dataset.intro = "play";
      setPhase("greet");
      setDrawn(false);
      setRun((n) => n + 1);
    };
    window.addEventListener(REPLAY_EVENT, replay);
    return () => window.removeEventListener(REPLAY_EVENT, replay);
  }, []);

  const skip = useCallback(() => finishRef.current(false), []);

  const greeting = phase === "greet" || phase === "pan";
  const aiming = phase === "aim";

  return (
    <>
      <div className="intro" aria-label="Intro: shoot the arrow into the sun to enter">
        <canvas ref={canvasRef} className="intro-canvas" />

        <div className={`intro-greeting ${greeting ? "is-on" : ""}`}>
          <p className="intro-hello">Hi, I&rsquo;m</p>
          <p className="intro-name">{name}</p>
          <p className="intro-tagline">{tagline}</p>
        </div>

        <div ref={hintRef} className={`intro-hint ${aiming ? "is-on" : ""}`} aria-live="polite">
          <p className="intro-hint-title">{drawn ? "Release" : "Draw the bow"}</p>
          <p className="intro-hint-sub">
            {drawn ? "Let go to shoot toward the sun" : "Drag back and release, or hold Space"}
          </p>
          <span className="intro-meter">
            <span ref={meterRef} className="intro-meter-fill" />
          </span>
        </div>

        <button type="button" className="intro-skip" onClick={skip}>
          Skip intro
        </button>
      </div>
      <div ref={flashRef} className="intro-flash" aria-hidden="true" />
    </>
  );
}
