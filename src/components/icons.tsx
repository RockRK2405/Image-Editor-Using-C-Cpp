import {
  Binary,
  CloudFog,
  Coffee,
  Contrast,
  Diamond,
  Droplets,
  Film,
  Flashlight,
  FlipHorizontal2,
  Focus,
  GraduationCap,
  Grid3x3,
  Layers,
  Moon,
  Palette,
  RotateCw,
  SlidersHorizontal,
  Stamp,
  Sun,
  SunMoon,
  Thermometer,
  type LucideIcon,
} from 'lucide-react';

/** Icon per filter id; filters added later in C++ fall back to a generic icon. */
const FILTER_ICONS: Record<string, LucideIcon> = {
  brightness: Sun,
  contrast: Contrast,
  saturation: Droplets,
  hue: Palette,
  warmth: Thermometer,
  grayscale: Moon,
  illinify: GraduationCap,
  sepia: Coffee,
  invert: SunMoon,
  posterize: Layers,
  threshold: Binary,
  spotlight: Flashlight,
  vignette: Focus,
  blur: CloudFog,
  sharpen: Diamond,
  pixelate: Grid3x3,
  grain: Film,
  watermark: Stamp,
  flip: FlipHorizontal2,
  rotate: RotateCw,
};

export function FilterIcon({ id, size = 16 }: { id: string; size?: number }) {
  const Icon = FILTER_ICONS[id] ?? SlidersHorizontal;
  return <Icon size={size} strokeWidth={1.9} />;
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="logo-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff7a2f" />
          <stop offset="0.52" stopColor="#ff3d7f" />
          <stop offset="1" stopColor="#7b61ff" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-gradient)" />
      <path d="M16 7.5 25 23.5H7Z" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M3 17.6 12.3 16.3" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M19.9 15.5 29 12.6M20.6 17.4H29M21.3 19.2 29 21.9"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.9"
      />
    </svg>
  );
}
