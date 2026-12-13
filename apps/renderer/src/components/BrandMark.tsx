interface BrandMarkProps {
  className?: string;
}

/**
 * Símbolo de la pluma de Shakespeare. La tinta usa currentColor para seguir
 * el color del texto en ambos temas; el oro y el resaltado usan variables del
 * tema porque los atributos de presentación SVG no resuelven var().
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="50"
        cy="50"
        r="46"
        fill="none"
        strokeWidth="1.5"
        style={{ stroke: "var(--color-border-accent)" }}
      />
      <circle
        cx="50"
        cy="50"
        r="41"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.6"
      />
      <path
        d="M80 15 C60 18 40 35 28 60 C24 68 22 76 20 85 C35 78 50 70 60 58 C72 44 78 30 80 15 Z"
        fill="currentColor"
      />
      <path
        d="M20 85 L80 15"
        fill="none"
        strokeWidth="1.6"
        strokeLinecap="round"
        style={{ stroke: "var(--color-border-accent)" }}
      />
      <path
        d="M20 85 L14 91"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M34 66 Q42 60 50 52 M44 74 Q52 68 62 58"
        fill="none"
        strokeWidth="0.9"
        strokeLinecap="round"
        style={{ stroke: "var(--color-surface)" }}
      />
    </svg>
  );
}
