ALTER TABLE "app_settings"
  ALTER COLUMN "simulator_interval_ms" SET DEFAULT 3000;

UPDATE "app_settings"
SET "simulator_interval_ms" = 3000
WHERE "id" = 'global' AND "simulator_interval_ms" > 3000;
