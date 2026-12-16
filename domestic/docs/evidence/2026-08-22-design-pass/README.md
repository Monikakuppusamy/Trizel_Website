# Design pass 1 on the field app · 22 Aug 2026 · simulator evidence

Screens are the running app (iPhone 17 Pro simulator, dev client rebuilt with expo-font + expo-haptics, demo API on :8787 over the
real schema), not mockups. Direction: the "Trizel Calm Control" board; tokens lifted from TRIZEL BRAND BOOK v1.0; decisions DEC-19 (phone + code sign-in) and DEC-20 (monospace identifiers).

| File | What it shows | Proven on the server |
|---|---|---|
| `sign-in-phone.png` | Mobile-number sign-in, Space Grotesk display, Trizel Blue primary, the "kept on the device" promise | `OTP-REQ +919840012345 -> code issued for ravi` in the API log |
| `sign-in-code.png` | Six-box code entry, demo build states the code out loud | `OTP-OK +919840012345 -> persona=driver (server-resolved)`; suite test 14 covers unknown numbers and single use |
| `driver-list.png` | Honesty bar on ink ("Online · nothing queued · synced 20:36"), monospace LR numbers, status pills from one `statusTone` map | pull from `/changes`, three seeded LRs |
| `driver-detail-journey.png` | The LR as a journey: done/live/next nodes, live node pulsing, provenance lines ("computed by Trizel"), driver + vehicle, MAWB at master grain | all values are the pulled card; nothing computed on the phone |

Not yet in this pass: night mode, Tamil/Hindi toggle, the event-history endpoint behind the timeline (today it is derived from the card), Realtime for the web board.
