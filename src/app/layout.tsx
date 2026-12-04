import type { Metadata, Viewport } from 'next';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'myinsta', template: '%s · myinsta' },
  description:
    'Single-account Instagram analytics, comment-to-DM automations and reel publishing for one Instagram account.',
  robots: { index: false, follow: false },
  // favicon.ico, icon.png and apple-icon.png in this directory are picked up by Next's
  // file convention, which owns both the routes and the <link> tags.
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafafa' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

const themeScript = `(function(){try{var m=localStorage.getItem('myinsta-theme');
if(m==='light'||m==='dark'){document.documentElement.setAttribute('data-theme',m);}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Runs before paint so a dark-mode reader never gets a white flash. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Post thumbnails come from this origin. */}
        <link rel="preconnect" href="https://scontent.cdninstagram.com" crossOrigin="" />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Skip to Main Content
        </a>
        <NuqsAdapter>{children}</NuqsAdapter>
      </body>
    </html>
  );
}
