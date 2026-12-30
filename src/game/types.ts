export type GamePhase =
  | 'title'
  | 'playing'
  | 'paused'
  | 'shiftComplete'
  | 'garage'
  | 'shiftFailed';

export type CameraMode = 'chase' | 'isometric';

export type DistrictId = 'nw' | 'ne' | 'sw' | 'se';

export type UpgradeId =
  | 'blade'
  | 'engine'
  | 'tires'
  | 'turbo'
  | 'tips'
  | 'salt';

export type UpgradeLevels = Record<UpgradeId, number>;

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  effectLabel: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  accent: string;
  statPerLevel: (level: number) => string;
}

export interface SaveData {
  day: number;
  coins: number;
  bestScore: number;
  bestCombo: number;
  muted: boolean;
  cameraMode: CameraMode;
  upgrades: UpgradeLevels;
  totalClearedShifts: number;
}

export interface ShiftSummary {
  day: number;
  districtName: string;
  clearedPct: number;
  cityClearedPct: number;
  targetPct: number;
  timeRemaining: number;
  snowCoins: number;
  driftCoins: number;
  bonusCoins: number;
  timeBonusCoins: number;
  totalEarned: number;
  snowmenKnocked: number;
  bestComboThisShift: number;
  isNewBest: boolean;
}

export interface FloatingPopup {
  id: number;
  x: number; // viewport px
  y: number; // viewport px
  text: string;
  color: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  cameraMode: CameraMode;
  day: number;
  districtId: DistrictId;
  districtName: string;
  coins: number;
  clearedPct: number; // Active district cleared %
  cityClearedPct: number; // Overall metro cleared %
  targetPct: number;
  timeRemaining: number;
  shiftDuration: number;
  speedKmh: number;
  isDrifting: boolean;
  driftCharge: number; // 0..1 progress to next multiplier
  comboMultiplier: number; // 1..5
  pendingDriftCoins: number;
  driftGracePct: number; // 0..1 remaining time to keep chaining
  turboActive: boolean;
  onIce: boolean;
  muted: boolean;
  upgrades: UpgradeLevels;
  bestScore: number;
  bestCombo: number;
  shiftScore: number;
  snowmenKnocked: number;
  shiftSummary: ShiftSummary | null;
  popups: FloatingPopup[];
  webglError: string | null;
}

export interface ShiftConfig {
  day: number;
  districtId: DistrictId;
  districtName: string;
  duration: number;
  targetPct: number;
  snowThickness: number; // 1.0..1.6
  snowmanCount: number;
  driftPileCount: number;
  icePatchCount: number;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  snowfallRate: number;
}
