import "./globals.css";

export const metadata = {
  title: "WarungForge — 1 Prompt Bahasa Indonesia → Web Warung LIVE",
  description: "Cline CLI membangun web warung, Kestra AI Agent memutuskan fitur berikutnya, Vercel mendeploy. Untuk UMKM Indonesia.",
  lang: "id",
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
