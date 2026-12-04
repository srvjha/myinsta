'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  clampSidebarWidth as clamp,
  COLLAPSE_THRESHOLD,
  COLLAPSED_WIDTH,
  MAX_WIDTH,
  MIN_WIDTH,
  SIDEBAR_COOKIE,
  SIDEBAR_DEFAULT_WIDTH,
  type SidebarPrefs,
} from '@/lib/sidebar-prefs';

function persist(p: SidebarPrefs) {
  document.cookie = `${SIDEBAR_COOKIE}=${p.width}:${p.collapsed ? 1 : 0}; path=/; max-age=31536000; samesite=lax`;
}

const CollapsedContext = createContext(false);
/** True inside a collapsed sidebar; false everywhere else, including mobile. */
export const useSidebarCollapsed = () => useContext(CollapsedContext);

/**
 * The desktop sidebar: collapsible to an icon rail (button or ⌘/Ctrl+B) and
 * resizable by dragging its right edge. Double-click the edge to reset.
 */
export function Sidebar({
  initial,
  children,
  footer,
}: {
  initial: SidebarPrefs;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const [width, setWidth] = useState(initial.width);
  const [collapsed, setCollapsed] = useState(initial.collapsed);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; width: number } | null>(null);

  const update = useCallback((next: SidebarPrefs) => {
    setWidth(next.width);
    setCollapsed(next.collapsed);
    persist(next);
  }, []);

  const toggle = useCallback(() => update({ width, collapsed: !collapsed }), [update, width, collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        const t = e.target as HTMLElement | null;
        if (t?.closest('input, textarea, [contenteditable="true"]')) return;
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = { x: e.clientX, width: collapsed ? COLLAPSED_WIDTH : width };
    liveRef.current = { width, collapsed };
    setDragging(true);
  };

  // The last value the drag produced. State lags a render behind the final
  // pointermove, so the release persists from here instead.
  const liveRef = useRef<SidebarPrefs>({ width, collapsed });

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start) return;
    const raw = start.width + (e.clientX - start.x);
    const next =
      raw < COLLAPSE_THRESHOLD
        ? { width: liveRef.current.width, collapsed: true }
        : { width: clamp(raw), collapsed: false };
    liveRef.current = next;
    setWidth(next.width);
    setCollapsed(next.collapsed);
  };

  const onPointerUp = () => {
    if (!startRef.current) return;
    startRef.current = null;
    setDragging(false);
    persist(liveRef.current);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 10;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (collapsed) return;
      if (width - step < MIN_WIDTH) update({ width, collapsed: true });
      else update({ width: clamp(width - step), collapsed: false });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      update({ width: collapsed ? width : clamp(width + step), collapsed: false });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      toggle();
    }
  };

  const shown = collapsed ? COLLAPSED_WIDTH : width;

  return (
    <CollapsedContext.Provider value={collapsed}>
      <aside
        data-collapsed={collapsed}
        style={{ width: shown }}
        className={cn(
          'group/sb sticky top-0 z-30 hidden h-dvh shrink-0 flex-col justify-between gap-4',
          'border-r border-[var(--border)] bg-[var(--bg)]/95 py-5 backdrop-blur lg:flex',
          collapsed ? 'px-2' : 'px-4',
          !dragging && 'transition-[width] duration-200 ease-out motion-reduce:transition-none',
        )}
      >
        <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overflow-x-hidden">{children}</div>

        <div className="flex flex-col gap-2">
          {footer}
          <button
            type="button"
            onClick={toggle}
            title={collapsed ? 'Expand sidebar (⌘B)' : 'Collapse sidebar (⌘B)'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-[var(--fg-muted)]',
              'hover:bg-[var(--bg-sunken)] hover:text-[var(--fg)]',
              collapsed && 'justify-center',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" className="size-4 shrink-0" />
            ) : (
              <>
                <PanelLeftClose aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">Collapse</span>
                <kbd className="ml-auto text-[11px] text-[var(--fg-subtle)]">⌘B</kbd>
              </>
            )}
          </button>
        </div>

        {/* The resizer: a wide invisible hit area with a thin visible line. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
          aria-valuenow={shown}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={() => update({ width: SIDEBAR_DEFAULT_WIDTH, collapsed: false })}
          onKeyDown={onKeyDown}
          title="Drag to resize · double-click to reset"
          className="group/rz absolute inset-y-0 -right-1.5 z-10 w-3 cursor-col-resize touch-none outline-none"
        >
          <span
            className={cn(
              'absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors',
              dragging
                ? 'bg-[var(--accent)]'
                : 'bg-transparent group-hover/rz:bg-[var(--border-strong)] group-focus-visible/rz:bg-[var(--accent)]',
            )}
          />
        </div>
      </aside>
      {dragging ? <div className="fixed inset-0 z-50 cursor-col-resize" /> : null}
    </CollapsedContext.Provider>
  );
}
