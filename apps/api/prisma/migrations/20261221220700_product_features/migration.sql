CREATE TYPE "SeriesStatus" AS ENUM ('live', 'completed', 'upcoming');

ALTER TABLE "series"
  ADD COLUMN "format" TEXT NOT NULL DEFAULT 'T20',
  ADD COLUMN "start_date" TIMESTAMP(3),
  ADD COLUMN "end_date" TIMESTAMP(3),
  ADD COLUMN "status" "SeriesStatus" NOT NULL DEFAULT 'upcoming',
  ADD COLUMN "teams" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "matches"
  ADD COLUMN "venue" TEXT,
  ADD COLUMN "start_time" TIMESTAMP(3),
  ADD COLUMN "format" TEXT NOT NULL DEFAULT 'T20',
  ADD COLUMN "player_of_match" TEXT;

ALTER TABLE "balls"
  ADD COLUMN "striker_after" TEXT,
  ADD COLUMN "non_striker_after" TEXT,
  ADD COLUMN "current_bowler_after" TEXT;

ALTER TABLE "matches" DROP CONSTRAINT IF EXISTS "matches_series_id_fkey";
ALTER TABLE "matches"
  ADD CONSTRAINT "matches_series_id_fkey"
  FOREIGN KEY ("series_id") REFERENCES "series"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "innings_states" (
  "id" TEXT NOT NULL,
  "match_id" TEXT NOT NULL,
  "cycle" INTEGER NOT NULL DEFAULT 1,
  "innings" INTEGER NOT NULL,
  "batting_team" TEXT NOT NULL,
  "striker" TEXT NOT NULL,
  "non_striker" TEXT NOT NULL,
  "current_bowler" TEXT NOT NULL,
  "next_batter_index" INTEGER NOT NULL DEFAULT 2,
  "next_bowler_index" INTEGER NOT NULL DEFAULT 1,
  "completed" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "innings_states_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "innings_states_match_id_cycle_innings_key"
  ON "innings_states"("match_id", "cycle", "innings");
ALTER TABLE "innings_states"
  ADD CONSTRAINT "innings_states_match_id_fkey"
  FOREIGN KEY ("match_id") REFERENCES "matches"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "favorites" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "match_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "favorites_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "favorites_user_id_match_id_key"
  ON "favorites"("user_id", "match_id");
CREATE INDEX "favorites_user_id_created_at_idx"
  ON "favorites"("user_id", "created_at");
ALTER TABLE "favorites"
  ADD CONSTRAINT "favorites_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "favorites"
  ADD CONSTRAINT "favorites_match_id_fkey"
  FOREIGN KEY ("match_id") REFERENCES "matches"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "points_table_entries" (
  "id" TEXT NOT NULL,
  "series_id" TEXT NOT NULL,
  "team_name" TEXT NOT NULL,
  "played" INTEGER NOT NULL DEFAULT 0,
  "won" INTEGER NOT NULL DEFAULT 0,
  "lost" INTEGER NOT NULL DEFAULT 0,
  "tied" INTEGER NOT NULL DEFAULT 0,
  "no_result" INTEGER NOT NULL DEFAULT 0,
  "points" INTEGER NOT NULL DEFAULT 0,
  "net_run_rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
  CONSTRAINT "points_table_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "points_table_entries_series_id_team_name_key"
  ON "points_table_entries"("series_id", "team_name");
CREATE INDEX "points_table_entries_series_id_points_net_run_rate_idx"
  ON "points_table_entries"("series_id", "points", "net_run_rate");
ALTER TABLE "points_table_entries"
  ADD CONSTRAINT "points_table_entries_series_id_fkey"
  FOREIGN KEY ("series_id") REFERENCES "series"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "teams" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "short_name" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "teams_name_key" ON "teams"("name");

CREATE TABLE "players" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "role" TEXT,
  "team_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "players_team_id_name_idx" ON "players"("team_id", "name");
ALTER TABLE "players"
  ADD CONSTRAINT "players_team_id_fkey"
  FOREIGN KEY ("team_id") REFERENCES "teams"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "audit_log" (
  "id" TEXT NOT NULL,
  "admin_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entity_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "audit_log_admin_id_created_at_idx" ON "audit_log"("admin_id", "created_at");
CREATE INDEX "audit_log_entity_entity_id_created_at_idx"
  ON "audit_log"("entity", "entity_id", "created_at");
ALTER TABLE "audit_log"
  ADD CONSTRAINT "audit_log_admin_id_fkey"
  FOREIGN KEY ("admin_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
