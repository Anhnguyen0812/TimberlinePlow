import { Play, Wrench, Volume2, VolumeX } from 'lucide-react';

interface TitleOverlayProps {
  day: number;
  coins: number;
  bestScore: number;
  bestCombo: number;
  muted: boolean;
  onStart: () => void;
  onOpenGarage: () => void;
  onToggleMute: () => void;
}

export function TitleOverlay({
  day,
  coins,
  bestScore,
  bestCombo,
  muted,
  onStart,
  onOpenGarage,
  onToggleMute,
}: TitleOverlayProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-8 sm:p-12">
      {/* Subtle warm top-left scrim so title lockup always reads with high contrast over golden snow */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'radial-gradient(ellipse 62% 58% at 18% 24%, rgba(36, 26, 20, 0.56) 0%, rgba(36, 26, 20, 0.18) 55%, rgba(36, 26, 20, 0) 100%)',
        }}
      />

      {/* Top row: bespoke SVG title lockup + quiet audio toggle */}
      <div className="flex items-start justify-between gap-6">
        <div className="pointer-events-auto max-w-md">
          {/* Bespoke inline SVG emblem + Timberline Plow title lockup */}
          <svg
            viewBox="0 0 380 108"
            className="w-[310px] sm:w-[370px] h-auto drop-shadow-[0_4px_18px_rgba(24,16,12,0.55)]"
            role="img"
            aria-label="Timberline Plow"
          >
            {/* Geometric alpine mountain emblem + plow blade curve */}
            <g transform="translate(2, 12)">
              <polygon points="34,6 64,62 4,62" fill="#f4efe6" />
              <polygon points="34,6 46,28 36,24 27,31" fill="#e4572e" />
              <polygon points="56,22 76,62 36,62" fill="#d9cfc0" />
              <polygon points="56,22 65,40 56,36 49,42" fill="#f0a83c" />
              {/* Stylized curved snowplow blade base */}
              <path
                d="M2 66 Q38 60 78 66 L74 75 Q38 69 6 75 Z"
                fill="#e4572e"
              />
              <path
                d="M4 75 Q38 69 75 75 L73 79 Q38 74 6 79 Z"
                fill="#f0a83c"
              />
            </g>
            {/* Display title text */}
            <text
              x="92"
              y="48"
              fill="#fffaf1"
              style={{
                fontFamily: '"Bricolage Grotesque", sans-serif',
                fontWeight: 800,
                fontSize: '42px',
                letterSpacing: '-0.025em',
              }}
            >
              Timberline
            </text>
            <text
              x="94"
              y="88"
              fill="#f0a83c"
              style={{
                fontFamily: '"Bricolage Grotesque", sans-serif',
                fontWeight: 800,
                fontSize: '36px',
                letterSpacing: '0.02em',
              }}
            >
              PLOW
            </text>
          </svg>

          <p className="mt-2 text-sm sm:text-base font-medium text-[#fff4e2]/90 max-w-sm leading-relaxed drop-shadow-[0_1px_6px_rgba(24,16,12,0.75)]">
            Clear golden-hour cobblestone streets, chain forgiving arcade drifts, and outfit your mountain rig between shifts.
          </p>

          {(day > 1 || coins > 0 || bestScore > 0) && (
            <div className="mt-3 flex items-center gap-2 text-xs font-mono-tab text-[#ffe7be]/90 drop-shadow-[0_1px_4px_rgba(24,16,12,0.8)]">
              <span>Day {day}</span>
              <span aria-hidden="true">·</span>
              <span>${coins.toLocaleString()}</span>
              {bestScore > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Best ${bestScore.toLocaleString()}</span>
                </>
              )}
              {bestCombo > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Max {bestCombo}x Drift</span>
                </>
              )}
            </div>
          )}

          <div className="mt-6 flex items-center gap-3">
            <button
              onClick={onStart}
              className="group flex items-center gap-2.5 rounded-xl bg-[#e4572e] px-7 py-3.5 text-base font-display font-bold text-[#fffaf1] shadow-[0_8px_24px_rgba(228,87,46,0.42)] transition-transform duration-150 hover:bg-[#ef6239] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0a83c] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{day > 1 ? `Start Day ${day}` : 'Start Shift'}</span>
            </button>

            {(day > 1 || coins > 0) && (
              <button
                onClick={onOpenGarage}
                className="flex items-center gap-2 rounded-xl border border-[#f4d6a8]/35 bg-[#241c18]/85 px-5 py-3.5 text-sm font-semibold text-[#f8f3eb] transition-colors duration-150 hover:bg-[#352923] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wrench className="h-4 w-4 text-[#f0a83c]" />
                <span>Garage</span>
              </button>
            )}
          </div>
        </div>

        <button
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute sound' : 'Mute sound'}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#f4d6a8]/25 bg-[#241c18]/80 text-[#f8f3eb] transition-colors hover:bg-[#352923] shrink-0 cursor-pointer"
        >
          {muted ? <VolumeX className="h-5 w-5 text-[#c7b9a6]" /> : <Volume2 className="h-5 w-5 text-[#f0a83c]" />}
        </button>
      </div>

      {/* Flat single-line control hint */}
      <div className="flex items-center justify-between text-xs font-medium text-[#fff4e2]/90 drop-shadow-[0_1px_6px_rgba(24,16,12,0.9)]">
        <div className="flex items-center gap-2 rounded-lg bg-[#241c18]/72 px-3.5 py-2 border border-[#f4d6a8]/20">
          <span>WASD / Arrows Drive</span>
          <span aria-hidden="true">·</span>
          <span>Space Drift</span>
          <span aria-hidden="true">·</span>
          <span>C Camera</span>
          <span aria-hidden="true">·</span>
          <span>H Horn</span>
          <span aria-hidden="true">·</span>
          <span>Esc Pause</span>
        </div>
      </div>
    </div>
  );
}
