import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "roister — Lead Qualification",
  description: "ICP lead qualification and data cleaning pipeline.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-black">{children}</body>
    </html>
  );
}
