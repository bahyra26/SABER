"use client";

import Image from "next/image";
import { useEffect, useRef, type CSSProperties } from "react";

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

const SILHOUETTE_MASK_STYLE: CSSProperties = {
  position: "absolute",
  inset: 0,
  pointerEvents: "none",
  maskImage: 'url("/images/home/hero-artisan.png")',
  WebkitMaskImage: 'url("/images/home/hero-artisan.png")',
  maskSize: "contain",
  WebkitMaskSize: "contain",
  maskRepeat: "no-repeat",
  WebkitMaskRepeat: "no-repeat",
  maskPosition: "center bottom",
  WebkitMaskPosition: "center bottom",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function HeroArtisanPortrait() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const planeRef = useRef<HTMLDivElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);
  const imgWrapRef = useRef<HTMLDivElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);
  const hotspotRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const hero = stage.closest("#beranda") ?? stage;
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const applyVisuals = (s: MotionState) => {
      const plane = planeRef.current;
      const aura = auraRef.current;
      const imgWrap = imgWrapRef.current;
      const glare = glareRef.current;
      const hotspot = hotspotRef.current;
      const reduced = reducedQuery.matches;

      const px = s.curPx.toFixed(1);
      const py = s.curPy.toFixed(1);
      const o = s.curHover;

      if (plane) {
        if (reduced) {
          plane.style.transform = "none";
        } else {
          const rx = (-s.curNy * 12).toFixed(2);
          const ry = (s.curNx * 15).toFixed(2);
          const tx = (s.curNx * 12).toFixed(2);
          const ty = (Math.max(0, s.curNy * 4) + o * 4).toFixed(2);
          const tz = (o * 28).toFixed(1);
          const sc = (1 + o * 0.045).toFixed(4);
          plane.style.transform = `translate3d(${tx}px, ${ty}px, ${tz}px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${sc})`;
        }
      }

      if (imgWrap) {
        const b = (1 + o * 0.06).toFixed(3);
        const c = (1 + o * 0.06).toFixed(3);
        const sat = (1 + o * 0.08).toFixed(3);
        imgWrap.style.filter = `brightness(${b}) contrast(${c}) saturate(${sat})`;
      }

      if (aura) {
        aura.style.backgroundImage = `radial-gradient(circle 280px at ${px}% ${py}%, rgba(255, 252, 224, 0.95) 0%, rgba(235, 214, 123, 0.5) 40%, transparent 72%)`;
        aura.style.opacity = o.toFixed(3);
      }

      if (glare) {
        glare.style.backgroundImage = `radial-gradient(circle 230px at ${px}% ${py}%, rgba(255, 251, 220, 0.98) 0%, rgba(235, 214, 123, 0.72) 38%, rgba(182, 155, 66, 0.25) 62%, transparent 80%), linear-gradient(120deg, transparent calc(${px}% - 15%), rgba(255, 254, 242, 0.75) ${px}%, transparent calc(${px}% + 15%))`;
        glare.style.opacity = o.toFixed(3);
      }

      if (hotspot) {
        hotspot.style.backgroundImage = `radial-gradient(circle 135px at ${px}% ${py}%, rgba(255, 255, 248, 0.92) 0%, rgba(255, 244, 196, 0.48) 42%, transparent 74%)`;
        hotspot.style.opacity = (o * 0.92).toFixed(3);
      }
    };

    const scheduleTick = () => {
      const s = stateRef.current;
      if (s.rafId !== null) return;

      const tick = () => {
        const ease = 0.2;
        s.curNx += (s.targetNx - s.curNx) * ease;
        s.curNy += (s.targetNy - s.curNy) * ease;
        s.curPx += (s.targetPx - s.curPx) * ease;
        s.curPy += (s.targetPy - s.curPy) * ease;
        s.curHover += (s.targetHover - s.curHover) * ease;

        applyVisuals(s);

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
          applyVisuals(s);
          s.rafId = null;
          return;
        }

        s.rafId = window.requestAnimationFrame(tick);
      };

      s.rafId = window.requestAnimationFrame(tick);
    };

    const handlePointerMove = (event: Event) => {
      const pe = event as PointerEvent;
      if (pe.pointerType === "touch") return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const rawPx = ((pe.clientX - rect.left) / rect.width) * 100;
      const rawPy = ((pe.clientY - rect.top) / rect.height) * 100;
      const px = clamp(rawPx, 0, 100);
      const py = clamp(rawPy, 0, 100);
      const nx = clamp((rawPx - 50) / 50, -1, 1);
      const ny = clamp((rawPy - 50) / 50, -1, 1);

      const s = stateRef.current;
      s.targetPx = px;
      s.targetPy = py;
      s.targetNx = nx;
      s.targetNy = ny;
      s.targetHover = 1;
      scheduleTick();
    };

    const handlePointerLeave = () => {
      const s = stateRef.current;
      s.targetNx = 0;
      s.targetNy = 0;
      s.targetPx = 50;
      s.targetPy = 45;
      s.targetHover = 0;
      scheduleTick();
    };

    hero.addEventListener("pointermove", handlePointerMove, { passive: true });
    hero.addEventListener("pointerleave", handlePointerLeave, { passive: true });

    const state = stateRef.current;
    return () => {
      hero.removeEventListener("pointermove", handlePointerMove);
      hero.removeEventListener("pointerleave", handlePointerLeave);
      if (state.rafId !== null) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
    };
  }, []);

  return (
    <div
      ref={stageRef}
      style={{ perspective: "850px" }}
      className="hero-portrait-settle hero-portrait-stage relative z-20 mx-auto mt-4 -mb-3 w-full max-w-[440px] cursor-pointer sm:max-w-[520px] lg:absolute lg:left-[12.5%] lg:bottom-[-24px] lg:mt-0 lg:mb-0 lg:w-[59.5%] lg:max-w-[856px]"
    >
      <div
        ref={planeRef}
        style={{
          transformStyle: "preserve-3d",
          transformOrigin: "center 92%",
          willChange: "transform",
        }}
        className="hero-portrait-3d relative w-full"
      >
        <div
          ref={auraRef}
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: "4% 10% 2%",
            zIndex: 0,
            borderRadius: "9999px",
            pointerEvents: "none",
            filter: "blur(28px)",
            opacity: 0,
            transform: "translate3d(0, 0, -24px)",
          }}
        />
        <div ref={imgWrapRef} className="relative z-10 w-full">
          <Image
            src="/images/home/hero-artisan.png"
            alt="Pengrajin lokal sedang menganyam tas dari bahan sisa produksi UMKM"
            width={969}
            height={845}
            unoptimized
            loading="eager"
            fetchPriority="high"
            draggable={false}
            className="block h-auto w-full select-none object-contain"
          />
        </div>
        <div
          ref={glareRef}
          aria-hidden="true"
          style={{
            ...SILHOUETTE_MASK_STYLE,
            zIndex: 20,
            mixBlendMode: "overlay",
            opacity: 0,
          }}
        />
        <div
          ref={hotspotRef}
          aria-hidden="true"
          style={{
            ...SILHOUETTE_MASK_STYLE,
            zIndex: 30,
            mixBlendMode: "screen",
            opacity: 0,
          }}
        />
      </div>
    </div>
  );
}
