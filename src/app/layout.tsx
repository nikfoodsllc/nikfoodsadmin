import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import ThemeProvider from "./providers/ThemeProvider";
import { AuthProvider } from "@/contexts/AuthContext";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "700"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "NikFoods Admin - Admin Dashboard",
  description: "Manage your NikFoods business with ease",
  // apple: the gold "n" app icon for iPhone home screen / Safari favourites; a new file name (v3...) when it changes so phones refetch it
  icons: { icon: "/favicon.ico?v=2", apple: [{ url: "/apple-touch-icon-v2.png", sizes: "180x180" }] },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body className="font-inter">
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
