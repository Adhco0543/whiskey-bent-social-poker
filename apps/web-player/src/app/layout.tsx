import type { Metadata, Viewport } from 'next';
import { Great_Vibes, Cinzel, Source_Serif_4 } from 'next/font/google';
import './globals.css';
import Providers from './providers';

const script = Great_Vibes({ subsets: ['latin'], weight: '400', variable: '--font-script', display: 'swap' });
const caps = Cinzel({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-caps', display: 'swap' });
const bodyFont = Source_Serif_4({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Whiskey Bent Social Poker', template: '%s · Whiskey Bent' },
  description: "Free-to-play social poker. No-Limit Hold'em, Pot-Limit Omaha, Sit & Go and multi-table tournaments with Gold Coins.",
  openGraph: { title: 'Whiskey Bent Social Poker', description: 'Pull up a chair. Free-to-play social poker with a Western soul.', images: ['/og.jpg'] },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#120906' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${script.variable} ${caps.variable} ${bodyFont.variable}`}>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
