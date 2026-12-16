# Broekman IT Question Pack

**Task:** AT-DEV-014 (DEV-02)
**Feeds:** `DEC-17` · mobile app distribution method (not yet logged in `08-decision-register.md` at time of writing; this pack is the input that lets the founder log it)
**Status:** Pack ready. Not sent.

## This is the pack, not the send

Sending this to Broekman IT is external comms to an outside party · that requires a founder gate before it goes out. This document is the deliverable for that gate: a ready-to-send question set and the decision matrix that turns their answers into a distribution-path decision. Nothing in this document should be read as authorization to send it.

The single most calendar-sensitive item in the whole mobile build lives behind these questions · `10-mobile-build-spec.md` §8 calls the store-distribution path *"the only work in the program where lost calendar time cannot be recovered by engineering effort... Ask Broekman IT before anything else in this section."*

---

## Questions to send

1. **Field-device models and OS versions.** What make/model of phone or tablet do drivers, airport staff and delivery staff currently use (or will use) for this app? What OS versions are in the fleet today · for iOS, what's the oldest iOS version in active use; for Android, the oldest Android version?
2. **Are the field devices company-issued or BYOD (bring-your-own-device)?** *(This is `T-2503` in `10-mobile-build-spec.md` §8.1 · the critical unknown that gates everything else in this pack.)*
3. **Is an MDM (mobile device management) platform in use?** Yes/no. If yes, which one (Jamf, Microsoft Intune, SOTI, Google Workspace Endpoint Management, VMware Workspace ONE, other)?
4. **Is Apple Business Manager available and set up?** Does Broekman have an Apple Business Manager (or Apple School/Business Manager) account, and can iOS field devices be enrolled in it?
5. **Is Managed Google Play available and set up?** Is Broekman's Android fleet enrolled in Android Enterprise / Managed Google Play, or could it be?
6. **What is Broekman's policy on sideloaded or enterprise-distributed apps?** Are apps installed outside the public App Store / Play Store permitted on field devices under current IT policy, or explicitly blocked?
7. **Roughly how many field devices, split by platform?** (Approximate count of iOS vs. Android devices expected to run the driver/airport/delivery app · informs which platform's distribution path matters most first.)
8. **Who is the technical point of contact for device provisioning going forward?** (Name/role for ongoing coordination once a distribution path is chosen · not required to start the decision, useful for execution.)

---

## Decision matrix · answer combination → distribution path

Two independent decisions, one per mobile platform. A given fleet can land on different paths for iOS and Android depending on the answers.

### iOS path

| Company-issued? (Q2) | ABM available? (Q4) | MDM in use? (Q3) | → Distribution path | Why |
|---|---|---|---|---|
| Yes | Yes | Yes or No | **ABM Custom Apps for Business** (private) | No public listing, no App Store review queue. This is the path `07-mobile-and-offline-architecture.md` §13 recommends pursuing first · it removes most of `R-10`'s calendar risk entirely |
| Yes | No | Yes or No | **TestFlight** (internal testing) as an interim path, while escalating ABM enrollment as a parallel workstream · TestFlight allows up to 100 internal testers with no App Store review, but is not a permanent distribution mechanism |
| No (BYOD) | Yes or No | Yes or No | **Public App Store**, with TestFlight used for pre-release testing before each public release | BYOD devices cannot be enrolled in ABM regardless of whether Broekman has an ABM account · enrollment requires company-owned/managed devices |

### Android path

| Company-issued? (Q2) | Managed Google Play available? (Q5) | Sideload/enterprise policy? (Q6) | → Distribution path | Why |
|---|---|---|---|---|
| Yes | Yes | Permitted or Blocked (moot · Managed Play doesn't need sideload policy) | **Managed Google Play** private track (Android Enterprise) | No public listing, distributed only to enrolled managed devices |
| Yes | No | Permitted | **Enterprise/MDM-pushed APK** · app distributed as a signed APK pushed directly by the MDM platform, not through any store | Requires MDM to already be in use (Q3 = yes) and IT policy to allow non-store installs |
| Yes | No | Blocked | **Google Play internal testing track**, pending Play Console organisation verification · closest available path to private distribution without Managed Play or a permissive sideload policy; escalate to Broekman IT that a full Managed Play setup would remove this constraint | Public-review-adjacent but not a full public listing |
| No (BYOD) | Yes or No | Yes or No | **Public Google Play Store** | BYOD devices are outside Broekman's Android Enterprise management scope regardless of Managed Play availability |

### Reading the matrix

- If **Q2 = company-issued** and **Q3 = MDM in use** and **Q4/Q5 = ABM / Managed Play available**, both platforms land on private/enterprise distribution · the best-case outcome, and the one `07-mobile-and-offline-architecture.md` §13 recommends pursuing.
- If **Q2 = BYOD** on either platform, that platform is forced onto its public store path regardless of every other answer · `10-mobile-build-spec.md` §8.1 notes this specifically raises the store-review risk to critical for that platform (referenced there as `R-04`; cross-check against `09-delivery-plan.md`'s own `R-04` definition, which currently tracks a different, already-resolved risk · this naming appears to have drifted between the two documents and is worth a footnote when this pack's answers come back, not something to resolve here).
- Q6 (sideload/enterprise policy) only changes the outcome for company-issued Android devices without Managed Google Play · it's the tie-breaker between "MDM-pushed APK" and "Play internal testing track."
- Q1, Q7 and Q8 don't change which path is chosen · they inform build/QA planning (OS-version floor, device count for testing coverage, and who to loop in operationally) once the path is set.

## Boundary

This pack answers *how the app reaches the device*, not any of the open questions `Q-04`..`Q-12` about the domain model or financial semantics · those are untouched here.
