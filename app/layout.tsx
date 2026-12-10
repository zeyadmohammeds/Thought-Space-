import type { Metadata, Viewport } from 'next';
import {
  Fraunces,
  Plus_Jakarta_Sans,
  IBM_Plex_Sans_Arabic,
  Caveat,
  Aref_Ruqaa,
  Amiri,
  JetBrains_Mono,
} from 'next/font/google';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-arabic',
  display: 'swap',
});

const caveat = Caveat({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-hand',
  display: 'swap',
});

const arefRuqaa = Aref_Ruqaa({
  subsets: ['arabic'],
  weight: ['400', '700'],
  variable: '--font-arabic-hand',
  display: 'swap',
});

const amiri = Amiri({
  subsets: ['arabic'],
  weight: ['400', '700'],
  style: ['normal', 'italic'],
  variable: '--font-arabic-serif',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Thoughtspace — Infinite AI Thinking Canvas',
  description:
    'An infinite, paper-inspired spatial thinking canvas with organic ink connections and contextual Gemini intelligence.',
  openGraph: {
    title: 'Thoughtspace — Infinite AI Thinking Canvas',
    description:
      'Think freely. Connect naturally. Discover unexpectedly. An infinite notebook that understands your thoughts.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Thoughtspace — Infinite AI Thinking Canvas',
    description:
      'Think freely. Connect naturally. Discover unexpectedly.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#F8F5EE',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakarta.variable} ${ibmPlexArabic.variable} ${caveat.variable} ${arefRuqaa.variable} ${amiri.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#F8F5EE] text-[#1F232B] antialiased selection:bg-[#2B4C7E]/15 selection:text-[#1F232B] overflow-x-hidden"
      >
        {children}
      </body>
    </html>
  );
}
