import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { MatchResultSummary, RoomState } from '../../../shared/src/types.js';

/**
 * Backend-only Supabase persistence repository.
 * Uses SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY strictly on Node.js.
 * Gracefully no-ops when credentials are not configured in local dev.
 */
export class SupabaseRepository {
  private client: SupabaseClient | null = null;
  private readonly playerUuidBySession = new Map<string, string>();

  constructor() {
    const url = process.env.SUPABASE_URL?.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (url && serviceKey) {
      this.client = createClient(url, serviceKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });
      console.log('[supabase] Backend persistence initialized.');
    } else {
      console.log(
        '[supabase] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — running with in-memory session state.',
      );
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async upsertPlayer(
    sessionToken: string,
    callsign: string,
    deviceLabel: string,
  ): Promise<string | null> {
    if (!this.client) return null;

    try {
      const { data, error } = await this.client
        .from('players')
        .upsert(
          {
            session_token: sessionToken,
            callsign,
            last_device_label: deviceLabel,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'session_token' },
        )
        .select('id')
        .single();

      if (error || !data?.id) {
        console.warn('[supabase] upsertPlayer error:', error?.message);
        return null;
      }

      this.playerUuidBySession.set(sessionToken, data.id);
      return data.id;
    } catch (err) {
      console.warn('[supabase] upsertPlayer failed:', err);
      return null;
    }
  }

  async recordRoomCreated(
    room: RoomState,
    hostSessionToken: string,
  ): Promise<void> {
    if (!this.client) return;

    try {
      const hostUuid = this.playerUuidBySession.get(hostSessionToken) ?? null;
      const { error } = await this.client.from('game_rooms').upsert(
        {
          room_code: room.code,
          room_name: room.config.roomName,
          mode: room.config.mode,
          max_players: room.config.maxPlayers,
          host_player_id: hostUuid,
          status: room.status,
        },
        { onConflict: 'room_code' },
      );

      if (error) {
        console.warn('[supabase] recordRoomCreated error:', error.message);
      }
    } catch (err) {
      console.warn('[supabase] recordRoomCreated failed:', err);
    }
  }

  async updateRoomStatus(
    roomCode: string,
    status: RoomState['status'],
  ): Promise<void> {
    if (!this.client) return;

    try {
      const patch: Record<string, unknown> = { status };
      if (status === 'closed') {
        patch.closed_at = new Date().toISOString();
      }
      const { error } = await this.client
        .from('game_rooms')
        .update(patch)
        .eq('room_code', roomCode);

      if (error) {
        console.warn('[supabase] updateRoomStatus error:', error.message);
      }
    } catch (err) {
      console.warn('[supabase] updateRoomStatus failed:', err);
    }
  }

  async recordMatchCompleted(
    summary: MatchResultSummary,
    startedAtIso: string,
    sessionTokenByPlayerId: Map<string, string>,
  ): Promise<void> {
    if (!this.client) return;

    try {
      const { data: matchRow, error: matchErr } = await this.client
        .from('match_history')
        .insert({
          match_client_id: summary.matchId,
          room_code: summary.roomCode,
          room_name: summary.roomName,
          mode: summary.mode,
          winner_label: summary.winnerLabel,
          winner_team: summary.winnerTeam,
          end_reason: summary.reason,
          alpha_score: summary.teamScores.alpha,
          bravo_score: summary.teamScores.bravo,
          duration_seconds: summary.durationSeconds,
          started_at: startedAtIso,
          ended_at: summary.endedAt,
        })
        .select('id')
        .single();

      if (matchErr || !matchRow?.id) {
        console.warn('[supabase] insert match_history error:', matchErr?.message);
        return;
      }

      const resultRows = summary.standings.map((entry) => {
        const sessionToken = sessionTokenByPlayerId.get(entry.playerId) ?? '';
        const playerUuid = this.playerUuidBySession.get(sessionToken) ?? null;
        return {
          match_id: matchRow.id,
          player_id: playerUuid,
          player_session_id: entry.playerId,
          callsign: entry.callsign,
          team: entry.team,
          score: entry.score,
          kills: entry.kills,
          deaths: entry.deaths,
          rank: entry.rank,
        };
      });

      if (resultRows.length > 0) {
        const { error: resErr } = await this.client
          .from('match_results')
          .insert(resultRows);
        if (resErr) {
          console.warn('[supabase] insert match_results error:', resErr.message);
        }
      }

      // Update aggregate lifetime statistics per player
      for (const entry of summary.standings) {
        const sessionToken = sessionTokenByPlayerId.get(entry.playerId);
        const playerUuid = sessionToken
          ? this.playerUuidBySession.get(sessionToken)
          : undefined;
        if (!playerUuid) continue;

        const wonMatch =
          (summary.winnerPlayerId && summary.winnerPlayerId === entry.playerId) ||
          (summary.winnerTeam && summary.winnerTeam === entry.team);

        const { data: existing } = await this.client
          .from('player_statistics')
          .select('*')
          .eq('player_id', playerUuid)
          .maybeSingle();

        await this.client.from('player_statistics').upsert(
          {
            player_id: playerUuid,
            matches_played: (existing?.matches_played ?? 0) + 1,
            matches_won: (existing?.matches_won ?? 0) + (wonMatch ? 1 : 0),
            total_kills: (existing?.total_kills ?? 0) + entry.kills,
            total_deaths: (existing?.total_deaths ?? 0) + entry.deaths,
            total_score: (existing?.total_score ?? 0) + entry.score,
            highest_match_score: Math.max(
              existing?.highest_match_score ?? 0,
              entry.score,
            ),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'player_id' },
        );
      }
    } catch (err) {
      console.warn('[supabase] recordMatchCompleted failed:', err);
    }
  }
}
