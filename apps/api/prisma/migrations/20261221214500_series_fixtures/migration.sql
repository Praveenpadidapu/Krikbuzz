ALTER TYPE "MatchStatus" ADD VALUE IF NOT EXISTS 'upcoming';

CREATE TABLE "series" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "season" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "series_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "matches"
  ADD COLUMN "series_id" TEXT,
  ADD COLUMN "scheduled_at" TIMESTAMP(3),
  ADD COLUMN "result" TEXT,
  ADD COLUMN "team_a_score" TEXT,
  ADD COLUMN "team_b_score" TEXT;

CREATE INDEX "matches_series_id_idx" ON "matches"("series_id");

ALTER TABLE "matches"
  ADD CONSTRAINT "matches_series_id_fkey"
  FOREIGN KEY ("series_id") REFERENCES "series"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
