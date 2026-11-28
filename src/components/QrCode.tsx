import { useMemo } from "react";
import { qrCheminSvg } from "../lib/qrcode.ts";

type Props = {
  valeur: string;
  taille?: number;
};

/** QR code du `valeur` (générateur maison, voir lib/qrcode.ts), rendu en SVG. */
export function QrCode({ valeur, taille = 160 }: Props) {
  const qr = useMemo(() => qrCheminSvg(valeur), [valeur]);
  if (!qr) {
    return <p className="vide">Le lien est trop long pour tenir dans un QR code.</p>;
  }
  return (
    <svg
      viewBox={`0 0 ${qr.taille} ${qr.taille}`}
      width={taille}
      height={taille}
      role="img"
      aria-label={`QR code de ${valeur}`}
      className="qrcode"
    >
      <rect width={qr.taille} height={qr.taille} fill="#ffffff" />
      <path d={qr.d} fill="#1f1812" />
    </svg>
  );
}
