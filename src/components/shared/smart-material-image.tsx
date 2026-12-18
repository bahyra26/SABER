"use client";

import Image from "next/image";
import { useState } from "react";

type SmartMaterialImageProps = {
  src: string;
  fallbackSrc: string;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  quality?: number;
  fill?: boolean;
  width?: number;
  height?: number;
};

function shouldBypassOptimizer(rawSrc: string): boolean {
  const src = rawSrc.trim();
  if (!src) return true;
  if (src.startsWith("data:") || src.startsWith("blob:")) return true;
  if (src.toLowerCase().split("?")[0].endsWith(".svg")) return true;
  if (src.startsWith("/")) return false;
  try {
    const parsed = new URL(src);
    const host = parsed.hostname.toLowerCase();
    return !(host.endsWith(".convex.cloud") || host.endsWith(".convex.site"));
  } catch {
    return true;
  }
}

export function SmartMaterialImage({
  src,
  fallbackSrc,
  alt,
  className = "",
  sizes = "(max-width: 639px) 100vw, 240px",
  priority = false,
  quality = 75,
  fill = false,
  width = 384,
  height = 468,
}: SmartMaterialImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  const effectiveSrc = failedSrc === src ? fallbackSrc : src || fallbackSrc;
  const isLoaded = loadedSrc === effectiveSrc;
  const unoptimized = shouldBypassOptimizer(effectiveSrc);

  return (
    <>
      {!isLoaded && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 block animate-pulse bg-gradient-to-br from-[#e9e8d9] via-[#f4f1e4] to-[#e5e2d7] motion-reduce:animate-none"
        />
      )}
      {fill ? (
        <Image
          src={effectiveSrc}
          alt={alt}
          fill
          sizes={sizes}
          quality={quality}
          priority={priority}
          unoptimized={unoptimized}
          onLoad={() => setLoadedSrc(effectiveSrc)}
          onError={() => {
            if (effectiveSrc !== fallbackSrc) {
              setFailedSrc(src);
            } else {
              setLoadedSrc(effectiveSrc);
            }
          }}
          className={`${className} transition-opacity duration-300 motion-reduce:transition-none ${
            isLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : (
        <Image
          src={effectiveSrc}
          alt={alt}
          width={width}
          height={height}
          sizes={sizes}
          quality={quality}
          priority={priority}
          unoptimized={unoptimized}
          onLoad={() => setLoadedSrc(effectiveSrc)}
          onError={() => {
            if (effectiveSrc !== fallbackSrc) {
              setFailedSrc(src);
            } else {
              setLoadedSrc(effectiveSrc);
            }
          }}
          className={`${className} transition-opacity duration-300 motion-reduce:transition-none ${
            isLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </>
  );
}
