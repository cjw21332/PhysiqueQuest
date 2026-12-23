import type { NextConfig } from 'next';

// Fully static: only the sign-up form talks to the PhysiqueQuest API, from the browser.
const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: false,
};

export default nextConfig;
