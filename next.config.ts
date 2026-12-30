import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@electric-sql/pglite",
    "tesseract.js",
    "@napi-rs/canvas",
    "pdfjs-dist",
    "pg",
  ],
};

export default nextConfig;
