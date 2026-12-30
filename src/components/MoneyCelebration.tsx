import { useEffect, useRef } from 'react';

interface MoneyCelebrationProps {
  active: boolean;
  burstKey: number;
}

type ParticleKind = 'BILL' | 'COIN' | 'CONFETTI';

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  vr: number;
  swayPhase: number;
  swaySpeed: number;
  size: number;
  color: string;
  opacity: number;
  gravity: number;
}

const CONFETTI_COLORS = ['#fbbf24', '#34d399', '#f43f5e', '#38bdf8', '#fde68a'];

export function MoneyCelebration({ active, burstKey }: MoneyCelebrationProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const particles: Particle[] = [];

    // 1. Party-popper bursts from bottom-left & bottom-right corners
    const spawnPopper = (originX: number, dirX: number) => {
      for (let i = 0; i < 42; i += 1) {
        const roll = Math.random();
        const kind: ParticleKind =
          roll < 0.35 ? 'BILL' : roll < 0.58 ? 'COIN' : 'CONFETTI';
        const speed = 7 + Math.random() * 10;
        const spread = (Math.random() - 0.15) * 0.9;
        particles.push({
          kind,
          x: originX,
          y: height - 16,
          vx: dirX * (2.5 + Math.random() * speed * 0.65) + spread * 2,
          vy: -(9 + Math.random() * 9),
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.16,
          swayPhase: Math.random() * Math.PI * 2,
          swaySpeed: 0.05 + Math.random() * 0.05,
          size: kind === 'BILL' ? 28 : kind === 'COIN' ? 11 : 9,
          color:
            CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          opacity: 1,
          gravity: kind === 'BILL' ? 0.16 : 0.24,
        });
      }
    };

    spawnPopper(16, 1);
    spawnPopper(width - 16, -1);

    // 2. Continuous top cash & coin shower
    const spawnTopDrop = () => {
      const roll = Math.random();
      const kind: ParticleKind =
        roll < 0.52 ? 'BILL' : roll < 0.8 ? 'COIN' : 'CONFETTI';
      particles.push({
        kind,
        x: Math.random() * width,
        y: -24,
        vx: (Math.random() - 0.5) * 1.4,
        vy: kind === 'BILL' ? 1.8 + Math.random() * 2.2 : 2.6 + Math.random() * 2.6,
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.09,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 0.04 + Math.random() * 0.04,
        size: kind === 'BILL' ? 26 + Math.random() * 8 : kind === 'COIN' ? 10 : 8,
        color:
          CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        opacity: 0.95,
        gravity: 0.015,
      });
    };

    for (let i = 0; i < 28; i += 1) {
      spawnTopDrop();
      particles[particles.length - 1].y = -Math.random() * height * 0.4;
    }

    const startTime = performance.now();
    const STREAM_DURATION_MS = 6_000;
    const TOTAL_DURATION_MS = 9_000;
    let rafId = 0;

    const drawBill = (p: Particle) => {
      const w = p.size * 1.6;
      const h = p.size * 0.82;
      ctx.fillStyle = '#10b981';
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(-w / 2, -h / 2, w, h, 3);
      } else {
        ctx.rect(-w / 2, -h / 2, w, h);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef3c7';
      ctx.font = `bold ${Math.round(h * 0.65)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('₹', 0, 1);
    };

    const drawCoin = (p: Particle) => {
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#78350f';
      ctx.font = `bold ${Math.round(p.size * 1.15)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('₹', 0, 0.5);
    };

    const frame = (now: number) => {
      const elapsed = now - startTime;
      if (elapsed > TOTAL_DURATION_MS) {
        ctx.clearRect(0, 0, width, height);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      if (elapsed < STREAM_DURATION_MS && particles.length < 130 && Math.random() < 0.45) {
        spawnTopDrop();
      }

      const fadeAlpha =
        elapsed > STREAM_DURATION_MS
          ? Math.max(0, 1 - (elapsed - STREAM_DURATION_MS) / (TOTAL_DURATION_MS - STREAM_DURATION_MS))
          : 1;

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.swayPhase += p.swaySpeed;
        p.x += p.vx + Math.sin(p.swayPhase) * 0.9;
        p.vy = Math.min(p.vy + p.gravity, 6.5);
        p.y += p.vy;
        p.rotation += p.vr;

        if (p.y > height + 60) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = p.opacity * fadeAlpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);

        if (p.kind === 'BILL') {
          drawBill(p);
        } else if (p.kind === 'COIN') {
          drawCoin(p);
        } else {
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.55);
        }
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [active, burstKey]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
    />
  );
}
