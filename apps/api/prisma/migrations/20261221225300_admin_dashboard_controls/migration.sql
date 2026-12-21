ALTER TABLE "users"
  ADD COLUMN "suspended_at" TIMESTAMP(3),
  ADD COLUMN "chat_muted_until" TIMESTAMP(3),
  ADD COLUMN "chat_banned_at" TIMESTAMP(3);

CREATE TABLE "app_settings" (
  "id" TEXT NOT NULL DEFAULT 'global',
  "simulator_status" TEXT NOT NULL DEFAULT 'stopped',
  "simulator_interval_ms" INTEGER NOT NULL DEFAULT 35000,
  "ai_commentary_enabled" BOOLEAN NOT NULL DEFAULT true,
  "ask_match_enabled" BOOLEAN NOT NULL DEFAULT true,
  "ai_moderation_enabled" BOOLEAN NOT NULL DEFAULT true,
  "announcement" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "moderation_flags" (
  "id" TEXT NOT NULL,
  "match_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "user_name" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" TIMESTAMP(3),
  CONSTRAINT "moderation_flags_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "moderation_flags_resolved_at_created_at_idx"
  ON "moderation_flags"("resolved_at", "created_at");
CREATE INDEX "moderation_flags_user_id_created_at_idx"
  ON "moderation_flags"("user_id", "created_at");

ALTER TABLE "moderation_flags"
  ADD CONSTRAINT "moderation_flags_match_id_fkey"
  FOREIGN KEY ("match_id") REFERENCES "matches"("id")
  ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "moderation_flags_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
