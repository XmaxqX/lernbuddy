// Renders the app icons from one SVG. Run after changing the mark: node scripts/make-icons.mjs
import { mkdir } from "node:fs/promises";

import sharp from "sharp";

const mark = (radius, scale = 1) => {
  const inset = (32 - 32 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="1024" height="1024">
  <rect width="32" height="32" rx="${radius}" fill="#2a43c6"/>
  <g transform="translate(${inset} ${inset}) scale(${scale})">
    <path d="M11.5 ${-inset / scale}v${32 / scale}" stroke="#fff" stroke-opacity=".55" stroke-width="1.5"/>
    <path d="M15.5 17.2l3.6 4.3 7-11" fill="none" stroke="#ffe23d" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;
};

await mkdir("public/icons", { recursive: true });
const render = (svg, size, file) => sharp(Buffer.from(svg)).resize(size, size).png().toFile(file);

await Promise.all([
  render(mark(7), 192, "public/icons/icon-192.png"),
  render(mark(7), 512, "public/icons/icon-512.png"),
  render(mark(0, 0.72), 512, "public/icons/icon-maskable-512.png"),
  render(mark(0, 0.86), 180, "src/app/apple-icon.png"),
  render(mark(7), 64, "src/app/icon.png"),
]);
