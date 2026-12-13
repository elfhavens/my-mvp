import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

const videoHash = createHash("sha256")
  .update(readFileSync(join(process.cwd(), "public/save-cat.mp4")))
  .digest("hex")
  .slice(0, 16);
const saveVideoPath = `/media/save-cat-${videoHash}.mp4`;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_SAVE_VIDEO_URL: saveVideoPath },
  headers() {
    return [{
      source: saveVideoPath,
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }];
  },
  rewrites() {
    return [{ source: saveVideoPath, destination: "/save-cat.mp4" }];
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
