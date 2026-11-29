/** @type {import('next').NextConfig} */
const nextConfig = {
  // The Minors page became Pathways (it lists second majors and specialisations too); keep old links and bookmarks working.
  async redirects() {
    return [
      { source: "/minors", destination: "/pathways", permanent: false },
      { source: "/minors/:id", destination: "/pathways/:id", permanent: false },
    ];
  },
};

module.exports = nextConfig;
