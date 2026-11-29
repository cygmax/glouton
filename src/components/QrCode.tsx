import { useMemo } from "react";
import { qrSvgPath } from "../lib/qrcode.ts";

type Props = {
  value: string;
  size?: number;
};

/** QR code du `valeur` (générateur maison, voir lib/qrcode.ts), rendu en SVG. */
export function QrCode({ value, size = 160 }: Props) {
  const qr = useMemo(() => qrSvgPath(value), [value]);
  if (!qr) {
    return <p className="vide">Le lien est trop long pour tenir dans un QR code.</p>;
  }
  return (
    <svg
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      width={size}
      height={size}
      role="img"
      aria-label={`QR code de ${value}`}
      className="qrcode"
    >
      <rect width={qr.size} height={qr.size} fill="#ffffff" />
      <path d={qr.d} fill="#1f1812" />
    </svg>
  );
}
