ALTER TABLE "balls" ADD COLUMN "cycle" INTEGER;

WITH ordered_balls AS (
    SELECT
        "id",
        "match_id",
        "seq",
        "innings",
        LAG("innings") OVER (
            PARTITION BY "match_id"
            ORDER BY "seq"
        ) AS "previous_innings"
    FROM "balls"
),
cycle_assignments AS (
    SELECT
        "id",
        1 + SUM(
            CASE
                WHEN "innings" = 1 AND "previous_innings" = 2 THEN 1
                ELSE 0
            END
        ) OVER (
            PARTITION BY "match_id"
            ORDER BY "seq"
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS "cycle"
    FROM ordered_balls
)
UPDATE "balls" AS ball
SET "cycle" = assignment."cycle"
FROM cycle_assignments AS assignment
WHERE ball."id" = assignment."id";

ALTER TABLE "balls" ALTER COLUMN "cycle" SET DEFAULT 1;
ALTER TABLE "balls" ALTER COLUMN "cycle" SET NOT NULL;

ALTER TABLE "predictions" ADD COLUMN "cycle" INTEGER;
UPDATE "predictions" AS prediction
SET "cycle" = COALESCE(
    (
        SELECT ball."cycle"
        FROM "balls" AS ball
        WHERE ball."match_id" = prediction."match_id"
          AND ball."innings" = prediction."innings"
          AND ball."over_number" = prediction."over_number"
        ORDER BY ABS(EXTRACT(EPOCH FROM (ball."created_at" - prediction."created_at")))
        LIMIT 1
    ),
    (
        SELECT match."cycle"
        FROM "matches" AS match
        WHERE match."id" = prediction."match_id"
    ),
    1
);
ALTER TABLE "predictions" ALTER COLUMN "cycle" SET DEFAULT 1;
ALTER TABLE "predictions" ALTER COLUMN "cycle" SET NOT NULL;

ALTER TABLE "match_summaries" ADD COLUMN "cycle" INTEGER;
UPDATE "match_summaries" AS summary
SET "cycle" = COALESCE(
    (
        SELECT ball."cycle"
        FROM "balls" AS ball
        WHERE ball."match_id" = summary."match_id"
          AND ball."innings" = summary."innings"
        ORDER BY ball."seq" DESC
        LIMIT 1
    ),
    (
        SELECT match."cycle"
        FROM "matches" AS match
        WHERE match."id" = summary."match_id"
    ),
    1
);
ALTER TABLE "match_summaries" ALTER COLUMN "cycle" SET DEFAULT 1;
ALTER TABLE "match_summaries" ALTER COLUMN "cycle" SET NOT NULL;

DROP INDEX IF EXISTS "balls_match_id_innings_over_number_idx";
CREATE INDEX "balls_match_id_cycle_innings_over_number_idx"
    ON "balls"("match_id", "cycle", "innings", "over_number");

DROP INDEX IF EXISTS "predictions_match_id_innings_over_number_idx";
CREATE INDEX "predictions_match_id_cycle_innings_over_number_idx"
    ON "predictions"("match_id", "cycle", "innings", "over_number");

DROP INDEX IF EXISTS "predictions_match_id_user_id_innings_over_number_key";
CREATE UNIQUE INDEX "predictions_match_id_user_id_cycle_innings_over_number_key"
    ON "predictions"("match_id", "user_id", "cycle", "innings", "over_number");

DROP INDEX IF EXISTS "match_summaries_match_id_innings_key";
CREATE UNIQUE INDEX "match_summaries_match_id_cycle_innings_key"
    ON "match_summaries"("match_id", "cycle", "innings");
