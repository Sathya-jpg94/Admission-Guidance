import React, { useEffect, useRef } from 'react';

interface CosmicHoloFieldProps {
  active?: boolean;
  palette?: 'cosmic' | 'navy-gold';
}

interface SparkNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseSize: number;
  hue: number;
  phase: number;
  speed: number;
}

/**
 * Ambient Cosmic Holographic Canvas Backdrop (dark mode only).
 * Renders behind outer interface chrome; reading surfaces remain solid & crisp.
 */
export const CosmicHoloField: React.FC<CosmicHoloFieldProps> = ({
  active = true,
  palette = 'cosmic',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const isNavyGold = palette === 'navy-gold';
    const hues = isNavyGold ? [33, 38, 42, 214] : [195, 220, 265, 305];

    const nodeCount = Math.min(68, Math.max(36, Math.floor((width * height) / 26000)));
    const nodes: SparkNode[] = Array.from({ length: nodeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      baseSize: 1.4 + Math.random() * 2.1,
      hue: hues[Math.floor(Math.random() * hues.length)],
      phase: Math.random() * Math.PI * 2,
      speed: 0.015 + Math.random() * 0.025,
    }));

    const pointer = { x: -9999, y: -9999, active: false };
    const onMove = (e: MouseEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);

    let rafId = 0;
    let tick = 0;

    const drawSparkStar = (x: number, y: number, r: number, hue: number, alpha: number) => {
      ctx.save();
      ctx.translate(x, y);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 3.8);
      grad.addColorStop(0, `hsla(${hue}, 78%, 74%, ${alpha})`);
      grad.addColorStop(0.45, `hsla(${hue}, 62%, 52%, ${alpha * 0.32})`);
      grad.addColorStop(1, `hsla(${hue}, 60%, 40%, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 3.8, 0, Math.PI * 2);
      ctx.fill();

      // 4-point holographic spark core
      ctx.fillStyle = `hsla(${hue}, 82%, 88%, ${Math.min(1, alpha * 1.1)})`;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.9);
      ctx.lineTo(r * 0.38, -r * 0.38);
      ctx.lineTo(r * 1.9, 0);
      ctx.lineTo(r * 0.38, r * 0.38);
      ctx.lineTo(0, r * 1.9);
      ctx.lineTo(-r * 0.38, r * 0.38);
      ctx.lineTo(-r * 1.9, 0);
      ctx.lineTo(-r * 0.38, -r * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const render = () => {
      tick += 0.008;
      ctx.clearRect(0, 0, width, height);

      // Deep nebula backdrop
      const bg = ctx.createRadialGradient(width * 0.25, height * 0.18, 40, width * 0.5, height * 0.5, Math.max(width, height) * 0.85);
      if (isNavyGold) {
        bg.addColorStop(0, 'rgba(181, 126, 66, 0.14)');
        bg.addColorStop(0.45, 'rgba(16, 31, 48, 0.22)');
        bg.addColorStop(1, 'rgba(7, 24, 48, 0)');
      } else {
        bg.addColorStop(0, 'rgba(30, 58, 138, 0.24)');
        bg.addColorStop(0.45, 'rgba(76, 29, 149, 0.14)');
        bg.addColorStop(1, 'rgba(3, 7, 18, 0)');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Subtle drifting aurora orb
      const orbX = width * 0.78 + Math.cos(tick * 0.7) * 45;
      const orbY = height * 0.22 + Math.sin(tick * 0.6) * 30;
      const orbGrad = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, 260);
      if (isNavyGold) {
        orbGrad.addColorStop(0, 'rgba(233, 212, 181, 0.11)');
        orbGrad.addColorStop(0.5, 'rgba(181, 126, 66, 0.08)');
        orbGrad.addColorStop(1, 'rgba(7, 24, 48, 0)');
      } else {
        orbGrad.addColorStop(0, 'rgba(56, 189, 248, 0.13)');
        orbGrad.addColorStop(0.5, 'rgba(139, 92, 246, 0.08)');
        orbGrad.addColorStop(1, 'rgba(3, 7, 18, 0)');
      }
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 260, 0, Math.PI * 2);
      ctx.fill();

      // Update nodes & cursor magnetic repulsion
      for (const n of nodes) {
        if (!prefersReducedMotion) {
          if (pointer.active) {
            const dx = n.x - pointer.x;
            const dy = n.y - pointer.y;
            const distSq = dx * dx + dy * dy;
            const repelRadius = 150;
            if (distSq > 1 && distSq < repelRadius * repelRadius) {
              const dist = Math.sqrt(distSq);
              const force = ((repelRadius - dist) / repelRadius) * 0.85;
              n.vx += (dx / dist) * force;
              n.vy += (dy / dist) * force;
            }
          }
          n.x += n.vx;
          n.y += n.vy;
          n.vx *= 0.985;
          n.vy *= 0.985;

          // Gentle zero-gravity drift floor
          if (Math.abs(n.vx) < 0.08) n.vx += (Math.random() - 0.5) * 0.03;
          if (Math.abs(n.vy) < 0.08) n.vy += (Math.random() - 0.5) * 0.03;

          if (n.x < -16) n.x = width + 16;
          if (n.x > width + 16) n.x = -16;
          if (n.y < -16) n.y = height + 16;
          if (n.y > height + 16) n.y = -16;
        }
        n.phase += n.speed;
      }

      // Faint holographic constellation links
      const linkDist = 138;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < linkDist) {
            const alpha = (1 - dist / linkDist) * 0.22;
            ctx.strokeStyle = isNavyGold
              ? `rgba(181, 126, 66, ${alpha})`
              : `rgba(96, 165, 250, ${alpha})`;
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      // Draw holographic sparkling nodes
      for (const n of nodes) {
        const pulse = 0.55 + 0.45 * Math.sin(n.phase);
        drawSparkStar(n.x, n.y, n.baseSize * (0.85 + pulse * 0.35), n.hue, 0.45 + pulse * 0.45);
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    };
  }, [active, palette]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 opacity-95"
    />
  );
};
