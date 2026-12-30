import { Camera, Pause, Volume2, VolumeX, Snowflake } from 'lucide-react';
import { FloatingPopup, HudSnapshot } from '../game/types';
import { CityMinimap } from './CityMinimap';

interface HudOverlayProps {
  snap: HudSnapshot;
  visiblePopups: FloatingPopup[];
  onDrawMinimap: (ctx: CanvasRenderingContext2D, size: number) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function HudOverlay({
  snap,
  visiblePopups,
  onDrawMinimap,
  onTogglePause,
  onToggleMute,
  onToggleCamera,
}: HudOverlayProps) {
  const pctClamped = Math.min(100, Math.max(0, snap.clearedPct));
  const targetRatio = Math.min(100, Math.max(10, snap.targetPct));
  const lowTime = snap.timeRemaining <= 15;
  const showCombo =
    snap.isDrifting || snap.pendingDriftCoins > 0 || snap.driftGracePct > 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Projected floating popups */}
      {visiblePopups.map((p) => (
        <div
          key={p.id}
          className="animate-float-up pointer-events-none absolute font-display text-sm sm:text-base font-extrabold tracking-tight drop-shadow-[0_2px_6px_rgba(20,14,10,0.9)]"
          style={{ left: p.x, top: p.y, color: p.color }}
        >
          {p.text}
        </div>
      ))}

      {/* Top-left compact alpine status cluster */}
      <div className="fixed left-4 top-4 sm:left-5 sm:top-5 rounded-xl border border-[#f4d6a8]/24 bg-[#241c18]/86 px-4 py-3 text-[#f8f3eb] shadow-[0_6px_20px_rgba(18,12,8,0.34)] min-w-[238px]">
        <div className="flex items-center justify-between gap-4 text-xs font-medium text-[#e7d8c2]">
          <span className="flex items-center gap-1.5 min-w-0">
            <Snowflake className="h-3.5 w-3.5 shrink-0 text-[#a8d5f0]" />
            <span className="truncate">Day {snap.day}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate text-[#f6e6cf]">{snap.districtName}</span>
          </span>
          <span className="font-mono-tab shrink-0 font-semibold text-[#f0a83c]">
            ${snap.coins.toLocaleString()}
          </span>
        </div>

        <div className="mt-1.5 flex items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono-tab text-2xl font-bold leading-none text-[#fffaf1]">
              {Math.floor(pctClamped)}%
            </span>
            <span className="text-[11px] font-medium text-[#cbbca8]">
              / {snap.targetPct}% zone
            </span>
          </div>
          <span className="font-mono-tab text-[11px] text-[#cbbca8]">
            City {Math.floor(Math.min(100, Math.max(0, snap.cityClearedPct)))}%
          </span>
        </div>

        {/* Crisp progress bar with goal tick */}
        <div className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-[#3f332c]">
          <div
            className="h-full rounded-full transition-[width] duration-150"
            style={{
              width: `${pctClamped}%`,
              backgroundColor: pctClamped >= snap.targetPct ? '#5ec48e' : '#e4572e',
            }}
          />
          <div
            className="absolute top-0 h-full w-0.5 bg-[#f8f3eb]/80"
            style={{ left: `${targetRatio}%` }}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Top-right Timer + Camera Toggle + Mute + Pause */}
      <div className="fixed right-4 top-4 sm:right-5 sm:top-5 flex items-center gap-2">
        <div
          className={`rounded-xl border px-4 py-2.5 shadow-[0_6px_20px_rgba(18,12,8,0.34)] ${
            lowTime
              ? 'border-[#e4572e]/70 bg-[#3a1f19]/92 text-[#ffdfd4]'
              : 'border-[#f4d6a8]/24 bg-[#241c18]/86 text-[#fffaf1]'
          }`}
        >
          <span className="font-mono-tab text-xl font-bold tracking-tight leading-none">
            {formatTime(snap.timeRemaining)}
          </span>
        </div>

        <button
          onClick={onToggleCamera}
          aria-label={snap.cameraMode === 'chase' ? 'Switch to isometric camera (C)' : 'Switch to chase camera (C)'}
          className="pointer-events-auto flex h-11 items-center gap-1.5 rounded-xl border border-[#f4d6a8]/24 bg-[#241c18]/86 px-3 text-xs font-semibold text-[#f8f3eb] transition-colors hover:bg-[#352923] whitespace-nowrap cursor-pointer"
        >
          <Camera className="h-3.5 w-3.5 text-[#f0a83c]" />
          <span>{snap.cameraMode === 'chase' ? 'Chase' : 'Iso'}</span>
        </button>

        <button
          onClick={onToggleMute}
          aria-label={snap.muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#f4d6a8]/24 bg-[#241c18]/86 text-[#f8f3eb] transition-colors hover:bg-[#352923] cursor-pointer"
        >
          {snap.muted ? (
            <VolumeX className="h-4 w-4 text-[#b9aa97]" />
          ) : (
            <Volume2 className="h-4 w-4 text-[#f0a83c]" />
          )}
        </button>

        <button
          onClick={onTogglePause}
          aria-label="Pause shift"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#f4d6a8]/24 bg-[#241c18]/86 text-[#f8f3eb] transition-colors hover:bg-[#352923] cursor-pointer"
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom-center Drift Combo Gauge (only active during drift or chain grace) */}
      {showCombo && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-xl border border-[#f0a83c]/45 bg-[#241c18]/90 px-5 py-2.5 text-center shadow-[0_8px_24px_rgba(18,12,8,0.42)] min-w-[204px]">
          <div className="flex items-baseline justify-center gap-2.5">
            <span className="font-display text-2xl font-extrabold leading-none text-[#f0a83c]">
              {snap.comboMultiplier}x
            </span>
            <span className="text-xs font-semibold text-[#fff4e2]">
              Drift Combo
            </span>
            <span className="font-mono-tab text-sm font-bold text-[#ffe3a3]">
              +${Math.round(snap.pendingDriftCoins * snap.comboMultiplier)}
            </span>
          </div>
          {/* Multiplier charge bar */}
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#3f332c]">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${snap.isDrifting ? Math.min(100, snap.driftCharge * 100) : snap.driftGracePct * 100}%`,
                backgroundColor: snap.isDrifting ? '#f0a83c' : '#e4572e',
              }}
            />
          </div>
        </div>
      )}

      {/* Bottom-left live winter city minimap */}
      <CityMinimap drawMinimap={onDrawMinimap} districtName={snap.districtName} />

      {/* Minimal key hint tucked beside the minimap on larger screens */}
      <div className="fixed bottom-5 left-[170px] hidden md:flex items-center gap-2 rounded-lg border border-[#f4d6a8]/18 bg-[#241c18]/78 px-3 py-1.5 text-[11px] font-medium text-[#e7d8c2]">
        <span>WASD Drive</span>
        <span aria-hidden="true">·</span>
        <span>Space Drift</span>
        <span aria-hidden="true">·</span>
        <span>C Camera</span>
        <span aria-hidden="true">·</span>
        <span>H Horn</span>
        <span aria-hidden="true">·</span>
        <span>Esc Pause</span>
      </div>

      {/* Bottom-right compact speed + surface state */}
      <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 rounded-xl border border-[#f4d6a8]/22 bg-[#241c18]/86 px-3.5 py-2 text-right shadow-[0_6px_18px_rgba(18,12,8,0.34)]">
        <div className="flex items-baseline justify-end gap-1">
          <span className="font-mono-tab text-lg font-bold leading-none text-[#fffaf1]">
            {snap.speedKmh}
          </span>
          <span className="text-[11px] font-medium text-[#cbbca8]">km/h</span>
        </div>
        {(snap.onIce || snap.turboActive) && (
          <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[10px] font-semibold tracking-wide">
            {snap.onIce && <span className="text-[#7cd0ea]">Ice Slide</span>}
            {snap.turboActive && <span className="text-[#f0a83c]">Turbo</span>}
          </div>
        )}
      </div>
    </div>
  );
}
