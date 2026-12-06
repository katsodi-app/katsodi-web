import type { CSSProperties } from "react";
import { fill, regular, type IconName } from "./phosphor-data";

export type { IconName };

/**
 * The room's icons, drawn from the same Phosphor path data as the desktop
 * and Android apps (scripts/phosphor-web.mjs), so one action has one icon
 * on every device. Decorative by default; pass `label` for a meaningful one.
 */
export function KIcon({
  name,
  size = 18,
  filled = false,
  label,
  className,
  style,
}: {
  name: IconName;
  size?: number;
  filled?: boolean;
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={className ? `k-icon ${className}` : "k-icon"}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="currentColor"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <path d={filled ? fill[name] : regular[name]} />
    </svg>
  );
}
