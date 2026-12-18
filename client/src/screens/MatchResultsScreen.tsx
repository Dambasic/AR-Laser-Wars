import { Trophy, RotateCcw, LogOut, Shield, Swords } from 'lucide-react';
import type { MatchResultSummary } from '@shared/types';
import { getModeLabel } from '../lib/roomUtils';

interface MatchResultsScreenProps {
  summary: MatchResultSummary;
  localPlayerId: string;
  onReturnToLobby: () => void;
  onLeaveRoom: () => void;
}

export function MatchResultsScreen({
  summary,
  localPlayerId,
  onReturnToLobby,
  onLeaveRoom,
}: MatchResultsScreenProps) {
  const reasonLabelMap: Record<MatchResultSummary['reason'], string> = {
    'score-limit': 'Score Limit Reached',
    'time-expired': 'Match Timer Expired',
    'host-ended': 'Ended by Host',
    forfeit: 'Match Forfeit',
  };

  const accentBorder =
    summary.winnerTeam === 'bravo'
      ? 'border-rose-500/50 glow-red'
      : 'border-cyan-400/50 glow-blue';

  return (
    <div className="safe-top safe-bottom safe-x flex min-h-dvh flex-col items-center justify-center py-6 animate-screen-enter">
      <main className={`hud-panel w-full max-w-3xl rounded-3xl border p-6 sm:p-8 ${accentBorder}`}>
        <div className="flex flex-col items-center text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-500/15 text-amber-300">
            <Trophy className="h-7 w-7" aria-hidden="true" />
          </span>

          <p className="mt-3 font-mono text-xs font-semibold tracking-[0.2em] text-cyan-300 uppercase">
            {summary.roomName} • {summary.roomCode} •{' '}
            {getModeLabel(summary.mode)}
          </p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">
            {summary.winnerLabel}
          </h1>
          <p className="mt-1 font-mono text-xs text-slate-400 uppercase">
            {reasonLabelMap[summary.reason]} • {summary.durationSeconds}s elapsed
          </p>
        </div>

        {/* Team Scores Banner (Team Battle) */}
        {summary.mode === 'tdm' ? (
          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-cyan-400/45 bg-cyan-500/10 p-4 text-center">
              <p className="flex items-center justify-center gap-1.5 font-mono text-xs font-bold text-cyan-300 uppercase">
                <Shield className="h-4 w-4" aria-hidden="true" />
                Team Alpha (Blue)
              </p>
              <p className="mt-1 font-mono text-3xl font-black tabular-nums text-white">
                {summary.teamScores.alpha}
              </p>
            </div>
            <div className="rounded-2xl border border-rose-500/45 bg-rose-500/10 p-4 text-center">
              <p className="flex items-center justify-center gap-1.5 font-mono text-xs font-bold text-rose-300 uppercase">
                <Swords className="h-4 w-4" aria-hidden="true" />
                Team Bravo (Red)
              </p>
              <p className="mt-1 font-mono text-3xl font-black tabular-nums text-white">
                {summary.teamScores.bravo}
              </p>
            </div>
          </div>
        ) : null}

        {/* Final Standings Table */}
        <section aria-label="Match scoreboard" className="mt-6">
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/75">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Final match player standings</caption>
              <thead>
                <tr className="border-b border-slate-800 font-mono text-[11px] text-slate-400 uppercase">
                  <th scope="col" className="px-4 py-3">Rank</th>
                  <th scope="col" className="px-4 py-3">Operator</th>
                  <th scope="col" className="px-4 py-3">Team</th>
                  <th scope="col" className="px-4 py-3 text-right">Score</th>
                  <th scope="col" className="px-4 py-3 text-right">K / D</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono text-xs">
                {summary.standings.map((entry) => {
                  const isYou = entry.playerId === localPlayerId;
                  return (
                    <tr
                      key={entry.playerId}
                      className={isYou ? 'bg-cyan-500/10' : ''}
                    >
                      <td className="px-4 py-3 font-bold text-amber-300">
                        #{entry.rank}
                      </td>
                      <td className="px-4 py-3 font-bold text-white">
                        {entry.callsign}
                        {isYou ? (
                          <span className="ml-2 rounded bg-cyan-400/20 px-1.5 py-0.5 text-[10px] text-cyan-200">
                            YOU
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 uppercase">
                        <span
                          className={
                            entry.team === 'bravo'
                              ? 'text-rose-300'
                              : entry.team === 'alpha'
                                ? 'text-cyan-300'
                                : 'text-slate-300'
                          }
                        >
                          {entry.team === 'bravo'
                            ? 'Red'
                            : entry.team === 'alpha'
                              ? 'Blue'
                              : 'FFA'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold tabular-nums text-white">
                        {entry.score}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-300">
                        {entry.kills} / {entry.deaths}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-rose-400/60"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Leave Room</span>
          </button>
          <button
            type="button"
            onClick={onReturnToLobby}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-cyan-300/60 bg-gradient-to-r from-cyan-500 to-sky-500 px-6 py-2.5 text-sm font-extrabold text-slate-950 transition hover:brightness-110 glow-blue"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Return to Lobby</span>
          </button>
        </div>
      </main>
    </div>
  );
}
