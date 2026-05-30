import { HiOutlineLightBulb } from "react-icons/hi";

/** Lightbulb for per-word reveal controls (Heroicons outline). */
export function LightbulbIcon({ size = 20, className }) {
  return (
    <HiOutlineLightBulb
      size={size}
      className={className}
      aria-hidden
    />
  );
}
