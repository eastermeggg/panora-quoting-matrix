import type { CSSProperties, ReactNode, HTMLAttributes } from "react";

export type BadgeTone = "neutral" | "brand" | "covered" | "alert" | "warn" | "info" | "dark";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  children?: ReactNode;
  tone?: BadgeTone;
  icon?: ReactNode;
  style?: CSSProperties;
}

/**
 * Status / category pill. Tones map to Panora's product semantics:
 * covered (spring green), alert (red), info (blue), neutral, brand.
 */
export function Badge({ children, tone = "neutral", icon = null, style = {}, ...rest }: BadgeProps) {
  const tones: Record<BadgeTone, { bg: string; fg: string }> = {
    neutral: { bg: "var(--grey-100)", fg: "var(--grey-700)" },
    brand: { bg: "var(--brand-soft)", fg: "var(--brand-strong)" },
    covered: { bg: "var(--spring-bg)", fg: "#2C7A4B" },
    alert: { bg: "var(--red-bg)", fg: "#B23438" },
    warn: { bg: "var(--amber-bg)", fg: "#946A1A" },
    info: { bg: "#E8EFFF", fg: "#274FBF" },
    dark: { bg: "var(--grey-800)", fg: "var(--grey-000)" },
  };
  const t = tones[tone] || tones.neutral;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        height: 24,
        padding: "0 10px",
        borderRadius: "var(--radius-pill)",
        background: t.bg,
        color: t.fg,
        fontFamily: "var(--font-sans)",
        fontWeight: 600,
        fontSize: 12,
        lineHeight: 1,
        whiteSpace: "nowrap",
        ...style,
      }}
      {...rest}
    >
      {icon}
      {children}
    </span>
  );
}

export default Badge;
