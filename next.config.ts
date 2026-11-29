import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typescript: {
    ignoreBuildErrors: true,
  },
  async redirects() {
    const cbt = "/support/helpdesk/academic/cbt";
    return [
      // The old CBT exam list, demo test and results pages were replaced by
      // the mock-test home, the exam runner and My results.
      { source: `${cbt}/tests`, destination: cbt, permanent: false },
      { source: `${cbt}/test/demo`, destination: cbt, permanent: false },
      { source: `${cbt}/results`, destination: `${cbt}/history`, permanent: false },
      { source: `${cbt}/coordinator`, destination: `${cbt}/examiner`, permanent: false },
      // Coordinator and moderator assignments moved to the superadmin page.
      { source: "/admin/roles", destination: "/admin/moderators", permanent: false },
    ];
  },
};

export default nextConfig;
