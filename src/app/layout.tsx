import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VibeBox — Office Soundbar",
  description: "Fair, zero-history office soundbar jukebox.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="min-h-full flex flex-col bg-zinc-950 text-zinc-100">
        {children}
      </body>
    </html>
  );
}
