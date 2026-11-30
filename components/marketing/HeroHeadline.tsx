"use client";

import { useEffect, useState } from "react";

const TAGLINE = "One Project. Two Clouds. Smarter Decisions.";
const LINE2 = "Your idea, architected across clouds.";
const SUBHEADING =
  "CloudCut transforms project requirements into AWS and Azure blueprints, compares estimated costs and trade-offs, and helps you choose the architecture that best fits your goals.";

const TYPE_MS = 42;
const LINE_PAUSE_MS = 380;
const SUB_FADE_MS = 450;

export function HeroHeadline() {
  const [taglineLen, setTaglineLen] = useState(0);
  const [line2Len, setLine2Len] = useState(0);
  const [showSub, setShowSub] = useState(false);
  const [phase, setPhase] = useState<"tagline" | "line2" | "done">("tagline");
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduceMotion(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      setTaglineLen(TAGLINE.length);
      setLine2Len(LINE2.length);
      setPhase("done");
      setShowSub(true);
      return;
    }

    if (phase === "tagline") {
      if (taglineLen < TAGLINE.length) {
        const t = window.setTimeout(() => setTaglineLen((n) => n + 1), TYPE_MS);
        return () => window.clearTimeout(t);
      }
      const t = window.setTimeout(() => setPhase("line2"), LINE_PAUSE_MS);
      return () => window.clearTimeout(t);
    }

    if (phase === "line2") {
      if (line2Len < LINE2.length) {
        const t = window.setTimeout(() => setLine2Len((n) => n + 1), TYPE_MS);
        return () => window.clearTimeout(t);
      }
      const t = window.setTimeout(() => {
        setPhase("done");
        setShowSub(true);
      }, SUB_FADE_MS);
      return () => window.clearTimeout(t);
    }

    return undefined;
  }, [phase, taglineLen, line2Len, reduceMotion]);

  const taglineVisible = TAGLINE.slice(0, taglineLen);
  const line2Visible = LINE2.slice(0, line2Len);
  const typing = phase !== "done";
  const line2Typed = phase !== "tagline";
  const architectedStart = LINE2.indexOf("across clouds");
  const line2Before =
    architectedStart >= 0 ? line2Visible.slice(0, Math.min(line2Visible.length, architectedStart)) : line2Visible;
  const line2Accent =
    architectedStart >= 0 && line2Visible.length > architectedStart
      ? line2Visible.slice(architectedStart)
      : "";

  return (
    <div>
      <h1 className="text-[#0f294a]">
        <span className="min-h-[2.75rem] text-3xl font-semibold tracking-tight sm:text-4xl lg:text-[2.5rem] lg:leading-tight">
          <span className="text-[#0b3d6d]">{taglineVisible}</span>
          {phase === "tagline" && typing ? <TypeCursor /> : null}
        </span>

        <span
          className={`mt-3 block min-h-[2.25rem] text-2xl font-semibold tracking-tight text-slate-800 transition-opacity duration-500 sm:text-[1.75rem] lg:mt-4 lg:text-[2rem] lg:leading-snug ${
            line2Typed ? "opacity-100" : "opacity-0"
          }`}
        >
          {line2Typed ? (
            <>
              {line2Before}
              {line2Accent ? (
                <span className="hero-gradient-text">{line2Accent}</span>
              ) : null}
              {phase === "line2" && typing ? <TypeCursor /> : null}
            </>
          ) : null}
        </span>
      </h1>
      <p
        className={`mt-5 max-w-xl text-base leading-relaxed text-slate-600 transition-all duration-700 sm:text-lg ${
          showSub ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
        }`}
      >
        {showSub ? SUBHEADING : "\u00a0"}
      </p>
    </div>
  );
}

function TypeCursor() {
  return (
    <span
      className="hero-type-cursor ml-0.5 inline-block w-[2px] align-middle"
      aria-hidden
    />
  );
}