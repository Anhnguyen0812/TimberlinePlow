import { DEFAULT_UPGRADES } from './upgrades';
import { SaveData } from './types';

const STORAGE_KEY = 'timberline-plow-save-v1';

export function createDefaultSave(): SaveData {
  return {
    day: 1,
    coins: 0,
    bestScore: 0,
    bestCombo: 1,
    muted: false,
    cameraMode: 'chase',
    upgrades: { ...DEFAULT_UPGRADES },
    totalClearedShifts: 0,
  };
}

export function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      day: typeof parsed.day === 'number' && parsed.day >= 1 ? Math.floor(parsed.day) : 1,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? Math.floor(parsed.coins) : 0,
      bestScore: typeof parsed.bestScore === 'number' ? Math.floor(parsed.bestScore) : 0,
      bestCombo: typeof parsed.bestCombo === 'number' ? Math.max(1, Math.floor(parsed.bestCombo)) : 1,
      muted: Boolean(parsed.muted),
      cameraMode: parsed.cameraMode === 'isometric' ? 'isometric' : 'chase',
      totalClearedShifts: typeof parsed.totalClearedShifts === 'number' ? Math.floor(parsed.totalClearedShifts) : 0,
      upgrades: {
        ...DEFAULT_UPGRADES,
        ...(parsed.upgrades ?? {}),
      },
    };
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}
