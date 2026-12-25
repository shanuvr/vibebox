import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Malayalam } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

const notoMalayalam = Noto_Sans_Malayalam({
  subsets: ["malayalam"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-malayalam",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#EBEAE8",
  colorScheme: "only light",
};

export const metadata: Metadata = {
  title: "പാട്ടുപെട്ടി — Office Soundbar",
  description: "Fair, zero-history office soundbar jukebox.",
  applicationName: "പാട്ടുപെട്ടി",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "പാട്ടുപെട്ടി",
  },
  icons: {
    icon: "/logo.webp",
    shortcut: "/logo.webp",
    apple: "/icon-192.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      style={{ colorScheme: "only light" }}
      className={`h-full antialiased bg-[#EBEAE8] text-[#1A1A1A] ${inter.variable} ${notoMalayalam.variable}`}
    >
      <body className="min-h-full flex flex-col bg-[#EBEAE8] text-[#1A1A1A] font-sans">
        {children}
      </body>
    </html>
  );
}
