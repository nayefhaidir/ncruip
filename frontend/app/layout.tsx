import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sistem Monitoring Evaluasi Konstruksi",
  description: "Dashboard Monitoring Evaluasi Konstruksi PLN Indonesia Power UIP",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
