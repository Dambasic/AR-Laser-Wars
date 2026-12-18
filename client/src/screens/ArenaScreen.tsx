import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, RefreshCw, ShieldAlert, LogOut, Play } from 'lucide-react';
import type {
  KillFeedEntry,
  MatchState,
  RoomState,
  WebXrArStatus,
} from '@shared/types';
import type { ShotResultPayload } from '@shared/events';
import { CameraManager } from '../game/CameraManager';
import { ThreeScene } from '../game/ThreeScene';
import {
  ShootingController,
  type CombatHudSnapshot,
} from '../game/ShootingController';
import { TrackingManager } from '../ar/TrackingManager';
import type { TrackingDebugSnapshot } from '../ar/types';
import { probeWebXrAr } from '../ar/compatibilityProbe';
import { detectDeviceCapabilities } from '../lib/capabilities';
import {
  multiplayerClient,
  type SocketConnectionState,
} from '../net/socketClient';
import { GameHUD } from '../components/GameHUD';

interface ArenaScreenProps {
  room: RoomState;
  callsign: string;
  localPlayerId: string;
  match: MatchState | null;
  connectionState: SocketConnectionState;
  killFeed: KillFeedEntry[];
  lastShotResult: ShotResultPayload | null;
  onExit: () => void;
}

type ArenaGateState =
  | 'requesting-camera'
  | 'live-camera'
  | 'camera-error'
  | 'camera-fallback';

const INITIAL_DEBUG_SNAPSHOT: TrackingDebugSnapshot = {
  cameraStatus: 'Initializing',
  detectionStatus: 'idle',
  detectionError: null,
  detectionBackend: 'none',
  detectionFps: 0,
  inferenceMs: 0,
  detectedCount: 0,
  trackedPersons: [],
  topConfidence: 0,
  trackingStatus: 'inactive',
  motionEstimate: {
    status: 'inactive',
    flowDx: 0,
    flowDy: 0,
    featureCount: 0,
    imuAlphaDeg: null,
    imuBetaDeg: null,
    imuGammaDeg: null,
    hasImuMotion: false,
    is3DWorldTrackingAvailable: false,
  },
  trackingQuality: 'none',
  worldCoordinatesSupported: false,
  sharedCoordinatesSupported: false,
};

export function ArenaScreen({
  room,
  callsign,
  localPlayerId,
  match,
  connectionState,
  killFeed,
  lastShotResult,
  onExit,
}: ArenaScreenProps) {
  const mpLocal = match?.players.find((p) => p.id === localPlayerId) ?? null;
  const lobbyLocal = room.players.find((p) => p.id === localPlayerId) ?? null;
  const team = mpLocal?.team ?? lobbyLocal?.team ?? 'solo';
  const teamAccent = team === 'bravo' ? 'red' : 'blue';

  const capabilities = useMemo(() => detectDeviceCapabilities(), []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const threeMountRef = useRef<HTMLDivElement>(null);

  const cameraManagerRef = useRef<CameraManager | null>(null);
  const threeSceneRef = useRef<ThreeScene | null>(null);
  const shootingRef = useRef<ShootingController | null>(null);
  const trackingRef = useRef<TrackingManager | null>(null);
  const lastUiSyncMsRef = useRef<number>(0);
  const lastNetTelemetryMsRef = useRef<number>(0);

  const [gateState, setGateState] = useState<ArenaGateState>('requesting-camera');
  const [cameraResolution, setCameraResolution] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [webXrStatus, setWebXrStatus] = useState<WebXrArStatus>('checking');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    room.config.durationMinutes * 60,
  );
  const [showOverlays, setShowOverlays] = useState(true);
  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const [showDummyTarget, setShowDummyTarget] = useState(!match);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [trackingDebug, setTrackingDebug] = useState<TrackingDebugSnapshot>(
    INITIAL_DEBUG_SNAPSHOT,
  );
  const [combat, setCombat] = useState<CombatHudSnapshot>({
    health: 100,
    maxHealth: 100,
    ammo: 12,
    maxAmmo: 12,
    score: 0,
    hits: 0,
    shotsFired: 0,
    isReloading: false,
    reloadProgress: 0,
    hitMarkerActive: false,
    muzzleKickActive: false,
    lastEventLabel: 'WEAPON ARMED',
  });

  // Reflect authoritative multiplayer shot results in HUD hit-marker / status
  useEffect(() => {
    if (!lastShotResult || lastShotResult.shooterId !== localPlayerId) return;
    if (
      lastShotResult.outcome === 'hit' ||
      lastShotResult.outcome === 'eliminated'
    ) {
      setCombat((prev) => ({
        ...prev,
        hits: prev.hits + 1,
        hitMarkerActive: true,
        lastEventLabel:
          lastShotResult.outcome === 'eliminated'
            ? `ELIMINATED ${lastShotResult.targetCallsign ?? 'TARGET'} (+1 PT)`
            : `HIT ${lastShotResult.targetCallsign ?? 'TARGET'} (-${lastShotResult.damageApplied} HP)`,
      }));
      const t = window.setTimeout(() => {
        setCombat((prev) => ({ ...prev, hitMarkerActive: false }));
      }, 280);
      return () => window.clearTimeout(t);
    }

    if (lastShotResult.outcome === 'friendly-fire-blocked') {
      setCombat((prev) => ({
        ...prev,
        lastEventLabel: 'FRIENDLY FIRE BLOCKED',
      }));
    }
  }, [lastShotResult, localPlayerId]);

  // Clear selected target if that player disconnected or switched team
  useEffect(() => {
    if (!selectedTargetId || !match) return;
    const target = match.players.find((p) => p.id === selectedTargetId);
    if (!target || !target.isConnected) {
      setSelectedTargetId(null);
    }
  }, [match, selectedTargetId]);

  const startCamera = useCallback(async () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (!cameraManagerRef.current) {
      cameraManagerRef.current = new CameraManager();
    }

    setGateState('requesting-camera');
    setCameraError(null);
    trackingRef.current?.setCameraStatusLabel('Requesting...');

    const res = await cameraManagerRef.current.start(videoEl);
    if (res.status === 'granted') {
      setCameraResolution(res.resolutionLabel);
      setGateState('live-camera');
      trackingRef.current?.setVideoSource(
        videoEl,
        `Live (${res.resolutionLabel ?? 'rear'})`,
      );
    } else {
      setCameraResolution(null);
      setCameraError(res.errorMessage || 'Unable to start camera.');
      setGateState('camera-error');
      trackingRef.current?.setVideoSource(null, `Blocked (${res.status})`);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void probeWebXrAr(capabilities).then((status) => {
      if (active) setWebXrStatus(status);
    });

    const shooting = new ShootingController((snapshot) => setCombat(snapshot));
    shootingRef.current = shooting;

    const tracking = new TrackingManager();
    trackingRef.current = tracking;
    void tracking.init().then(() => {
      if (active) {
        setTrackingDebug(tracking.getSnapshot());
      }
    });

    if (threeMountRef.current) {
      const sceneCtrl = new ThreeScene(threeMountRef.current, teamAccent);
      threeSceneRef.current = sceneCtrl;

      sceneCtrl.setVisibilityPauseCallback((paused) => {
        tracking.setPaused(paused);
      });

      sceneCtrl.setFrameCallback((width, height, nowMs) => {
        const snapshot = tracking.update(width, height, nowMs);
        sceneCtrl.updateTrackedTargets(snapshot.trackedPersons);

        if (nowMs - lastUiSyncMsRef.current >= 80) {
          lastUiSyncMsRef.current = nowMs;
          setTrackingDebug(snapshot);
        }

        // Send throttled honest 2D tracking summary in multiplayer (no fake coords)
        if (match && nowMs - lastNetTelemetryMsRef.current >= 1000) {
          lastNetTelemetryMsRef.current = nowMs;
          multiplayerClient.sendTrackingTelemetry(room.code, {
            detectionStatus: snapshot.detectionStatus,
            detectedCount: snapshot.detectedCount,
            motionStatus: snapshot.motionEstimate.status,
            trackingQuality: snapshot.trackingQuality,
            worldCoordinatesSupported: false,
          });
        }
      });
    }

    void startCamera();

    return () => {
      active = false;
      cameraManagerRef.current?.stop();
      cameraManagerRef.current = null;
      threeSceneRef.current?.dispose();
      threeSceneRef.current = null;
      shootingRef.current?.dispose();
      shootingRef.current = null;
      trackingRef.current?.dispose();
      trackingRef.current = null;
    };
  }, [capabilities, match?.matchId, room.code, startCamera, teamAccent]);

  useEffect(() => {
    threeSceneRef.current?.setDetectionOverlaysVisible(showOverlays);
  }, [showOverlays]);

  useEffect(() => {
    threeSceneRef.current?.setDummyTargetVisible(showDummyTarget);
  }, [showDummyTarget]);

  const isArenaPlayable =
    gateState === 'live-camera' || gateState === 'camera-fallback';

  // Local timer only runs in offline practice; multiplayer uses authoritative server timer
  useEffect(() => {
    if (!isArenaPlayable || match) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isArenaPlayable, match]);

  const handleFire = useCallback(() => {
    if (!isArenaPlayable) return;

    if (match && mpLocal) {
      if (mpLocal.matchStatus !== 'alive' || mpLocal.isReloading || mpLocal.ammo <= 0) {
        if (mpLocal.ammo <= 0 && !mpLocal.isReloading) {
          setCombat((prev) => ({
            ...prev,
            lastEventLabel: 'ENERGY DEPLETED — TAP RELOAD',
          }));
        }
        return;
      }

      const tracked = trackingRef.current?.getTrackedPersons() ?? [];
      const locked = tracked.find(
        (p) => p.status === 'tracked' && p.isCenteredInCrosshair,
      );

      // Visual blaster recoil/beam/SFX via local controller
      const localResult = shootingRef.current?.fire(threeSceneRef.current, tracked);
      if (localResult === 'cooldown' || localResult === 'reloading' || localResult === 'empty') {
        return;
      }

      const shotId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `shot_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      void multiplayerClient
        .fireShot({
          roomCode: room.code,
          shotId,
          claimedTargetId: selectedTargetId,
          hadPersonDetection: Boolean(locked),
          detectionConfidence: locked ? locked.confidence : null,
        })
        .then((ack) => {
          if (!ack.ok) {
            setCombat((prev) => ({
              ...prev,
              lastEventLabel: ack.message.toUpperCase(),
            }));
          }
        });
      return;
    }

    // Offline local practice mode
    const tracked = trackingRef.current?.getTrackedPersons() ?? [];
    shootingRef.current?.fire(threeSceneRef.current, tracked);
  }, [isArenaPlayable, match, mpLocal, room.code, selectedTargetId]);

  const handleReload = useCallback(() => {
    if (!isArenaPlayable) return;

    if (match && mpLocal) {
      if (
        mpLocal.matchStatus !== 'alive' ||
        mpLocal.isReloading ||
        mpLocal.ammo >= mpLocal.maxAmmo
      ) {
        return;
      }
      shootingRef.current?.reload(threeSceneRef.current);
      void multiplayerClient.reloadWeapon(room.code).then((ack) => {
        if (!ack.ok) {
          setCombat((prev) => ({
            ...prev,
            lastEventLabel: ack.message.toUpperCase(),
          }));
        }
      });
      return;
    }

    shootingRef.current?.reload(threeSceneRef.current);
  }, [isArenaPlayable, match, mpLocal, room.code]);

  const handleExit = useCallback(() => {
    cameraManagerRef.current?.stop();
    threeSceneRef.current?.dispose();
    shootingRef.current?.dispose();
    trackingRef.current?.dispose();
    onExit();
  }, [onExit]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.key === ' ' || event.code === 'Space') {
        event.preventDefault();
        handleFire();
      } else if (event.key === 'r' || event.key === 'R') {
        handleReload();
      } else if (event.key === 'Escape') {
        handleExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleFire, handleReload, handleExit]);

  return (
    <div className="relative h-dvh w-dvw overflow-hidden bg-[#060913]">
      {/* Layer 1: Live getUserMedia() Camera Feed Background */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`fixed inset-0 h-full w-full object-cover ${
          gateState === 'live-camera' ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Subtle Arena Grid Fallback Background when Camera is Off */}
      {gateState === 'camera-fallback' ? (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(0,229,255,0.16),transparent_55%),linear-gradient(rgba(148,163,184,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.06)_1px,transparent_1px)] bg-[length:100%_100%,32px_32px,32px_32px]"
        />
      ) : null}

      {/* Layer 2: Transparent Three.js 3D First-Person Scene */}
      <div
        ref={threeMountRef}
        aria-hidden="true"
        className={`fixed inset-0 z-10 h-full w-full transition-opacity duration-200 ${
          isArenaPlayable ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Layer 3: Full-Screen Tap-to-Fire Surface + Futuristic Game HUD */}
      {isArenaPlayable ? (
        <div onPointerDown={() => handleFire()} className="fixed inset-0 z-20">
          <GameHUD
            callsign={callsign}
            team={team}
            roomCode={room.code}
            remainingSeconds={remainingSeconds}
            cameraActive={gateState === 'live-camera'}
            cameraResolution={cameraResolution}
            combat={combat}
            trackingDebug={trackingDebug}
            capabilities={capabilities}
            webXrStatus={webXrStatus}
            showOverlays={showOverlays}
            showDebugPanel={showDebugPanel}
            showDummyTarget={showDummyTarget}
            match={match}
            localPlayerId={localPlayerId}
            connectionState={connectionState}
            selectedTargetId={selectedTargetId}
            killFeed={killFeed}
            onSelectTarget={setSelectedTargetId}
            onEndMatchHost={
              match && mpLocal?.isHost
                ? () => void multiplayerClient.endMatch(room.code)
                : undefined
            }
            onToggleOverlays={() => setShowOverlays((v) => !v)}
            onToggleDebugPanel={() => setShowDebugPanel((v) => !v)}
            onToggleDummyTarget={() => setShowDummyTarget((v) => !v)}
            onFire={handleFire}
            onReload={handleReload}
            onExit={handleExit}
          />
        </div>
      ) : null}

      {/* Camera Permission Requesting / Error Gate Overlay */}
      {!isArenaPlayable ? (
        <div className="safe-top safe-bottom safe-x fixed inset-0 z-30 flex items-center justify-center bg-slate-950/92 p-4 backdrop-blur-md">
          <div className="hud-panel w-full max-w-md rounded-3xl p-6 text-center">
            {gateState === 'requesting-camera' ? (
              <div className="flex flex-col items-center gap-4">
                <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/45 bg-cyan-500/15 text-cyan-300 glow-blue">
                  <Camera className="h-7 w-7 animate-pulse" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-mono text-xs font-semibold tracking-[0.2em] text-cyan-300 uppercase">
                    Camera Initialization
                  </p>
                  <h1 className="mt-1 text-xl font-extrabold text-white">
                    Requesting Rear Camera...
                  </h1>
                  <p className="mt-2 text-sm text-slate-300">
                    Accept the browser camera permission prompt to render your
                    live arena background.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExit}
                  className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-slate-500"
                >
                  Cancel &amp; Exit
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/50 bg-rose-500/15 text-rose-300 glow-red">
                  <ShieldAlert className="h-7 w-7" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-mono text-xs font-semibold tracking-[0.2em] text-rose-300 uppercase">
                    Camera Access Blocked / Unavailable
                  </p>
                  <h1 className="mt-1 text-xl font-extrabold text-white">
                    Cannot Start Live Camera
                  </h1>
                  <p
                    role="alert"
                    className="mt-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-200"
                  >
                    {cameraError}
                  </p>
                </div>

                <div className="flex w-full flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/60 bg-gradient-to-r from-cyan-500 to-sky-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 transition hover:brightness-110 glow-blue"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>Retry Camera Permission</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      trackingRef.current?.setVideoSource(null, 'Camera-Off Fallback');
                      setTrackingDebug((prev) => ({
                        ...prev,
                        cameraStatus: 'Camera-Off Fallback',
                      }));
                      setGateState('camera-fallback');
                    }}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/10 px-5 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/20"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Continue in Camera-Off Mode</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExit}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-slate-500"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Exit to Lobby</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
