import type { Metadata } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import { AvisoDemo } from "@/components/AvisoDemo";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Olimpo Club · demonstração",
  description: "Agenda e CRM para barbearias (demonstração).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${bricolage.variable} ${inter.variable}`}>
      <body>
        <AvisoDemo />
        {children}
      </body>
    </html>
  );
}
