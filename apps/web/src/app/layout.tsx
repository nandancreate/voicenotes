import type { Metadata } from 'next';
import {
  Bricolage_Grotesque,
  Instrument_Sans,
  Source_Serif_4,
} from 'next/font/google';
import './globals.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-heading',
  display: 'swap',
});

const instrument = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ui',
  display: 'swap',
});

const sourceSerif = Source_Serif_4({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-note',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'VoiceNotes',
  description: 'Speak, get a clean, organised note.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${instrument.variable} ${sourceSerif.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
