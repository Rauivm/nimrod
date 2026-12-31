import { useEffect, useRef } from 'react';

// Deterministic, time-based particle choreography. No video, network calls, or WebGL.
const TAU = 2 * Math.PI;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rng = seed => () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
// The camera fly-bys are deliberately staggered; each material arrives, hits the
// foreground, then recedes into the shared orbit before the next approaches.
export const FORMATION_DURATION = 6750;
const REVEAL_START=4.45, REVEAL_END=5.95;
const ELEMENTS = [
  { key: 'fire', start: .03, angle: -2.25, impact: [-.07,-.07], spread: .58, color: ['#8c2d14','#df4214','#fb962c','#fff0a2'], count: 112 },
  { key: 'water', start: 1.05, angle: .64, impact: [.08,.06], spread: .54, color: ['#063d65','#1479ac','#55bce5','#e4ffff'], count: 110 },
  { key: 'earth', start: 2.07, angle: 2.55, impact: [-.08,.06], spread: .53, color: ['#3f3729','#795b3a','#a88e62','#d4c19a'], count: 66 },
  { key: 'air', start: 3.09, angle: -.58, impact: [.06,-.06], spread: .65, color: ['#6385a1','#91b8d0','#d9edf0','#ffffff'], count: 103 },
];

function sprite(kind, colors, variant) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const x = c.getContext('2d');
  if (!x) return c;
  const random = rng(1024 + variant * 93 + kind.length * 107);
  x.translate(48,48);
  if (kind === 'earth') {
    const points = Array.from({length:7}, (_,i) => {
      const a = i * TAU / 7 + random() * .23;
      const r = 23 + random() * 17;
      return [Math.cos(a)*r, Math.sin(a)*r];
    });
    x.beginPath(); points.forEach((v,i) => i ? x.lineTo(...v) : x.moveTo(...v)); x.closePath();
    x.fillStyle=colors[1]; x.fill(); x.strokeStyle=colors[0];x.lineWidth=2;x.stroke();
    const center=[-6,-7];
    points.forEach((v,i)=>{
      x.beginPath(); x.moveTo(...center);x.lineTo(...v);x.lineTo(...points[(i+1)%7]);x.closePath();
      x.fillStyle=colors[(i+variant)%3]; x.fill();
    });
    x.fillStyle=colors[3];x.globalAlpha=.46;
    x.beginPath();x.moveTo(...points[1]);x.lineTo(...points[2]);x.lineTo(-6,-7);x.closePath();x.fill();
    return c;
  }
  // Soft organic material sprites: each has a textured edge instead of a geometric disk.
  const grad=x.createRadialGradient(-5,-6,3,0,0,45);
  const stops=kind==='fire'
    ? [[0,'rgba(255,249,190,0.97)'],[.23,'rgba(255,194,58,0.92)'],[.52,'rgba(248,89,22,0.75)'],[.78,'rgba(174,39,16,0.28)'],[1,'rgba(134,24,8,0)']]
    : kind==='water'
    ? [[0,'rgba(226,255,255,.92)'],[.26,'rgba(92,204,239,.86)'],[.55,'rgba(13,117,180,.75)'],[.8,'rgba(12,62,127,.25)'],[1,'rgba(9,85,132,0)']]
    : [[0,'rgba(255,255,255,.97)'],[.27,'rgba(232,245,250,.85)'],[.5,'rgba(146,188,209,.64)'],[.8,'rgba(87,123,156,.23)'],[1,'rgba(89,125,160,0)']];
  stops.forEach(([at,color])=>grad.addColorStop(at,color));
  x.fillStyle=grad;x.beginPath();
  for (let i=0;i<=36;i++){
    const a=i*TAU/36, r=42+Math.sin(a*3+variant)*3+Math.sin(a*7+variant*.7)*2;
    const px=Math.cos(a)*r, py=Math.sin(a)*r;
    i?x.lineTo(px,py):x.moveTo(px,py);
  }
  x.closePath();x.fill();
  if (kind==='water') {
    x.strokeStyle='rgba(233,255,255,.65)';x.lineWidth=2.2;x.beginPath();x.arc(-2,-2,17,3.5,5.2);x.stroke();
  } else if (kind==='fire') {
    x.strokeStyle='rgba(255,226,131,.6)';x.lineWidth=2;
    x.beginPath();x.moveTo(-11,15);x.quadraticCurveTo(-19,-7,1,-23);x.quadraticCurveTo(12,-6,4,4);x.stroke();
  }
  return c;
}

function textureMaterial(canvas, image, kind, variant) {
  // Sample only small areas of elemental material from the existing artwork.
  // The feathered sprites contain no lettering, logo quadrants or rectangular edges.
  const sample = {fire:[.17,.09,.19,.12], air:[.77,.13,.13,.15],
    water:[.73,.76,.18,.16],earth:[.19,.76,.18,.16]}[kind];
  const x=canvas.getContext('2d');
  if(!x||!sample)return;
  const jitter=(variant%3-1)*.036;
  x.save();x.setTransform(1,0,0,1,0,0);
  x.globalCompositeOperation='source-atop';
  x.globalAlpha=kind==='air'?.55:kind==='earth'?.72:.84;
  x.drawImage(image,(sample[0]+jitter)*image.naturalWidth,(sample[1]+jitter*.5)*image.naturalHeight,
    sample[2]*image.naturalWidth,sample[3]*image.naturalHeight,0,0,96,96);
  x.restore();
}

function cameraPoint(e, q, R, art, spread=0, phase=0) {
  q=clamp(q);
  const impactX=art*e.impact[0], impactY=art*e.impact[1];
  if(q<.43){
    const t=smooth(0,.43,q);
    const radius=R*(1-t);
    const theta=e.angle+spread*.36+Math.sin(q*7+phase)*.20*(1-t);
    return [Math.cos(theta)*radius+impactX*t,Math.sin(theta)*radius+impactY*t,
      .27+5.0*Math.pow(t,2.2)];
  }
  if(q<.60){
    // Cross the virtual lens: scale peaks, the plume banks to one side.
    const t=smooth(.43,.60,q),theta=e.angle+Math.PI/2;
    return [impactX+Math.cos(theta)*art*.19*t,impactY+Math.sin(theta)*art*.19*t,
      5.27-1.7*t];
  }
  const t=smooth(.60,1,q);
  const theta=e.angle+Math.PI/2+t*1.07+spread*.32;
  const radius=art*(.19+.32*t);
  return [Math.cos(theta)*radius+impactX*(1-t),Math.sin(theta)*radius+impactY*(1-t),
    3.57*(1-t)+.74*t];
}

function orbitPoint(e, age, art, p, time) {
  const theta=e.angle+Math.PI/2+1.07+age*1.09+p.spread*.42+p.scatter*.64;
  const squeeze=1-.59*smooth(4.15,4.94,time);
  const radius=art*(.51+.038*Math.sin(p.phase+age*2))*squeeze;
  return [Math.cos(theta)*radius,Math.sin(theta)*radius*.93,
    .69+.18*Math.sin(theta)];
}

function drawOrbit(ctx,e,time,art,strength){
  const elapsed=time-e.start;
  if(elapsed<.95||strength<=0)return;
  const spin=(elapsed-1)*1.09, inwards=1-.59*smooth(4.15,4.94,time);
  const theta=e.angle+Math.PI/2+1.07+spin;
  const radius=art*.51*inwards;
  const span=1.04;
  // Many small, overlapping material stamps create a continuous, softly
  // tapering arc, unlike a uniform vector stroke.
  for(let j=0;j<28;j++){
    const k=j/27, a=theta-k*span;
    const r=radius+Math.sin(k*13+time*5)*art*.012;
    const size=art*(e.key==='earth'?.046:.077)*Math.pow(Math.sin(Math.PI*k),.45);
    const depth=.8+.25*Math.sin(a);
    const x=Math.cos(a)*r,y=Math.sin(a)*r*.93;
    ctx.save();ctx.translate(x,y);ctx.rotate(a+Math.PI/2);
    ctx.globalAlpha=strength*depth*(e.key==='earth'?.78:.67)*Math.sin(Math.PI*k);
    const stretch=e.key==='earth'?1:1.9;
    ctx.drawImage(e.sprites[j%5],-size*stretch/2,-size/2,size*stretch,size);
    ctx.restore();
  }
}
export default function ElementFormation({ imageRef, artRef, onReady }) {
  const artCanvas=useRef(null), fxCanvas=useRef(null);
  useEffect(()=>{
    const a=artCanvas.current,f=fxCanvas.current;
    const ac=a?.getContext('2d'),fc=f?.getContext('2d');
    if(!ac||!fc)return;
    const scratch=document.createElement('canvas'),sc=scratch.getContext('2d');
    if(!sc)return;
    const random=rng(810230);
    const material=ELEMENTS.map(e=>({
      ...e, sprites:Array.from({length:5},(_,i)=>sprite(e.key,e.color,i)),
      particles:Array.from({length:e.count},(_,i)=>({
        birth:e.start+random()*.27,life:.87+random()*.24,
        size:.018+random()*.085,spread:(random()-.5)*e.spread,
        speed:.8+random()*.4,variant:i%5,rotation:random()*TAU,
        phase:random()*TAU,scatter:random(),id:i
      }))
    }));
    let w=0,h=0,dpr=1,art=0,frame=0,last=-100,origin=performance.now(),done=false,textured=false;
    function size(){
      const rect=f.getBoundingClientRect();
      w=rect.width;h=rect.height;
      dpr=Math.min(window.devicePixelRatio||1,1.4, w<650?1.15:1.4);
      const dims=artRef.current?.getBoundingClientRect();
      art=dims?.width||Math.min(h*.7,650,w*.85);
      for(const canvas of [a,f]){
        canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));
      }
      scratch.width=scratch.height=Math.max(1,Math.round(art*dpr));
      ac.setTransform(dpr,0,0,dpr,0,0);fc.setTransform(dpr,0,0,dpr,0,0);
    }
    const observer=new ResizeObserver(size);observer.observe(f);size();onReady(true);
    function drawArtwork(time){
      ac.clearRect(0,0,w,h);
      const image=imageRef.current;
      if(!image?.complete||!image.naturalWidth||time<REVEAL_START)return;
      const t=smooth(REVEAL_START,REVEAL_END,time);
      const s=scratch.width;
      sc.clearRect(0,0,s,s);
      sc.globalCompositeOperation='source-over';sc.globalAlpha=1;
      sc.drawImage(image,0,0,s,s);
      if(t<.998){
        // A single growing organic mask, with a broken, turbulent boundary.
        // No tiles or separable pieces of the artwork are ever moved.
        sc.globalCompositeOperation='destination-in';sc.beginPath();
        for(let i=0;i<=100;i++){
          const theta=i*TAU/100;
          const noise=(Math.sin(theta*5+time*1.8)*.075+Math.sin(theta*11-time*2.4)*.038+Math.sin(theta*17+1.3)*.022)*(1-t);
          const rad=s*(.045+.78*t+noise*t);
          const px=s/2+Math.cos(theta)*rad,py=s/2+Math.sin(theta)*rad;
          i?sc.lineTo(px,py):sc.moveTo(px,py);
        }
        sc.closePath();sc.fillStyle='#fff';sc.filter=`blur(${Math.max(2, s*.019*(1-t))}px)`;sc.fill();sc.filter='none';
        sc.globalCompositeOperation='source-over';
      }
      ac.globalAlpha=smooth(REVEAL_START,REVEAL_START+.28,time);
      ac.drawImage(scratch,(w-art)/2,(h-art)/2,art,art);
      ac.globalAlpha=1;
    }
    function drawEffects(time){
      const source=imageRef.current;
      if(!textured&&source?.complete&&source.naturalWidth){
        for(const e of material)e.sprites.forEach((canvas,i)=>textureMaterial(canvas,source,e.key,i));
        textured=true;
      }
      fc.clearRect(0,0,w,h);fc.save();fc.translate(w/2,h/2);
      const R=Math.hypot(w,h)*.55;
      const collision=smooth(4.16,4.5,time)*(1-smooth(4.87,5.65,time));
      const orbitStrength=1-smooth(5.28,5.95,time);
      // Previously launched elements stay in motion while the next one flies
      // towards the viewer. Draw their continuous arc before the lens pass.
      for(const e of material)drawOrbit(fc,e,time,art,orbitStrength);
      const particles=[];
      let nearElement='',maxDepth=0;
      for(const e of material){
        for(const p of e.particles){
          const age=time-p.birth;
          if(age<0)continue;
          const q=age/p.life;
          let px,py,depth,alpha,size,heading;
          if(q<1){
            [px,py,depth]=cameraPoint(e,q,R,art,p.spread,p.phase);
            const next=cameraPoint(e,Math.min(1,q+.013),R,art,p.spread,p.phase);
            heading=Math.atan2(next[1]-py,next[0]-px)-Math.PI/2;
            // Foreground turbulence grows in perspective with no full-screen
            // flash. The element itself occludes the scene before banking away.
            const spread=art*(.016+.044*depth)*p.scatter;
            px+=Math.cos(p.phase+age*4.1)*spread;py+=Math.sin(p.phase+age*3.7)*spread;
            alpha=smooth(0,.18,q)*(.78+.22*smooth(.21,.43,q));
            size=art*p.size*depth;
            if(depth>maxDepth){maxDepth=depth;nearElement=e.key;}
          }else{
            const orbitalAge=age-p.life;
            [px,py,depth]=orbitPoint(e,orbitalAge,art,p,time);
            heading=Math.atan2(py,px);
            alpha=orbitStrength*(.58+.20*Math.sin(p.phase+orbitalAge*3));
            size=art*p.size*(.46+.22*depth);
          }
          if(alpha<=.008)continue;
          particles.push({e,p,age,px,py,depth,alpha,size,heading});
        }
      }
      // Real depth order: distant orbits are drawn first, then the element
      // rushing to the camera. This is what gives the screen impact its scale.
      particles.sort((a,b)=>a.depth-b.depth);
      for(const v of particles){
        const {e,p,age,px,py,alpha,size,heading}=v;
        fc.save();fc.translate(px,py);
        fc.rotate(e.key==='earth'?p.rotation+age*1.4:heading+Math.sin(age*2+p.phase)*.18);
        fc.globalAlpha=clamp(alpha*(e.key==='air'?.72:.94));
        const stretch=e.key==='water'?1.9:e.key==='fire'?2.1:e.key==='air'?1.65:1;
        fc.drawImage(e.sprites[p.variant],-size/2,-size*stretch/2,size,size*stretch);
        fc.restore();
      }
      if(collision>.001){
        const radius=art*(.16+.27*smooth(4.2,5.1,time));
        const light=fc.createRadialGradient(0,0,0,0,0,radius);
        light.addColorStop(0,`rgba(255,251,216,${collision*.73})`);
        light.addColorStop(.34,`rgba(255,187,69,${collision*.24})`);
        light.addColorStop(1,'rgba(255,207,123,0)');
        fc.fillStyle=light;fc.fillRect(-radius,-radius,radius*2,radius*2);
      }
      f.dataset.element=nearElement;
      f.dataset.depth=maxDepth.toFixed(2);
      fc.globalAlpha=1;fc.restore();
    }
    function tick(now){
      if(done)return;
      if(now-last>=1000/33||last<0){
        const t=clamp((now-origin)/1000,0,FORMATION_DURATION/1000);
        drawArtwork(t);drawEffects(t);
        f.dataset.phase=t<REVEAL_START?'arrival':t<REVEAL_END?'formation':'settled';
        f.dataset.elapsed=t.toFixed(3);
        last=now;
      }
      if((now-origin)<FORMATION_DURATION)frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return()=>{done=true;cancelAnimationFrame(frame);observer.disconnect();};
  },[imageRef,artRef,onReady]);
  return <><canvas ref={artCanvas} className="intro-formation-art" aria-hidden="true" /><canvas ref={fxCanvas} className="intro-formation-effects" aria-hidden="true" /></>;
}
