import type { Metadata, Viewport } from 'next';
import './globals.css';

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400;1,700&family=Aref+Ruqaa:wght@400;700&family=Caveat:wght@400;500;600;700&family=Fraunces:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';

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
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
      </head>
      <body
        suppressHydrationWarning
        className="bg-[#F8F5EE] text-[#1F232B] antialiased selection:bg-[#2B4C7E]/15 selection:text-[#1F232B] overflow-x-hidden"
      >
        {children}
      </body>
    </html>
  );
}
