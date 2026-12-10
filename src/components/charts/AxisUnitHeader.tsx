/**
 * Shared Recharts v3 horizontal top-of-axis unit header component.
 * Eliminates clipped/overlapping vertical rotated Y-axis labels across all
 * engineering charts and guarantees crisp legibility on every screen size.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React from "react";

interface AxisUnitHeaderProps {
  viewBox?: { x?: number; y?: number; width?: number; height?: number };
  text: string;
  color: string;
  align?: "left" | "right";
}

export const AxisUnitHeader: React.FC<AxisUnitHeaderProps> = ({
  viewBox,
  text,
  color,
  align = "left",
}) => {
  if (!viewBox || viewBox.x == null || viewBox.y == null || viewBox.width == null) {
    return null;
  }
  const anchorX =
    align === "left" ? viewBox.x + viewBox.width - 2 : viewBox.x + 2;
  const textAnchor = align === "left" ? "end" : "start";

  return (
    <text
      x={anchorX}
      y={viewBox.y - 10}
      fill={color}
      textAnchor={textAnchor}
      fontSize={11.5}
      fontWeight={700}
      letterSpacing="0.01em"
    >
      {text}
    </text>
  );
};
