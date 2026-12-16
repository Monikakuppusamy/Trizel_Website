# T-0212 · reuse percentages re-derived from real code

**22 Aug 2026 · measured against the live 493-migration baseline and the local export**

## Module counts (from the 61-module catalog)

| Class | Modules | Share |
|---|---|---|
| REUSE | 3 | 4.9% |
| EXTEND | 20 | 32.8% |
| NEW | 37 | 60.7% |
| Other (REDESIGN) | 1 | 1.6% |

**"Not built from scratch" = 37.7% of modules.**

## Module count is the wrong unit, and here is why

A module-count percentage weights "Authentication" the same as "DSR Generator". The commercially
meaningful question is whether the *large* assets are genuinely reusable. Measured individually:

| Asset | Measured | Reusable? |
|---|---|---|
| **Rate engine** | **332 columns across 16 tables** · `rate_cards` alone 52 cols / 8 policies, `rate_card_lane_pairs` 41, `rate_card_charges` 35, `rate_card_approvals` 23, `charge_codes` 21, `weight_breaks` 6 | **Yes** · the single biggest win |
| **Tenancy + RBAC** | `accounts` 16 cols, `accounts_memberships`, `roles`, `role_permissions`, `invitations` · **48 authz helper functions** | **Yes** |
| **Auth** | 38 source files in `@kit/auth` · password, OTP, magic link, OAuth, MFA, captcha, reset | **Yes** · see `AT-PLT-001-auth-surface-audit.md` |
| **UI kit** | **107 components** in `@kit/ui` | **Yes** |
| **Domestic domain** | 14 new tables across 5 migrations, **2 now built** (`spend_authorisations`, `tenant_config`) | **No** · this is the actual work |

## Honest caveat on method

An automated cross-check of "does every REUSE/EXTEND module have a table behind it" produced
10 apparent misses out of 15. **Nearly all were naming artefacts, not real gaps**: the catalog says
`customers` where the table is `customer_relationships`, says `users` where the table is
`auth.users` in a different schema, and names `lr_charge_lines` which is correctly a *new* blueprint
table. That automated figure is discarded. The table above is hand-verified instead.

## Conclusion for the commercial re-baseline

The reuse story holds, and it is **stronger than a 37.7% module count suggests** because the reused
assets are the expensive ones. What must be built is the domestic domain itself: LR, master shipment,
MAWB, driver, vehicle, POD, GST issuance, GP and the mobile client. That is exactly the set that
`04` §3 D lists as confirmed absent.

Pairs with `T-0112` on the 414 Java hours, which must leave the estimate entirely.
