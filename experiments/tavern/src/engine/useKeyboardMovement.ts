import { useEffect, useRef } from "react";
import type { WorldPosition } from "./types";

const KEY_DIRECTIONS: Record<string, WorldPosition> = {
  w: { x: 0, y: -1 },
  arrowup: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  arrowdown: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  arrowleft: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
  arrowright: { x: 1, y: 0 },
};

/**
 * Captura WASD/setas e chama onDirectionChange sempre que o vetor de
 * movimento resultante muda (varias teclas podem estar pressionadas ao
 * mesmo tempo — diagonais funcionam naturalmente pela soma dos vetores).
 * Ignora o teclado quando o foco esta num campo de texto (ex: chat).
 */
export function useKeyboardMovement(
  onDirectionChange: (direction: WorldPosition) => void,
  enabled: boolean
): void {
  const pressedRef = useRef(new Set<string>());
  const lastSentRef = useRef<WorldPosition>({ x: 0, y: 0 });

  useEffect(() => {
    if (!enabled) return;

    function isTypingTarget(target: EventTarget | null): boolean {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
    }

    function computeDirection(): WorldPosition {
      let x = 0;
      let y = 0;
      for (const key of pressedRef.current) {
        const dir = KEY_DIRECTIONS[key];
        if (!dir) continue;
        x += dir.x;
        y += dir.y;
      }
      return { x: Math.sign(x), y: Math.sign(y) };
    }

    function emitIfChanged(): void {
      const dir = computeDirection();
      const last = lastSentRef.current;
      if (dir.x !== last.x || dir.y !== last.y) {
        lastSentRef.current = dir;
        onDirectionChange(dir);
      }
    }

    function handleKeyDown(e: KeyboardEvent): void {
      if (isTypingTarget(e.target)) return;
      const key = e.key.toLowerCase();
      if (!(key in KEY_DIRECTIONS)) return;
      e.preventDefault();
      pressedRef.current.add(key);
      emitIfChanged();
    }

    function handleKeyUp(e: KeyboardEvent): void {
      const key = e.key.toLowerCase();
      if (!(key in KEY_DIRECTIONS)) return;
      pressedRef.current.delete(key);
      emitIfChanged();
    }

    // Se a janela perder foco com teclas presas, solta tudo (evita
    // personagem "andando sozinho" depois de alt-tab).
    function handleBlur(): void {
      if (pressedRef.current.size === 0) return;
      pressedRef.current.clear();
      lastSentRef.current = { x: 0, y: 0 };
      onDirectionChange({ x: 0, y: 0 });
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      pressedRef.current.clear();
    };
  }, [onDirectionChange, enabled]);
}
