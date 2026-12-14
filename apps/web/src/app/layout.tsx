import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { MiniAppProvider } from "@/components/mini-app-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "TERPS — Solana Research Terminal",
  description: "Telegram-native Solana token research with clear, explainable risk.",
  applicationName: "TERPS",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "TERPS" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f5faf8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>): React.JSX.Element {
  return (
    <html lang="en">
      <Script
        id="telegram-web-app"
        src="https://telegram.org/js/telegram-web-app.js?65"
        strategy="beforeInteractive"
      />
      <body>
        <MiniAppProvider>{children}</MiniAppProvider>
      </body>
    </html>
  );
}
