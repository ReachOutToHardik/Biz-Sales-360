import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev-mode badge sits bottom-left, on top of the sidebar's collapse button.
  devIndicators: false,
  // Browsers request /favicon.ico on their own; serve the app icon there too.
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/mining360-mark.png" }];
  },
};

export default nextConfig;
