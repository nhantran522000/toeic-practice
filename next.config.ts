import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: import.meta.dirname,
  outputFileTracingExcludes: { '/*': ['./tests-data/**', './data/**', './test/**', './sample/**'] },
  images: { unoptimized: true },
  // Shown on the home screen, so it is easy to tell whether an update has arrived.
  env: { NEXT_PUBLIC_BUILT_AT: new Date().toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) },
  poweredByHeader: false,
  devIndicators: false,
};
export default config;
