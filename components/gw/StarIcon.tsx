// Star pick glyph (lib/star-pick.ts). Decorative: every use sits next to text or an aria-label
// that names the Star pick, so the svg itself is aria-hidden.
export function StarIcon({
  filled = true,
  size = 14,
  className = "",
  struck = false,
}: {
  filled?: boolean;
  size?: number;
  className?: string;
  /** The "star lost" glyph: dashed outline with a strike. */
  struck?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`inline-block shrink-0 ${className}`}
    >
      <path
        d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9L12 2.6z"
        fill={filled && !struck ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={filled && !struck ? 0 : 1.8}
        strokeLinejoin="round"
        strokeDasharray={struck ? "2.5 2" : undefined}
      />
      {struck ? <path d="M4 20L20 4" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" /> : null}
    </svg>
  );
}
