ALTER TABLE "app_settings"
  ALTER COLUMN "simulator_interval_ms" SET DEFAULT 40000;

UPDATE "app_settings"
SET "simulator_interval_ms" = 40000
WHERE "id" = 'global' AND "simulator_interval_ms" = 35000;
