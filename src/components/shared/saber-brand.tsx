import Image from "next/image";

type SaberBrandProps = {
  variant?: "color" | "white";
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  subtitleClassName?: string;
  className?: string;
  wordmarkClassName?: string;
};

const sizeMap = {
  sm: { width: 26, height: 23, text: "text-lg" },
  md: { width: 32, height: 29, text: "text-2xl sm:text-[28px]" },
  lg: { width: 42, height: 38, text: "text-3xl sm:text-[42px]" },
} as const;

export function SaberBrand({
  variant = "color",
  size = "sm",
  subtitle,
  subtitleClassName,
  className = "",
  wordmarkClassName = "",
}: SaberBrandProps) {
  const dims = sizeMap[size];
  const src =
    variant === "white"
      ? "/images/brand/saber-mark-white.svg"
      : "/images/brand/saber-mark.svg";

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <Image
        src={src}
        alt=""
        aria-hidden="true"
        width={dims.width}
        height={dims.height}
        unoptimized
        className="shrink-0"
      />
      <span className={`font-black leading-none tracking-tight ${dims.text} ${wordmarkClassName}`}>
        SABER
      </span>
      {subtitle && (
        <span className={subtitleClassName || "text-xs font-normal text-zinc-600 dark:text-zinc-400"}>
          {subtitle}
        </span>
      )}
    </span>
  );
}
