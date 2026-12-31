import { useCallback, useEffect, useRef, useState } from 'react';
import '../styles/splash.css';
import ElementFormation, { FORMATION_DURATION } from './ElementFormation.jsx';

const EMBLEM = '/splash/nimrod-elements.jpeg';
const ELEMENTS = [
  { name: 'Fogo', key: 'fire' },
  { name: 'Ar', key: 'air' },
  { name: 'Água', key: 'water' },
  { name: 'Terra', key: 'earth' },
];

export default function SplashScreen({ onDone }) {
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [exiting, setExiting] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const imageRef = useRef(null);
  const artRef = useRef(null);
  const onDoneRef = useRef(onDone);
  const completed = useRef(false);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);

  const finish = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    onDoneRef.current?.();
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = event => setReducedMotion(event.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    setExiting(false);
    const leave = window.setTimeout(() => setExiting(true), reducedMotion ? 1500 : FORMATION_DURATION - 550);
    const deadline = window.setTimeout(finish, reducedMotion ? 1800 : FORMATION_DURATION);
    const escape = event => { if (event.key === 'Escape') finish(); };
    window.addEventListener('keydown', escape);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(deadline);
      window.removeEventListener('keydown', escape);
    };
  }, [finish, reducedMotion]);

  return (
    <section className={`nimrod-splash${exiting ? ' is-exiting' : ''}`} data-reduced-motion={reducedMotion}
      aria-label="Abertura do Nimrod">
      <div className="intro-paper" aria-hidden="true" />
      {!reducedMotion && <>
        <div className="intro-aura intro-aura-fire" aria-hidden="true" />
        <div className="intro-aura intro-aura-air" aria-hidden="true" />
        <div className="intro-aura intro-aura-water" aria-hidden="true" />
        <div className="intro-aura intro-aura-earth" aria-hidden="true" />
        <ElementFormation imageRef={imageRef} artRef={artRef} onReady={setCanvasReady} />
      </>}
      <span className="intro-wordmark" aria-hidden="true">Nimrod</span>
      <button className="intro-skip" onClick={finish}>Pular abertura <span aria-hidden="true">↗</span></button>
      <div className="intro-corners" aria-hidden="true">
        {ELEMENTS.map(element => <div key={element.key} className={`intro-corner intro-corner-${element.key}`}>
          <i /><span>{element.name}</span>
        </div>)}
      </div>
      <div className="intro-altar">
        <div className="intro-art" ref={artRef}>
          {imageFailed && <span className="intro-image-fallback" aria-hidden="true">NIMROD</span>}
          {!imageFailed && <img ref={imageRef} className={`intro-emblem${!reducedMotion && canvasReady ? ' is-canvas-source' : ''}`}
            src={EMBLEM} alt="Símbolo do Nimrod reunindo fogo, ar, água e terra."
            fetchpriority="high" decoding="async" draggable="false" onLoad={() => setImageLoaded(true)} onError={() => setImageFailed(true)} />}
          {!imageLoaded && !imageFailed && !canvasReady && <span className="intro-image-fallback" aria-hidden="true">NIMROD</span>}
        </div>
      </div>
      <footer className="intro-caption">
        <div className="intro-caption-rule" aria-hidden="true"><i /><span>O encontro dos elementos</span><i /></div>
        <p>Um mundo. Infinitas histórias.</p>
      </footer>
    </section>
  );
}
