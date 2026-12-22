import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces } from "next/font/google";
import { SnackbarHost } from "@/components/SnackbarHost";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: "A2A Portal — Global Cultural Exchange Council (GCEC)",
  description:
    "Admission to Alumni (A2A) Scholarship Portal for foreign-student scholarships under the Global Cultural Exchange Council.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${dmSans.variable} ${fraunces.variable} h-full antialiased scroll-smooth`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("gcec-theme");var d=t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d){document.documentElement.classList.add("dark");}else{document.documentElement.classList.remove("dark");}}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col overflow-x-clip font-sans bg-white text-slate-900 dark:bg-[#07111f] dark:text-slate-100 transition-colors">
        {children}
        <SnackbarHost />
      </body>
    </html>
  );
}
