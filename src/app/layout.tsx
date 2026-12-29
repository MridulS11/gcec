import type { Metadata, Viewport } from "next";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";
import { A11yRuntime } from "@/components/A11yRuntime";
import { SnackbarHost } from "@/components/SnackbarHost";
import "./globals.css";

const uiFont = Source_Sans_3({
  variable: "--font-ui",
  subsets: ["latin"],
});

const headingFont = Source_Serif_4({
  variable: "--font-heading",
  subsets: ["latin"],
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
      className={`${uiFont.variable} ${headingFont.variable} h-full antialiased scroll-smooth`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("gcec-theme");var d=t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d){document.documentElement.classList.add("dark");}else{document.documentElement.classList.remove("dark");}if(localStorage.getItem("gcec-motion")==="paused")document.documentElement.classList.add("ui-paused");if(localStorage.getItem("gcec-sidebar")==="hidden")document.documentElement.classList.add("ui-sidebar-hidden");}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col overflow-x-clip font-sans bg-white text-slate-900 dark:bg-canvas dark:text-slate-100 transition-colors">
        <a href="#main-content" className="ui-skip">
          Skip to main content
        </a>
        {children}
        <A11yRuntime />
        <SnackbarHost />
      </body>
    </html>
  );
}
