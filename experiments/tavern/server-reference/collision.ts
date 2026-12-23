// Sistema de colisao simples e desacoplado da engine: cada mapa da taverna
// tem seu proprio arquivo <mapa>-collision.json (poligono andavel + moveis
// como obstaculos). TavernScene so consome a API deste arquivo — trocar de
// mapa e trocar o .webp + o .json correspondente, sem tocar em TavernScene.

export interface RawCollisionMap {
  mapId: string;
  imageWidth: number;
  imageHeight: number;
  notes?: string;
  walkableArea: RawPolygon;
  obstacles: RawShape[];
}

type RawPolygon = { type: "polygon"; points: [number, number][] };
type RawRect = { id: string; type: "rect"; x: number; y: number; width: number; height: number };
type RawCircle = { id: string; type: "circle"; cx: number; cy: number; radius: number };
type RawShapePolygon = { id: string; type: "polygon"; points: [number, number][] };
type RawShape = RawRect | RawCircle | RawShapePolygon;

interface RectPx {
  id: string;
  type: "rect";
  x: number;
  y: number;
  width: number;
  height: number;
}
interface CirclePx {
  id: string;
  type: "circle";
  cx: number;
  cy: number;
  radius: number;
}
interface PolygonPx {
  id?: string;
  type: "polygon";
  points: [number, number][];
}
type ObstaclePx = RectPx | CirclePx | PolygonPx;

export interface CollisionMap {
  mapId: string;
  imageWidth: number;
  imageHeight: number;
  walkableArea: PolygonPx;
  obstacles: ObstaclePx[];
}

/** Converte o JSON (fracoes 0..1 da imagem) para pixels da propria imagem de fundo. */
export function loadCollisionMap(raw: RawCollisionMap): CollisionMap {
  const { imageWidth: w, imageHeight: h } = raw;
  return {
    mapId: raw.mapId,
    imageWidth: w,
    imageHeight: h,
    walkableArea: {
      type: "polygon",
      points: raw.walkableArea.points.map(([fx, fy]) => [fx * w, fy * h]),
    },
    obstacles: raw.obstacles.map((shape) => toObstaclePx(shape, w, h)),
  };
}

function toObstaclePx(shape: RawShape, w: number, h: number): ObstaclePx {
  switch (shape.type) {
    case "rect":
      return {
        id: shape.id,
        type: "rect",
        x: shape.x * w,
        y: shape.y * h,
        width: shape.width * w,
        height: shape.height * h,
      };
    case "circle":
      // raio em pixels usa a largura da imagem como referencia unica, para
      // que o circulo permaneca um circulo de verdade no espaco em pixels
      // (que e isotropico), mesmo com imagem retangular.
      return { id: shape.id, type: "circle", cx: shape.cx * w, cy: shape.cy * h, radius: shape.radius * w };
    case "polygon":
      return { id: shape.id, type: "polygon", points: shape.points.map(([fx, fy]) => [fx * w, fy * h]) };
  }
}

/** true se o ponto esta dentro do poligono (algoritmo ray-casting). */
export function pointInPolygon(x: number, y: number, points: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Distancia do ponto ate o segmento [a,b]. */
function distToSegment(
  x: number,
  y: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((x - ax) * dx + (y - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const px = ax + t * dx;
  const py = ay + t * dy;
  return Math.hypot(x - px, y - py);
}

export function distToPolygonEdges(x: number, y: number, points: [number, number][]): number {
  let min = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j];
    const [bx, by] = points[i];
    min = Math.min(min, distToSegment(x, y, ax, ay, bx, by));
  }
  return min;
}

/** Circulo (centro + raio) fica inteiramente dentro do poligono andavel? */
function circleInsidePolygon(cx: number, cy: number, r: number, poly: PolygonPx): boolean {
  if (!pointInPolygon(cx, cy, poly.points)) return false;
  return distToPolygonEdges(cx, cy, poly.points) >= r;
}

function circleIntersectsRect(cx: number, cy: number, r: number, rect: RectPx): boolean {
  const nearestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
  const nearestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
  return Math.hypot(cx - nearestX, cy - nearestY) < r;
}

function circleIntersectsCircle(
  cx: number,
  cy: number,
  r: number,
  other: CirclePx
): boolean {
  return Math.hypot(cx - other.cx, cy - other.cy) < r + other.radius;
}

function circleIntersectsPolygon(
  cx: number,
  cy: number,
  r: number,
  poly: PolygonPx
): boolean {
  if (pointInPolygon(cx, cy, poly.points)) return true;
  return distToPolygonEdges(cx, cy, poly.points) < r;
}

function circleIntersectsObstacle(cx: number, cy: number, r: number, obstacle: ObstaclePx): boolean {
  switch (obstacle.type) {
    case "rect":
      return circleIntersectsRect(cx, cy, r, obstacle);
    case "circle":
      return circleIntersectsCircle(cx, cy, r, obstacle);
    case "polygon":
      return circleIntersectsPolygon(cx, cy, r, obstacle);
  }
}

/** Ponto (com raio de colisao) e valido: dentro da area andavel e livre de obstaculos. */
export function isBlocked(map: CollisionMap, x: number, y: number, radius: number): boolean {
  if (!circleInsidePolygon(x, y, radius, map.walkableArea)) return true;
  return map.obstacles.some((o) => circleIntersectsObstacle(x, y, radius, o));
}

export interface Point {
  x: number;
  y: number;
}

// ---------------------------------------------------------------------------
// Diagnostico — nao muda nenhum resultado de colisao, so explica o PORQUE
// de um ponto estar bloqueado. Usado por resolveMovement() no momento exato
// em que decide bloquear tudo, pra logar o valor real que reprovou o teste
// em vez de so o boolean final.
// ---------------------------------------------------------------------------

export interface BlockReason {
  point: Point;
  radius: number;
  insidePolygon: boolean;
  distanceToNearestEdge: number;
  /** null se o bloqueio veio do poligono (fora da area / perto demais da borda). */
  blockingObstacleId: string | null;
}

export function diagnoseBlock(map: CollisionMap, x: number, y: number, radius: number): BlockReason {
  const insidePolygon = pointInPolygon(x, y, map.walkableArea.points);
  const distanceToNearestEdge = distToPolygonEdges(x, y, map.walkableArea.points);

  let blockingObstacleId: string | null = null;
  for (const o of map.obstacles) {
    if (circleIntersectsObstacle(x, y, radius, o)) {
      blockingObstacleId = o.id ?? `${o.type}(sem id)`;
      break;
    }
  }

  return { point: { x, y }, radius, insidePolygon, distanceToNearestEdge, blockingObstacleId };
}

function formatBlockReason(label: string, reason: BlockReason): string {
  const { point, radius, insidePolygon, distanceToNearestEdge, blockingObstacleId } = reason;
  const parts = [
    `${label}: px=(${point.x.toFixed(1)}, ${point.y.toFixed(1)}) raio=${radius}`,
  ];
  if (!insidePolygon) {
    parts.push("-> FORA do walkableArea (pointInPolygon=false)");
  } else if (distanceToNearestEdge < radius) {
    parts.push(
      `-> dentro do walkableArea mas so tem ${distanceToNearestEdge.toFixed(1)}px ate a borda (< raio ${radius}px)`
    );
  } else if (blockingObstacleId) {
    parts.push(`-> colide com obstaculo "${blockingObstacleId}"`);
  } else {
    parts.push("-> nao deveria estar bloqueado (inconsistencia entre isBlocked e diagnoseBlock?)");
  }
  return parts.join(" ");
}

/**
 * Resolve movimento simples: tenta o destino completo; se bloqueado,
 * desliza so no eixo X ou so no eixo Y (contorna quinas de obstaculos sem
 * precisar de pathfinding); se nada funcionar, fica parado.
 *
 * Quando as tres tentativas falham, loga um diagnostico detalhado de cada
 * uma (via diagnoseBlock) para achar exatamente qual verificacao reprovou —
 * poligono (fora da area / perto demais da borda) ou obstaculo especifico.
 */
export function resolveMovement(
  map: CollisionMap,
  from: Point,
  to: Point,
  radius: number
): Point {
  if (!isBlocked(map, to.x, to.y, radius)) return to;

  const slideX: Point = { x: to.x, y: from.y };
  if (!isBlocked(map, slideX.x, slideX.y, radius)) return slideX;

  const slideY: Point = { x: from.x, y: to.y };
  if (!isBlocked(map, slideY.x, slideY.y, radius)) return slideY;

  console.warn(
    "[collision] movimento totalmente bloqueado — diagnostico:\n" +
      [
        formatBlockReason("from ", diagnoseBlock(map, from.x, from.y, radius)),
        formatBlockReason("to   ", diagnoseBlock(map, to.x, to.y, radius)),
        formatBlockReason("slideX", diagnoseBlock(map, slideX.x, slideX.y, radius)),
        formatBlockReason("slideY", diagnoseBlock(map, slideY.x, slideY.y, radius)),
      ].join("\n")
  );

  return from;
}