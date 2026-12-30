import { Play, RotateCcw, Wrench, Volume2, VolumeX, Trophy } from 'lucide-react';
import { ShiftSummary } from '../game/types';

interface PauseModalProps {
  muted: boolean;
  onResume: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
}

export function PauseModal({ muted, onResume, onRestart, onToggleMute }: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#1b1410]/45 p-4">
      <div className="animate-modal-enter w-full max-w-sm rounded-2xl border border-[#f4d6a8]/30 bg-[#241c18]/94 p-6 text-[#f8f3eb] shadow-[0_18px_46px_rgba(14,10,8,0.55)]">
        <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#fffaf1]">
          Shift Paused
        </h2>
        <p className="mt-1 text-sm text-[#cbbca8]">
          The snow is waiting whenever you are ready.
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            onClick={onResume}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#e4572e] py-3 px-4 text-sm font-display font-bold text-[#fffaf1] hover:bg-[#ef6239] transition-colors cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Resume Shift</span>
          </button>

          <button
            onClick={onRestart}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#f4d6a8]/25 bg-[#352923] py-2.5 px-4 text-sm font-semibold text-[#f8f3eb] hover:bg-[#42332b] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4 text-[#f0a83c]" />
            <span>Restart Day</span>
          </button>

          <button
            onClick={onToggleMute}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#f4d6a8]/20 bg-transparent py-2.5 px-4 text-sm font-semibold text-[#e7d8c2] hover:bg-[#352923]/60 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#f0a83c]" />}
            <span>{muted ? 'Unmute Sound' : 'Mute Sound'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface ShiftResultModalProps {
  success: boolean;
  summary: ShiftSummary;
  onGarage: () => void;
  onRetry: () => void;
}

export function ShiftResultModal({
  success,
  summary,
  onGarage,
  onRetry,
}: ShiftResultModalProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#1b1410]/45 p-4">
      <div className="animate-modal-enter w-full max-w-md rounded-2xl border border-[#f4d6a8]/30 bg-[#241c18]/94 p-6 text-[#f8f3eb] shadow-[0_20px_50px_rgba(14,10,8,0.6)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#f0a83c]">
              Day {summary.day} · {summary.districtName}
            </div>
            <h2 className="mt-0.5 font-display text-3xl font-extrabold tracking-tight text-[#fffaf1]">
              {success ? 'Zone Cleared!' : 'Shift Ended'}
            </h2>
          </div>
          {summary.isNewBest && (
            <div className="flex items-center gap-1 text-xs font-semibold text-[#ffd166]">
              <Trophy className="h-4 w-4" />
              <span>New Best</span>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#cbbca8]">
          <span>
            Zone <strong className="font-mono-tab text-[#fffaf1]">{summary.clearedPct}%</strong> / {summary.targetPct}%
          </span>
          <span aria-hidden="true">·</span>
          <span>
            City <strong className="font-mono-tab text-[#fffaf1]">{summary.cityClearedPct}%</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Best Drift <strong className="font-mono-tab text-[#f0a83c]">{summary.bestComboThisShift}x</strong>
          </span>
          {summary.snowmenKnocked > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono-tab text-[#fffaf1]">{summary.snowmenKnocked}</strong> snowmen
              </span>
            </>
          )}
        </div>

        {/* Itemized payout table */}
        <div className="mt-4 space-y-2 border-t border-b border-[#f4d6a8]/16 py-3 text-sm">
          <div className="flex justify-between text-[#e7d8c2]">
            <span>Plowed snow</span>
            <span className="font-mono-tab font-semibold">${summary.snowCoins}</span>
          </div>
          <div className="flex justify-between text-[#e7d8c2]">
            <span>Drift combo tips</span>
            <span className="font-mono-tab font-semibold text-[#f0a83c]">${summary.driftCoins}</span>
          </div>
          <div className="flex justify-between text-[#e7d8c2]">
            <span>Snowdrifts &amp; snowmen</span>
            <span className="font-mono-tab font-semibold">${summary.bonusCoins}</span>
          </div>
          {success && (
            <div className="flex justify-between text-[#9de0ba]">
              <span>Clear &amp; time bonus ({summary.timeRemaining}s left)</span>
              <span className="font-mono-tab font-semibold">+${summary.timeBonusCoins}</span>
            </div>
          )}
        </div>

        <div className="mt-3 flex items-baseline justify-between">
          <span className="text-sm font-semibold text-[#e7d8c2]">Total Earned</span>
          <span className="font-mono-tab text-2xl font-bold text-[#f0a83c]">
            ${summary.totalEarned.toLocaleString()}
          </span>
        </div>

        <div className="mt-5 flex items-center gap-3">
          {success ? (
            <button
              onClick={onGarage}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#e4572e] py-3 px-4 text-sm font-display font-bold text-[#fffaf1] hover:bg-[#ef6239] transition-colors cursor-pointer"
            >
              <Wrench className="h-4 w-4" />
              <span>Open Garage Shop</span>
            </button>
          ) : (
            <>
              <button
                onClick={onRetry}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#e4572e] py-3 px-4 text-sm font-display font-bold text-[#fffaf1] hover:bg-[#ef6239] transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Retry Day {summary.day}</span>
              </button>
              <button
                onClick={onGarage}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#f4d6a8]/28 bg-[#352923] py-3 px-4 text-sm font-semibold text-[#f8f3eb] hover:bg-[#42332b] transition-colors cursor-pointer"
              >
                <Wrench className="h-4 w-4 text-[#f0a83c]" />
                <span>Garage</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
