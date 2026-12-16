#!/bin/bash
# One clean-room at a time on this machine. Source this; do not exec it.
#
#   source domestic/scripts/cleanroom-lock.sh && cleanroom_lock_acquire
#
# Written after two leaks in one evening (23 Aug). The bare `mkdir` lock the project used has one
# failure mode that matters: a holder that dies without releasing blocks every later run forever,
# and the lock cannot say who held it. TRZ-OPS10 leaked it with a `cd … || exit 1` sitting between
# the take and the release; the merged wave-10 run then spun on it until a human looked.
#
# A trap is NOT sufficient, and this was measured rather than assumed:
#   · `trap … TERM` does not fire while a foreground child is running — bash defers it until the
#     child returns, so terminating a run mid-clean-room leaks the lock for as long as the
#     clean-room would have taken anyway.
#   · `kill -9` runs no trap at all, ever.
#   · a background job in a non-interactive shell shares its CALLER's process group, so the
#     "kill the process group" habit kills the caller too. (It killed the shell that tested it.)
# So the trap is kept as the tidy path and the lock is made self-healing for every other path.
LOCK=${CLEANROOM_LOCK:-/tmp/trizel-cleanroom.lock}

cleanroom_lock_acquire() {
  while true; do
    if mkdir "$LOCK" 2>/dev/null; then
      # Release armed in the same breath as the take, before any cd/export that can exit.
      trap 'rm -rf "$LOCK"' EXIT INT TERM
      printf '%s %s %s\n' "$$" "$(date -u +%FT%TZ)" "${PWD}" > "$LOCK/owner"
      return 0
    fi
    # Held. Break it only if the recorded holder is provably gone.
    local pid; pid=$(awk '{print $1}' "$LOCK/owner" 2>/dev/null)
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
      # The pid is dead. Guard against pid reuse having handed the number to something else:
      # a live pid would have answered kill -0, so there is nothing to confuse it with here.
      echo "cleanroom-lock: holder $pid is gone; breaking stale lock" >&2
      rm -rf "$LOCK"; continue
    fi
    if [ -z "$pid" ]; then
      # A lock with no owner file predates this helper, or was made by hand. It cannot be
      # adjudicated automatically, so say so rather than guessing — an unowned lock and a live
      # one look identical, and breaking a live one corrupts two runs instead of blocking one.
      echo "cleanroom-lock: lock has no owner file; check by hand (ps, DB connections, newest" >&2
      echo "                trizel_cleanroom_* database) before removing $LOCK" >&2
    fi
    sleep 15
  done
}
