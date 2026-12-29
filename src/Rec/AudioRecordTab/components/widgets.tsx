import React from "react";
import { LEVEL_METER_ROW_THRESHOLDS } from "../types";
/**
 * Seven-segment digit map used by the timer display.
 */
const SEVEN_SEGMENT_DIGITS: Record<string, number> = {
  "0": 0b0111111,
  "1": 0b0000110,
  "2": 0b1011011,
  "3": 0b1001111,
  "4": 0b1100110,
  "5": 0b1101101,
  "6": 0b1111101,
  "7": 0b0000111,
  "8": 0b1111111,
  "9": 0b1101111,
  "-": 0b1000000,
  " ": 0b0000000,
};
export const SevenSegmentDigit: React.FC<{ char: string; active: boolean; height?: number }> = ({ char, active, height = 26 }) => {
  const T = 16;
  const H_PAD = 10;
  const V_PAD = 12;
  const R = T / 2;
  const mask = SEVEN_SEGMENT_DIGITS[char] ?? SEVEN_SEGMENT_DIGITS[" "];
  const isOn = (bit: number) => (mask & (1 << bit)) !== 0;
  const onColor = active ? "var(--accent-color)" : "var(--text-primary)";
  const hSeg = (cx: number, cy: number, len: number) => <rect x={cx - len / 2} y={cy - T / 2} width={len} height={T} rx={R} ry={R} fill={onColor} />;
  const vSeg = (cx: number, cy: number, len: number) => <rect x={cx - T / 2} y={cy - len / 2} width={T} height={len} rx={R} ry={R} fill={onColor} />;
  const H_LEN = 100 - H_PAD * 2;
  const V_LEN = 100 - V_PAD * 2 - T;
  return (
    <svg viewBox="0 0 100 200" width={(height * 100) / 200} height={height} style={{ display: "block", filter: active ? "drop-shadow(0 0 2px var(--accent-color))" : "none", opacity: active ? 1 : 0.75 }}>
      {isOn(0) && hSeg(50, T / 2, H_LEN)}
      {isOn(1) && vSeg(100 - T / 2, 100 - V_LEN / 2 - T / 2, V_LEN)}
      {isOn(2) && vSeg(100 - T / 2, 100 + V_LEN / 2 + T / 2, V_LEN)}
      {isOn(3) && hSeg(50, 200 - T / 2, H_LEN)}
      {isOn(4) && vSeg(T / 2, 100 + V_LEN / 2 + T / 2, V_LEN)}
      {isOn(5) && vSeg(T / 2, 100 - V_LEN / 2 - T / 2, V_LEN)}
      {isOn(6) && hSeg(50, 100, H_LEN)}
    </svg>
  );
};
export const SevenSegmentDisplay: React.FC<{ value: string; active: boolean; height?: number }> = ({ value, active, height = 26 }) => (
  <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", userSelect: "none" }}>
    {value.split("").map((char, idx) => {
      if (char === ":") {
        const dotColor = active ? "var(--accent-color)" : "var(--text-primary)";
        return (
          <div key={`sep-${idx}`} style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: `${height * 0.28}px`, height: `${height}px`, opacity: active ? 1 : 0.75 }}>
            <span style={{ display: "block", width: `${height * 0.14}px`, height: `${height * 0.14}px`, borderRadius: "50%", background: dotColor }} />
            <span style={{ display: "block", width: `${height * 0.14}px`, height: `${height * 0.14}px`, borderRadius: "50%", background: dotColor }} />
          </div>
        );
      }
      return <SevenSegmentDigit key={`digit-${idx}`} char={char} active={active} height={height} />;
    })}
  </div>
);
/**
 * A 4-row x 2-column level meter, matching the style of the player control bar's mini audio meter.
 */
export const LevelMeter: React.FC<{ level: number; active: boolean; title?: string }> = ({ level, active, title }) => {
  const clamped = Math.max(0, Math.min(1, level));
  return (
    <div
      title={title}
      style={{
        display: "flex",
        flexDirection: "column-reverse",
        gap: "1.5px",
        flexShrink: 0,
        marginLeft: "6px",
      }}
    >
      {Array.from({ length: 4 }).map((_, rowIndex) => (
        <div key={rowIndex} style={{ display: "flex", gap: "1.5px", height: "3px" }}>
          {[0, 1].map((colIndex) => {
            const columnOffset = colIndex === 0 ? 0 : 0.03;
            const rowLevel = Math.max(0, clamped - columnOffset);
            const threshold = LEVEL_METER_ROW_THRESHOLDS[rowIndex];
            const isFilled = active && rowLevel > threshold;
            return (
              <div
                key={colIndex}
                style={{
                  width: "6px",
                  height: "100%",
                  background: isFilled ? "var(--accent-color)" : "var(--border-color)",
                  borderRadius: "2px",
                  opacity: isFilled ? 1 : 0.4,
                }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
};
export const overlayBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "24px",
  height: "24px",
  borderRadius: "4px",
  border: "none",
  background: "rgba(255, 255, 255, 0.12)",
  color: "#ffffff",
  cursor: "pointer",
  outline: "none",
  backdropFilter: "blur(4px)",
  WebkitBackdropFilter: "blur(4px)",
};
/**
 * Lightweight replacement icons for the batch-mode checkbox toggle.
 */
export const CheckSquareIcon: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="9 11 12 14 22 4" />
    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
  </svg>
);
export const SquareCheckIcon: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
  </svg>
);
