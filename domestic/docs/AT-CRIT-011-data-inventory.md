# AT-CRIT-011 (part 1) · data inventory for the privacy policy

**22 Aug 2026 · prerequisite for store submission · the policy itself needs counsel and a public URL**

A privacy policy cannot be written before what the app collects is known. This is that inventory,
derived from the mobile build spec (`10`) and from what the spike actually stores on device.

## Personal and sensitive data the mobile app will handle

| Data | Source | Why collected | Stored where | Sensitivity |
|---|---|---|---|---|
| **POD photographs** | Device camera at delivery | Proof of delivery · contractual evidence | Device SQLite queue, then Supabase Storage | **High** · may incidentally capture faces, signatures, addresses, number plates |
| **Signature capture** | On-screen at delivery | Proof of delivery | As above | **High** · biometric-adjacent in some readings |
| Consignee name and address | Entered or synced from the LR | Delivery execution | Device + server | High · third-party personal data, not the app user's |
| **Device location** | GPS, if enabled for event stamping | Verifying pickup/delivery occurred where claimed | Event record | **High** · continuous vs event-only is a design choice, see below |
| Driver identity | Account and role | Attribution of every transition | Server | Medium |
| Device identifier | `devices` table, blueprint migration 5 | Session binding, push delivery | Device + server | Medium |
| Push token | APNs / FCM | Assignment notifications | Server | Medium |
| Auth tokens | Supabase Auth | Session | Device Keychain / Keystore | **High** |
| Timestamps and actor per transition | The LR state machine | Audit trail · corrections append | Server | Low, but non-erasable by design |
| Crash and error telemetry | Sentry, once wired | Diagnostics | Third-party processor | Medium |

## Decisions the policy cannot be written without

1. **Location: continuous or event-only?** Event-only stamping at pickup and delivery is far easier to
   justify and to disclose. Continuous tracking is a different product and a different conversation
   with drivers. **Recommend event-only.** This is a founder and Broekman decision, not a technical one.
2. **POD photo retention.** Contractual evidence argues for long retention; data minimisation argues
   against. Needs a stated period.
3. **Driver monitoring.** Broekman's drivers may be employees or contracted. Employee monitoring
   disclosure obligations differ, and this interacts with the unanswered device and MDM model
   (`DEC-14`).
4. **Data residency.** Which Supabase region holds Indian consignment data, and is that acceptable to
   Broekman and to their customers.
5. **Erasure versus the audit trail.** ADR-008 makes events append-only on purpose. An erasure request
   cannot rewrite history, so the policy must describe what is erased and what is retained and why.

## What blocks completion

The task's acceptance is "policy live at a public URL." Three things are outside this session:

- **Counsel review** · founder engagement.
- **Answers to the five decisions above** · founder plus Broekman.
- **A public URL to host it** · founder-controlled DNS.

**Status: inventory DONE, policy BLOCKED on the above.** The inventory is the part that could be
completed without those, and it is the part the drafting actually depends on.
