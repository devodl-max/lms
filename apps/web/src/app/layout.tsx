import type { Metadata, Viewport } from "next";
import { THEME_BOOT, ThemeSync } from "@/components/theme-switch";
import { Inter, Playfair_Display } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "SSU Online | Sri Sri University", template: "%s | SSU Online" },
  description: "Sri Sri University Online & Distance Learning portal — apply, learn live, take exams and earn a verifiable degree.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3100"),
  openGraph: { type: "website", siteName: "SSU Online", title: "SSU Online | Sri Sri University" },
  twitter: { card: "summary_large_image" },
  manifest: "/manifest.webmanifest",
  applicationName: "SSU Online",
  appleWebApp: { capable: true, title: "SSU Online", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#9a3b2e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeSync />
        {children}
        <Toaster richColors position="top-center" toastOptions={{ style: { fontFamily: "var(--font-inter)" } }} />
      </body>
    </html>
  );
}
