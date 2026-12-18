# AR LASER WARS — Website-Only Architecture & Implementation Plan

## 1. Vision & Scope (100% Browser / Website-Only)
**AR LASER WARS** is a **website-only** private multiplayer AR laser tag game inspired by *Light Wars AR*. There are **no native apps** (no Unity, Xcode, ARKit native apps, ARCore native apps, or APK builds). Players in the same physical space open the responsive web app in **iPhone Safari**, **Android Chrome**, or a **Desktop browser** (for development/testing).

### Core Browser Realities & Honest Compatibility Rules
1. **iPhone Safari**:
   - Supports **WebRTC camera access** (`navigator.mediaDevices.getUserMedia`) over HTTPS with `<video playsInline muted autoPlay>`.
   - **Does NOT support WebXR `immersive-ar`** in Safari. We never claim or imply WebXR support on iPhone Safari.
   - Motion/orientation sensors (`DeviceOrientationEvent` / `DeviceMotionEvent`) require an explicit user-gesture `requestPermission()` prompt on iOS 13+.
2. **Android Chrome**:
   - Supports WebRTC camera access over HTTPS, WebGL2, WebAssembly, and (on ARCore-supported devices over HTTPS) optional WebXR `immersive-ar` — always verified via `navigator.xr.isSessionSupported('immersive-ar')` rather than assumed.
3. **Browser-Compatible AR Pipeline (Fallback-First)**:
   - Because WebXR `immersive-ar` is unavailable on iPhone Safari and some Android devices, the primary cross-browser AR pipeline layers **Three.js** over the **WebRTC camera video feed**, paired with **MediaPipe person detection** (to detect opponent silhouettes/hitboxes in camera view) and **browser-compatible tracking** (feature-detected IMU/optical flow/visual tracking — never faked when unimplemented).

---

## 2. Modular System Architecture

```text
ar-laser-wars/
├── docs/
│   └── ARCHITECTURE.md              # Website-only architecture & phased roadmap
├── shared/
│   └── src/
│       └── types.ts                 # Room, Player, Compatibility, and Screen contracts
├── client/                          # React + Vite + TypeScript + Tailwind CSS
│   ├── index.html                   # Mobile-first viewport (viewport-fit=cover)
│   └── src/
│       ├── App.tsx                  # Screen router & state orchestration
│       ├── styles/index.css         # Dark futuristic neon blue/red theme + safe-area helpers
│       ├── components/              # TacticalHeader, HudDialog
│       ├── screens/
│       │   ├── MainMenuScreen.tsx   # Home page: Create Room, Join Room, Device Check
│       │   ├── CreateRoomScreen.tsx # FFA / TDM mode, max 8 players, code generation
│       │   ├── JoinRoomScreen.tsx   # Room code validation & ?room= invite link support
│       │   ├── LobbyScreen.tsx      # 8-slot roster (FFA / 4v4 TDM), ready, Start Game
│       │   ├── DeviceCheckScreen.tsx# Camera permission, browser support & AR capability checks
│       │   └── ArenaScreen.tsx      # Phase 2: getUserMedia() camera + Three.js FPS + GameHUD
│       ├── game/                    # Phase 2: Modular 3D & Camera engine
│       │   ├── CameraManager.ts     # getUserMedia() rear camera stream & track cleanup
│       │   ├── ThreeScene.ts        # Transparent WebGL renderer + dummy test target
│       │   ├── WeaponController.ts  # 3D laser gun, recoil, muzzle flash, beam & reload anim
│       │   └── ShootingController.ts# Ammo, cooldown, reload, WebAudio SFX & raycast hits
│       ├── ar/                      # Phase 3: Modular Vision & Tracking layer
│       │   ├── types.ts             # PersonDetector, TrackingDebugSnapshot & motion types
│       │   ├── PersonDetector.ts    # MediaPipe Tasks Vision ObjectDetector (person-only)
│       │   ├── PersonTracker.ts     # Frame-to-frame IoU ID tracker + lost-target state
│       │   ├── motionWorker.ts      # Web Worker block-matching 2D optical flow
│       │   ├── VisualMotionEstimator.ts # Offscreen 96x54 luma sampler -> Worker
│       │   ├── TrackingManager.ts   # Orchestrates 2D detection, optical flow & IMU sensors
│       │   └── compatibilityProbe.ts# Live getUserMedia(), MediaPipe, WebXR & IMU checks
│       ├── net/                     # Modular Multiplayer Transport layer
│       │   ├── types.ts             # RoomTransport interface (decoupled from UI)
│       │   └── localPreviewTransport.ts # Phase 1 local-state transport (before Socket.IO)
│       └── lib/
│           ├── capabilities.ts      # Synchronous initial browser capability probe
│           └── roomUtils.ts         # Unambiguous room codes, validation, slot helpers
└── server/                          # Planned Phase 3: Node.js + Socket.IO + Supabase
```

---

## 3. Phased Development Plan

### Phase 1 — Core Website UI, Lobby & Device Compatibility *(Current)*
- Responsive dark neon UI (Home, Create Room, Join Room, 8-player Lobby).
- Modular `ar/` and `net/` TypeScript boundaries.
- **Device Compatibility Screen**: Live WebRTC camera permission + rear-camera preview test, browser & secure-context checks, iOS/Android orientation sensor check, WebGL2/WASM checks, and honest WebXR `immersive-ar` detection (explicitly noting Safari does not support WebXR).

### Phase 2 — Three.js First-Person Blaster & Camera Overlay *(Next)*
- Transparent Three.js WebGL scene layered over the WebRTC camera feed.
- Virtual 3D laser blaster, reticle, muzzle flash, raycast beam, recoil, and touch Fire/Reload HUD.
- MediaPipe person detection integration module for bounding-box target recognition + honest tracking status reporting.

### Phase 3 — Real-Time Multiplayer (`Node.js + Socket.IO`)
- Implement `SocketIoRoomTransport` adhering to `net/types.ts`.
- Authoritative 8-player rooms, private room codes, FFA & Team Deathmatch scoring, health (`100`), ammo, and hit validation.

### Phase 4 — Persistence (`Supabase`) & Cross-Device Testing
- Supabase tables for player profiles, match results, and leaderboards.
- Live multi-device verification over HTTPS on iPhone Safari and Android Chrome.
