import type { CSSProperties, ReactNode, ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "accent";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "style"> {
  children?: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  arrow?: boolean;
  avatar?: string | null;
  dot?: boolean;
  onDark?: boolean;
  disabled?: boolean;
  style?: CSSProperties;
}

/**
 * Panora primary action button — a pill in deep evergreen ink.
 * Variants: primary (dark fill), secondary (hairline outline),
 * ghost (text only), and `onDark` for placement on dark surfaces.
 */
export function Button({
  children,
  variant = "primary",
  size = "md",
  arrow = false,
  avatar = null,
  dot = false,
  onDark = false,
  disabled = false,
  style = {},
  ...rest
}: ButtonProps) {
  const heights = { sm: 40, md: 48 } as const;
  const fontSizes = { sm: 14, md: 15 } as const;
  const padX = { sm: 18, md: 22 } as const;

  const base: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: avatar ? 10 : 8,
    height: heights[size],
    padding: avatar ? "6px 18px 6px 6px" : `0 ${padX[size]}px`,
    borderRadius: "var(--radius-pill)",
    fontFamily: "var(--font-sans)",
    fontWeight: 500,
    fontSize: fontSizes[size],
    lineHeight: 1,
    whiteSpace: "nowrap",
    cursor: disabled ? "not-allowed" : "pointer",
    border: "none",
    outline: "none",
    position: "relative",
    transition:
      "background var(--dur) var(--ease-out), color var(--dur) var(--ease-out), box-shadow var(--dur) var(--ease-out), transform var(--dur-fast) var(--ease-out)",
    opacity: disabled ? 0.45 : 1,
    textDecoration: "none",
  };

  const variants: Record<ButtonVariant, CSSProperties> = {
    primary: { background: "var(--grey-800)", color: "var(--grey-000)" },
    secondary: {
      background: "transparent",
      color: onDark ? "var(--grey-000)" : "var(--grey-800)",
      boxShadow: onDark ? "inset 0 0 0 1px rgba(251,251,248,0.4)" : "inset 0 0 0 1px rgba(11,38,33,0.55)",
    },
    ghost: { background: "transparent", color: onDark ? "var(--grey-000)" : "var(--grey-800)" },
    accent: { background: "var(--brand)", color: "#fff" },
  };
  if (onDark && variant === "primary") {
    variants.primary = { background: "var(--grey-000)", color: "var(--grey-800)" };
  }

  return (
    <button
      type="button"
      disabled={disabled}
      style={{ ...base, ...variants[variant], ...style }}
      {...rest}
    >
      {avatar && (
        <span
          style={{
            width: size === "md" ? 36 : 30,
            height: size === "md" ? 36 : 30,
            borderRadius: "var(--radius-pill)",
            backgroundImage: `url(${avatar})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            flexShrink: 0,
            position: "relative",
          }}
        >
          {dot && (
            <span
              style={{
                position: "absolute",
                right: -1,
                bottom: -1,
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: "var(--brand-dot)",
                boxShadow: "0 0 0 2px var(--grey-800)",
              }}
            />
          )}
        </span>
      )}
      <span>{children}</span>
      {arrow && <span style={{ fontSize: "1.05em", lineHeight: 1 }}>{"→"}</span>}
    </button>
  );
}

export default Button;
