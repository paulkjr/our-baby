import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The home server runs a self-contained build (.next/standalone) in a container; see Dockerfile.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Hide the idle dev badge: it sits on top of the Home tab at iPhone width.
  // Compile/runtime errors still surface in development.
  devIndicators: false,
  // The app will be on a public address, so every page gets these. HTTPS (and HSTS) comes from
  // the proxy in front. A script CSP is left out: it needs per-request nonces, which would make
  // every page dynamic.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // A family app: keep it out of search engines.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      // The invite page holds a one-time token (after the #, which browsers never send): no referrer at all.
      { source: "/invite", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
