import type { NextConfig } from 'next';

// Fully static: the promo site never talks to the PhysiqueQuest backend.
const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: false,
};

export default nextConfig;
