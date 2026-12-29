import React, { useState } from 'react';
import { MoveHorizontal } from 'lucide-react';

export default function CompareSlider({ beforeUrl, afterUrl, bgStyle }) {
  const [position, setPosition] = useState(50);

  return (
    <div className="compare-wrapper" aria-label="Perbandingan sebelum dan sesudah">
      {/* After image sits behind/underneath with chosen background */}
      <div className={bgStyle.className} style={bgStyle.style}>
        <img src={afterUrl} alt="Hasil setelah background dihapus" />
      </div>

      {/* Before image clipped to left side */}
      <div
        className="compare-after-layer"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <img src={beforeUrl} alt="Gambar asli sebelum dihapus" />
      </div>

      <span className="compare-label compare-label-left">Asli</span>
      <span className="compare-label compare-label-right">Hasil</span>

      <div className="compare-divider" style={{ left: `${position}%` }}>
        <div className="compare-handle">
          <MoveHorizontal size={15} strokeWidth={2} />
        </div>
      </div>

      <input
        type="range"
        min="0"
        max="100"
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
        className="compare-range-input"
        aria-label="Geser untuk membandingkan gambar asli dan hasil"
      />
    </div>
  );
}
