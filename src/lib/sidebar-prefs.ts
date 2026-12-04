/** Shared by the server layout (first paint) and the client sidebar. */
export const SIDEBAR_COOKIE = 'myinsta-sidebar';
export const SIDEBAR_DEFAULT_WIDTH = 240;
export const MIN_WIDTH = 200;
export const MAX_WIDTH = 420;
export const COLLAPSED_WIDTH = 64;
/** Dragging narrower than this snaps to the icon rail. */
export const COLLAPSE_THRESHOLD = 150;

export type SidebarPrefs = { width: number; collapsed: boolean };

export function clampSidebarWidth(w: number) {
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(w)));
}

/** Cookie format: `<width>:<0|1>`. */
export function parseSidebarCookie(raw: string | undefined): SidebarPrefs {
  if (!raw) return { width: SIDEBAR_DEFAULT_WIDTH, collapsed: false };
  const [w, c] = raw.split(':');
  const width = Number(w);
  return {
    width: Number.isFinite(width) ? clampSidebarWidth(width) : SIDEBAR_DEFAULT_WIDTH,
    collapsed: c === '1',
  };
}
