/** @type {import('next').NextConfig} */
const nextConfig = {
  // Dashboard WarungForge: App Router + vanilla CSS, tanpa dependensi aneh.
  // Deploy target: Vercel (Stormbreaker). Data dibaca dari repo lokal atau
  // snapshot build-time (scripts/snapshot.mjs, jalan otomatis di `npm run build`).
  reactStrictMode: true,
};

export default nextConfig;
