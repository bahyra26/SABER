"use client";

import { useEffect } from "react";

export function HomeMotion() {
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const cleanups: Array<() => void> = [];

    const hero = document.getElementById("beranda");
    if (hero && "IntersectionObserver" in window) {
      const heroObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          if (entry.isIntersecting) {
            delete hero.dataset.heroOffscreen;
          } else {
            hero.dataset.heroOffscreen = "true";
          }
        },
        { threshold: 0 },
      );
      heroObserver.observe(hero);
      cleanups.push(() => {
        heroObserver.disconnect();
        delete hero.dataset.heroOffscreen;
      });
    }

    const targets = Array.from(
      document.querySelectorAll<HTMLElement>("#konten-utama [data-reveal]"),
    );

    if (targets.length > 0 && "IntersectionObserver" in window) {
      const revealObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            el.dataset.revealState = "visible";
            revealObserver.unobserve(el);
          }
        },
        { threshold: 0.12, rootMargin: "0px 0px -36px 0px" },
      );

      const viewportThreshold = window.innerHeight * 0.94;
      for (const el of targets) {
        if (el.getBoundingClientRect().top > viewportThreshold) {
          el.dataset.revealState = "hidden";
          revealObserver.observe(el);
        }
      }

      cleanups.push(() => {
        revealObserver.disconnect();
        for (const el of targets) {
          delete el.dataset.revealState;
        }
      });
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, []);

  return null;
}
