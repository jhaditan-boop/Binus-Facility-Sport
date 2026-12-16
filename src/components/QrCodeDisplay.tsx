"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrCodeDisplayProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeDisplay({ value, size = 168, label }: QrCodeDisplayProps) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size,
      margin: 2,
      color: {
        dark: "#0F172A",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (error) {
    return (
      <div
        className="flex items-center justify-center rounded border border-rose-300 bg-rose-50 text-xs text-rose-900 p-3 text-center"
        style={{ width: size, height: size }}
      >
        Gagal memuat QR Code. Gunakan token: {value}
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        className="flex items-center justify-center rounded border border-slate-200 bg-slate-100 text-xs text-slate-600"
        style={{ width: size, height: size }}
      >
        Memuat QR...
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <img
        src={dataUrl}
        alt={label || `Digital QR Code ${value}`}
        width={size}
        height={size}
        className="rounded border border-slate-200 bg-white p-1"
      />
      <code className="font-mono text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
        {value}
      </code>
    </div>
  );
}
