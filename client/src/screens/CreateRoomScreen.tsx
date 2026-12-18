import { useId, useRef, useState, type FormEvent } from 'react';
import { Shield, Swords, Users, Minus, Plus, Rocket } from 'lucide-react';
import type { DeviceCapabilitySummary, GameMode, RoomConfig } from '@shared/types';
import { TacticalHeader } from '../components/TacticalHeader';
import { validateCallsign } from '../lib/roomUtils';

interface CreateRoomScreenProps {
  initialCallsign: string;
  capabilities: DeviceCapabilitySummary;
  isSubmitting?: boolean;
  serverError?: string | null;
  onBack: () => void;
  onCreate: (callsign: string, config: RoomConfig) => void;
}

const DURATION_OPTIONS: Array<3 | 5 | 10> = [3, 5, 10];
const SCORE_OPTIONS: Array<15 | 25 | 50> = [15, 25, 50];

export function CreateRoomScreen({
  initialCallsign,
  capabilities,
  isSubmitting = false,
  serverError = null,
  onBack,
  onCreate,
}: CreateRoomScreenProps) {
  const [callsign, setCallsign] = useState(initialCallsign);
  const [callsignError, setCallsignError] = useState<string | null>(null);
  const [callsignTouched, setCallsignTouched] = useState(false);

  const [roomName, setRoomName] = useState('SECTOR-01 ARENA');
  const [mode, setMode] = useState<GameMode>('tdm');
  const [maxPlayers, setMaxPlayers] = useState<number>(8);
  const [durationMinutes, setDurationMinutes] = useState<3 | 5 | 10>(5);
  const [scoreLimit, setScoreLimit] = useState<15 | 25 | 50>(25);
  const [friendlyFire, setFriendlyFire] = useState(false);
  const [respawnEnabled, setRespawnEnabled] = useState(true);

  const callsignInputRef = useRef<HTMLInputElement>(null);
  const formHeadingId = useId();
  const callsignId = useId();
  const callsignHelpId = useId();
  const callsignErrId = useId();
  const roomNameId = useId();

  const handleCallsignBlur = () => {
    setCallsignTouched(true);
    setCallsignError(validateCallsign(callsign));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const error = validateCallsign(callsign);
    setCallsignTouched(true);
    setCallsignError(error);

    if (error) {
      callsignInputRef.current?.focus();
      return;
    }

    onCreate(callsign.trim(), {
      roomName: roomName.trim() || 'SECTOR-01 ARENA',
      mode,
      maxPlayers,
      durationMinutes,
      scoreLimit,
      friendlyFire: mode === 'tdm' ? friendlyFire : false,
      respawnEnabled,
    });
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <TacticalHeader capabilities={capabilities} onBack={onBack} />

      <main className="safe-x safe-bottom mx-auto flex w-full max-w-3xl flex-1 flex-col py-4 animate-screen-enter">
        <div className="hud-panel rounded-3xl p-5 sm:p-8">
          <div className="border-b border-slate-800/90 pb-4">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-cyan-300 uppercase">
              Host Configuration
            </p>
            <h1
              id={formHeadingId}
              className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
            >
              Create Private Room
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Set up rules for up to 8 players in the same physical location.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            aria-labelledby={formHeadingId}
            noValidate
            className="mt-6 space-y-6"
          >
            {/* Operator & Arena Identity */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={callsignId}
                  className="text-sm font-semibold text-slate-100"
                >
                  Your Callsign <span className="text-rose-400" aria-hidden="true">*</span>
                </label>
                <span id={callsignHelpId} className="text-xs text-slate-400">
                  2–16 characters shown to your lobby squad.
                </span>
                <input
                  ref={callsignInputRef}
                  id={callsignId}
                  name="callsign"
                  type="text"
                  required
                  minLength={2}
                  maxLength={16}
                  autoComplete="nickname"
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="next"
                  value={callsign}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCallsign(next);
                    if (callsignError && !validateCallsign(next)) {
                      setCallsignError(null);
                    }
                  }}
                  onBlur={handleCallsignBlur}
                  aria-required="true"
                  aria-invalid={callsignTouched && Boolean(callsignError)}
                  aria-describedby={
                    callsignError ? `${callsignHelpId} ${callsignErrId}` : callsignHelpId
                  }
                  placeholder="e.g. PHOENIX-1"
                  className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-950/90 px-4 py-2.5 font-mono text-white placeholder:text-slate-500 aria-[invalid=true]:border-rose-500"
                />
                {callsignTouched && callsignError ? (
                  <p id={callsignErrId} role="alert" className="text-xs font-medium text-rose-400">
                    {callsignError}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={roomNameId}
                  className="text-sm font-semibold text-slate-100"
                >
                  Arena Name
                </label>
                <span className="text-xs text-slate-400">
                  Optional label for your physical play area.
                </span>
                <input
                  id={roomNameId}
                  name="roomName"
                  type="text"
                  maxLength={24}
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="SECTOR-01 ARENA"
                  className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-950/90 px-4 py-2.5 font-mono text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* Game Mode Selection */}
            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold text-slate-100">
                Combat Mode
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label
                  className={`flex min-h-[76px] cursor-pointer items-start gap-3.5 rounded-2xl border p-4 transition ${
                    mode === 'tdm'
                      ? 'border-cyan-400 bg-cyan-500/15 glow-blue'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                  }`}
                >
                  <input
                    type="radio"
                    name="gameMode"
                    value="tdm"
                    checked={mode === 'tdm'}
                    onChange={() => setMode('tdm')}
                    className="mt-1 h-4 w-4 accent-cyan-400"
                  />
                  <div>
                    <div className="flex items-center gap-2 font-bold text-white">
                      <Shield className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                      <span>Team Battle</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-300">
                      Team Blue vs Team Red, up to 4v4.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex min-h-[76px] cursor-pointer items-start gap-3.5 rounded-2xl border p-4 transition ${
                    mode === 'ffa'
                      ? 'border-rose-400 bg-rose-500/15 glow-red'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                  }`}
                >
                  <input
                    type="radio"
                    name="gameMode"
                    value="ffa"
                    checked={mode === 'ffa'}
                    onChange={() => setMode('ffa')}
                    className="mt-1 h-4 w-4 accent-rose-500"
                  />
                  <div>
                    <div className="flex items-center gap-2 font-bold text-white">
                      <Swords className="h-4 w-4 text-rose-300" aria-hidden="true" />
                      <span>Free-For-All</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-300">
                      Solo combat. Every other operator is a live target.
                    </p>
                  </div>
                </label>
              </div>
            </fieldset>

            {/* Max Players Stepper */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Users className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                  <span>Max Players</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Private lobbies support 2 to 8 concurrent operators.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMaxPlayers((n) => Math.max(2, n - 1))}
                  disabled={maxPlayers <= 2}
                  aria-label="Decrease max players"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-100 transition hover:border-cyan-400 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="min-w-[3.5rem] text-center font-mono text-xl font-bold tabular-nums text-cyan-200">
                  {maxPlayers}
                </span>
                <button
                  type="button"
                  onClick={() => setMaxPlayers((n) => Math.min(8, n + 1))}
                  disabled={maxPlayers >= 8}
                  aria-label="Increase max players"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-100 transition hover:border-cyan-400 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Duration & Score Limit */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <fieldset className="space-y-2.5">
                <legend className="text-sm font-semibold text-slate-100">
                  Match Duration
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {DURATION_OPTIONS.map((mins) => (
                    <label
                      key={mins}
                      className={`flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border font-mono text-sm font-semibold transition ${
                        durationMinutes === mins
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="durationMinutes"
                        value={mins}
                        checked={durationMinutes === mins}
                        onChange={() => setDurationMinutes(mins)}
                        className="visually-hidden"
                      />
                      <span>{mins} MIN</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="space-y-2.5">
                <legend className="text-sm font-semibold text-slate-100">
                  Score Limit (Hits)
                </legend>
                <div className="grid grid-cols-3 gap-2">
                  {SCORE_OPTIONS.map((pts) => (
                    <label
                      key={pts}
                      className={`flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border font-mono text-sm font-semibold transition ${
                        scoreLimit === pts
                          ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="scoreLimit"
                        value={pts}
                        checked={scoreLimit === pts}
                        onChange={() => setScoreLimit(pts)}
                        className="visually-hidden"
                      />
                      <span>{pts} PTS</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            <label className="flex min-h-[52px] cursor-pointer items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3">
              <div>
                <span className="block text-sm font-semibold text-white">
                  Auto-Respawn (3s)
                </span>
                <span className="block text-xs text-slate-400">
                  Eliminated operators respawn with 100 HP after 3 seconds.
                </span>
              </div>
              <input
                type="checkbox"
                name="respawnEnabled"
                checked={respawnEnabled}
                onChange={(e) => setRespawnEnabled(e.target.checked)}
                className="h-5 w-5 accent-cyan-400"
              />
            </label>

            {mode === 'tdm' ? (
              <label className="flex min-h-[52px] cursor-pointer items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                <div>
                  <span className="block text-sm font-semibold text-white">
                    Friendly Fire
                  </span>
                  <span className="block text-xs text-slate-400">
                    Allow laser hits against teammates in Team Battle.
                  </span>
                </div>
                <input
                  type="checkbox"
                  name="friendlyFire"
                  checked={friendlyFire}
                  onChange={(e) => setFriendlyFire(e.target.checked)}
                  className="h-5 w-5 accent-rose-500"
                />
              </label>
            ) : null}

            {serverError ? (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/45 bg-rose-500/10 p-3 text-xs font-medium text-rose-200"
              >
                {serverError}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onBack}
                className="min-h-[52px] rounded-xl border border-slate-700 bg-slate-900 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl border border-cyan-300/60 bg-gradient-to-r from-cyan-500 to-sky-500 px-7 py-3 text-base font-extrabold tracking-wide text-slate-950 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60 glow-blue"
              >
                <Rocket className="h-5 w-5" aria-hidden="true" />
                <span>{isSubmitting ? 'Connecting...' : 'Initialize Room'}</span>
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
