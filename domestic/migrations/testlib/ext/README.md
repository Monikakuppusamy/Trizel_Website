# Clean-room server extensions

Two extensions the clean room needs from the **server**, vendored here because `CREATE EXTENSION`
reads a control file off the server's filesystem and no migration can put one there.

Install them with, from `domestic/`:

    bash scripts/provision-cleanroom-extensions.sh

## What is here, and where it came from

| File | Upstream | Notes |
|---|---|---|
| `basejump-supabase_test_helpers.control` | [usebasejump/supabase-test-helpers](https://github.com/usebasejump/supabase-test-helpers) | Values **quoted**. Upstream ships them unquoted, which PostgreSQL rejects as a syntax error at line 1; the dbdev packaging rewrites them. `default_version` pinned to the `0.0.6` the clean room asks for by name. |
| `basejump-supabase_test_helpers--0.0.6.sql` | same, `supabase_test_helpers--0.0.6.sql` | Byte-identical to upstream, renamed to the extension name. Upstream's 0.0.5 and 0.0.6 bodies are identical, which is why the control file says 0.0.5 while a 0.0.6 file exists. |
| `pgtap--1.2.0--1.3.0.sql` … `pgtap--1.3.3--1.3.4.sql` | [pgTAP 1.3.4 on PGXN](https://api.pgxn.org/dist/pgtap/1.3.4/pgtap-1.3.4.zip) | Upstream's own **generated** upgrade scripts, unmodified. |
| `pgtap--1.3.4--1.3.5.sql` | [theory/pgtap](https://github.com/theory/pgtap) `main` | Upstream's generated script **plus one local addition**, documented inline: a `plan(integer)` overload delegating to `plan(bigint)`. |

The image's own `pgtap--1.2.0.sql` is never modified. PostgreSQL walks `1.2.0 -> 1.3.5` through the
chain above, so `pgtap.control`'s `default_version` is the only thing the provisioning script edits.

## Why a pgTAP newer than the image

`migrations/shim/supabase-shim.sql` is a dump of a production database, and it `GRANT`s on **1096**
function signatures in `public`. `supabase/postgres:15.8.1.060` ships pgTAP 1.2.0, which resolves
1080 of them. The 16 it cannot resolve are one coherent set, the schema-qualified
`has_check(name,name)` / `hasnt_pk(name,name)` family, plus `_retval` and `_typename`.

Those 16 landed upstream after 1.3.4, so 1.3.5 is required. But the dump's source also still has
`plan(integer)`, which upstream's 1.3.5 drops when it widens the parameter to `plan(bigint)`. The
source therefore sits on a mid-`main` commit that no released artifact reproduces, which is why the
`plan(integer)` overload is added back rather than chased with another version bump. 1.3.5's
`plan(bigint)` is 1.3.4's `plan(integer)` body with a widened parameter, so behaviour is unchanged,
and with both present an integer literal binds to the overload and delegates.

With all of this installed the shim resolves **1096 of 1096** and applies cleanly.

## Why they are not in the image or a compose volume

They were established by hand on a container that was replaced on 17-Sep-2026 and existed in no
repository and no compose file, so the replacement silently took both with it. A compose bind mount
is not the fix either: in this image `/usr/share/postgresql/extension` is a symlink into a
hash-pinned `/nix/store` path, so a mount onto it breaks on any image change. The provisioning
script resolves the directory through `pg_config` at run time instead.
