import type { Metadata, Viewport } from "next";
import "./styles/tokens.css";
import "./globals.css";
import "./styles/modules.css";
import { ConvexClientProvider } from "./ConvexClientProvider";

export const metadata: Metadata = {
  metadataBase: new URL("https://sficusatapp.vercel.app"),
  title: {
    template: "%s | SFI CUSAT",
    default: "SFI CUSAT Digital Student Platform for CUSAT Students",
  },
  description:
    "Student-first resources, academic support, opportunities and campus initiatives for CUSAT students, run by SFI CUSAT and clearly non-official.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1b1320",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Figtree:ital,wght@0,400..800;1,400..600&family=Noto+Sans+Malayalam:wght@400..700&display=swap"
        />
      </head>
      <body>
        <ConvexClientProvider>{children}</ConvexClientProvider>
      </body>
    </html>
  );
}
