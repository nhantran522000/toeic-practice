import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: import.meta.dirname,
  outputFileTracingExcludes: { '/*': ['./tests-data/**', './data/**', './test/**', './sample/**'] },
  images: { unoptimized: true },
  poweredByHeader: false,
  devIndicators: false,
};
export default config;
