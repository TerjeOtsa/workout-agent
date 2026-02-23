import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Overload Coach",
  description: "Local-first MVP for training, nutrition, and safety-first modifications.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
