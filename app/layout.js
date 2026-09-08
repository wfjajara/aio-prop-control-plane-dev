import { Analytics } from '@vercel/analytics/next';

export const metadata = {
  title: "AIO Prop Control Plane",
  robots: { index: false, follow: false }
};

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
