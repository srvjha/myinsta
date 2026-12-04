import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Nav } from '@/components/nav';
import { ProfileBadge } from '@/components/profile-badge';
import { Sidebar } from '@/components/sidebar';
import { parseSidebarCookie, SIDEBAR_COOKIE } from '@/lib/sidebar-prefs';
import { ThemeToggle } from '@/components/theme-toggle';
import { ExposureBanner } from '@/components/exposure-banner';
import { LiveUpdates } from '@/components/live-updates';
import { TokenBanner } from '@/components/token-banner';
import { isAuthenticated } from '@/lib/auth';
import { isPubliclyExposed } from '@/lib/env';
import { getProfile, initialsFor } from '@/lib/profile';
import { getUntaggedCount } from '@/lib/queries';
import { getTokenState, tokenBannerLevel } from '@/lib/ig/token';

/**
 * Middleware only checks that the session cookie looks unexpired. The HMAC is
 * verified here, on the Node runtime, so a forged cookie never reaches a page.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAuthenticated())) redirect('/login');

  const [untaggedCount, tokenState, profile, cookieStore] = await Promise.all([
    getUntaggedCount().catch(() => 0),
    getTokenState().catch(() => null),
    getProfile().catch(() => null),
    cookies(),
  ]);
  const sidebarPrefs = parseSidebarCookie(cookieStore.get(SIDEBAR_COOKIE)?.value);

  const badge = (
    <ProfileBadge
      username={profile?.username ?? 'your.account'}
      name={profile?.name ?? null}
      initials={initialsFor(profile)}
      hasAvatar={Boolean(profile?.pictureUrl)}
    />
  );

  return (
    <div className="flex w-full flex-col lg:flex-row">
      {/* Desktop: collapsible, resizable sidebar. */}
      <Sidebar
        initial={sidebarPrefs}
        footer={
          <div className="flex flex-col gap-2 group-data-[collapsed=true]/sb:hidden">
            <ThemeToggle />
            <Link
              href="/limitations"
              className="block rounded-lg border border-dashed border-[var(--border-strong)] px-2.5 py-2 text-xs leading-relaxed text-[var(--fg-subtle)] hover:border-[var(--accent)] hover:text-[var(--fg-muted)]"
            >
              What this tool will not do →
            </Link>
          </div>
        }
      >
        {badge}
        <Nav untaggedCount={untaggedCount} />
      </Sidebar>

      {/* Mobile: compact header. */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 py-3 backdrop-blur lg:hidden">
        {badge}
        <ThemeToggle />
      </header>

      {/* Mobile nav sits below the header rather than inside a drawer, so
          every destination stays one tap away on a phone. */}
      <div className="overflow-x-auto border-b border-[var(--border)] px-2 py-2 lg:hidden">
        <div className="min-w-max">
          <Nav untaggedCount={untaggedCount} orientation="horizontal" />
        </div>
      </div>

      <main id="main" className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:py-7">
        <ExposureBanner exposed={isPubliclyExposed()} />
        <TokenBanner level={tokenBannerLevel(tokenState)} state={tokenState} />
        {children}
      </main>
      <LiveUpdates />
    </div>
  );
}
