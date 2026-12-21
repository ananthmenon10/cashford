import { ROOT_FOR_COPY } from "@/lib/gw-copy";

// A small round club badge, or the club's first letters when no image is known.
export function TeamBadge({ name, src, size = 20 }: { name: string; src?: string | null; size?: number }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={ROOT_FOR_COPY.badgeAlt(name)}
        width={size}
        height={size}
        loading="lazy"
        className="shrink-0 object-contain"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-cs2-canvas font-mono text-[8px] font-extrabold text-cs2-ink-2"
      style={{ width: size, height: size }}
    >
      {name.slice(0, 3).toUpperCase()}
    </span>
  );
}
