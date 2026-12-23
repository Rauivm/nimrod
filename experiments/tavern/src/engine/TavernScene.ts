import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
  type FederatedPointerEvent,
} from "pixi.js";
import type { TavernPlayer, WorldPosition } from "./types";
import {
  loadCollisionMap,
  resolveMovement,
  diagnoseBlock,
  type CollisionMap,
  type Point,
  type RawCollisionMap,
} from "./collision";

import tavernBg from "../../assets/tavern.webp";
import tavernCollisionRaw from "../../assets/tavern-collision.json";

/**
 * Quadrilatero do "chao andavel" da taverna, em fracoes (0..1) da imagem de
 * fundo. Mapeia posicao normalizada de mundo (x,y) -> ponto na imagem de
 * fundo, via interpolacao bilinear. A arte de fundo e estatica; so os
 * tokens se movem por cima dela.
 *
 * O mapa atual e top-down/ortografico (nao isometrico), entao o quadrilatero
 * e um retangulo de verdade (lados paralelos) — isso permite inverter a
 * projecao com uma formula exata (ver imagePxToWorld) em vez de busca por
 * amostragem.
 */
const FLOOR_QUAD = {
  topLeft: { x: 0.23, y: 0.21 },
  topRight: { x: 0.9, y: 0.21 },
  bottomRight: { x: 0.9, y: 0.87 },
  bottomLeft: { x: 0.23, y: 0.87 },
};

/** Raio de colisao do personagem, em pixels da imagem de fundo. */
const PLAYER_COLLISION_RADIUS_PX = 20;

/** Zoom extra sobre o cover-fit (1 = soh cobre a tela, sem cortar nada). */
const CAMERA_ZOOM = 1.25;

/** Suavizacao do seguimento de camera (0..1, por frame — maior = mais rapido). */
const CAMERA_FOLLOW_LERP = 0.08;

/**
 * Velocidade da PREDICAO local, em unidades de mundo/segundo. Isso e so
 * "achismo" visual pra resposta instantanea ao input — quem manda de
 * verdade e o servidor (o back-end aplica o mesmo teto de velocidade,
 * MAX_SPEED_WORLD_PER_SEC).
 * As duas constantes devem ficar em sincronia; idealmente viram config
 * compartilhada quando isso for promovido a pacote comum front/back.
 */
const LOCAL_PREDICTED_SPEED = 0.18;

/** Suavizacao da interpolacao de jogadores remotos (0..1 por frame). */
const REMOTE_INTERP_LERP = 0.25;

/** Divergencia (em unidades de mundo) a partir da qual so suavizamos a correcao. */
const RECONCILE_SOFT_THRESHOLD = 0.01;
/** Divergencia a partir da qual corrigimos na hora (servidor bloqueou algo que o cliente nao previu). */
const RECONCILE_SNAP_THRESHOLD = 0.05;
const RECONCILE_LERP = 0.18;

const BUBBLE_LIFETIME_MS = 4200;

interface PlayerVisual {
  container: Container;
  shadow: Graphics;
  token: Sprite;
  pin: Graphics;
  nameLabel: Text;
  levelLabel: Text;
  bubble: Container | null;
  bubbleTimeout: number | null;
  data: TavernPlayer;
  renderPos: WorldPosition; // posicao exibida (predita p/ local, interpolada p/ remoto)
  serverPos: WorldPosition; // ultima posicao autoritativa recebida do servidor
  /** Date.now() da ultima vez que serverPos mudou de verdade (spawn conta como a primeira). */
  lastServerUpdateAt: number;
  /** Somente para o jogador local: input ativo (clique OU direcao, nunca os dois). */
  predictedTarget: WorldPosition | null;
  predictedDirection: WorldPosition;
}

export interface TavernSceneCallbacks {
  onFloorClick?: (worldPos: WorldPosition) => void;
}

export class TavernScene {
  private app: Application | null = null;
  private worldLayer!: Container;
  private tokenLayer!: Container;
  private bgTexture: Texture | null = null;
  private fallbackTokenTexture: Texture | null = null;
  private tokenTextureCache = new Map<string, Promise<Texture>>();
  private collisionMap: CollisionMap | null = null;
  private players = new Map<string, PlayerVisual>();
  private localPlayerId: string | null = null;
  private cameraPos = { x: 0, y: 0 };
  private destroyed = false;

  constructor(private readonly callbacks: TavernSceneCallbacks = {}) {}

  async init(mount: HTMLDivElement): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: mount,
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    if (this.destroyed) {
      app.destroy(true);
      return;
    }
    this.app = app;
    mount.appendChild(app.canvas);

    // textura neutra gerada em runtime (nao e arte de placeholder em disco):
    // so aparece por um instante se o token real ainda nao carregou, ou como
    // fallback defensivo se a URL falhar.
    const fallbackGfx = new Graphics()
      .circle(0, 0, 20)
      .fill({ color: 0x4a3a28, alpha: 0.9 })
      .stroke({ color: 0x1a140a, width: 2 });
    this.fallbackTokenTexture = app.renderer.generateTexture(fallbackGfx);
    fallbackGfx.destroy();

    const bgTexture = await Assets.load<Texture>(tavernBg);
    this.bgTexture = bgTexture;
    this.collisionMap = loadCollisionMap(tavernCollisionRaw as unknown as RawCollisionMap);

    // Guarda critica: worldToScreen/imagePxToWorld usam bgTexture.width/height
    // (o tamanho REAL da imagem carregada), enquanto o mapa de colisao foi
    // convertido usando imageWidth/imageHeight DECLARADOS no proprio JSON.
    // Se essas duas fontes divergirem (imagem trocada/recomprimida sem
    // atualizar o JSON, ou vice-versa), toda a colisao passa a operar numa
    // escala errada — o personagem pode nascer efetivamente fora da area
    // andavel sem nenhum erro visivel, e praticamente qualquer movimento
    // fica bloqueado. Isso silencioso e pior que um crash: avisa alto.
    if (
      this.collisionMap.imageWidth !== bgTexture.width ||
      this.collisionMap.imageHeight !== bgTexture.height
    ) {
      console.error(
        "[tavern] tavern-collision.json declara %dx%d mas tavern.webp carregou como %dx%d — " +
          "a colisao vai operar na escala errada. Regenere o collision.json com o imageWidth/" +
          "imageHeight reais do asset atual (ou vice-versa).",
        this.collisionMap.imageWidth,
        this.collisionMap.imageHeight,
        bgTexture.width,
        bgTexture.height
      );
    }

    // Dump da geometria realmente carregada + algumas conversoes de amostra,
    // pra comparar numero-a-numero com o que se espera em vez de supor.
    console.warn(
      "[tavern] walkableArea (px):",
      this.collisionMap.walkableArea.points.map(([x, y]) => `(${x.toFixed(0)},${y.toFixed(0)})`).join(" ")
    );
    console.warn(
      "[tavern] obstaculos carregados (%d):",
      this.collisionMap.obstacles.length,
      this.collisionMap.obstacles.map((o) => o.id ?? `${o.type}(sem id)`)
    );
    for (const sample of [
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 1 },
    ]) {
      const px = this.worldToScreen(sample);
      const back = this.imagePxToWorld(px);
      console.warn(
        "[tavern] amostra world(%s,%s) -> px(%s,%s) -> world(%s,%s)%s",
        sample.x,
        sample.y,
        px.x.toFixed(1),
        px.y.toFixed(1),
        back.x.toFixed(4),
        back.y.toFixed(4),
        Math.abs(back.x - sample.x) > 0.001 || Math.abs(back.y - sample.y) > 0.001
          ? " <-- ida-e-volta NAO bate, investigar imagePxToWorld/worldToScreen"
          : ""
      );
    }

    this.worldLayer = new Container();
    app.stage.addChild(this.worldLayer);

    const bg = new Sprite(bgTexture);
    bg.eventMode = "static";
    bg.cursor = "pointer";
    bg.on("pointertap", (e: FederatedPointerEvent) => {
      const local = bg.toLocal(e.global);
      const world = this.imagePxToWorld({ x: local.x, y: local.y });
      this.callbacks.onFloorClick?.(world);
    });
    this.worldLayer.addChild(bg);

    this.tokenLayer = new Container();
    this.tokenLayer.sortableChildren = true;
    this.worldLayer.addChild(this.tokenLayer);

    this.cameraPos = this.computeCameraTarget(bgTexture.width, bgTexture.height);
    this.applyCameraTransform();
    app.renderer.on("resize", () => this.applyCameraTransform());

    app.ticker.add(() => this.tick());
  }

  // -------------------------------------------------------------------
  // Camera: cover-fit (nunca mostra area vazia), zoom leve, segue o
  // jogador local, sempre limitada aos cantos da imagem.
  // -------------------------------------------------------------------

  private computeCoverScale(): number {
    if (!this.app || !this.bgTexture) return 1;
    const { width, height } = this.app.screen;
    return Math.max(width / this.bgTexture.width, height / this.bgTexture.height) * CAMERA_ZOOM;
  }

  private computeCameraTarget(bgW: number, bgH: number): { x: number; y: number } {
    const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
    if (local) return this.worldToScreen(local.renderPos);
    const { topLeft, bottomRight } = FLOOR_QUAD;
    return {
      x: ((topLeft.x + bottomRight.x) / 2) * bgW,
      y: ((topLeft.y + bottomRight.y) / 2) * bgH,
    };
  }

  private applyCameraTransform(): void {
    if (!this.app || !this.bgTexture) return;
    const { width, height } = this.app.screen;
    const bgW = this.bgTexture.width;
    const bgH = this.bgTexture.height;
    const scale = this.computeCoverScale();
    this.worldLayer.scale.set(scale);

    const targetPx = this.computeCameraTarget(bgW, bgH);
    const desiredX = width / 2 - targetPx.x * scale;
    const desiredY = height / 2 - targetPx.y * scale;

    const minX = Math.min(0, width - bgW * scale);
    const minY = Math.min(0, height - bgH * scale);
    const clampedX = Math.max(minX, Math.min(0, desiredX));
    const clampedY = Math.max(minY, Math.min(0, desiredY));

    this.cameraPos.x += (clampedX - this.cameraPos.x) * CAMERA_FOLLOW_LERP;
    this.cameraPos.y += (clampedY - this.cameraPos.y) * CAMERA_FOLLOW_LERP;
    this.worldLayer.x = this.cameraPos.x;
    this.worldLayer.y = this.cameraPos.y;
  }

  // -------------------------------------------------------------------
  // Projecao mundo <-> pixel da imagem de fundo (ver nota no FLOOR_QUAD).
  // -------------------------------------------------------------------

  private worldToScreen(pos: WorldPosition): { x: number; y: number } {
    const { topLeft, topRight, bottomLeft, bottomRight } = FLOOR_QUAD;
    const top = lerpPoint(topLeft, topRight, pos.x);
    const bottom = lerpPoint(bottomLeft, bottomRight, pos.x);
    const point = lerpPoint(top, bottom, pos.y);
    const w = this.bgTexture?.width ?? 1024;
    const h = this.bgTexture?.height ?? 1536;
    return { x: point.x * w, y: point.y * h };
  }

  private imagePxToWorld(px: Point): WorldPosition {
    const { topLeft, topRight, bottomLeft } = FLOOR_QUAD;
    const w = this.bgTexture?.width ?? 1024;
    const h = this.bgTexture?.height ?? 1536;
    const fx = px.x / w;
    const fy = px.y / h;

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

  // -------------------------------------------------------------------
  // Movimento: local predito (clique/WASD) + colisao; remoto so interpola
  // a posicao autoritativa que o servidor manda (sem simulacao local).
  // -------------------------------------------------------------------

  private tick(): void {
    const dt = (this.app?.ticker.deltaMS ?? 16) / 1000;
    for (const visual of this.players.values()) {
      if (visual.data.isLocalPlayer) this.stepLocalPredicted(visual, dt);
      else this.stepRemoteInterpolated(visual);
      this.applyDepthOrdering(visual);
    }
    this.applyCameraTransform();
  }

  private stepLocalPredicted(visual: PlayerVisual, dt: number): void {
    const dir = visual.predictedDirection;
    const hasDirection = dir.x !== 0 || dir.y !== 0;

    let proposed: WorldPosition | null = null;
    if (hasDirection) {
      const len = Math.hypot(dir.x, dir.y) || 1;
      const step = LOCAL_PREDICTED_SPEED * dt;
      proposed = {
        x: visual.renderPos.x + (dir.x / len) * step,
        y: visual.renderPos.y + (dir.y / len) * step,
      };
    } else if (visual.predictedTarget) {
      const target = visual.predictedTarget;
      const dx = target.x - visual.renderPos.x;
      const dy = target.y - visual.renderPos.y;
      const dist = Math.hypot(dx, dy);
      const step = LOCAL_PREDICTED_SPEED * dt;
      proposed =
        dist <= step || dist < 0.001
          ? { ...target }
          : { x: visual.renderPos.x + (dx / dist) * step, y: visual.renderPos.y + (dy / dist) * step };
    }

    if (proposed) {
      if (this.collisionMap) {
        const fromPx = this.worldToScreen(visual.renderPos);
        const proposedPx = this.worldToScreen(proposed);
        const resolvedPx = resolveMovement(
          this.collisionMap,
          fromPx,
          proposedPx,
          PLAYER_COLLISION_RADIUS_PX
        );
        if (resolvedPx !== fromPx) {
          visual.renderPos = this.imagePxToWorld(resolvedPx);
        } else if (visual.predictedTarget) {
          console.warn(
            "[tavern] bloqueio total para %s: world.from=(%s,%s) world.to=(%s,%s) px.from=(%s,%s) px.to=(%s,%s)",
            visual.data.id,
            visual.renderPos.x.toFixed(4),
            visual.renderPos.y.toFixed(4),
            proposed.x.toFixed(4),
            proposed.y.toFixed(4),
            fromPx.x.toFixed(1),
            fromPx.y.toFixed(1),
            proposedPx.x.toFixed(1),
            proposedPx.y.toFixed(1)
          );
          // previsao local bateu em algo: para de tentar e espera o servidor
          // confirmar/corrigir (ele e quem decide a posicao final de verdade).
          visual.predictedTarget = null;
        }
      } else {
        visual.renderPos = proposed;
      }
    }

    this.reconcileWithServer(visual);
    this.placeVisual(visual);
  }

  /** Corrige a predicao local contra a ultima posicao autoritativa conhecida. */
  private reconcileWithServer(visual: PlayerVisual): void {
    const drift = Math.hypot(
      visual.serverPos.x - visual.renderPos.x,
      visual.serverPos.y - visual.renderPos.y
    );
    const staleForMs = Date.now() - visual.lastServerUpdateAt;

    if (drift > RECONCILE_SNAP_THRESHOLD) {
      console.warn(
        "[tavern] RECONCILIACAO: snap total. %s renderPos=(%s,%s) -> serverPos=(%s,%s) drift=%s " +
          "serverPos parado ha %sms sem atualizar%s",
        visual.data.id,
        visual.renderPos.x.toFixed(4),
        visual.renderPos.y.toFixed(4),
        visual.serverPos.x.toFixed(4),
        visual.serverPos.y.toFixed(4),
        drift.toFixed(4),
        staleForMs,
        staleForMs > 500
          ? " <-- serverPos esta parado a mais de 500ms: o servidor provavelmente nao esta confirmando movimento (TAVERN_PLAYER_MOVED nunca chega), entao a reconciliacao esta arrastando o personagem de volta pro spawn mesmo sem colisao nenhuma"
          : ""
      );
      visual.renderPos = { ...visual.serverPos };
    } else if (drift > RECONCILE_SOFT_THRESHOLD) {
      console.warn(
        "[tavern] RECONCILIACAO: puxando %s%% na direcao do servidor. %s renderPos=(%s,%s) serverPos=(%s,%s) drift=%s serverPos parado ha %sms",
        (RECONCILE_LERP * 100).toFixed(0),
        visual.data.id,
        visual.renderPos.x.toFixed(4),
        visual.renderPos.y.toFixed(4),
        visual.serverPos.x.toFixed(4),
        visual.serverPos.y.toFixed(4),
        drift.toFixed(4),
        staleForMs
      );
      visual.renderPos = {
        x: visual.renderPos.x + (visual.serverPos.x - visual.renderPos.x) * RECONCILE_LERP,
        y: visual.renderPos.y + (visual.serverPos.y - visual.renderPos.y) * RECONCILE_LERP,
      };
    }
  }

  /** Jogadores remotos nunca rodam colisao local — so seguem o que o servidor confirmou. */
  private stepRemoteInterpolated(visual: PlayerVisual): void {
    const dx = visual.serverPos.x - visual.renderPos.x;
    const dy = visual.serverPos.y - visual.renderPos.y;
    if (Math.hypot(dx, dy) < 0.0005) {
      visual.renderPos = visual.serverPos;
    } else {
      visual.renderPos = {
        x: visual.renderPos.x + dx * REMOTE_INTERP_LERP,
        y: visual.renderPos.y + dy * REMOTE_INTERP_LERP,
      };
    }
    this.placeVisual(visual);
  }

  private placeVisual(visual: PlayerVisual): void {
    const screenPos = this.worldToScreen(visual.renderPos);
    visual.container.position.set(screenPos.x, screenPos.y);
  }

  private applyDepthOrdering(visual: PlayerVisual): void {
    visual.container.zIndex = Math.round(visual.renderPos.y * 1000);
  }

  // -------------------------------------------------------------------
  // API publica chamada pelo useTavern a partir dos eventos do servidor.
  // -------------------------------------------------------------------

  /** Input continuo (WASD/setas). Vetor normalizado; {0,0} = teclas soltas. */
  setLocalDirection(direction: WorldPosition): void {
    const visual = this.localVisual();
    if (!visual) return;
    visual.predictedDirection = direction;
    if (direction.x !== 0 || direction.y !== 0) visual.predictedTarget = null;
  }

  /** Clique-para-andar. */
  setLocalTarget(target: WorldPosition): void {
    const visual = this.localVisual();
    if (!visual) return;
    visual.predictedTarget = target;
    visual.predictedDirection = { x: 0, y: 0 };
  }

  /** PLAYER_MOVED / POSITION_SYNC: atualiza a posicao autoritativa conhecida. */
  applyServerPosition(playerId: string, position: WorldPosition): void {
    const visual = this.players.get(playerId);
    if (!visual) return;
    console.warn(
      "[tavern] servidor confirmou posicao de %s: (%s,%s) — %sms desde a ultima confirmacao",
      playerId,
      position.x.toFixed(4),
      position.y.toFixed(4),
      Date.now() - visual.lastServerUpdateAt
    );
    visual.serverPos = position;
    visual.lastServerUpdateAt = Date.now();
  }

  /** PLAYER_STOPPED: posicao final autoritativa + limpa qualquer predicao local pendente. */
  applyServerStop(playerId: string, position: WorldPosition): void {
    const visual = this.players.get(playerId);
    if (!visual) return;
    visual.serverPos = position;
    visual.lastServerUpdateAt = Date.now();
    if (visual.data.isLocalPlayer) {
      visual.predictedDirection = { x: 0, y: 0 };
      visual.predictedTarget = null;
    }
  }

  private localVisual(): PlayerVisual | undefined {
    return this.localPlayerId ? this.players.get(this.localPlayerId) : undefined;
  }

  addOrUpdatePlayer(player: TavernPlayer): void {
    const existing = this.players.get(player.id);
    if (existing) {
      const tokenChanged = existing.data.tokenImageUrl !== player.tokenImageUrl;
      existing.data = { ...existing.data, ...player };
      existing.nameLabel.text = player.name;
      existing.levelLabel.text = `Lv ${player.level}`;
      existing.serverPos = player.position;
      existing.lastServerUpdateAt = Date.now();
      this.logSpawnDiagnosis(player.id, player.position);
      if (existing.data.isLocalPlayer && !existing.predictedTarget) {
        // ainda nao ha predicao ativa (spawn inicial): posiciona direto na
        // posicao autoritativa em vez de esperar a reconciliacao suavizar.
        existing.renderPos = { ...player.position };
      }
      if (tokenChanged) this.applyTokenTexture(existing, player.tokenImageUrl);
      return;
    }
    if (player.isLocalPlayer) this.localPlayerId = player.id;
    this.createPlayerVisual(player);
  }

  removePlayer(playerId: string): void {
    const visual = this.players.get(playerId);
    if (!visual) return;
    if (visual.bubbleTimeout) window.clearTimeout(visual.bubbleTimeout);
    visual.container.destroy({ children: true });
    this.players.delete(playerId);
    if (this.localPlayerId === playerId) this.localPlayerId = null;
  }

  say(playerId: string, text: string): void {
    const visual = this.players.get(playerId);
    if (!visual) return;

    if (visual.bubble) {
      visual.bubble.destroy({ children: true });
      visual.bubble = null;
    }
    if (visual.bubbleTimeout) window.clearTimeout(visual.bubbleTimeout);

    const bubble = buildSpeechBubble(text);
    bubble.y = -76;
    visual.container.addChild(bubble);
    visual.bubble = bubble;
    visual.bubbleTimeout = window.setTimeout(() => {
      bubble.destroy({ children: true });
      if (visual.bubble === bubble) visual.bubble = null;
    }, BUBBLE_LIFETIME_MS);
  }

  private createPlayerVisual(player: TavernPlayer): void {
    const container = new Container();
    container.sortableChildren = true;

    const shadow = new Graphics().ellipse(0, 3, 17, 6).fill({ color: 0x000000, alpha: 0.4 });
    shadow.zIndex = 0;

    const token = new Sprite(this.fallbackTokenTexture ?? Texture.WHITE);
    token.anchor.set(0.5, 1);
    token.width = 40;
    token.height = 40;
    token.y = 0;
    token.zIndex = 1;

    const pin = new Graphics()
      .poly([0, -50, 5, -45, 0, -40, -5, -45])
      .fill({ color: parseAccentColor(player.accentColor) })
      .stroke({ color: 0x1a140a, width: 1.5 });
    pin.zIndex = 2;

    const nameStyle = new TextStyle({
      fontFamily: "Cinzel, Georgia, serif",
      fontSize: 13,
      fill: 0xf5e6c8,
      stroke: { color: 0x1a140a, width: 3 },
      fontWeight: "600",
    });
    const nameLabel = new Text({ text: player.name, style: nameStyle });
    nameLabel.anchor.set(0.5, 1);
    nameLabel.y = -54;
    nameLabel.zIndex = 2;

    const levelStyle = new TextStyle({
      fontFamily: "Spectral, Georgia, serif",
      fontSize: 10,
      fill: 0xc9a86a,
      stroke: { color: 0x1a140a, width: 2 },
    });
    const levelLabel = new Text({ text: `Lv ${player.level}`, style: levelStyle });
    levelLabel.anchor.set(0.5, 1);
    levelLabel.y = -66;
    levelLabel.zIndex = 2;

    container.addChild(shadow, token, pin, nameLabel, levelLabel);
    this.tokenLayer.addChild(container);

    this.logSpawnDiagnosis(player.id, player.position);
    const visual: PlayerVisual = {
      container,
      shadow,
      token,
      pin,
      nameLabel,
      levelLabel,
      bubble: null,
      bubbleTimeout: null,
      data: player,
      renderPos: { ...player.position },
      serverPos: { ...player.position },
      lastServerUpdateAt: Date.now(),
      predictedTarget: null,
      predictedDirection: { x: 0, y: 0 },
    };
    this.players.set(player.id, visual);
    this.applyTokenTexture(visual, player.tokenImageUrl);
    this.placeVisual(visual);
  }

  /**
   * So loga: nao reposiciona nada. Mostra a posicao de mundo, a pixel
   * correspondente e o diagnostico completo de isBlocked() (poligono vs
   * obstaculo) pra essa posicao — pra confirmar ou descartar "spawn perto
   * demais da borda" como causa, com numeros reais em vez de suposicao.
   */
  private logSpawnDiagnosis(playerId: string, pos: WorldPosition): void {
    if (!this.collisionMap) return;
    const px = this.worldToScreen(pos);
    const reason = diagnoseBlock(this.collisionMap, px.x, px.y, PLAYER_COLLISION_RADIUS_PX);
    const blocked = !reason.insidePolygon || reason.distanceToNearestEdge < PLAYER_COLLISION_RADIUS_PX || !!reason.blockingObstacleId;
    console.warn(
      "[tavern] spawn de %s: world=(%s,%s) px=(%s,%s) insidePolygon=%s distanciaAteBorda=%spx obstaculo=%s -> %s",
      playerId,
      pos.x.toFixed(4),
      pos.y.toFixed(4),
      px.x.toFixed(1),
      px.y.toFixed(1),
      reason.insidePolygon,
      reason.distanceToNearestEdge.toFixed(1),
      reason.blockingObstacleId ?? "nenhum",
      blocked ? "BLOQUEADO" : "livre"
    );
  }

  /** Carrega o token/retrato real do personagem (Foundry). Sem placeholders — so um fallback neutro se a URL falhar. */
  private applyTokenTexture(visual: PlayerVisual, url: string): void {
    this.loadTokenTexture(url).then((texture) => {
      if (this.players.get(visual.data.id) !== visual) return; // token foi removido/trocado enquanto carregava
      visual.token.texture = texture;
    });
  }

  private loadTokenTexture(url: string): Promise<Texture> {
    let pending = this.tokenTextureCache.get(url);
    if (!pending) {
      pending = Assets.load<Texture>({
        alias: url,
        src: url,
        parser: "loadTextures",
      }).catch((err) => {
        console.warn("[tavern] falha ao carregar token do personagem:", url, err);
        return this.fallbackTokenTexture ?? Texture.WHITE;
      });
      this.tokenTextureCache.set(url, pending);
    }
    return pending;
  }

  destroy(): void {
    this.destroyed = true;
    this.players.forEach((v) => v.container.destroy({ children: true }));
    this.players.clear();
    this.app?.destroy(true, { children: true });
    this.app = null;
  }
}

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

function parseAccentColor(hex: string | undefined): number {
  if (!hex) return 0xc9a34a; // dourado neutro padrao
  const clean = hex.replace("#", "");
  const parsed = Number.parseInt(clean, 16);
  return Number.isFinite(parsed) ? parsed : 0xc9a34a;
}

function buildSpeechBubble(text: string): Container {
  const style = new TextStyle({
    fontFamily: "Spectral, Georgia, serif",
    fontSize: 17,
    fill: 0x2a1d10,
    wordWrap: true,
    wordWrapWidth: 240,
    align: "center",
    lineHeight: 21,
  });
  const label = new Text({ text, style });
  label.anchor.set(0.5, 0.5);

  const paddingX = 16;
  const paddingY = 12;
  const w = Math.min(260, label.width + paddingX * 2);
  const h = label.height + paddingY * 2;

  const bg = new Graphics()
    .roundRect(-w / 2, -h, w, h, 12)
    .fill({ color: 0xf4ecd8, alpha: 0.97 })
    .stroke({ color: 0x8a6d3b, width: 1.5 });
  bg.poly([-7, 0, 7, 0, 0, 10]).fill({ color: 0xf4ecd8, alpha: 0.97 });

  label.position.set(0, -h / 2);

  const container = new Container();
  container.addChild(bg, label);
  return container;
}