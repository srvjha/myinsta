import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    // Instagram CDN thumbnails are signed and short-lived; we proxy rather than optimise.
    remotePatterns: [
      { protocol: 'https', hostname: '**.cdninstagram.com' },
      { protocol: 'https', hostname: '**.fbcdn.net' },
    ],
  },
  typedRoutes: false,
};

export default nextConfig;
