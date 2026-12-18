"use client";

import Image from "next/image";
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

type MotionState = {
  curNx: number;
  curNy: number;
  curPx: number;
  curPy: number;
  curHover: number;
  targetNx: number;
  targetNy: number;
  targetPx: number;
  targetPy: number;
  targetHover: number;
  rafId: number | null;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function HeroArtisanPortrait() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const planeRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<MotionState>({
    curNx: 0,
    curNy: 0,
    curPx: 50,
    curPy: 45,
    curHover: 0,
    targetNx: 0,
    targetNy: 0,
    targetPx: 50,
    targetPy: 45,
    targetHover: 0,
    rafId: null,
  });

  const applyVars = (el: HTMLDivElement, s: MotionState) => {
    el.style.setProperty("--rx", `${(-s.curNy * 12).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${(s.curNx * 15).toFixed(2)}deg`);
    el.style.setProperty("--tx", `${(s.curNx * 12).toFixed(2)}px`);
    el.style.setProperty("--ty", `${(Math.max(0, s.curNy * 4) + s.curHover * 4).toFixed(2)}px`);
    el.style.setProperty("--tz", `${(s.curHover * 28).toFixed(1)}px`);
    el.style.setProperty("--sc", `${(1 + s.curHover * 0.045).toFixed(4)}`);
    el.style.setProperty("--mx", `${s.curPx.toFixed(1)}%`);
    el.style.setProperty("--my", `${s.curPy.toFixed(1)}%`);
    el.style.setProperty("--gx", `${s.curPx.toFixed(1)}%`);
    el.style.setProperty("--gy", `${s.curPy.toFixed(1)}%`);
    el.style.setProperty("--shine-o", s.curHover.toFixed(3));
    el.style.setProperty("--sheen-x", `${s.curPx.toFixed(1)}%`);
  };

  const scheduleTick = () => {
    const s = stateRef.current;
    if (s.rafId !== null) return;

    const tick = () => {
      const plane = planeRef.current;
      if (!plane) {
        s.rafId = null;
        return;
      }

      const ease = 0.2;
      s.curNx += (s.targetNx - s.curNx) * ease;
      s.curNy += (s.targetNy - s.curNy) * ease;
      s.curPx += (s.targetPx - s.curPx) * ease;
      s.curPy += (s.targetPy - s.curPy) * ease;
      s.curHover += (s.targetHover - s.curHover) * ease;

      applyVars(plane, s);

      const settled =
        Math.abs(s.targetNx - s.curNx) < 0.001 &&
        Math.abs(s.targetNy - s.curNy) < 0.001 &&
        Math.abs(s.targetPx - s.curPx) < 0.05 &&
        Math.abs(s.targetPy - s.curPy) < 0.05 &&
        Math.abs(s.targetHover - s.curHover) < 0.001;

      if (settled) {
        s.curNx = s.targetNx;
        s.curNy = s.targetNy;
        s.curPx = s.targetPx;
        s.curPy = s.targetPy;
        s.curHover = s.targetHover;
        applyVars(plane, s);
        s.rafId = null;
        return;
      }

      s.rafId = window.requestAnimationFrame(tick);
    };

    s.rafId = window.requestAnimationFrame(tick);
  };

  useEffect(() => {
    const state = stateRef.current;
    return () => {
      if (state.rafId !== null) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
    };
  }, []);

  const isReducedMotion = () =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const updatePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch" || isReducedMotion()) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
    const py = clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100);
    const nx = clamp((px - 50) / 50, -1, 1);
    const ny = clamp((py - 50) / 50, -1, 1);

    const s = stateRef.current;
    s.targetPx = px;
    s.targetPy = py;
    s.targetNx = nx;
    s.targetNy = ny;
    s.targetHover = 1;
    scheduleTick();
  };

  const handleLeave = () => {
    const s = stateRef.current;
    s.targetNx = 0;
    s.targetNy = 0;
    s.targetPx = 50;
    s.targetPy = 45;
    s.targetHover = 0;
    scheduleTick();
  };

  return (
    <div
      ref={stageRef}
      onPointerEnter={updatePointer}
      onPointerMove={updatePointer}
      onPointerLeave={handleLeave}
      className="hero-portrait-settle hero-portrait-stage relative z-20 mx-auto mt-4 -mb-3 w-full max-w-[440px] cursor-pointer [perspective:850px] sm:max-w-[520px] lg:absolute lg:left-[12.5%] lg:bottom-[-24px] lg:mt-0 lg:mb-0 lg:w-[59.5%] lg:max-w-[856px]"
    >
      <div
        ref={planeRef}
        className="hero-portrait-3d relative w-full will-change-transform"
      >
        <div aria-hidden="true" className="hero-portrait-aura" />
        <Image
          src="/images/home/hero-artisan.png"
          alt="Pengrajin lokal sedang menganyam tas dari bahan sisa produksi UMKM"
          width={969}
          height={845}
          unoptimized
          loading="eager"
          fetchPriority="high"
          draggable={false}
          className="hero-portrait-img relative z-10 block h-auto w-full select-none object-contain"
        />
        <div aria-hidden="true" className="hero-portrait-glare" />
        <div aria-hidden="true" className="hero-portrait-hotspot" />
      </div>
    </div>
  );
}
