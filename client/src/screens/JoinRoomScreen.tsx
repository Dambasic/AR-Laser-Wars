import { useId, useRef, useState, type FormEvent } from 'react';
import { LogIn, Sparkles, Info } from 'lucide-react';
import type { DeviceCapabilitySummary } from '@shared/types';
import { TacticalHeader } from '../components/TacticalHeader';
import {
  normalizeRoomCode,
  validateCallsign,
  validateRoomCode,
} from '../lib/roomUtils';

interface JoinRoomScreenProps {
  initialCallsign: string;
  initialRoomCode?: string;
  capabilities: DeviceCapabilitySummary;
  isSubmitting?: boolean;
  serverError?: string | null;
  onBack: () => void;
  onJoinRoom: (callsign: string, roomCode: string) => void;
  onJoinOfflinePractice: (callsign: string, roomCode: string) => void;
}

export function JoinRoomScreen({
  initialCallsign,
  initialRoomCode = '',
  capabilities,
  isSubmitting = false,
  serverError = null,
  onBack,
  onJoinRoom,
  onJoinOfflinePractice,
}: JoinRoomScreenProps) {
  const [callsign, setCallsign] = useState(initialCallsign);
  const [callsignError, setCallsignError] = useState<string | null>(null);
  const [callsignTouched, setCallsignTouched] = useState(false);

  const [roomCode, setRoomCode] = useState(normalizeRoomCode(initialRoomCode));
  const [roomCodeError, setRoomCodeError] = useState<string | null>(null);
  const [roomCodeTouched, setRoomCodeTouched] = useState(false);

  const callsignRef = useRef<HTMLInputElement>(null);
  const roomCodeRef = useRef<HTMLInputElement>(null);

  const headingId = useId();
  const callsignId = useId();
  const callsignHelpId = useId();
  const callsignErrId = useId();
  const codeId = useId();
  const codeHelpId = useId();
  const codeErrId = useId();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const csErr = validateCallsign(callsign);
    const codeErr = validateRoomCode(roomCode);

    setCallsignTouched(true);
    setRoomCodeTouched(true);
    setCallsignError(csErr);
    setRoomCodeError(codeErr);

    if (csErr) {
      callsignRef.current?.focus();
      return;
    }
    if (codeErr) {
      roomCodeRef.current?.focus();
      return;
    }

    onJoinRoom(callsign.trim(), normalizeRoomCode(roomCode));
  };

  const handleQuickDemo = () => {
    const safeCallsign =
      validateCallsign(callsign) === null ? callsign.trim() : 'STRIKER-1';
    onJoinOfflinePractice(safeCallsign, 'AR7K9M');
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <TacticalHeader capabilities={capabilities} onBack={onBack} />

      <main className="safe-x safe-bottom mx-auto flex w-full max-w-xl flex-1 flex-col justify-center py-4 animate-screen-enter">
        <div className="hud-panel rounded-3xl p-5 sm:p-8">
          <div className="border-b border-slate-800/90 pb-4">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-rose-300 uppercase">
              Squad Entry
            </p>
            <h1
              id={headingId}
              className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
            >
              Join Private Room
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Enter your callsign and the 6-character code shared by the host.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            aria-labelledby={headingId}
            noValidate
            className="mt-6 space-y-5"
          >
            {/* Callsign */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={callsignId}
                className="text-sm font-semibold text-slate-100"
              >
                Your Callsign <span className="text-rose-400" aria-hidden="true">*</span>
              </label>
              <span id={callsignHelpId} className="text-xs text-slate-400">
                2–16 characters visible to players in this room.
              </span>
              <input
                ref={callsignRef}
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
                onBlur={() => {
                  setCallsignTouched(true);
                  setCallsignError(validateCallsign(callsign));
                }}
                aria-required="true"
                aria-invalid={callsignTouched && Boolean(callsignError)}
                aria-describedby={
                  callsignError ? `${callsignHelpId} ${callsignErrId}` : callsignHelpId
                }
                placeholder="e.g. NOVA-7"
                className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-950/90 px-4 py-2.5 font-mono text-white placeholder:text-slate-500 aria-[invalid=true]:border-rose-500"
              />
              {callsignTouched && callsignError ? (
                <p id={callsignErrId} role="alert" className="text-xs font-medium text-rose-400">
                  {callsignError}
                </p>
              ) : null}
            </div>

            {/* Room Code */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={codeId}
                className="text-sm font-semibold text-slate-100"
              >
                Private Room Code <span className="text-rose-400" aria-hidden="true">*</span>
              </label>
              <span id={codeHelpId} className="text-xs text-slate-400">
                6 letters &amp; numbers (example: AR7K9M).
              </span>
              <input
                ref={roomCodeRef}
                id={codeId}
                name="roomCode"
                type="text"
                required
                minLength={6}
                maxLength={6}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                enterKeyHint="go"
                value={roomCode}
                onChange={(e) => {
                  const normalized = normalizeRoomCode(e.target.value);
                  setRoomCode(normalized);
                  if (roomCodeError && !validateRoomCode(normalized)) {
                    setRoomCodeError(null);
                  }
                }}
                onBlur={() => {
                  setRoomCodeTouched(true);
                  setRoomCodeError(validateRoomCode(roomCode));
                }}
                aria-required="true"
                aria-invalid={roomCodeTouched && Boolean(roomCodeError)}
                aria-describedby={
                  roomCodeError ? `${codeHelpId} ${codeErrId}` : codeHelpId
                }
                placeholder="6-CHAR CODE"
                className="min-h-[56px] rounded-xl border border-slate-700 bg-slate-950/90 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.35em] text-cyan-200 uppercase placeholder:text-base placeholder:tracking-normal placeholder:text-slate-500 aria-[invalid=true]:border-rose-500"
              />
              {roomCodeTouched && roomCodeError ? (
                <p id={codeErrId} role="alert" className="text-xs font-medium text-rose-400">
                  {roomCodeError}
                </p>
              ) : null}
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-cyan-400/25 bg-cyan-500/5 p-3.5 text-xs text-slate-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
              <p>
                <strong className="text-cyan-200">Live Socket.IO Multiplayer:</strong>{' '}
                Connects to the room host over the Node.js Socket.IO server (up to
                8 players per private code).
              </p>
            </div>

            {serverError ? (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/45 bg-rose-500/10 p-3 text-xs font-medium text-rose-200"
              >
                {serverError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl border border-rose-400/60 bg-gradient-to-r from-rose-500 to-red-500 px-6 py-3 text-base font-extrabold tracking-wide text-white transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60 glow-red"
            >
              <LogIn className="h-5 w-5" aria-hidden="true" />
              <span>{isSubmitting ? 'Joining Room...' : 'Join Live Room'}</span>
            </button>
          </form>

          <div className="mt-5 border-t border-slate-800/80 pt-4">
            <button
              type="button"
              onClick={handleQuickDemo}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/80 px-4 py-2.5 text-sm font-semibold text-cyan-200 transition hover:border-cyan-400/50 hover:bg-slate-900"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Open Offline Practice Lobby (AR7K9M)</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
