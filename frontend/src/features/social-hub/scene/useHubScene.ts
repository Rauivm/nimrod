import { useEffect, useRef, useState } from 'react';
import { mountHubScene } from './mountHubScene';
import type { HubSceneHandle, SceneStatus } from './mountHubScene';
import type { InteractionId } from '../world/tavernMap';
import type { HubCharacter } from '../characters/hubCharacters';
import type { HubRoom } from '../multiplayer/HubRoom';
import type { AvatarAnimation } from '../appearance/avatarAnimation';

const animationKey = 'nimrod.tavern.avatarAnimation';
function readAnimation(): AvatarAnimation {
  try {
    const value = localStorage.getItem(animationKey);
    return value === 'on' || value === 'off' ? value : 'auto';
  } catch { return 'auto'; }
}

export function useHubScene(character: HubCharacter, room: HubRoom) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<SceneStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [animation, setAnimation] = useState(readAnimation);
  const [interaction, setInteraction] = useState<InteractionId | null>(null);
  const [notice, setNotice] = useState('Personagem selecionado. Aguarde a confirmação da sala para escolher um ponto do piso ou uma área.');
  const zoomRef = useRef(zoom);
  const sceneRef = useRef<HubSceneHandle | null>(null);
  const animationRef = useRef(animation);

  function changeAnimation(value: string) {
    if (value !== 'auto' && value !== 'on' && value !== 'off') return;
    animationRef.current = value;
    setAnimation(value);
    sceneRef.current?.setAvatarAnimation?.(value);
    try { localStorage.setItem(animationKey, value); }
    catch { /* Private browsing can restrict storage. Keep the current choice in memory. */ }
  }

  useEffect(() => {
    zoomRef.current = zoom;
    sceneRef.current?.setZoom?.(zoom);
  }, [zoom]);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    let active = true;
    const dispose = mountHubScene(host, async () => {
      const { HubScene } = await import('./HubScene');
      const scene = await HubScene.create({
        onInteraction: id => { if (active) setInteraction(id); },
        onNotice: message => { if (active) setNotice(message); },
      }, character, room);
      if (active) {
        sceneRef.current = scene;
        scene.setAvatarAnimation(animationRef.current);
        scene.setZoom(zoomRef.current);
      }
      return scene;
    }, next => {
      if (!active) return;
      setStatus(next);
      if (next !== 'ready') setInteraction(null);
      if (next === 'error') sceneRef.current = null;
    });
    return () => {
      active = false;
      sceneRef.current = null;
      dispose();
    };
  }, [attempt, character, room]);

  return {
    mountRef, status, zoom, interaction, notice, animation, changeAnimation,
    approach: (id: InteractionId) => {
      sceneRef.current?.canvas.focus({ preventScroll: true });
      sceneRef.current?.approach?.(id);
    },
    closeInteraction: () => {
      setInteraction(null);
      sceneRef.current?.stopExploring?.();
      sceneRef.current?.canvas.focus({ preventScroll: true });
    },
    zoomIn: () => setZoom(value => Math.min(2.5, value + 0.25)),
    zoomOut: () => setZoom(value => Math.max(1, value - 0.25)),
    resetView: () => { setZoom(1); sceneRef.current?.setZoom?.(1); },
    retry: () => setAttempt(value => value + 1),
  };
}
