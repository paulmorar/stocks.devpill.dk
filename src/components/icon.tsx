const paths = {
  radar: "M20 12a8 8 0 1 1-8-8 M16 12a4 4 0 1 1-4-4 M12 12l8-8 M12 12h.01",
  ranking: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  discover: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M16 8l-3 5-5 3 3-5z",
  watchlist: "M6 4h12v17l-6-4-6 4z",
  portfolio: "M4 7h16v13H4z M9 7V4h6v3 M4 12h16 M10 12v3h4v-3",
  lists: "M8 5h12 M8 12h12 M8 19h12 M4 5h.01 M4 12h.01 M4 19h.01",
  day: "M4 19V5 M4 19h16 M7 14l4-5 4 3 5-7",
  learn: "M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M15 15l6 6",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v6 M12 7h.01",
  shield: "M12 3l8 3v6c0 4-5 8-8 9-3-1-8-5-8-9V6z M8 12l3 3 5-6",
  flag: "M5 21V4 M5 4h11l-2 4 2 4H5",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}
