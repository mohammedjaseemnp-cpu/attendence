/** @type {(phase: string) => import('next').NextConfig} */
const nextConfig = (phase) => ({
  distDir: phase === 'phase-development-server' ? '.next/cache-dev' : '.next',
  output: 'standalone',
  reactStrictMode: false,
  allowedDevOrigins: [
    '*.run.app',
    '*.asia-east1.run.app',
    '*.google.com',
    'ais-dev-zmj33lyy5ljbhckuvbzuq5-723797510699.asia-east1.run.app',
    'ais-pre-zmj33lyy5ljbhckuvbzuq5-723797510699.asia-east1.run.app',
    'localhost',
    '127.0.0.1',
  ],
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  async rewrites() {
    return [
      {
        source: '/index.html',
        destination: '/',
      },
      {
        source: '/admin/departments.html',
        destination: '/admin/users',
      },
      {
        source: '/admin/employees.html',
        destination: '/admin/users',
      },
      {
        source: '/admin/:slug.html',
        destination: '/admin/:slug',
      },
      {
        source: '/student/:slug.html',
        destination: '/student/:slug',
      },
      {
        source: '/api/my-location',
        destination: '/api/geolocation',
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Permissions-Policy', value: 'geolocation=*, camera=*' },
        ],
      },
    ];
  },
});

export default nextConfig;
