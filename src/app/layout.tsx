import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";

import { Providers } from "./providers";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://celtivo.com"),
  title: {
    default: "Celtivo: everyone's bookings on one trip page",
    template: "%s · Celtivo",
  },
  description:
    "Forward a confirmation or add a screenshot, and Celtivo puts it on a page the whole group can open: who lands when, where you're staying and what's next.",
  openGraph: {
    siteName: "Celtivo",
    type: "website",
  },
};

// `ink` in globals.css.
export const viewport: Viewport = {
  themeColor: "#1c0f3a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={bricolage.variable}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
