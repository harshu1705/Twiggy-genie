import type { Metadata, Viewport } from "next";
import { DM_Mono, DM_Sans, Fraunces } from "next/font/google";
import "./globals.css";
import "./genie.css";

const display = Fraunces({ subsets: ["latin"], variable: "--font-display", weight: ["400", "600", "700"], style: ["normal", "italic"] });
const body = DM_Sans({ subsets: ["latin"], variable: "--font-body", weight: ["400", "500", "700"] });
const mono = DM_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Twiggy Genie: order food by chatting",
  description: "Chat with Genie to order food. Every dish is checked against your diet and allergies, and nothing is ordered without your yes.",
};
export const viewport: Viewport = { themeColor: "#f6efe3", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable} ${mono.variable}`}>{children}</body>
    </html>
  );
}
