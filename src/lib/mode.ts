/** Expert or Beginner: which explanation leads. Kept in this browser's localStorage. */
export type Mode = "beginner" | "expert";

export const MODE_KEY = "scout:mode";

export const parseMode = (value: string | null | undefined): Mode | undefined =>
  value === "expert" || value === "beginner" ? value : undefined;

/**
 * Runs before the first paint (root layout). Pages are prerendered in Beginner, so for an Expert reader it marks
 * <html>; CSS then holds the main column until React shows Expert and sets `data-mode-ready`.
 */
export const MODE_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(MODE_KEY)})==="expert")document.documentElement.dataset.mode="expert"}catch(e){}`;
