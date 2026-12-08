import React, { useEffect, useRef, useState } from 'react';
import { WALLPAPER_PRESETS, type CustomPicture } from '../theme/wallpapers';

interface AmbientBackgroundProps {
  wallpaper: string;
  customPictures: CustomPicture[];
  animated: boolean;
  parallax: boolean;
  dimmed: boolean;
}

export const AmbientBackground: React.FC<AmbientBackgroundProps> = ({
  wallpaper,
  customPictures,
  animated,
  parallax,
  dimmed,
}) => {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Parallax mouse tracking (max 12px)
  useEffect(() => {
    if (!parallax) {
      setOffset({ x: 0, y: 0 });
      return;
    }
    const handleMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      setOffset({ x: Math.round(-nx * 12), y: Math.round(-ny * 12) });
    };
    window.addEventListener('mousemove', handleMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMove);
  }, [parallax]);

  // Lightweight starfield / silk shimmer canvas for nebula & live wallpapers
  const showCanvas = wallpaper === 'nebula' || wallpaper === 'silk' || wallpaper === 'borealis';
  useEffect(() => {
    if (!showCanvas || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles = Array.from({ length: wallpaper === 'nebula' ? 75 : 28 }, (_, i) => ({
      x: ((i * 197) % 1000) / 1000,
      y: ((i * 353) % 1000) / 1000,
      r: wallpaper === 'nebula' ? (i % 3) * 0.6 + 0.5 : (i % 3) * 0.8 + 0.8,
      speed: 0.00012 + (i % 5) * 0.00004,
      alpha: 0.18 + (i % 4) * 0.12,
    }));

    let tick = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of particles) {
        const px = ((p.x + tick * p.speed) % 1) * canvas.width;
        const py = p.y * canvas.height;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fillStyle =
          wallpaper === 'borealis'
            ? `rgba(110, 231, 183, ${p.alpha})`
            : `rgba(199, 210, 254, ${p.alpha})`;
        ctx.fill();
      }
      if (animated) {
        tick += 1;
        rafId = requestAnimationFrame(draw);
      }
    };
    draw();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [showCanvas, wallpaper, animated]);

  const customPic = wallpaper.startsWith('custom:')
    ? customPictures.find((p) => `custom:${p.id}` === wallpaper)
    : undefined;

  const preset = WALLPAPER_PRESETS.find((w) => w.id === wallpaper);
  const isLight = preset?.mode === 'light';

  const parallaxStyle: React.CSSProperties = {
    transform: parallax
      ? `translate3d(${offset.x}px, ${offset.y}px, 0) scale(1.04)`
      : 'translate3d(0, 0, 0) scale(1)',
    transition: parallax ? 'transform 0.25s ease-out' : 'transform 0.3s ease',
  };

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden ${
        animated ? '' : 'ambient-paused'
      }`}
    >
      <div className="absolute inset-0" style={parallaxStyle}>
        {customPic ? (
          <>
            <img
              src={customPic.dataUrl}
              alt={customPic.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-black/35" />
          </>
        ) : (
          <div
            className="absolute inset-0"
            style={{ background: preset?.thumbnail || WALLPAPER_PRESETS[0].thumbnail }}
          />
        )}

        {/* Live Animated Blobs for Silk / Borealis / Liquid */}
        {wallpaper === 'silk' && (
          <>
            <div
              className="ambient-blob-a absolute -left-24 -top-24 h-[520px] w-[520px] rounded-full opacity-55 blur-[110px]"
              style={{ background: 'radial-gradient(circle, rgba(99,102,241,0.55), transparent 70%)' }}
            />
            <div
              className="ambient-blob-b absolute -bottom-24 right-0 h-[480px] w-[480px] rounded-full opacity-45 blur-[110px]"
              style={{ background: 'radial-gradient(circle, rgba(245,158,11,0.38), transparent 70%)' }}
            />
          </>
        )}

        {wallpaper === 'borealis' && (
          <>
            <div
              className="ambient-blob-a absolute -top-20 left-1/4 h-[460px] w-[620px] rounded-full opacity-55 blur-[110px]"
              style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.48), transparent 70%)' }}
            />
            <div
              className="ambient-blob-b absolute bottom-0 right-1/4 h-[420px] w-[520px] rounded-full opacity-45 blur-[110px]"
              style={{ background: 'radial-gradient(circle, rgba(6,182,212,0.42), transparent 70%)' }}
            />
          </>
        )}

        {wallpaper === 'liquid' && (
          <>
            <div
              className="ambient-blob-a absolute -left-16 top-1/4 h-[500px] w-[500px] rounded-full opacity-55 blur-[115px]"
              style={{ background: 'radial-gradient(circle, rgba(99,102,241,0.55), transparent 70%)' }}
            />
            <div
              className="ambient-blob-b absolute -right-16 bottom-1/4 h-[500px] w-[500px] rounded-full opacity-50 blur-[115px]"
              style={{ background: 'radial-gradient(circle, rgba(168,85,247,0.48), transparent 70%)' }}
            />
          </>
        )}

        {showCanvas && !customPic && (
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-80" />
        )}
      </div>

      {/* Dim / readability scrim when search results are displayed */}
      {dimmed && (
        <div
          className={`absolute inset-0 transition-opacity duration-300 backdrop-blur-[2px] ${
            isLight ? 'bg-slate-50/60' : 'bg-[#090D16]/55'
          }`}
        />
      )}
    </div>
  );
};
