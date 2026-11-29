import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SilkBackground } from "@/components/background/silk-background";

export const metadata: Metadata = {
  title: "Pollify Admin",
  description: "Administrator console for Pollify Offline Classroom Polling System",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="relative isolate flex min-h-full flex-col">
        <SilkBackground />
        {children}
      </body>
    </html>
  );
}
