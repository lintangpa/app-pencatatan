import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
});

export const metadata = {
  title: "HaloKalin",
  description: "Aplikasi pencatatan keuangan pribadi",
  // Semua ikon dibuat dari public/brand lewat `npm run icons`.
  // favicon.ico dipasang otomatis oleh Next dari src/app/favicon.ico.
  icons: {
    icon: [{ url: "/app-icon.svg", type: "image/svg+xml" }],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
};

import { Navbar } from "@/components/Navbar";
import { Toaster } from "sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthWrapper } from "@/components/AuthWrapper";
import { AppDataProvider } from "@/components/AppDataProvider";

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col font-sans bg-background text-foreground">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          <AppDataProvider>
            <Navbar />
            <main className="flex-1 pt-16 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
              <AuthWrapper>
                {children}
              </AuthWrapper>
            </main>
          </AppDataProvider>
          <Toaster richColors position="top-center" />
        </ThemeProvider>
      </body>
    </html>
  );
}
