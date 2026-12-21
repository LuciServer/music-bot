import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: '/library', destination: '/playlists', permanent: false },
      {
        source: '/library/playlists/:id',
        destination: '/playlists/:id',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
