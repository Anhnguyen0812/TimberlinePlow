import { useEffect, useRef } from 'react';

interface CityMinimapProps {
  drawMinimap: (ctx: CanvasRenderingContext2D, size: number) => void;
  districtName: string;
}

const MINIMAP_RES = 148;

export function CityMinimap({ drawMinimap, districtName }: CityMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(drawMinimap);
  drawRef.current = drawMinimap;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const paint = () => {
      drawRef.current(ctx, MINIMAP_RES);
    };

    paint();
    const id = window.setInterval(paint, 110);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="fixed bottom-4 left-4 sm:bottom-5 sm:left-5 rounded-xl border border-[#f4d6a8]/28 bg-[#1e1814]/90 p-1.5 shadow-[0_6px_20px_rgba(18,12,8,0.42)]">
      <canvas
        ref={canvasRef}
        width={MINIMAP_RES}
        height={MINIMAP_RES}
        aria-label={`City minimap showing cleared roads in ${districtName}`}
        className="block h-[112px] w-[112px] sm:h-[132px] sm:w-[132px] rounded-lg"
      />
      <div className="mt-1 flex items-center justify-between px-1 text-[10px] font-semibold tracking-wide text-[#e7d8c2]">
        <span className="truncate max-w-[92px] sm:max-w-[110px]">{districtName}</span>
        <span className="text-[#f0a83c]">N↑</span>
      </div>
    </div>
  );
}
