import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BINUS Sports Hall | Sistem Reservasi Fasilitas Olahraga BINUS @Malang",
  description:
    "Portal reservasi lapangan, check-in Binusian Card atau QR, peminjaman alat olahraga, Open Match, pelaporan kerusakan, dan kritik saran GOR BINUS @Malang.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="font-sans bg-surface text-slate-900 antialiased">{children}</body>
    </html>
  );
}
