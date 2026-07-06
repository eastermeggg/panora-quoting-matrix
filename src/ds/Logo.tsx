import type { CSSProperties } from "react";
import { PanoraMark } from "./PanoraMark";

export interface LogoProps {
  size?: number;
  onDark?: boolean;
  markOnly?: boolean;
  style?: CSSProperties;
}

/** Panora logo lockup: burst mark + "Panora" wordmark set in the display serif. */
export function Logo({ size = 28, onDark = false, markOnly = false, style = {} }: LogoProps) {
  const ink = onDark ? "var(--grey-000)" : "var(--grey-800)";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: size * 0.34, ...style }}>
      <PanoraMark size={size} color={ink} />
      {!markOnly && (
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 400,
            fontSize: size * 0.96,
            lineHeight: 1,
            letterSpacing: "-0.01em",
            color: ink,
          }}
        >
          Panora
        </span>
      )}
    </span>
  );
}

export default Logo;
