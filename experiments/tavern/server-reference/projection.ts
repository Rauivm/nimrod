import type { WorldPosition } from "./protocol.js";
import type { Point } from "./collision.js";

// Espelha FLOOR_QUAD e worldToScreen/imagePxToWorld de ../src/engine/TavernScene.ts.
// TEM que ficar igual ao cliente: se o mapa mudar, atualize os dois lados
// (ou promova isso a config compartilhada — ver README).
const FLOOR_QUAD = {
  topLeft: { x: 0.23, y: 0.21 },
  topRight: { x: 0.9, y: 0.21 },
  bottomRight: { x: 0.9, y: 0.87 },
  bottomLeft: { x: 0.23, y: 0.87 },
};

function lerpPoint(
  a: { x: number; y: number },
  b: { x: number; y: number },
  t: number
): { x: number; y: number } {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function worldToImagePx(pos: WorldPosition, imageWidth: number, imageHeight: number): Point {
  const { topLeft, topRight, bottomLeft, bottomRight } = FLOOR_QUAD;
  const top = lerpPoint(topLeft, topRight, pos.x);
  const bottom = lerpPoint(bottomLeft, bottomRight, pos.x);
  const point = lerpPoint(top, bottom, pos.y);
  return { x: point.x * imageWidth, y: point.y * imageHeight };
}

export function imagePxToWorld(px: Point, imageWidth: number, imageHeight: number): WorldPosition {
  const { topLeft, topRight, bottomLeft } = FLOOR_QUAD;
  const fx = px.x / imageWidth;
  const fy = px.y / imageHeight;

  const ux = topRight.x - topLeft.x;
  const uy = topRight.y - topLeft.y;
  const vx = bottomLeft.x - topLeft.x;
  const vy = bottomLeft.y - topLeft.y;
  const dx = fx - topLeft.x;
  const dy = fy - topLeft.y;
  const det = ux * vy - uy * vx || 1e-6;

  return {
    x: clamp01((dx * vy - dy * vx) / det),
    y: clamp01((ux * dy - uy * dx) / det),
  };
}
