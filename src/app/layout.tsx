import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: {
    default: 'PlayMates — Better Together.',
    template: '%s · PlayMates',
  },
  description: 'Your favourite games. Your favourite people. One place.',
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
  ),
  openGraph: {
    title: 'PlayMates — Better Together.',
    description: 'Different Places. Same Game.',
    images: [{ url: '/branding/social.png', width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image', images: ['/branding/social.png'] },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
