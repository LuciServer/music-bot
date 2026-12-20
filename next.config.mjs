/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      { source: "/library", destination: "/playlists", permanent: false },
      {
        source: "/library/playlists/:id",
        destination: "/playlists/:id",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
