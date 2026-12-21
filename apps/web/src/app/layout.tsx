import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Krikbuzz Live — Real-Time Cricket Match Centre",
  description:
    "Mobile-first live cricket scoreboard, ball-by-ball AI commentary, over predictions, fan chat, and grounded Ask the Match Q&A.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a1419",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-pitch-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
