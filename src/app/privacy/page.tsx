import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'What this self-hosted Instagram tool collects, why, and how to have it deleted.',
};

const SECTIONS: { h: string; p: string[] }[] = [
  {
    h: 'Who runs this',
    p: [
      'This is a self-hosted tool run by the owner of one Instagram professional account, for that account only. It is not a service offered to the public.',
    ],
  },
  {
    h: 'What it collects',
    p: [
      "From the owner's own account: profile details, posts, and their insights (views, likes, comments, shares, saves, follower counts and demographics).",
      "From people who interact with the account: when you comment on a post or send the account a message, the comment or message text, your Instagram username and your Instagram-scoped ID, so the account can reply to you automatically (for example, sending a link you asked for).",
    ],
  },
  {
    h: 'How it is used',
    p: [
      'Only to show the owner how their content performs and to send the automatic replies they set up. Nothing is sold, shared with advertisers, or used to build profiles of anyone.',
    ],
  },
  {
    h: 'Where it is stored and for how long',
    p: [
      "In the owner's private database. Raw webhook deliveries are deleted after 14 days. Records of automatic replies are kept while the automation exists, so the same person is never messaged twice for one comment.",
    ],
  },
  {
    h: 'Deleting your data',
    p: [
      'To have anything about you deleted, send the account a direct message on Instagram asking for deletion. It will be removed within 30 days. Removing this app from your Instagram settings also stops any further collection.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-8 px-4 py-16 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Privacy policy</h1>
        <p className="text-sm text-[var(--fg-subtle)]">Last updated 20 November 2026</p>
      </header>
      {SECTIONS.map((s) => (
        <section key={s.h} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{s.h}</h2>
          {s.p.map((t) => (
            <p key={t} className="leading-relaxed text-[var(--fg-muted)]">
              {t}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}
