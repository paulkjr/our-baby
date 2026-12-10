import type { MetadataRoute } from "next";

// What a phone needs to add Our Baby to its Home Screen as an app: a name, an icon,
// full screen, and opening at the app (not wherever the page was when it was added).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Our Baby",
    short_name: "Our Baby",
    description: "A calm, private journal for feeds, sleep and diapers.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F5F0E4",
    theme_color: "#F5F0E4",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
