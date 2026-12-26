import { useEffect, useRef } from "react";

interface AmbientParticlesProps {
  disabled: boolean;
  reducedMotion: boolean;
  theme: "light" | "dark";
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  depth: number;
}

const PARTICLE_COUNT = 56;

function createParticles(width: number, height: number): Particle[] {
  const particles: Particle[] = [];
  let seed = 42197;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const depth = 0.35 + nextRand() * 0.65;
    particles.push({
      x: nextRand() * width,
      y: nextRand() * height,
      vx: (nextRand() - 0.5) * 0.22 * depth,
      vy: (-0.04 - nextRand() * 0.14) * depth,
      radius: 0.95 + nextRand() * 1.15,
      alpha: 0.1 + nextRand() * 0.1,
      depth,
    });
  }
  return particles;
}

export function AmbientParticles({ disabled, reducedMotion, theme }: AmbientParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (disabled) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let particles = createParticles(width, height);
    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = createParticles(width, height);
    };

    const drawFrame = (dtScale: number) => {
      ctx.clearRect(0, 0, width, height);
      const scrollOffset = window.scrollY;

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (dtScale > 0) {
          p.x += p.vx * dtScale;
          p.y += p.vy * dtScale;
          if (p.x < -8) p.x = width + 8;
          if (p.x > width + 8) p.x = -8;
          if (p.y < -8) p.y = height + 8;
          if (p.y > height + 8) p.y = -8;
        }

        const parallaxY = ((p.y - scrollOffset * p.depth * 0.08) % (height + 16) + (height + 16)) % (height + 16) - 8;

        ctx.beginPath();
        ctx.arc(p.x, parallaxY, p.radius, 0, Math.PI * 2);
        const rgb = theme === "dark" ? "244, 244, 246" : "17, 18, 22";
        const alpha = theme === "dark" ? Math.min(0.24, p.alpha * 1.15) : p.alpha;
        ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
    };

    resize();
    drawFrame(0);

    const onResize = () => {
      resize();
      drawFrame(0);
    };
    window.addEventListener("resize", onResize, { passive: true });

    if (reducedMotion) {
      return () => {
        window.removeEventListener("resize", onResize);
      };
    }

    const tick = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const elapsed = Math.min(48, Math.max(8, now - lastTime));
      lastTime = now;
      drawFrame(elapsed / 16.6667);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, [disabled, reducedMotion, theme]);

  return (
    <canvas
      ref={canvasRef}
      className="ambient-particles"
      data-ambient-particles
      aria-hidden="true"
    />
  );
}
