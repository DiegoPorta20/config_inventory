-- Data migration (drizzle cannot express it): companies created before the `warehouses` and
-- `audit` modules existed get both enabled, so inventory keeps showing what it always showed.
-- Idempotent: a module that is already listed is not added twice.
UPDATE `companies`
SET `config` = JSON_ARRAY_APPEND(`config`, '$.modules', 'warehouses')
WHERE JSON_TYPE(JSON_EXTRACT(`config`, '$.modules')) = 'ARRAY'
  AND NOT JSON_CONTAINS(`config`, JSON_QUOTE('warehouses'), '$.modules');--> statement-breakpoint
UPDATE `companies`
SET `config` = JSON_ARRAY_APPEND(`config`, '$.modules', 'audit')
WHERE JSON_TYPE(JSON_EXTRACT(`config`, '$.modules')) = 'ARRAY'
  AND NOT JSON_CONTAINS(`config`, JSON_QUOTE('audit'), '$.modules');
