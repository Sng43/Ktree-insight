import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Knowledge Tree: Content Extractor",
  description:
    "Extract AI-powered learning insights from YouTube content. Analyze, edit, and organize semantic knowledge chunks.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased`}>
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: "#0D6B3F",
              color: "#ffffff",
              border: "none",
            },
          }}
        />
      </body>
    </html>
  );
}
