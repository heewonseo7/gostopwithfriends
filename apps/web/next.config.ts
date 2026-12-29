import type { NextConfig } from "next";

const config: NextConfig =
  process.env.GOSTOP_NETLIFY === "1"
    ? {
        output: "export",
        images: { loader: "custom", loaderFile: "./netlify-image-loader.ts" },
      }
    : {};

export default config;
