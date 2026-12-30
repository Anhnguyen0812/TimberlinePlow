import { useCallback, useEffect, useRef, useState } from 'react';
import { GarageModal } from './components/GarageModal';
import { HudOverlay } from './components/HudOverlay';
import { PauseModal, ShiftResultModal } from './components/ShiftModals';
import { TitleOverlay } from './components/TitleOverlay';
import { GameEngine } from './game/gameEngine';
import { DEFAULT_UPGRADES } from './game/upgrades';
import { FloatingPopup, HudSnapshot, UpgradeId } from './game/types';

const INITIAL_SNAP: HudSnapshot = {
  phase: 'title',
  cameraMode: 'chase',
  day: 1,
  districtId: 'se',
  districtName: 'Station Ward',
  coins: 0,
  clearedPct: 0,
  cityClearedPct: 0,
  targetPct: 68,
  timeRemaining: 95,
  shiftDuration: 95,
  speedKmh: 0,
  isDrifting: false,
  driftCharge: 0,
  comboMultiplier: 1,
  pendingDriftCoins: 0,
  driftGracePct: 0,
  turboActive: false,
  onIce: false,
  muted: false,
  upgrades: { ...DEFAULT_UPGRADES },
  bestScore: 0,
  bestCombo: 1,
  shiftScore: 0,
  snowmenKnocked: 0,
  shiftSummary: null,
  popups: [],
  webglError: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [snap, setSnap] = useState<HudSnapshot>(INITIAL_SNAP);
  const [visiblePopups, setVisiblePopups] = useState<FloatingPopup[]>([]);
  const popupTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (next) => {
      setSnap(next);
      if (next.popups.length > 0) {
        setVisiblePopups((prev) => {
          const existing = new Set(prev.map((p) => p.id));
          const fresh = next.popups.filter((p) => !existing.has(p.id));
          if (fresh.length === 0) return prev;
          fresh.forEach((fp) => {
            const t = window.setTimeout(() => {
              setVisiblePopups((curr) => curr.filter((x) => x.id !== fp.id));
            }, 960);
            popupTimersRef.current.push(t);
          });
          return [...prev, ...fresh].slice(-10);
        });
      }
    });

    engineRef.current = engine;

    return () => {
      popupTimersRef.current.forEach((t) => window.clearTimeout(t));
      popupTimersRef.current = [];
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => engineRef.current?.startGame();
  const handleTogglePause = () => engineRef.current?.togglePause();
  const handleResume = () => engineRef.current?.resumeGame();
  const handleRestart = () => engineRef.current?.restartShift();
  const handleOpenGarage = () => engineRef.current?.openGarage();
  const handleNextShift = () => engineRef.current?.startNextShift();
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleToggleCamera = () => engineRef.current?.toggleCameraMode();
  const handleBuyUpgrade = (id: UpgradeId) => engineRef.current?.buyUpgrade(id);
  const handleDrawMinimap = useCallback((ctx: CanvasRenderingContext2D, size: number) => {
    engineRef.current?.renderMinimap(ctx, size);
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#f0c89e]">
      {/* Isolated WebGL canvas mount — React state never tears down the 3D scene */}
      <div ref={mountRef} className="h-full w-full" />

      {snap.webglError && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#241c18]/90 p-6 text-center text-[#fffaf1]">
          <div className="max-w-sm rounded-2xl border border-[#f4d6a8]/30 bg-[#312620] p-6">
            <h2 className="font-display text-xl font-bold">Display Paused</h2>
            <p className="mt-2 text-sm text-[#e7d8c2]">{snap.webglError}</p>
          </div>
        </div>
      )}

      {snap.phase === 'title' && (
        <TitleOverlay
          day={snap.day}
          coins={snap.coins}
          bestScore={snap.bestScore}
          bestCombo={snap.bestCombo}
          muted={snap.muted}
          onStart={handleStart}
          onOpenGarage={handleOpenGarage}
          onToggleMute={handleToggleMute}
        />
      )}

      {snap.phase === 'playing' && (
        <HudOverlay
          snap={snap}
          visiblePopups={visiblePopups}
          onDrawMinimap={handleDrawMinimap}
          onTogglePause={handleTogglePause}
          onToggleMute={handleToggleMute}
          onToggleCamera={handleToggleCamera}
        />
      )}

      {snap.phase === 'paused' && (
        <PauseModal
          muted={snap.muted}
          onResume={handleResume}
          onRestart={handleRestart}
          onToggleMute={handleToggleMute}
        />
      )}

      {snap.phase === 'shiftComplete' && snap.shiftSummary && (
        <ShiftResultModal
          success={true}
          summary={snap.shiftSummary}
          onGarage={handleOpenGarage}
          onRetry={handleRestart}
        />
      )}

      {snap.phase === 'shiftFailed' && snap.shiftSummary && (
        <ShiftResultModal
          success={false}
          summary={snap.shiftSummary}
          onGarage={handleOpenGarage}
          onRetry={handleRestart}
        />
      )}

      {snap.phase === 'garage' && (
        <GarageModal
          day={snap.day}
          coins={snap.coins}
          upgrades={snap.upgrades}
          onBuyUpgrade={handleBuyUpgrade}
          onStartNextShift={handleNextShift}
        />
      )}
    </div>
  );
}
