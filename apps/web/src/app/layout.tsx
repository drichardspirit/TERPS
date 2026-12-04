import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { MiniAppProvider } from "@/components/mini-app-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "LongTail — Solana Research Terminal",
  description: "Telegram-native token research with clear, explainable risk.",
  applicationName: "LongTail",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "LongTail" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0c0f10",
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
