import { ArrowRight, Flame, Gauge, Shield, Sparkles, Coins, Snowflake } from 'lucide-react';
import { getUpgradeCost, UPGRADE_CATALOG } from '../game/upgrades';
import { UpgradeId, UpgradeLevels } from '../game/types';

interface GarageModalProps {
  day: number;
  coins: number;
  upgrades: UpgradeLevels;
  onBuyUpgrade: (id: UpgradeId) => void;
  onStartNextShift: () => void;
}

const ICONS: Record<UpgradeId, typeof Gauge> = {
  blade: Shield,
  engine: Gauge,
  tires: Snowflake,
  turbo: Flame,
  tips: Coins,
  salt: Sparkles,
};

export function GarageModal({
  day,
  coins,
  upgrades,
  onBuyUpgrade,
  onStartNextShift,
}: GarageModalProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      {/* Top header strip leaving center-left 3D hero truck completely visible */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#f4d6a8]/28 bg-[#241c18]/90 px-5 py-3.5 shadow-[0_10px_30px_rgba(16,10,8,0.45)] max-w-5xl w-full mx-auto">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[#fffaf1]">
            Alpine Garage
          </h2>
          <div className="flex items-center gap-2 text-xs text-[#cbbca8]">
            <span>Upgrades install live on your truck</span>
            <span aria-hidden="true">·</span>
            <span>Next up: Day {day}</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-[11px] font-medium text-[#cbbca8]">Balance</div>
            <div className="font-mono-tab text-xl font-bold leading-none text-[#f0a83c]">
              ${coins.toLocaleString()}
            </div>
          </div>

          <button
            onClick={onStartNextShift}
            className="flex items-center gap-2 rounded-xl bg-[#e4572e] px-5 py-3 text-sm font-display font-bold text-[#fffaf1] transition-transform duration-150 hover:bg-[#ef6239] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Start Day {day}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Bottom horizontal upgrade deck (leaves central truck view unobstructed!) */}
      <div className="pointer-events-auto animate-modal-enter mx-auto w-full max-w-5xl rounded-2xl border border-[#f4d6a8]/28 bg-[#241c18]/92 p-3 sm:p-4 shadow-[0_14px_38px_rgba(14,10,8,0.5)]">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {UPGRADE_CATALOG.map((u) => {
            const level = upgrades[u.id];
            const isMax = level >= u.maxLevel;
            const cost = isMax ? 0 : getUpgradeCost(u.id, level);
            const canAfford = !isMax && coins >= cost;
            const Icon = ICONS[u.id];

            return (
              <div
                key={u.id}
                className="flex flex-col justify-between rounded-xl border border-[#f4d6a8]/16 bg-[#312620]/90 p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Icon className="h-4 w-4 shrink-0" style={{ color: u.accent }} />
                    <span className="font-mono-tab text-[11px] font-semibold text-[#cbbca8]">
                      Lv {level}/{u.maxLevel}
                    </span>
                  </div>
                  <div className="mt-2 font-display text-sm font-bold text-[#fffaf1] leading-tight">
                    {u.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#cbbca8] leading-snug">
                    {u.effectLabel}
                  </div>
                  <div className="mt-1.5 font-mono-tab text-[11px] font-medium text-[#f0d8b0]">
                    {u.statPerLevel(level)}
                  </div>

                  {/* Level pips */}
                  <div className="mt-2 flex gap-1" aria-hidden="true">
                    {Array.from({ length: u.maxLevel }).map((_, i) => (
                      <div
                        key={i}
                        className="h-1 flex-1 rounded-full"
                        style={{
                          backgroundColor: i < level ? u.accent : '#4a3b33',
                        }}
                      />
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => onBuyUpgrade(u.id)}
                  disabled={!canAfford}
                  className={`mt-3 w-full rounded-lg py-2 px-2 text-xs font-mono-tab font-bold transition-colors whitespace-nowrap ${
                    isMax
                      ? 'bg-[#3d5446] text-[#9de0ba] cursor-default'
                      : canAfford
                        ? 'bg-[#f0a83c] text-[#241c18] hover:bg-[#f7b955] cursor-pointer'
                        : 'bg-[#3c302a] text-[#8f8072] cursor-not-allowed'
                  }`}
                >
                  {isMax ? 'Maxed' : `$${cost}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
