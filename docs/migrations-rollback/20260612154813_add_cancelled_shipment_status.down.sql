/*
 * ROLLBACK for 20260612154813_add_cancelled_shipment_status.sql
 *
 * PostgreSQL does NOT support removing a value from an enum type. There is no
 * `ALTER TYPE ... DROP VALUE`. Removing 'cancelled' would require recreating the
 * shipment_status type and rewriting every dependent column/default/policy —
 * unsafe to automate. Since the value is additive and unused once the downstream
 * migration is rolled back, we intentionally leave it in place.
 *
 * If a hard removal is ever required, it must be done manually:
 *   1. ensure no rows use status = 'cancelled'
 *   2. create a new enum without 'cancelled'
 *   3. alter every dependent column to the new type, drop the old type, rename.
 *
 * No-op rollback.
 */
select 1;
