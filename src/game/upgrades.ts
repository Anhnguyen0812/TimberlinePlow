import { DistrictId, ShiftConfig, UpgradeDef, UpgradeId, UpgradeLevels } from './types';

export const UPGRADE_CATALOG: UpgradeDef[] = [
  {
    id: 'blade',
    name: 'Steel Blade',
    effectLabel: 'Wider plow clearing swath',
    maxLevel: 5,
    baseCost: 80,
    costStep: 95,
    accent: '#e4572e',
    statPerLevel: (lvl) => `${(3.3 + lvl * 0.56).toFixed(1)}m wide`,
  },
  {
    id: 'engine',
    name: 'Alpine V8',
    effectLabel: 'Higher top speed & torque',
    maxLevel: 5,
    baseCost: 75,
    costStep: 90,
    accent: '#f0a83c',
    statPerLevel: (lvl) => `${Math.round(68 + lvl * 9)} km/h`,
  },
  {
    id: 'tires',
    name: 'Studded Grip',
    effectLabel: 'Sharper turn-in & drift arc',
    maxLevel: 5,
    baseCost: 65,
    costStep: 80,
    accent: '#67b7d1',
    statPerLevel: (lvl) => `+${lvl * 14}% control`,
  },
  {
    id: 'turbo',
    name: 'Drift Turbo',
    effectLabel: 'Stronger burst exiting drifts',
    maxLevel: 5,
    baseCost: 90,
    costStep: 110,
    accent: '#e4572e',
    statPerLevel: (lvl) => `${(1.0 + lvl * 0.22).toFixed(2)}x surge`,
  },
  {
    id: 'tips',
    name: 'Town Tip Jar',
    effectLabel: 'More coins per drift & patch',
    maxLevel: 5,
    baseCost: 70,
    costStep: 100,
    accent: '#f0a83c',
    statPerLevel: (lvl) => `+${lvl * 22}% coins`,
  },
  {
    id: 'salt',
    name: 'Heated Salt',
    effectLabel: 'Melts extra snow behind cab',
    maxLevel: 5,
    baseCost: 95,
    costStep: 120,
    accent: '#8cd4b0',
    statPerLevel: (lvl) => (lvl === 0 ? 'Uninstalled' : `${(1.7 + lvl * 0.72).toFixed(1)}m trail`),
  },
];

export const DEFAULT_UPGRADES: UpgradeLevels = {
  blade: 0,
  engine: 0,
  tires: 0,
  turbo: 0,
  tips: 0,
  salt: 0,
};

export function getUpgradeCost(id: UpgradeId, currentLevel: number): number {
  const def = UPGRADE_CATALOG.find((u) => u.id === id)!;
  return Math.round(def.baseCost + currentLevel * def.costStep + currentLevel * currentLevel * 18);
}

export function getTruckStats(upgrades: UpgradeLevels) {
  return {
    bladeWidth: 3.3 + upgrades.blade * 0.56,
    maxSpeed: 19.0 + upgrades.engine * 2.5, // brisk avenue speed (~68..113 km/h feel)
    accel: 22.5 + upgrades.engine * 3.4,
    turnRate: 2.38 + upgrades.tires * 0.26,
    driftGrip: 2.2 + upgrades.tires * 0.25,
    turboPower: 1.0 + upgrades.turbo * 0.22,
    turboDuration: 0.72 + upgrades.turbo * 0.16,
    coinMultiplier: 1.0 + upgrades.tips * 0.22,
    saltRadius: upgrades.salt > 0 ? 1.7 + upgrades.salt * 0.72 : 0,
    graceDuration: 1.3 + upgrades.tires * 0.14,
  };
}

const DISTRICT_ROTATION: Array<{ id: DistrictId; name: string }> = [
  { id: 'se', name: 'Station Ward' },
  { id: 'ne', name: 'Grand Plaza' },
  { id: 'nw', name: 'Old Market' },
  { id: 'sw', name: 'Timberline Row' },
];

export function getShiftConfig(day: number): ShiftConfig {
  const d = Math.max(1, day);
  const district = DISTRICT_ROTATION[(d - 1) % DISTRICT_ROTATION.length];
  return {
    day: d,
    districtId: district.id,
    districtName: district.name,
    duration: Math.max(95, 130 - Math.min(d - 1, 6) * 4),
    targetPct: Math.min(82, 68 + Math.floor((d - 1) / 2) * 3),
    snowThickness: Math.min(1.5, 1.0 + (d - 1) * 0.08),
    snowmanCount: Math.min(22, 12 + d * 2),
    driftPileCount: Math.min(18, 10 + d * 2),
    icePatchCount: Math.min(10, 5 + Math.floor(d / 2)),
    sunAzimuthDeg: 38 + ((d - 1) * 29) % 62,
    sunElevationDeg: Math.max(15, 22 - ((d - 1) % 4) * 1.8),
    snowfallRate: 1 + Math.min(d - 1, 5) * 0.15,
  };
}
