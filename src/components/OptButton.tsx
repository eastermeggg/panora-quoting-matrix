import { useState, type CSSProperties, type ReactNode } from "react";

interface OptButtonProps {
  style: CSSProperties;
  hoverStyle: CSSProperties;
  onClick: () => void;
  children: ReactNode;
}

/** Dropdown option that merges a hover style on pointer-enter (mirrors the
 *  prototype's `style` + `style-hover` combo, which inline React styles can't do). */
export default function OptButton({ style, hoverStyle, onClick, children }: OptButtonProps) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={hover ? { ...style, ...hoverStyle } : style}
    >
      {children}
    </button>
  );
}
