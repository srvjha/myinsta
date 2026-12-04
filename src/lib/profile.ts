import 'server-only';
import { getSetting } from '@/lib/settings';

export type Profile = {
  username: string;
  name: string | null;
  pictureUrl: string | null;
  mediaCount: number | null;
  updatedAt: string | null;
};

/** Handle, name and avatar, refreshed by each account snapshot. */
export async function getProfile(): Promise<Profile | null> {
  const stored = await getSetting<Partial<Profile> | null>('profile', null);
  if (!stored?.username) return null;
  return {
    username: stored.username,
    name: stored.name ?? null,
    pictureUrl: stored.pictureUrl ?? null,
    mediaCount: stored.mediaCount ?? null,
    updatedAt: stored.updatedAt ?? null,
  };
}

/** Two letters for the fallback, so an empty slot never looks broken. */
export function initialsFor(profile: Profile | null): string {
  const source = profile?.name ?? profile?.username ?? 'my';
  const parts = source.replace(/[^\p{L}\s.]/gu, '').split(/[\s.]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}
