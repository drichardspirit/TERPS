import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LongTail",
  description: "Telegram-native token research and paper trading.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>): React.JSX.Element {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
