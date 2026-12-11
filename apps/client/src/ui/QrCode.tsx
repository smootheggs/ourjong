import qrcode from "qrcode-generator";
import { useMemo } from "react";

/**
 * A QR code for `text`, drawn as one SVG path (crisp at any size), dark on white with the quiet
 * zone the standard asks for, so any phone camera reads it in every theme.
 */
export function QrCode({ text, size = 200, label }: { text: string; size?: number; label?: string }) {
  const { path, count } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { path: d, count: n + 8 };
  }, [text]);
  return (
    <svg
      role="img"
      aria-label={label ?? `QR code: ${text}`}
      width={size}
      height={size}
      viewBox={`0 0 ${count} ${count}`}
      shapeRendering="crispEdges"
      style={{ display: "block", borderRadius: 12, background: "#ffffff" }}
    >
      <path d={path} fill="#111111" />
    </svg>
  );
}
