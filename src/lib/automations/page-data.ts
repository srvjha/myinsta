import 'server-only';
import type { PostOption } from '@/components/automation-builder';
import { getProfile } from '@/lib/profile';
import { getPostRows } from '@/lib/queries';
import { truncate } from '@/lib/utils';

/** Everything the builder needs that only the server can read. */
export async function loadBuilderContext() {
  const [posts, profile] = await Promise.all([
    getPostRows(60).catch(() => []),
    getProfile().catch(() => null),
  ]);

  const options: PostOption[] = posts.map((post) => ({
    id: post.id,
    label: truncate(post.tags?.topic ?? post.caption?.split('\n')[0] ?? post.id, 60),
    isReel: post.productType === 'REELS' || post.mediaType === 'VIDEO',
  }));

  return {
    posts: options,
    handle: profile?.username ?? 'your.account',
  };
}
