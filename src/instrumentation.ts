/**
 * The local scheduler.
 *
 * Meta has no scheduling API, so "schedule a post" means a row in our own
 * queue and something that fires it at the right minute. In production that
 * something is a GitHub Action hitting /api/cron/publish. On a laptop there
 * is no such thing — which meant a post could sit in the queue marked
 * "scheduled" while nothing on earth was going to publish it.
 *
 * The positive `=== 'nodejs'` check is load-bearing, not style: Next compiles
 * this file for the Edge runtime as well, and webpack only drops the dynamic
 * import from that bundle when the condition is written this way round. An
 * early return instead leaves the import in the Edge graph, where `node:fs`
 * does not resolve and every route 500s.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('@/lib/scheduler');
  }
}
