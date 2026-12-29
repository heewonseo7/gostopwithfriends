import type { ImageLoaderProps } from "next/image";

export default function netlifyImage({ src, width, quality }: ImageLoaderProps) {
  const params = new URLSearchParams({ url: src, w: String(width), q: String(quality ?? 85) });
  return "/.netlify/images?" + params.toString();
}
