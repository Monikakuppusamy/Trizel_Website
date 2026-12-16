# Handset proposal · low-end Android for the job-link weak-signal test

**Task:** TRZ-248 (preparation for TRZ-246) · **Purchase:** TRZ-261
**Author:** Dhinesh · **Approver:** Sai · **Decision:** approved by Sai (recorded 18 Nov 2026)
**Requirements:** 1A-MOB-025, 1A-MOB-020 · **Last reviewed:** 19 Nov 2026

## Ask

One handset to buy for TRZ-246: the **Xiaomi Redmi A7 4G (3 GB RAM / 64 GB)**. Sai approved it.

## Why this phone

The test has to find what breaks on the kind of phone a vendor driver actually carries, not on a
developer's phone. That means: little RAM, a slow chip, an aggressive battery manager, and a
camera that produces large photos. The Redmi A7 4G has all four.

- **Low RAM is the main risk.** With 3 GB, Chrome is likely to be killed in the background when the
  driver opens the camera to take a POD photo, and the job-link page reloads on return. A 6 to 8 GB
  phone would hide this.
- **Mass-market brand at the entry price.** Xiaomi is a top-four brand in India and the Redmi A-series
  is its entry line (Omdia names the A7 4G as Xiaomi's entry-level phone in Q2 2026).
- **Slow chip.** Unisoc T7250 (12 nm), the same chip as the 2025 Redmi A5, so it also stands in for
  phones that are a year or two old.
- **Aggressive background-app management** (HyperOS battery saver), which closes background tabs the
  way cheap Android phones generally do.
- **4G only, no 5G**, like most phones in this price band.

## Specification (to confirm on the box on the day of purchase)

| | |
|---|---|
| Model | Xiaomi Redmi A7 4G, 3 GB RAM + 64 GB storage |
| Chipset | Unisoc T7250, octa-core, Mali-G57 GPU |
| Android | Android 15 (HyperOS 2) out of the box |
| Chrome | **Chrome 156 (156.0.8078.73)**, the current stable release for Android (27 Oct 2026). Update Chrome from the Play Store on day 1, **record the exact version** in the test log, then turn off auto-update for Chrome during the test window so every run uses the same build |
| Display | 6.88" 720p, 120 Hz |
| Camera | 13 MP dual rear (multi-MB JPEGs, which is what the photo upload has to cope with) |
| Price | Launched April 2026 at ₹10,499 to ₹10,999 (sources differ). Last tracked street prices: Amazon ₹12,390, Flipkart ₹12,499 (July 2026), Reliance Digital ₹11,499. **Budget: ₹12,500**; check the live price on the day |
| Where to buy | Amazon India, Flipkart, Mi.com, Reliance Digital, or a Xiaomi / Mi Store retail outlet |

## Backup choice (if the A7 4G is out of stock)

**Samsung Galaxy A07 4G (4 GB / 64 GB)**: Helio G99, Android 15 / One UI, launch price ₹8,999 on
Samsung India, sold on Amazon India and Flipkart. Samsung outsells Xiaomi in India overall (Omdia,
Q2 2026), but with 4 GB and a faster chip it is a **milder** test than the A7 4G.

## What else is needed alongside the phone

- **A prepaid SIM with a 2G fallback (Airtel or Vi).** Jio is 4G/VoLTE only, so a Jio SIM cannot
  force 2G for the no-signal and weak-signal scenarios.
- **A USB-C data cable**, so a laptop can attach Chrome DevTools (`chrome://inspect`) for repeatable
  network throttling and timings.
- No screen protector or case changes needed. Keep the phone on factory settings apart from what
  the scenario script asks for.

## Decision

- [x] Sai approved the Redmi A7 4G.
- [ ] Purchase raised under TRZ-261 (Sai)
