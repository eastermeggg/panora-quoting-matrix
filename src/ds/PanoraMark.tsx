import type { CSSProperties } from "react";

const PETAL =
  "M 5.276 27.5 C 2.538 13.232 13.473 0 28.002 0 C 42.529 0 53.464 13.23 50.728 27.498 L 30.293 134.082 C 29.81 136.601 26.205 136.601 25.722 134.082 L 5.276 27.5 Z";

export interface PanoraMarkProps {
  size?: number;
  color?: string;
  style?: CSSProperties;
}

/** Panora burst mark — 12 petals radiating from center. */
export function PanoraMark({ size = 28, color = "var(--grey-800)", style = {} }: PanoraMarkProps) {
  const petals = [];
  for (let k = 0; k < 12; k++) {
    petals.push(
      <path
        key={k}
        transform={`rotate(${k * 30} 160 160) translate(132 25)`}
        d={PETAL}
      />
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 320 320" fill={color} style={style} aria-hidden="true">
      {petals}
    </svg>
  );
}

export default PanoraMark;
