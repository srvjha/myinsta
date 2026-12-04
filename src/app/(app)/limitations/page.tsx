import type { Metadata } from 'next';
import { Ban, CircleSlash, Clock, Users } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/card';

export const metadata: Metadata = { title: 'What This Tool Will Not Do' };

const LIMITS = [
  {
    Icon: Users,
    title: 'It Cannot Fetch Competitor Metrics',
    body: 'The Instagram API returns data only for accounts you own or that authorised your app. Scraping breaks Instagram’s terms and returns unreliable numbers, so no amount of engineering fixes this. Benchmark against your own history instead — that is what the rolling medians are for.',
  },
  {
    Icon: CircleSlash,
    title: 'It Cannot Show the Per-Second Retention Curve',
    body: 'Skip rate is exposed by the API; the drop-off graph is app-only. The manual entry form on each post detail page is the honest workaround: read the numbers off the Instagram app for the posts worth two minutes of your time.',
  },
  {
    Icon: Ban,
    title: 'It Cannot Guarantee Growth',
    body: 'It converts guesswork into recorded experiments. That is the difference between 50 posts of noise and 50 posts of data, and it is the only thing software can do here.',
  },
  {
    Icon: Clock,
    title: 'It Needs Several Weeks Before Comparisons Mean Much',
    body: 'At around 26 posts, few comparison groups are big enough to mean anything, so the medians and verdicts are directional rather than findings. Treat a difference between four posts as noise; it takes weeks of tagged posts before a pattern is worth acting on.',
  },
] as const;

export default function LimitationsPage() {
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-xl font-bold tracking-tight">What This Tool Will Not Do</h1>
        <p className="mt-0.5 max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">
          Stated here so expectations stay calibrated. Every item is a hard boundary of the data,
          not a feature waiting to be built.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        {LIMITS.map(({ Icon, title, body }) => (
          <Card key={title}>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Icon aria-hidden="true" className="size-4 text-[var(--fg-muted)]" />
                  {title}
                </span>
              }
              as="h2"
            />
            <CardBody>
              <p className="max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">{body}</p>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}
