-- ─────────────────────────────────────────────────────────────────────────────
-- Supabase compatibility shim for scripts/cleanroom-verify.sh · step 1
--
-- REBUILT 23 Aug 2026 by the TRZ-DOC lane after a machine restart cleared /tmp and took the only
-- copy of this file with it. The clean-room is the reproducibility proof for D-GIT day, and it
-- depended on a file that lived nowhere but /tmp and that no repository produced. Rebuilt by
-- dumping every non-public schema out of a surviving clean-room database: the 498 platform
-- migrations create nothing in auth/storage/realtime/extensions/graphql_public/vault (verified by
-- grep), so that dump IS what step 1 has to supply.
--
-- Correctness criterion, the same one the script uses: applied >= 493 and unexpected-fail = 0.
--
-- THIS FILE SHOULD NOT LIVE IN /tmp. Committed to the repo at migrations/shim/supabase-shim.sql in
-- the same commit; the path in cleanroom-verify.sh still points at /tmp for compatibility with the
-- other lanes' running sessions and falls back to the repo copy.
-- ─────────────────────────────────────────────────────────────────────────────

-- NOTHING IN THIS FILE MAY CREATE A POLICY ON storage.objects. Two platform migrations
-- (20251002133832_create_invoices_storage_bucket, 20260810120000_create_blog_portal) create those
-- policies themselves with a bare CREATE POLICY, which errors if the object already exists. The
-- shim supplies the SHAPE Supabase would have provided and nothing the migrations own.

-- roles the platform migrations grant to. Names, not memberships: a real Supabase project owns
-- those, and the harness only needs the grants to resolve.
do $$
begin
  if not exists (select 1 from pg_roles where rolname='anon')                then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated')       then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='service_role')        then create role service_role nologin noinherit bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname='authenticator')       then create role authenticator noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='supabase_admin')      then create role supabase_admin nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='supabase_auth_admin') then create role supabase_auth_admin nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='dashboard_user')      then create role dashboard_user nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='postgres')            then create role postgres superuser login; end if;
end $$;

-- The line above only sets SUPERUSER when CREATING postgres. Every test file in this harness
-- runs its privileged setup/teardown as `set local role postgres` (rls_helpers.test.sql,
-- doc_generated_documents.test.sql and others), on the strength of that role being able to
-- bypass RLS and every table grant -- true on a homebrew-installed Postgres, where `postgres`
-- is created superuser by initdb and the `if not exists` above never fires. FALSE on a real
-- Supabase-shaped image: Supabase provisions its own `postgres` as a scoped project-admin
-- role (CREATEROLE, CREATEDB, not SUPERUSER -- `supabase_admin` holds that there), so the
-- same `if not exists` guard sees the role already present and silently trusts it, and every
-- test that assumed postgres could see past RLS and every grant fails with a permission
-- error instead. Found running the clean-room on a second machine on 23 Aug -- the harness's
-- superuser had only ever been superuser by accident of where it ran.
--
-- This file is the test harness's stand-in and never runs against a real project (see the
-- header), so it is the right place to make postgres unconditionally the harness's break-
-- glass role, rather than editing every test file that already relies on it being one.
alter role postgres superuser;
grant anon, authenticated, service_role to authenticator;

-- schemas that host extensions dumped below but whose own contents come from the platform
-- migrations or the test harness, not from this shim.
create schema if not exists kit;

--
-- PostgreSQL database dump
--

\restrict K8buk8LKxJi4nXJD9GqydRpRy3CwY2t9Rmg3c5UaKSXR1DOxCAxQaG3KPFb0OiF

-- Dumped from database version 15.17 (Homebrew)
-- Dumped by pg_dump version 15.17 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: auth; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS auth;


--
-- Name: extensions; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS extensions;


--
-- Name: graphql_public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS graphql_public;


--
-- Name: pgsodium; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS pgsodium;


--
-- Name: realtime; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS realtime;


--
-- Name: storage; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS storage;


--
-- Name: pgtap; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA public;


--
-- Name: basejump-supabase_test_helpers; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "basejump-supabase_test_helpers" WITH SCHEMA public;


--
-- Name: vault; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS vault;


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;


--
-- Name: unaccent; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA kit;


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;


--
-- Name: aal_level; Type: TYPE; Schema: auth; Owner: -
--

CREATE TYPE auth.aal_level AS ENUM (
    'aal1',
    'aal2',
    'aal3'
);


--
-- Name: email(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.email() RETURNS text
    LANGUAGE sql STABLE
    AS $$ select nullif(current_setting('request.jwt.claim.email', true), '')::text $$;


--
-- Name: jwt(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.jwt() RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;


--
-- Name: role(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.role() RETURNS text
    LANGUAGE sql STABLE
    AS $$ select nullif(current_setting('request.jwt.claim.role', true), '')::text $$;


--
-- Name: uid(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ select coalesce(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub',
        nullif(current_setting('request.jwt.claim.sub', true), '')
      )::uuid $$;


--
-- Name: extension(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.extension(name text) RETURNS text
    LANGUAGE sql STABLE
    AS $$ select split_part(name, '.', -1) $$;


--
-- Name: filename(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.filename(name text) RETURNS text
    LANGUAGE sql STABLE
    AS $$ select (string_to_array(name, '/'))[array_length(string_to_array(name,'/'),1)] $$;


--
-- Name: foldername(text); Type: FUNCTION; Schema: storage; Owner: -
--

CREATE FUNCTION storage.foldername(name text) RETURNS text[]
    LANGUAGE sql STABLE
    AS $$ select string_to_array(name, '/') $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: identities; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.identities (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    user_id uuid,
    provider text,
    provider_id text,
    identity_data jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: mfa_factors; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.mfa_factors (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    user_id uuid,
    status text,
    factor_type text,
    created_at timestamp with time zone DEFAULT now(),
    -- friendly_name, updated_at and secret are not decoration: makerkit.set_mfa_factor(), the
    -- helper every MFA assertion in the platform's own suites goes through, INSERTs all three.
    -- Without them `super-admin.test.sql` and `super-admin-edge-cases.test.sql` die on
    -- `column "friendly_name" of relation "mfa_factors" does not exist` before their first
    -- assertion. Real Supabase has these columns; this table was a five-column guess. (GATE10)
    friendly_name text,
    updated_at timestamp with time zone DEFAULT now(),
    secret text
);


--
-- Name: sessions; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.sessions (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    user_id uuid,
    created_at timestamp with time zone DEFAULT now(),
    aal auth.aal_level,
    not_after timestamp with time zone
);


--
-- Name: users; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.users (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    email character varying(255),
    raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
    raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
    encrypted_password character varying(255),
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    phone text,
    aud character varying(255),
    role character varying(255),
    is_anonymous boolean DEFAULT false,
    instance_id uuid,
    confirmed_at timestamp with time zone,
    email_confirmed_at timestamp with time zone,
    last_sign_in_at timestamp with time zone,
    deleted_at timestamp with time zone
);


--
-- Name: buckets; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.buckets (
    id text NOT NULL,
    name text,
    public boolean DEFAULT false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: objects; Type: TABLE; Schema: storage; Owner: -
--

CREATE TABLE storage.objects (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    bucket_id text,
    name text,
    owner uuid,
    owner_id text,
    metadata jsonb,
    path_tokens text[],
    version text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: identities identities_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.identities
    ADD CONSTRAINT identities_pkey PRIMARY KEY (id);


--
-- Name: mfa_factors mfa_factors_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_factors
    ADD CONSTRAINT mfa_factors_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: buckets buckets_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.buckets
    ADD CONSTRAINT buckets_pkey PRIMARY KEY (id);


--
-- Name: objects objects_pkey; Type: CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.objects
    ADD CONSTRAINT objects_pkey PRIMARY KEY (id);


--
-- Name: users on_auth_user_created; Type: TRIGGER; Schema: auth; Owner: -
--

-- (trigger omitted: created by the platform migrations, which own kit.*) CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.use


--
-- Name: users on_auth_user_updated; Type: TRIGGER; Schema: auth; Owner: -
--

-- (trigger omitted: created by the platform migrations, which own kit.*) CREATE TRIGGER on_auth_user_updated AFTER UPDATE OF email ON


--
-- Name: identities identities_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.identities
    ADD CONSTRAINT identities_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: mfa_factors mfa_factors_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.mfa_factors
    ADD CONSTRAINT mfa_factors_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: sessions sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: objects objects_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: -
--

ALTER TABLE ONLY storage.objects
    ADD CONSTRAINT objects_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id);

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;

;


--
-- Name: supabase_realtime; Type: PUBLICATION; Schema: -; Owner: -
--

CREATE PUBLICATION supabase_realtime WITH (publish = 'insert, update, delete, truncate');


--
-- Name: SCHEMA auth; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA auth TO anon;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT USAGE ON SCHEMA auth TO service_role;


--
-- Name: SCHEMA extensions; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA extensions TO anon;
GRANT USAGE ON SCHEMA extensions TO authenticated;
GRANT USAGE ON SCHEMA extensions TO service_role;


--
-- Name: SCHEMA storage; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA storage TO authenticated;
GRANT USAGE ON SCHEMA storage TO service_role;


--
-- Name: FUNCTION _add(text, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._add(text, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._add(text, integer) TO authenticated;
GRANT ALL ON FUNCTION public._add(text, integer) TO anon;


--
-- Name: FUNCTION _add(text, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._add(text, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._add(text, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public._add(text, integer, text) TO anon;


--
-- Name: FUNCTION _alike(boolean, anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._alike(boolean, anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._alike(boolean, anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._alike(boolean, anyelement, text, text) TO anon;


--
-- Name: FUNCTION _ancestor_of(name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ancestor_of(name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ancestor_of(name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public._ancestor_of(name, name, integer) TO anon;


--
-- Name: FUNCTION _ancestor_of(name, name, name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ancestor_of(name, name, name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ancestor_of(name, name, name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public._ancestor_of(name, name, name, name, integer) TO anon;


--
-- Name: FUNCTION _are(text, name[], name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._are(text, name[], name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._are(text, name[], name[], text) TO authenticated;
GRANT ALL ON FUNCTION public._are(text, name[], name[], text) TO anon;


--
-- Name: FUNCTION _areni(text, text[], text[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._areni(text, text[], text[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._areni(text, text[], text[], text) TO authenticated;
GRANT ALL ON FUNCTION public._areni(text, text[], text[], text) TO anon;


--
-- Name: FUNCTION _array_to_sorted_string(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._array_to_sorted_string(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._array_to_sorted_string(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public._array_to_sorted_string(name[], text) TO anon;


--
-- Name: FUNCTION _assets_are(text, text[], text[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._assets_are(text, text[], text[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._assets_are(text, text[], text[], text) TO authenticated;
GRANT ALL ON FUNCTION public._assets_are(text, text[], text[], text) TO anon;


--
-- Name: FUNCTION _cast_exists(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cast_exists(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cast_exists(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._cast_exists(name, name) TO anon;


--
-- Name: FUNCTION _cast_exists(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cast_exists(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cast_exists(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._cast_exists(name, name, name) TO anon;


--
-- Name: FUNCTION _cast_exists(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cast_exists(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cast_exists(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._cast_exists(name, name, name, name) TO anon;


--
-- Name: FUNCTION _cdi(name, name, anyelement); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cdi(name, name, anyelement) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cdi(name, name, anyelement) TO authenticated;
GRANT ALL ON FUNCTION public._cdi(name, name, anyelement) TO anon;


--
-- Name: FUNCTION _cdi(name, name, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cdi(name, name, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cdi(name, name, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public._cdi(name, name, anyelement, text) TO anon;


--
-- Name: FUNCTION _cdi(name, name, name, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cdi(name, name, name, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cdi(name, name, name, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public._cdi(name, name, name, anyelement, text) TO anon;


--
-- Name: FUNCTION _cexists(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cexists(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cexists(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._cexists(name, name) TO anon;


--
-- Name: FUNCTION _cexists(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cexists(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cexists(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._cexists(name, name, name) TO anon;


--
-- Name: FUNCTION _ckeys(name, character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ckeys(name, character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ckeys(name, character) TO authenticated;
GRANT ALL ON FUNCTION public._ckeys(name, character) TO anon;


--
-- Name: FUNCTION _ckeys(name, name, character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ckeys(name, name, character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ckeys(name, name, character) TO authenticated;
GRANT ALL ON FUNCTION public._ckeys(name, name, character) TO anon;


--
-- Name: FUNCTION _cleanup(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cleanup() FROM PUBLIC;
GRANT ALL ON FUNCTION public._cleanup() TO authenticated;
GRANT ALL ON FUNCTION public._cleanup() TO anon;


--
-- Name: FUNCTION _cmp_types(oid, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._cmp_types(oid, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._cmp_types(oid, name) TO authenticated;
GRANT ALL ON FUNCTION public._cmp_types(oid, name) TO anon;


--
-- Name: FUNCTION _col_is_null(name, name, text, boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._col_is_null(name, name, text, boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public._col_is_null(name, name, text, boolean) TO authenticated;
GRANT ALL ON FUNCTION public._col_is_null(name, name, text, boolean) TO anon;


--
-- Name: FUNCTION _col_is_null(name, name, name, text, boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._col_is_null(name, name, name, text, boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public._col_is_null(name, name, name, text, boolean) TO authenticated;
GRANT ALL ON FUNCTION public._col_is_null(name, name, name, text, boolean) TO anon;


--
-- Name: FUNCTION _constraint(name, character, name[], text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._constraint(name, character, name[], text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._constraint(name, character, name[], text, text) TO authenticated;
GRANT ALL ON FUNCTION public._constraint(name, character, name[], text, text) TO anon;


--
-- Name: FUNCTION _constraint(name, name, character, name[], text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._constraint(name, name, character, name[], text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._constraint(name, name, character, name[], text, text) TO authenticated;
GRANT ALL ON FUNCTION public._constraint(name, name, character, name[], text, text) TO anon;


--
-- Name: FUNCTION _contract_on(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._contract_on(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._contract_on(text) TO authenticated;
GRANT ALL ON FUNCTION public._contract_on(text) TO anon;


--
-- Name: FUNCTION _currtest(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._currtest() FROM PUBLIC;
GRANT ALL ON FUNCTION public._currtest() TO authenticated;
GRANT ALL ON FUNCTION public._currtest() TO anon;


--
-- Name: FUNCTION _db_privs(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._db_privs() FROM PUBLIC;
GRANT ALL ON FUNCTION public._db_privs() TO authenticated;
GRANT ALL ON FUNCTION public._db_privs() TO anon;


--
-- Name: FUNCTION _def_is(text, text, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._def_is(text, text, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._def_is(text, text, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public._def_is(text, text, anyelement, text) TO anon;


--
-- Name: FUNCTION _definer(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._definer(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._definer(name) TO authenticated;
GRANT ALL ON FUNCTION public._definer(name) TO anon;


--
-- Name: FUNCTION _definer(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._definer(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._definer(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._definer(name, name[]) TO anon;


--
-- Name: FUNCTION _definer(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._definer(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._definer(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._definer(name, name) TO anon;


--
-- Name: FUNCTION _definer(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._definer(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._definer(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._definer(name, name, name[]) TO anon;


--
-- Name: FUNCTION _dexists(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._dexists(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._dexists(name) TO authenticated;
GRANT ALL ON FUNCTION public._dexists(name) TO anon;


--
-- Name: FUNCTION _dexists(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._dexists(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._dexists(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._dexists(name, name) TO anon;


--
-- Name: FUNCTION _do_ne(text, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._do_ne(text, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._do_ne(text, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._do_ne(text, text, text, text) TO anon;


--
-- Name: FUNCTION _docomp(text, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._docomp(text, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._docomp(text, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._docomp(text, text, text, text) TO anon;


--
-- Name: FUNCTION _error_diag(text, text, text, text, text, text, text, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._error_diag(text, text, text, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._error_diag(text, text, text, text, text, text, text, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._error_diag(text, text, text, text, text, text, text, text, text, text) TO anon;


--
-- Name: FUNCTION _expand_context(character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._expand_context(character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._expand_context(character) TO authenticated;
GRANT ALL ON FUNCTION public._expand_context(character) TO anon;


--
-- Name: FUNCTION _expand_on(character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._expand_on(character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._expand_on(character) TO authenticated;
GRANT ALL ON FUNCTION public._expand_on(character) TO anon;


--
-- Name: FUNCTION _expand_vol(character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._expand_vol(character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._expand_vol(character) TO authenticated;
GRANT ALL ON FUNCTION public._expand_vol(character) TO anon;


--
-- Name: FUNCTION _ext_exists(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ext_exists(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ext_exists(name) TO authenticated;
GRANT ALL ON FUNCTION public._ext_exists(name) TO anon;


--
-- Name: FUNCTION _ext_exists(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ext_exists(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ext_exists(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._ext_exists(name, name) TO anon;


--
-- Name: FUNCTION _extensions(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._extensions() FROM PUBLIC;
GRANT ALL ON FUNCTION public._extensions() TO authenticated;
GRANT ALL ON FUNCTION public._extensions() TO anon;


--
-- Name: FUNCTION _extensions(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._extensions(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._extensions(name) TO authenticated;
GRANT ALL ON FUNCTION public._extensions(name) TO anon;


--
-- Name: FUNCTION _extras(character[], name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._extras(character[], name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._extras(character[], name[]) TO authenticated;
GRANT ALL ON FUNCTION public._extras(character[], name[]) TO anon;


--
-- Name: FUNCTION _extras(character, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._extras(character, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._extras(character, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._extras(character, name[]) TO anon;


--
-- Name: FUNCTION _extras(character[], name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._extras(character[], name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._extras(character[], name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._extras(character[], name, name[]) TO anon;


--
-- Name: FUNCTION _extras(character, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._extras(character, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._extras(character, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._extras(character, name, name[]) TO anon;


--
-- Name: FUNCTION _finish(integer, integer, integer, boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._finish(integer, integer, integer, boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public._finish(integer, integer, integer, boolean) TO authenticated;
GRANT ALL ON FUNCTION public._finish(integer, integer, integer, boolean) TO anon;


--
-- Name: FUNCTION _fkexists(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._fkexists(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._fkexists(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._fkexists(name, name[]) TO anon;


--
-- Name: FUNCTION _fkexists(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._fkexists(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._fkexists(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._fkexists(name, name, name[]) TO anon;


--
-- Name: FUNCTION _fprivs_are(text, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._fprivs_are(text, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._fprivs_are(text, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public._fprivs_are(text, name, name[], text) TO anon;


--
-- Name: FUNCTION _func_compare(name, name, boolean, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._func_compare(name, name, boolean, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._func_compare(name, name, boolean, text) TO authenticated;
GRANT ALL ON FUNCTION public._func_compare(name, name, boolean, text) TO anon;


--
-- Name: FUNCTION _func_compare(name, name, name[], boolean, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._func_compare(name, name, name[], boolean, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._func_compare(name, name, name[], boolean, text) TO authenticated;
GRANT ALL ON FUNCTION public._func_compare(name, name, name[], boolean, text) TO anon;


--
-- Name: FUNCTION _func_compare(name, name, anyelement, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._func_compare(name, name, anyelement, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._func_compare(name, name, anyelement, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public._func_compare(name, name, anyelement, anyelement, text) TO anon;


--
-- Name: FUNCTION _func_compare(name, name, name[], anyelement, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._func_compare(name, name, name[], anyelement, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._func_compare(name, name, name[], anyelement, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public._func_compare(name, name, name[], anyelement, anyelement, text) TO anon;


--
-- Name: FUNCTION _funkargs(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._funkargs(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._funkargs(name[]) TO authenticated;
GRANT ALL ON FUNCTION public._funkargs(name[]) TO anon;


--
-- Name: FUNCTION _get(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get(text) TO authenticated;
GRANT ALL ON FUNCTION public._get(text) TO anon;


--
-- Name: FUNCTION _get_ac_privs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_ac_privs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_ac_privs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_ac_privs(name, text) TO anon;


--
-- Name: FUNCTION _get_col_ns_type(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_col_ns_type(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_col_ns_type(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_col_ns_type(name, name, name) TO anon;


--
-- Name: FUNCTION _get_col_privs(name, text, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_col_privs(name, text, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_col_privs(name, text, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_col_privs(name, text, name) TO anon;


--
-- Name: FUNCTION _get_col_type(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_col_type(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_col_type(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_col_type(name, name) TO anon;


--
-- Name: FUNCTION _get_col_type(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_col_type(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_col_type(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_col_type(name, name, name) TO anon;


--
-- Name: FUNCTION _get_context(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_context(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_context(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_context(name, name) TO anon;


--
-- Name: FUNCTION _get_db_owner(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_db_owner(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_db_owner(name) TO authenticated;
GRANT ALL ON FUNCTION public._get_db_owner(name) TO anon;


--
-- Name: FUNCTION _get_db_privs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_db_privs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_db_privs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_db_privs(name, text) TO anon;


--
-- Name: FUNCTION _get_dtype(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_dtype(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_dtype(name) TO authenticated;
GRANT ALL ON FUNCTION public._get_dtype(name) TO anon;


--
-- Name: FUNCTION _get_dtype(name, text, boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_dtype(name, text, boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_dtype(name, text, boolean) TO authenticated;
GRANT ALL ON FUNCTION public._get_dtype(name, text, boolean) TO anon;


--
-- Name: FUNCTION _get_fdw_privs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_fdw_privs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_fdw_privs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_fdw_privs(name, text) TO anon;


--
-- Name: FUNCTION _get_func_owner(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_func_owner(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_func_owner(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._get_func_owner(name, name[]) TO anon;


--
-- Name: FUNCTION _get_func_owner(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_func_owner(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_func_owner(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._get_func_owner(name, name, name[]) TO anon;


--
-- Name: FUNCTION _get_func_privs(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_func_privs(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_func_privs(text, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_func_privs(text, text) TO anon;


--
-- Name: FUNCTION _get_index_owner(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_index_owner(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_index_owner(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_index_owner(name, name) TO anon;


--
-- Name: FUNCTION _get_index_owner(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_index_owner(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_index_owner(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_index_owner(name, name, name) TO anon;


--
-- Name: FUNCTION _get_lang_privs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_lang_privs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_lang_privs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_lang_privs(name, text) TO anon;


--
-- Name: FUNCTION _get_language_owner(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_language_owner(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_language_owner(name) TO authenticated;
GRANT ALL ON FUNCTION public._get_language_owner(name) TO anon;


--
-- Name: FUNCTION _get_latest(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_latest(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_latest(text) TO authenticated;
GRANT ALL ON FUNCTION public._get_latest(text) TO anon;


--
-- Name: FUNCTION _get_latest(text, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_latest(text, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_latest(text, integer) TO authenticated;
GRANT ALL ON FUNCTION public._get_latest(text, integer) TO anon;


--
-- Name: FUNCTION _get_note(integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_note(integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_note(integer) TO authenticated;
GRANT ALL ON FUNCTION public._get_note(integer) TO anon;


--
-- Name: FUNCTION _get_note(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_note(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_note(text) TO authenticated;
GRANT ALL ON FUNCTION public._get_note(text) TO anon;


--
-- Name: FUNCTION _get_opclass_owner(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_opclass_owner(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_opclass_owner(name) TO authenticated;
GRANT ALL ON FUNCTION public._get_opclass_owner(name) TO anon;


--
-- Name: FUNCTION _get_opclass_owner(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_opclass_owner(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_opclass_owner(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_opclass_owner(name, name) TO anon;


--
-- Name: FUNCTION _get_rel_owner(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_rel_owner(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_rel_owner(name) TO authenticated;
GRANT ALL ON FUNCTION public._get_rel_owner(name) TO anon;


--
-- Name: FUNCTION _get_rel_owner(character[], name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_rel_owner(character[], name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_rel_owner(character[], name) TO authenticated;
GRANT ALL ON FUNCTION public._get_rel_owner(character[], name) TO anon;


--
-- Name: FUNCTION _get_rel_owner(character, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_rel_owner(character, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_rel_owner(character, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_rel_owner(character, name) TO anon;


--
-- Name: FUNCTION _get_rel_owner(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_rel_owner(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_rel_owner(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_rel_owner(name, name) TO anon;


--
-- Name: FUNCTION _get_rel_owner(character[], name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_rel_owner(character[], name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_rel_owner(character[], name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_rel_owner(character[], name, name) TO anon;


--
-- Name: FUNCTION _get_rel_owner(character, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_rel_owner(character, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_rel_owner(character, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_rel_owner(character, name, name) TO anon;


--
-- Name: FUNCTION _get_schema_owner(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_schema_owner(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_schema_owner(name) TO authenticated;
GRANT ALL ON FUNCTION public._get_schema_owner(name) TO anon;


--
-- Name: FUNCTION _get_schema_privs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_schema_privs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_schema_privs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_schema_privs(name, text) TO anon;


--
-- Name: FUNCTION _get_sequence_privs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_sequence_privs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_sequence_privs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_sequence_privs(name, text) TO anon;


--
-- Name: FUNCTION _get_server_privs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_server_privs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_server_privs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_server_privs(name, text) TO anon;


--
-- Name: FUNCTION _get_table_privs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_table_privs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_table_privs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_table_privs(name, text) TO anon;


--
-- Name: FUNCTION _get_tablespace_owner(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_tablespace_owner(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_tablespace_owner(name) TO authenticated;
GRANT ALL ON FUNCTION public._get_tablespace_owner(name) TO anon;


--
-- Name: FUNCTION _get_tablespaceprivs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_tablespaceprivs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_tablespaceprivs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public._get_tablespaceprivs(name, text) TO anon;


--
-- Name: FUNCTION _get_type_owner(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_type_owner(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_type_owner(name) TO authenticated;
GRANT ALL ON FUNCTION public._get_type_owner(name) TO anon;


--
-- Name: FUNCTION _get_type_owner(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._get_type_owner(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._get_type_owner(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._get_type_owner(name, name) TO anon;


--
-- Name: FUNCTION _got_func(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._got_func(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._got_func(name) TO authenticated;
GRANT ALL ON FUNCTION public._got_func(name) TO anon;


--
-- Name: FUNCTION _got_func(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._got_func(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._got_func(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._got_func(name, name[]) TO anon;


--
-- Name: FUNCTION _got_func(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._got_func(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._got_func(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._got_func(name, name) TO anon;


--
-- Name: FUNCTION _got_func(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._got_func(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._got_func(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._got_func(name, name, name[]) TO anon;


--
-- Name: FUNCTION _grolist(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._grolist(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._grolist(name) TO authenticated;
GRANT ALL ON FUNCTION public._grolist(name) TO anon;


--
-- Name: FUNCTION _has_def(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._has_def(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._has_def(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._has_def(name, name) TO anon;


--
-- Name: FUNCTION _has_def(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._has_def(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._has_def(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._has_def(name, name, name) TO anon;


--
-- Name: FUNCTION _has_group(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._has_group(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._has_group(name) TO authenticated;
GRANT ALL ON FUNCTION public._has_group(name) TO anon;


--
-- Name: FUNCTION _has_role(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._has_role(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._has_role(name) TO authenticated;
GRANT ALL ON FUNCTION public._has_role(name) TO anon;


--
-- Name: FUNCTION _has_type(name, character[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._has_type(name, character[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._has_type(name, character[]) TO authenticated;
GRANT ALL ON FUNCTION public._has_type(name, character[]) TO anon;


--
-- Name: FUNCTION _has_type(name, name, character[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._has_type(name, name, character[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._has_type(name, name, character[]) TO authenticated;
GRANT ALL ON FUNCTION public._has_type(name, name, character[]) TO anon;


--
-- Name: FUNCTION _has_user(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._has_user(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._has_user(name) TO authenticated;
GRANT ALL ON FUNCTION public._has_user(name) TO anon;


--
-- Name: FUNCTION _hasc(name, character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._hasc(name, character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._hasc(name, character) TO authenticated;
GRANT ALL ON FUNCTION public._hasc(name, character) TO anon;


--
-- Name: FUNCTION _hasc(name, name, character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._hasc(name, name, character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._hasc(name, name, character) TO authenticated;
GRANT ALL ON FUNCTION public._hasc(name, name, character) TO anon;


--
-- Name: FUNCTION _have_index(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._have_index(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._have_index(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._have_index(name, name) TO anon;


--
-- Name: FUNCTION _have_index(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._have_index(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._have_index(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._have_index(name, name, name) TO anon;


--
-- Name: FUNCTION _ident_array_to_sorted_string(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ident_array_to_sorted_string(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ident_array_to_sorted_string(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public._ident_array_to_sorted_string(name[], text) TO anon;


--
-- Name: FUNCTION _ident_array_to_string(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ident_array_to_string(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ident_array_to_string(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public._ident_array_to_string(name[], text) TO anon;


--
-- Name: FUNCTION _ikeys(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ikeys(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ikeys(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._ikeys(name, name) TO anon;


--
-- Name: FUNCTION _ikeys(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._ikeys(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._ikeys(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._ikeys(name, name, name) TO anon;


--
-- Name: FUNCTION _inherited(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._inherited(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._inherited(name) TO authenticated;
GRANT ALL ON FUNCTION public._inherited(name) TO anon;


--
-- Name: FUNCTION _inherited(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._inherited(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._inherited(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._inherited(name, name) TO anon;


--
-- Name: FUNCTION _is_indexed(name, name, text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_indexed(name, name, text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._is_indexed(name, name, text[]) TO authenticated;
GRANT ALL ON FUNCTION public._is_indexed(name, name, text[]) TO anon;


--
-- Name: FUNCTION _is_instead(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_instead(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._is_instead(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._is_instead(name, name) TO anon;


--
-- Name: FUNCTION _is_instead(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_instead(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._is_instead(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._is_instead(name, name, name) TO anon;


--
-- Name: FUNCTION _is_schema(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_schema(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._is_schema(name) TO authenticated;
GRANT ALL ON FUNCTION public._is_schema(name) TO anon;


--
-- Name: FUNCTION _is_super(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_super(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._is_super(name) TO authenticated;
GRANT ALL ON FUNCTION public._is_super(name) TO anon;


--
-- Name: FUNCTION _is_trusted(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_trusted(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._is_trusted(name) TO authenticated;
GRANT ALL ON FUNCTION public._is_trusted(name) TO anon;


--
-- Name: FUNCTION _is_verbose(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._is_verbose() FROM PUBLIC;
GRANT ALL ON FUNCTION public._is_verbose() TO authenticated;
GRANT ALL ON FUNCTION public._is_verbose() TO anon;


--
-- Name: FUNCTION _keys(name, character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._keys(name, character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._keys(name, character) TO authenticated;
GRANT ALL ON FUNCTION public._keys(name, character) TO anon;


--
-- Name: FUNCTION _keys(name, name, character); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._keys(name, name, character) FROM PUBLIC;
GRANT ALL ON FUNCTION public._keys(name, name, character) TO authenticated;
GRANT ALL ON FUNCTION public._keys(name, name, character) TO anon;


--
-- Name: FUNCTION _lang(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._lang(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._lang(name) TO authenticated;
GRANT ALL ON FUNCTION public._lang(name) TO anon;


--
-- Name: FUNCTION _lang(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._lang(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._lang(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._lang(name, name[]) TO anon;


--
-- Name: FUNCTION _lang(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._lang(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._lang(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._lang(name, name) TO anon;


--
-- Name: FUNCTION _lang(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._lang(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._lang(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._lang(name, name, name[]) TO anon;


--
-- Name: FUNCTION _missing(character[], name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._missing(character[], name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._missing(character[], name[]) TO authenticated;
GRANT ALL ON FUNCTION public._missing(character[], name[]) TO anon;


--
-- Name: FUNCTION _missing(character, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._missing(character, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._missing(character, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._missing(character, name[]) TO anon;


--
-- Name: FUNCTION _missing(character[], name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._missing(character[], name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._missing(character[], name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._missing(character[], name, name[]) TO anon;


--
-- Name: FUNCTION _missing(character, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._missing(character, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._missing(character, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._missing(character, name, name[]) TO anon;


--
-- Name: FUNCTION _nosuch(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._nosuch(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._nosuch(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._nosuch(name, name, name[]) TO anon;


--
-- Name: FUNCTION _op_exists(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._op_exists(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._op_exists(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._op_exists(name, name, name) TO anon;


--
-- Name: FUNCTION _op_exists(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._op_exists(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._op_exists(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._op_exists(name, name, name, name) TO anon;


--
-- Name: FUNCTION _op_exists(name, name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._op_exists(name, name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._op_exists(name, name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._op_exists(name, name, name, name, name) TO anon;


--
-- Name: FUNCTION _opc_exists(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._opc_exists(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._opc_exists(name) TO authenticated;
GRANT ALL ON FUNCTION public._opc_exists(name) TO anon;


--
-- Name: FUNCTION _opc_exists(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._opc_exists(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._opc_exists(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._opc_exists(name, name) TO anon;


--
-- Name: FUNCTION _partof(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._partof(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._partof(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._partof(name, name) TO anon;


--
-- Name: FUNCTION _partof(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._partof(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._partof(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._partof(name, name, name, name) TO anon;


--
-- Name: FUNCTION _parts(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._parts(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._parts(name) TO authenticated;
GRANT ALL ON FUNCTION public._parts(name) TO anon;


--
-- Name: FUNCTION _parts(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._parts(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._parts(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._parts(name, name) TO anon;


--
-- Name: FUNCTION _pg_sv_column_array(oid, smallint[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._pg_sv_column_array(oid, smallint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._pg_sv_column_array(oid, smallint[]) TO authenticated;
GRANT ALL ON FUNCTION public._pg_sv_column_array(oid, smallint[]) TO anon;


--
-- Name: FUNCTION _pg_sv_table_accessible(oid, oid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._pg_sv_table_accessible(oid, oid) FROM PUBLIC;
GRANT ALL ON FUNCTION public._pg_sv_table_accessible(oid, oid) TO authenticated;
GRANT ALL ON FUNCTION public._pg_sv_table_accessible(oid, oid) TO anon;


--
-- Name: FUNCTION _pg_sv_type_array(oid[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._pg_sv_type_array(oid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._pg_sv_type_array(oid[]) TO authenticated;
GRANT ALL ON FUNCTION public._pg_sv_type_array(oid[]) TO anon;


--
-- Name: FUNCTION _prokind(p_oid oid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._prokind(p_oid oid) FROM PUBLIC;
GRANT ALL ON FUNCTION public._prokind(p_oid oid) TO authenticated;
GRANT ALL ON FUNCTION public._prokind(p_oid oid) TO anon;


--
-- Name: FUNCTION _query(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._query(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._query(text) TO authenticated;
GRANT ALL ON FUNCTION public._query(text) TO anon;


--
-- Name: FUNCTION _refine_vol(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._refine_vol(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._refine_vol(text) TO authenticated;
GRANT ALL ON FUNCTION public._refine_vol(text) TO anon;


--
-- Name: FUNCTION _relcomp(text, anyarray, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._relcomp(text, anyarray, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._relcomp(text, anyarray, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._relcomp(text, anyarray, text, text) TO anon;


--
-- Name: FUNCTION _relcomp(text, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._relcomp(text, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._relcomp(text, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._relcomp(text, text, text, text) TO anon;


--
-- Name: FUNCTION _relcomp(text, text, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._relcomp(text, text, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._relcomp(text, text, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._relcomp(text, text, text, text, text) TO anon;


--
-- Name: FUNCTION _relexists(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._relexists(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._relexists(name) TO authenticated;
GRANT ALL ON FUNCTION public._relexists(name) TO anon;


--
-- Name: FUNCTION _relexists(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._relexists(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._relexists(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._relexists(name, name) TO anon;


--
-- Name: FUNCTION _relne(text, anyarray, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._relne(text, anyarray, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._relne(text, anyarray, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._relne(text, anyarray, text, text) TO anon;


--
-- Name: FUNCTION _relne(text, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._relne(text, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._relne(text, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._relne(text, text, text, text) TO anon;


--
-- Name: FUNCTION _returns(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._returns(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._returns(name) TO authenticated;
GRANT ALL ON FUNCTION public._returns(name) TO anon;


--
-- Name: FUNCTION _returns(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._returns(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._returns(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._returns(name, name[]) TO anon;


--
-- Name: FUNCTION _returns(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._returns(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._returns(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._returns(name, name) TO anon;


--
-- Name: FUNCTION _returns(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._returns(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._returns(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._returns(name, name, name[]) TO anon;


--
-- Name: FUNCTION _retval(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._retval(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._retval(text) TO authenticated;
GRANT ALL ON FUNCTION public._retval(text) TO anon;


--
-- Name: FUNCTION _rexists(character[], name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._rexists(character[], name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._rexists(character[], name) TO authenticated;
GRANT ALL ON FUNCTION public._rexists(character[], name) TO anon;


--
-- Name: FUNCTION _rexists(character, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._rexists(character, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._rexists(character, name) TO authenticated;
GRANT ALL ON FUNCTION public._rexists(character, name) TO anon;


--
-- Name: FUNCTION _rexists(character[], name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._rexists(character[], name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._rexists(character[], name, name) TO authenticated;
GRANT ALL ON FUNCTION public._rexists(character[], name, name) TO anon;


--
-- Name: FUNCTION _rexists(character, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._rexists(character, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._rexists(character, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._rexists(character, name, name) TO anon;


--
-- Name: FUNCTION _rule_on(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._rule_on(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._rule_on(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._rule_on(name, name) TO anon;


--
-- Name: FUNCTION _rule_on(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._rule_on(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._rule_on(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._rule_on(name, name, name) TO anon;


--
-- Name: FUNCTION _runem(text[], boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._runem(text[], boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public._runem(text[], boolean) TO authenticated;
GRANT ALL ON FUNCTION public._runem(text[], boolean) TO anon;


--
-- Name: FUNCTION _runner(text[], text[], text[], text[], text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._runner(text[], text[], text[], text[], text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._runner(text[], text[], text[], text[], text[]) TO authenticated;
GRANT ALL ON FUNCTION public._runner(text[], text[], text[], text[], text[]) TO anon;


--
-- Name: FUNCTION _set(integer, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._set(integer, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._set(integer, integer) TO authenticated;
GRANT ALL ON FUNCTION public._set(integer, integer) TO anon;


--
-- Name: FUNCTION _set(text, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._set(text, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._set(text, integer) TO authenticated;
GRANT ALL ON FUNCTION public._set(text, integer) TO anon;


--
-- Name: FUNCTION _set(text, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._set(text, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._set(text, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public._set(text, integer, text) TO anon;


--
-- Name: FUNCTION _strict(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._strict(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._strict(name) TO authenticated;
GRANT ALL ON FUNCTION public._strict(name) TO anon;


--
-- Name: FUNCTION _strict(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._strict(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._strict(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._strict(name, name[]) TO anon;


--
-- Name: FUNCTION _strict(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._strict(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._strict(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._strict(name, name) TO anon;


--
-- Name: FUNCTION _strict(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._strict(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._strict(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._strict(name, name, name[]) TO anon;


--
-- Name: FUNCTION _table_privs(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._table_privs() FROM PUBLIC;
GRANT ALL ON FUNCTION public._table_privs() TO authenticated;
GRANT ALL ON FUNCTION public._table_privs() TO anon;


--
-- Name: FUNCTION _temptable(anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._temptable(anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._temptable(anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public._temptable(anyarray, text) TO anon;


--
-- Name: FUNCTION _temptable(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._temptable(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._temptable(text, text) TO authenticated;
GRANT ALL ON FUNCTION public._temptable(text, text) TO anon;


--
-- Name: FUNCTION _temptypes(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._temptypes(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._temptypes(text) TO authenticated;
GRANT ALL ON FUNCTION public._temptypes(text) TO anon;


--
-- Name: FUNCTION _time_trials(text, integer, numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._time_trials(text, integer, numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public._time_trials(text, integer, numeric) TO authenticated;
GRANT ALL ON FUNCTION public._time_trials(text, integer, numeric) TO anon;


--
-- Name: FUNCTION _tlike(boolean, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._tlike(boolean, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._tlike(boolean, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._tlike(boolean, text, text, text) TO anon;


--
-- Name: FUNCTION _todo(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._todo() FROM PUBLIC;
GRANT ALL ON FUNCTION public._todo() TO authenticated;
GRANT ALL ON FUNCTION public._todo() TO anon;


--
-- Name: FUNCTION _trig(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._trig(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._trig(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._trig(name, name) TO anon;


--
-- Name: FUNCTION _trig(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._trig(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._trig(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public._trig(name, name, name) TO anon;


--
-- Name: FUNCTION _type_func("char", name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._type_func("char", name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._type_func("char", name) TO authenticated;
GRANT ALL ON FUNCTION public._type_func("char", name) TO anon;


--
-- Name: FUNCTION _type_func("char", name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._type_func("char", name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._type_func("char", name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._type_func("char", name, name[]) TO anon;


--
-- Name: FUNCTION _type_func("char", name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._type_func("char", name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._type_func("char", name, name) TO authenticated;
GRANT ALL ON FUNCTION public._type_func("char", name, name) TO anon;


--
-- Name: FUNCTION _type_func("char", name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._type_func("char", name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._type_func("char", name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._type_func("char", name, name, name[]) TO anon;


--
-- Name: FUNCTION _typename(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._typename(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._typename(name) TO authenticated;
GRANT ALL ON FUNCTION public._typename(name) TO anon;


--
-- Name: FUNCTION _types_are(name[], text, character[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._types_are(name[], text, character[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._types_are(name[], text, character[]) TO authenticated;
GRANT ALL ON FUNCTION public._types_are(name[], text, character[]) TO anon;


--
-- Name: FUNCTION _types_are(name, name[], text, character[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._types_are(name, name[], text, character[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._types_are(name, name[], text, character[]) TO authenticated;
GRANT ALL ON FUNCTION public._types_are(name, name[], text, character[]) TO anon;


--
-- Name: FUNCTION _unalike(boolean, anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._unalike(boolean, anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._unalike(boolean, anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public._unalike(boolean, anyelement, text, text) TO anon;


--
-- Name: FUNCTION _vol(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._vol(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._vol(name) TO authenticated;
GRANT ALL ON FUNCTION public._vol(name) TO anon;


--
-- Name: FUNCTION _vol(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._vol(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._vol(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._vol(name, name[]) TO anon;


--
-- Name: FUNCTION _vol(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._vol(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public._vol(name, name) TO authenticated;
GRANT ALL ON FUNCTION public._vol(name, name) TO anon;


--
-- Name: FUNCTION _vol(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public._vol(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._vol(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public._vol(name, name, name[]) TO anon;


--
-- Name: FUNCTION add_result(boolean, boolean, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.add_result(boolean, boolean, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.add_result(boolean, boolean, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.add_result(boolean, boolean, text, text, text) TO anon;


--
-- Name: FUNCTION alike(anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.alike(anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.alike(anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.alike(anyelement, text) TO anon;


--
-- Name: FUNCTION alike(anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.alike(anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.alike(anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.alike(anyelement, text, text) TO anon;


--
-- Name: FUNCTION any_column_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.any_column_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.any_column_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.any_column_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION any_column_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.any_column_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.any_column_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.any_column_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION any_column_privs_are(name, name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.any_column_privs_are(name, name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.any_column_privs_are(name, name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.any_column_privs_are(name, name, name, name[]) TO anon;


--
-- Name: FUNCTION any_column_privs_are(name, name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.any_column_privs_are(name, name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.any_column_privs_are(name, name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.any_column_privs_are(name, name, name, name[], text) TO anon;


--
-- Name: FUNCTION bag_eq(text, anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_eq(text, anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_eq(text, anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.bag_eq(text, anyarray) TO anon;


--
-- Name: FUNCTION bag_eq(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_eq(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_eq(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_eq(text, text) TO anon;


--
-- Name: FUNCTION bag_eq(text, anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_eq(text, anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_eq(text, anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_eq(text, anyarray, text) TO anon;


--
-- Name: FUNCTION bag_eq(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_eq(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_eq(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_eq(text, text, text) TO anon;


--
-- Name: FUNCTION bag_has(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_has(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_has(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_has(text, text) TO anon;


--
-- Name: FUNCTION bag_has(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_has(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_has(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_has(text, text, text) TO anon;


--
-- Name: FUNCTION bag_hasnt(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_hasnt(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_hasnt(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_hasnt(text, text) TO anon;


--
-- Name: FUNCTION bag_hasnt(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_hasnt(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_hasnt(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_hasnt(text, text, text) TO anon;


--
-- Name: FUNCTION bag_ne(text, anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_ne(text, anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_ne(text, anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.bag_ne(text, anyarray) TO anon;


--
-- Name: FUNCTION bag_ne(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_ne(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_ne(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_ne(text, text) TO anon;


--
-- Name: FUNCTION bag_ne(text, anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_ne(text, anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_ne(text, anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_ne(text, anyarray, text) TO anon;


--
-- Name: FUNCTION bag_ne(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bag_ne(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bag_ne(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.bag_ne(text, text, text) TO anon;


--
-- Name: FUNCTION can(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.can(name[]) TO anon;


--
-- Name: FUNCTION can(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.can(name[], text) TO anon;


--
-- Name: FUNCTION can(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.can(name, name[]) TO anon;


--
-- Name: FUNCTION can(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.can(name, name[], text) TO anon;


--
-- Name: FUNCTION cast_context_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cast_context_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cast_context_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.cast_context_is(name, name, text) TO anon;


--
-- Name: FUNCTION cast_context_is(name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cast_context_is(name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cast_context_is(name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.cast_context_is(name, name, text, text) TO anon;


--
-- Name: FUNCTION casts_are(text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.casts_are(text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.casts_are(text[]) TO authenticated;
GRANT ALL ON FUNCTION public.casts_are(text[]) TO anon;


--
-- Name: FUNCTION casts_are(text[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.casts_are(text[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.casts_are(text[], text) TO authenticated;
GRANT ALL ON FUNCTION public.casts_are(text[], text) TO anon;


--
-- Name: FUNCTION check_test(text, boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_test(text, boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_test(text, boolean) TO authenticated;
GRANT ALL ON FUNCTION public.check_test(text, boolean) TO anon;


--
-- Name: FUNCTION check_test(text, boolean, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_test(text, boolean, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_test(text, boolean, text) TO authenticated;
GRANT ALL ON FUNCTION public.check_test(text, boolean, text) TO anon;


--
-- Name: FUNCTION check_test(text, boolean, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_test(text, boolean, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_test(text, boolean, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.check_test(text, boolean, text, text) TO anon;


--
-- Name: FUNCTION check_test(text, boolean, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_test(text, boolean, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_test(text, boolean, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.check_test(text, boolean, text, text, text) TO anon;


--
-- Name: FUNCTION check_test(text, boolean, text, text, text, boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_test(text, boolean, text, text, text, boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_test(text, boolean, text, text, text, boolean) TO authenticated;
GRANT ALL ON FUNCTION public.check_test(text, boolean, text, text, text, boolean) TO anon;


--
-- Name: FUNCTION cmp_ok(anyelement, text, anyelement); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cmp_ok(anyelement, text, anyelement) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cmp_ok(anyelement, text, anyelement) TO authenticated;
GRANT ALL ON FUNCTION public.cmp_ok(anyelement, text, anyelement) TO anon;


--
-- Name: FUNCTION cmp_ok(anyelement, text, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cmp_ok(anyelement, text, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cmp_ok(anyelement, text, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.cmp_ok(anyelement, text, anyelement, text) TO anon;


--
-- Name: FUNCTION col_default_is(name, name, anyelement); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_default_is(name, name, anyelement) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_default_is(name, name, anyelement) TO authenticated;
GRANT ALL ON FUNCTION public.col_default_is(name, name, anyelement) TO anon;


--
-- Name: FUNCTION col_default_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_default_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_default_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_default_is(name, name, text) TO anon;


--
-- Name: FUNCTION col_default_is(name, name, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_default_is(name, name, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_default_is(name, name, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_default_is(name, name, anyelement, text) TO anon;


--
-- Name: FUNCTION col_default_is(name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_default_is(name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_default_is(name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_default_is(name, name, text, text) TO anon;


--
-- Name: FUNCTION col_default_is(name, name, name, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_default_is(name, name, name, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_default_is(name, name, name, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_default_is(name, name, name, anyelement, text) TO anon;


--
-- Name: FUNCTION col_default_is(name, name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_default_is(name, name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_default_is(name, name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_default_is(name, name, name, text, text) TO anon;


--
-- Name: FUNCTION col_has_check(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_check(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_check(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_check(name, name[]) TO anon;


--
-- Name: FUNCTION col_has_check(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_check(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_check(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_check(name, name) TO anon;


--
-- Name: FUNCTION col_has_check(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_check(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_check(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_check(name, name[], text) TO anon;


--
-- Name: FUNCTION col_has_check(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_check(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_check(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_check(name, name, text) TO anon;


--
-- Name: FUNCTION col_has_check(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_check(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_check(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_check(name, name, name[], text) TO anon;


--
-- Name: FUNCTION col_has_check(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_check(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_check(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_check(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_has_default(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_default(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_default(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_default(name, name) TO anon;


--
-- Name: FUNCTION col_has_default(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_default(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_default(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_default(name, name, text) TO anon;


--
-- Name: FUNCTION col_has_default(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_has_default(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_has_default(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_has_default(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_hasnt_default(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_hasnt_default(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_hasnt_default(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_hasnt_default(name, name) TO anon;


--
-- Name: FUNCTION col_hasnt_default(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_hasnt_default(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_hasnt_default(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_hasnt_default(name, name, text) TO anon;


--
-- Name: FUNCTION col_hasnt_default(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_hasnt_default(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_hasnt_default(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_hasnt_default(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_is_fk(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_fk(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_fk(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_fk(name, name[]) TO anon;


--
-- Name: FUNCTION col_is_fk(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_fk(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_fk(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_fk(name, name) TO anon;


--
-- Name: FUNCTION col_is_fk(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_fk(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_fk(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_fk(name, name[], text) TO anon;


--
-- Name: FUNCTION col_is_fk(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_fk(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_fk(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_fk(name, name, text) TO anon;


--
-- Name: FUNCTION col_is_fk(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_fk(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_fk(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_fk(name, name, name[], text) TO anon;


--
-- Name: FUNCTION col_is_fk(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_fk(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_fk(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_fk(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_is_null(table_name name, column_name name, description text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_null(table_name name, column_name name, description text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_null(table_name name, column_name name, description text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_null(table_name name, column_name name, description text) TO anon;


--
-- Name: FUNCTION col_is_null(schema_name name, table_name name, column_name name, description text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_null(schema_name name, table_name name, column_name name, description text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_null(schema_name name, table_name name, column_name name, description text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_null(schema_name name, table_name name, column_name name, description text) TO anon;


--
-- Name: FUNCTION col_is_pk(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_pk(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_pk(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_pk(name, name[]) TO anon;


--
-- Name: FUNCTION col_is_pk(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_pk(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_pk(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_pk(name, name) TO anon;


--
-- Name: FUNCTION col_is_pk(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_pk(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_pk(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_pk(name, name[], text) TO anon;


--
-- Name: FUNCTION col_is_pk(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_pk(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, name[]) TO anon;


--
-- Name: FUNCTION col_is_pk(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_pk(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, name) TO anon;


--
-- Name: FUNCTION col_is_pk(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_pk(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, text) TO anon;


--
-- Name: FUNCTION col_is_pk(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_pk(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, name[], text) TO anon;


--
-- Name: FUNCTION col_is_pk(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_pk(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_pk(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_is_unique(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_unique(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_unique(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_unique(name, name[]) TO anon;


--
-- Name: FUNCTION col_is_unique(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_unique(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_unique(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_unique(name, name) TO anon;


--
-- Name: FUNCTION col_is_unique(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_unique(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_unique(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_unique(name, name[], text) TO anon;


--
-- Name: FUNCTION col_is_unique(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_unique(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, name[]) TO anon;


--
-- Name: FUNCTION col_is_unique(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_unique(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, name) TO anon;


--
-- Name: FUNCTION col_is_unique(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_unique(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, text) TO anon;


--
-- Name: FUNCTION col_is_unique(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_unique(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, name[], text) TO anon;


--
-- Name: FUNCTION col_is_unique(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_is_unique(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_is_unique(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_isnt_fk(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_fk(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name[]) TO anon;


--
-- Name: FUNCTION col_isnt_fk(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_fk(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name) TO anon;


--
-- Name: FUNCTION col_isnt_fk(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_fk(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name[], text) TO anon;


--
-- Name: FUNCTION col_isnt_fk(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_fk(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name, text) TO anon;


--
-- Name: FUNCTION col_isnt_fk(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_fk(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name, name[], text) TO anon;


--
-- Name: FUNCTION col_isnt_fk(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_fk(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_fk(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_isnt_pk(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_pk(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name[]) TO anon;


--
-- Name: FUNCTION col_isnt_pk(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_pk(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name) TO anon;


--
-- Name: FUNCTION col_isnt_pk(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_pk(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name[], text) TO anon;


--
-- Name: FUNCTION col_isnt_pk(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_pk(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name, text) TO anon;


--
-- Name: FUNCTION col_isnt_pk(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_pk(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name, name[], text) TO anon;


--
-- Name: FUNCTION col_isnt_pk(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_isnt_pk(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_isnt_pk(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_not_null(table_name name, column_name name, description text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_not_null(table_name name, column_name name, description text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_not_null(table_name name, column_name name, description text) TO authenticated;
GRANT ALL ON FUNCTION public.col_not_null(table_name name, column_name name, description text) TO anon;


--
-- Name: FUNCTION col_not_null(schema_name name, table_name name, column_name name, description text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_not_null(schema_name name, table_name name, column_name name, description text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_not_null(schema_name name, table_name name, column_name name, description text) TO authenticated;
GRANT ALL ON FUNCTION public.col_not_null(schema_name name, table_name name, column_name name, description text) TO anon;


--
-- Name: FUNCTION col_type_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_type_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_type_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_type_is(name, name, text) TO anon;


--
-- Name: FUNCTION col_type_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_type_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_type_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_type_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION col_type_is(name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_type_is(name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_type_is(name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_type_is(name, name, text, text) TO anon;


--
-- Name: FUNCTION col_type_is(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_type_is(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_type_is(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_type_is(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION col_type_is(name, name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_type_is(name, name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_type_is(name, name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_type_is(name, name, name, text, text) TO anon;


--
-- Name: FUNCTION col_type_is(name, name, name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.col_type_is(name, name, name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.col_type_is(name, name, name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.col_type_is(name, name, name, name, text, text) TO anon;


--
-- Name: FUNCTION collect_tap(VARIADIC text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.collect_tap(VARIADIC text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.collect_tap(VARIADIC text[]) TO authenticated;
GRANT ALL ON FUNCTION public.collect_tap(VARIADIC text[]) TO anon;


--
-- Name: FUNCTION collect_tap(character varying[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.collect_tap(character varying[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.collect_tap(character varying[]) TO authenticated;
GRANT ALL ON FUNCTION public.collect_tap(character varying[]) TO anon;


--
-- Name: FUNCTION column_privs_are(name, name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.column_privs_are(name, name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.column_privs_are(name, name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.column_privs_are(name, name, name, name[]) TO anon;


--
-- Name: FUNCTION column_privs_are(name, name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.column_privs_are(name, name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.column_privs_are(name, name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.column_privs_are(name, name, name, name[], text) TO anon;


--
-- Name: FUNCTION column_privs_are(name, name, name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.column_privs_are(name, name, name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.column_privs_are(name, name, name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.column_privs_are(name, name, name, name, name[]) TO anon;


--
-- Name: FUNCTION column_privs_are(name, name, name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.column_privs_are(name, name, name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.column_privs_are(name, name, name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.column_privs_are(name, name, name, name, name[], text) TO anon;


--
-- Name: FUNCTION columns_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.columns_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.columns_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.columns_are(name, name[]) TO anon;


--
-- Name: FUNCTION columns_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.columns_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.columns_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.columns_are(name, name[], text) TO anon;


--
-- Name: FUNCTION columns_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.columns_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.columns_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.columns_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION columns_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.columns_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.columns_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.columns_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION composite_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.composite_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.composite_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.composite_owner_is(name, name) TO anon;


--
-- Name: FUNCTION composite_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.composite_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.composite_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.composite_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION composite_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.composite_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.composite_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.composite_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION composite_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.composite_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.composite_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.composite_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION database_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.database_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.database_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.database_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION database_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.database_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.database_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.database_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION db_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.db_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.db_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.db_owner_is(name, name) TO anon;


--
-- Name: FUNCTION db_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.db_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.db_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.db_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION diag(VARIADIC text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.diag(VARIADIC text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.diag(VARIADIC text[]) TO authenticated;
GRANT ALL ON FUNCTION public.diag(VARIADIC text[]) TO anon;


--
-- Name: FUNCTION diag(VARIADIC anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.diag(VARIADIC anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.diag(VARIADIC anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.diag(VARIADIC anyarray) TO anon;


--
-- Name: FUNCTION diag(msg anyelement); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.diag(msg anyelement) FROM PUBLIC;
GRANT ALL ON FUNCTION public.diag(msg anyelement) TO authenticated;
GRANT ALL ON FUNCTION public.diag(msg anyelement) TO anon;


--
-- Name: FUNCTION diag(msg text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.diag(msg text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.diag(msg text) TO authenticated;
GRANT ALL ON FUNCTION public.diag(msg text) TO anon;


--
-- Name: FUNCTION diag_test_name(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.diag_test_name(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.diag_test_name(text) TO authenticated;
GRANT ALL ON FUNCTION public.diag_test_name(text) TO anon;


--
-- Name: FUNCTION display_oper(name, oid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.display_oper(name, oid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.display_oper(name, oid) TO authenticated;
GRANT ALL ON FUNCTION public.display_oper(name, oid) TO anon;


--
-- Name: FUNCTION do_tap(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.do_tap() FROM PUBLIC;
GRANT ALL ON FUNCTION public.do_tap() TO authenticated;
GRANT ALL ON FUNCTION public.do_tap() TO anon;


--
-- Name: FUNCTION do_tap(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.do_tap(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.do_tap(name) TO authenticated;
GRANT ALL ON FUNCTION public.do_tap(name) TO anon;


--
-- Name: FUNCTION do_tap(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.do_tap(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.do_tap(text) TO authenticated;
GRANT ALL ON FUNCTION public.do_tap(text) TO anon;


--
-- Name: FUNCTION do_tap(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.do_tap(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.do_tap(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.do_tap(name, text) TO anon;


--
-- Name: FUNCTION doesnt_imatch(anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.doesnt_imatch(anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.doesnt_imatch(anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.doesnt_imatch(anyelement, text) TO anon;


--
-- Name: FUNCTION doesnt_imatch(anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.doesnt_imatch(anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.doesnt_imatch(anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.doesnt_imatch(anyelement, text, text) TO anon;


--
-- Name: FUNCTION doesnt_match(anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.doesnt_match(anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.doesnt_match(anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.doesnt_match(anyelement, text) TO anon;


--
-- Name: FUNCTION doesnt_match(anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.doesnt_match(anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.doesnt_match(anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.doesnt_match(anyelement, text, text) TO anon;


--
-- Name: FUNCTION domain_type_is(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_is(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_is(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_is(text, text) TO anon;


--
-- Name: FUNCTION domain_type_is(name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_is(name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_is(name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_is(name, text, text) TO anon;


--
-- Name: FUNCTION domain_type_is(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_is(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_is(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_is(text, text, text) TO anon;


--
-- Name: FUNCTION domain_type_is(name, text, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_is(name, text, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_is(name, text, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_is(name, text, name, text) TO anon;


--
-- Name: FUNCTION domain_type_is(name, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_is(name, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_is(name, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_is(name, text, text, text) TO anon;


--
-- Name: FUNCTION domain_type_is(name, text, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_is(name, text, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_is(name, text, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_is(name, text, name, text, text) TO anon;


--
-- Name: FUNCTION domain_type_isnt(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_isnt(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_isnt(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_isnt(text, text) TO anon;


--
-- Name: FUNCTION domain_type_isnt(name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_isnt(name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_isnt(name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_isnt(name, text, text) TO anon;


--
-- Name: FUNCTION domain_type_isnt(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_isnt(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_isnt(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_isnt(text, text, text) TO anon;


--
-- Name: FUNCTION domain_type_isnt(name, text, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_isnt(name, text, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_isnt(name, text, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_isnt(name, text, name, text) TO anon;


--
-- Name: FUNCTION domain_type_isnt(name, text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_isnt(name, text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_isnt(name, text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_isnt(name, text, text, text) TO anon;


--
-- Name: FUNCTION domain_type_isnt(name, text, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domain_type_isnt(name, text, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domain_type_isnt(name, text, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.domain_type_isnt(name, text, name, text, text) TO anon;


--
-- Name: FUNCTION domains_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domains_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domains_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.domains_are(name[]) TO anon;


--
-- Name: FUNCTION domains_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domains_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domains_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.domains_are(name[], text) TO anon;


--
-- Name: FUNCTION domains_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domains_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domains_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.domains_are(name, name[]) TO anon;


--
-- Name: FUNCTION domains_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.domains_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.domains_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.domains_are(name, name[], text) TO anon;


--
-- Name: FUNCTION enum_has_labels(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enum_has_labels(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enum_has_labels(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.enum_has_labels(name, name[]) TO anon;


--
-- Name: FUNCTION enum_has_labels(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enum_has_labels(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enum_has_labels(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.enum_has_labels(name, name[], text) TO anon;


--
-- Name: FUNCTION enum_has_labels(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enum_has_labels(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enum_has_labels(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.enum_has_labels(name, name, name[]) TO anon;


--
-- Name: FUNCTION enum_has_labels(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enum_has_labels(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enum_has_labels(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.enum_has_labels(name, name, name[], text) TO anon;


--
-- Name: FUNCTION enums_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enums_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enums_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.enums_are(name[]) TO anon;


--
-- Name: FUNCTION enums_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enums_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enums_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.enums_are(name[], text) TO anon;


--
-- Name: FUNCTION enums_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enums_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enums_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.enums_are(name, name[]) TO anon;


--
-- Name: FUNCTION enums_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.enums_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enums_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.enums_are(name, name[], text) TO anon;


--
-- Name: FUNCTION extensions_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.extensions_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.extensions_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.extensions_are(name[]) TO anon;


--
-- Name: FUNCTION extensions_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.extensions_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.extensions_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.extensions_are(name[], text) TO anon;


--
-- Name: FUNCTION extensions_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.extensions_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.extensions_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.extensions_are(name, name[]) TO anon;


--
-- Name: FUNCTION extensions_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.extensions_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.extensions_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.extensions_are(name, name[], text) TO anon;


--
-- Name: FUNCTION fail(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fail() FROM PUBLIC;
GRANT ALL ON FUNCTION public.fail() TO authenticated;
GRANT ALL ON FUNCTION public.fail() TO anon;


--
-- Name: FUNCTION fail(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fail(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fail(text) TO authenticated;
GRANT ALL ON FUNCTION public.fail(text) TO anon;


--
-- Name: FUNCTION fdw_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fdw_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fdw_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.fdw_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION fdw_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fdw_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fdw_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.fdw_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION findfuncs(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.findfuncs(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.findfuncs(text) TO authenticated;
GRANT ALL ON FUNCTION public.findfuncs(text) TO anon;


--
-- Name: FUNCTION findfuncs(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.findfuncs(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.findfuncs(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.findfuncs(name, text) TO anon;


--
-- Name: FUNCTION findfuncs(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.findfuncs(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.findfuncs(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.findfuncs(text, text) TO anon;


--
-- Name: FUNCTION findfuncs(name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.findfuncs(name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.findfuncs(name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.findfuncs(name, text, text) TO anon;


--
-- Name: FUNCTION finish(exception_on_failure boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.finish(exception_on_failure boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finish(exception_on_failure boolean) TO authenticated;
GRANT ALL ON FUNCTION public.finish(exception_on_failure boolean) TO anon;


--
-- Name: FUNCTION fk_ok(name, name[], name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fk_ok(name, name[], name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fk_ok(name, name[], name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.fk_ok(name, name[], name, name[]) TO anon;


--
-- Name: FUNCTION fk_ok(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fk_ok(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name, name) TO anon;


--
-- Name: FUNCTION fk_ok(name, name[], name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fk_ok(name, name[], name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fk_ok(name, name[], name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.fk_ok(name, name[], name, name[], text) TO anon;


--
-- Name: FUNCTION fk_ok(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fk_ok(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION fk_ok(name, name, name[], name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fk_ok(name, name, name[], name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name[], name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name[], name, name, name[]) TO anon;


--
-- Name: FUNCTION fk_ok(name, name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fk_ok(name, name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name, name, name, text) TO anon;


--
-- Name: FUNCTION fk_ok(name, name, name[], name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fk_ok(name, name, name[], name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name[], name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name[], name, name, name[], text) TO anon;


--
-- Name: FUNCTION fk_ok(name, name, name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fk_ok(name, name, name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.fk_ok(name, name, name, name, name, name, text) TO anon;


--
-- Name: FUNCTION foreign_table_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.foreign_table_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.foreign_table_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.foreign_table_owner_is(name, name) TO anon;


--
-- Name: FUNCTION foreign_table_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.foreign_table_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.foreign_table_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.foreign_table_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION foreign_table_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.foreign_table_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.foreign_table_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.foreign_table_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION foreign_table_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.foreign_table_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.foreign_table_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.foreign_table_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION foreign_tables_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.foreign_tables_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.foreign_tables_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.foreign_tables_are(name[]) TO anon;


--
-- Name: FUNCTION foreign_tables_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.foreign_tables_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.foreign_tables_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.foreign_tables_are(name[], text) TO anon;


--
-- Name: FUNCTION foreign_tables_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.foreign_tables_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.foreign_tables_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.foreign_tables_are(name, name[]) TO anon;


--
-- Name: FUNCTION foreign_tables_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.foreign_tables_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.foreign_tables_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.foreign_tables_are(name, name[], text) TO anon;


--
-- Name: FUNCTION format_type_string(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.format_type_string(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.format_type_string(text) TO authenticated;
GRANT ALL ON FUNCTION public.format_type_string(text) TO anon;


--
-- Name: FUNCTION function_lang_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_lang_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_lang_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.function_lang_is(name, name) TO anon;


--
-- Name: FUNCTION function_lang_is(name, name[], name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_lang_is(name, name[], name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_lang_is(name, name[], name) TO authenticated;
GRANT ALL ON FUNCTION public.function_lang_is(name, name[], name) TO anon;


--
-- Name: FUNCTION function_lang_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_lang_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, name) TO anon;


--
-- Name: FUNCTION function_lang_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_lang_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, text) TO anon;


--
-- Name: FUNCTION function_lang_is(name, name[], name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_lang_is(name, name[], name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_lang_is(name, name[], name, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_lang_is(name, name[], name, text) TO anon;


--
-- Name: FUNCTION function_lang_is(name, name, name[], name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_lang_is(name, name, name[], name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, name[], name) TO authenticated;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, name[], name) TO anon;


--
-- Name: FUNCTION function_lang_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_lang_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION function_lang_is(name, name, name[], name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_lang_is(name, name, name[], name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, name[], name, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_lang_is(name, name, name[], name, text) TO anon;


--
-- Name: FUNCTION function_owner_is(name, name[], name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_owner_is(name, name[], name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_owner_is(name, name[], name) TO authenticated;
GRANT ALL ON FUNCTION public.function_owner_is(name, name[], name) TO anon;


--
-- Name: FUNCTION function_owner_is(name, name[], name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_owner_is(name, name[], name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_owner_is(name, name[], name, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_owner_is(name, name[], name, text) TO anon;


--
-- Name: FUNCTION function_owner_is(name, name, name[], name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_owner_is(name, name, name[], name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_owner_is(name, name, name[], name) TO authenticated;
GRANT ALL ON FUNCTION public.function_owner_is(name, name, name[], name) TO anon;


--
-- Name: FUNCTION function_owner_is(name, name, name[], name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_owner_is(name, name, name[], name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_owner_is(name, name, name[], name, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_owner_is(name, name, name[], name, text) TO anon;


--
-- Name: FUNCTION function_privs_are(name, name[], name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_privs_are(name, name[], name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_privs_are(name, name[], name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.function_privs_are(name, name[], name, name[]) TO anon;


--
-- Name: FUNCTION function_privs_are(name, name[], name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_privs_are(name, name[], name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_privs_are(name, name[], name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.function_privs_are(name, name[], name, name[], text) TO anon;


--
-- Name: FUNCTION function_privs_are(name, name, name[], name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_privs_are(name, name, name[], name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_privs_are(name, name, name[], name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.function_privs_are(name, name, name[], name, name[]) TO anon;


--
-- Name: FUNCTION function_privs_are(name, name, name[], name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_privs_are(name, name, name[], name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_privs_are(name, name, name[], name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.function_privs_are(name, name, name[], name, name[], text) TO anon;


--
-- Name: FUNCTION function_returns(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_returns(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_returns(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_returns(name, text) TO anon;


--
-- Name: FUNCTION function_returns(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_returns(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_returns(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.function_returns(name, name[], text) TO anon;


--
-- Name: FUNCTION function_returns(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_returns(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_returns(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_returns(name, name, text) TO anon;


--
-- Name: FUNCTION function_returns(name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_returns(name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_returns(name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_returns(name, text, text) TO anon;


--
-- Name: FUNCTION function_returns(name, name[], text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_returns(name, name[], text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_returns(name, name[], text, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_returns(name, name[], text, text) TO anon;


--
-- Name: FUNCTION function_returns(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_returns(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_returns(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.function_returns(name, name, name[], text) TO anon;


--
-- Name: FUNCTION function_returns(name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_returns(name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_returns(name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_returns(name, name, text, text) TO anon;


--
-- Name: FUNCTION function_returns(name, name, name[], text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.function_returns(name, name, name[], text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.function_returns(name, name, name[], text, text) TO authenticated;
GRANT ALL ON FUNCTION public.function_returns(name, name, name[], text, text) TO anon;


--
-- Name: FUNCTION functions_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.functions_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.functions_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.functions_are(name[]) TO anon;


--
-- Name: FUNCTION functions_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.functions_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.functions_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.functions_are(name[], text) TO anon;


--
-- Name: FUNCTION functions_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.functions_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.functions_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.functions_are(name, name[]) TO anon;


--
-- Name: FUNCTION functions_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.functions_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.functions_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.functions_are(name, name[], text) TO anon;


--
-- Name: FUNCTION groups_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.groups_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.groups_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.groups_are(name[]) TO anon;


--
-- Name: FUNCTION groups_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.groups_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.groups_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.groups_are(name[], text) TO anon;


--
-- Name: FUNCTION has_cast(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_cast(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_cast(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_cast(name, name) TO anon;


--
-- Name: FUNCTION has_cast(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_cast(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_cast(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_cast(name, name, name) TO anon;


--
-- Name: FUNCTION has_cast(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_cast(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_cast(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_cast(name, name, text) TO anon;


--
-- Name: FUNCTION has_cast(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_cast(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_cast(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_cast(name, name, name, name) TO anon;


--
-- Name: FUNCTION has_cast(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_cast(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_cast(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_cast(name, name, name, text) TO anon;


--
-- Name: FUNCTION has_cast(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_cast(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_cast(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_cast(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION has_check(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_check(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_check(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_check(name) TO anon;


--
-- Name: FUNCTION has_check(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_check(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_check(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_check(name, name) TO anon;


--
-- Name: FUNCTION has_check(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_check(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_check(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_check(name, text) TO anon;


--
-- Name: FUNCTION has_check(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_check(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_check(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_check(name, name, text) TO anon;


--
-- Name: FUNCTION has_column(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_column(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_column(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_column(name, name) TO anon;


--
-- Name: FUNCTION has_column(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_column(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_column(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_column(name, name, text) TO anon;


--
-- Name: FUNCTION has_column(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_column(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_column(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_column(name, name, name, text) TO anon;


--
-- Name: FUNCTION has_composite(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_composite(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_composite(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_composite(name) TO anon;


--
-- Name: FUNCTION has_composite(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_composite(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_composite(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_composite(name, name) TO anon;


--
-- Name: FUNCTION has_composite(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_composite(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_composite(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_composite(name, text) TO anon;


--
-- Name: FUNCTION has_composite(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_composite(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_composite(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_composite(name, name, text) TO anon;


--
-- Name: FUNCTION has_domain(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_domain(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_domain(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_domain(name) TO anon;


--
-- Name: FUNCTION has_domain(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_domain(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_domain(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_domain(name, name) TO anon;


--
-- Name: FUNCTION has_domain(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_domain(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_domain(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_domain(name, text) TO anon;


--
-- Name: FUNCTION has_domain(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_domain(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_domain(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_domain(name, name, text) TO anon;


--
-- Name: FUNCTION has_enum(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_enum(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_enum(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_enum(name) TO anon;


--
-- Name: FUNCTION has_enum(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_enum(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_enum(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_enum(name, name) TO anon;


--
-- Name: FUNCTION has_enum(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_enum(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_enum(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_enum(name, text) TO anon;


--
-- Name: FUNCTION has_enum(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_enum(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_enum(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_enum(name, name, text) TO anon;


--
-- Name: FUNCTION has_extension(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_extension(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_extension(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_extension(name) TO anon;


--
-- Name: FUNCTION has_extension(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_extension(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_extension(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_extension(name, name) TO anon;


--
-- Name: FUNCTION has_extension(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_extension(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_extension(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_extension(name, text) TO anon;


--
-- Name: FUNCTION has_extension(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_extension(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_extension(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_extension(name, name, text) TO anon;


--
-- Name: FUNCTION has_fk(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_fk(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_fk(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_fk(name) TO anon;


--
-- Name: FUNCTION has_fk(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_fk(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_fk(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_fk(name, name) TO anon;


--
-- Name: FUNCTION has_fk(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_fk(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_fk(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_fk(name, text) TO anon;


--
-- Name: FUNCTION has_fk(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_fk(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_fk(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_fk(name, name, text) TO anon;


--
-- Name: FUNCTION has_foreign_table(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_foreign_table(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_foreign_table(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_foreign_table(name) TO anon;


--
-- Name: FUNCTION has_foreign_table(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_foreign_table(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_foreign_table(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_foreign_table(name, name) TO anon;


--
-- Name: FUNCTION has_foreign_table(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_foreign_table(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_foreign_table(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_foreign_table(name, text) TO anon;


--
-- Name: FUNCTION has_foreign_table(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_foreign_table(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_foreign_table(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_foreign_table(name, name, text) TO anon;


--
-- Name: FUNCTION has_function(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_function(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_function(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_function(name) TO anon;


--
-- Name: FUNCTION has_function(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_function(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_function(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.has_function(name, name[]) TO anon;


--
-- Name: FUNCTION has_function(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_function(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_function(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_function(name, name) TO anon;


--
-- Name: FUNCTION has_function(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_function(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_function(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_function(name, text) TO anon;


--
-- Name: FUNCTION has_function(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_function(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_function(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.has_function(name, name[], text) TO anon;


--
-- Name: FUNCTION has_function(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_function(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_function(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.has_function(name, name, name[]) TO anon;


--
-- Name: FUNCTION has_function(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_function(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_function(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_function(name, name, text) TO anon;


--
-- Name: FUNCTION has_function(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_function(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_function(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.has_function(name, name, name[], text) TO anon;


--
-- Name: FUNCTION has_group(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_group(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_group(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_group(name) TO anon;


--
-- Name: FUNCTION has_group(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_group(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_group(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_group(name, text) TO anon;


--
-- Name: FUNCTION has_index(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name) TO anon;


--
-- Name: FUNCTION has_index(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, name[]) TO anon;


--
-- Name: FUNCTION has_index(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, name) TO anon;


--
-- Name: FUNCTION has_index(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, text) TO anon;


--
-- Name: FUNCTION has_index(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, name[], text) TO anon;


--
-- Name: FUNCTION has_index(name, name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, name, name[]) TO anon;


--
-- Name: FUNCTION has_index(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, name, name) TO anon;


--
-- Name: FUNCTION has_index(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, name, text) TO anon;


--
-- Name: FUNCTION has_index(name, name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, name, name[], text) TO anon;


--
-- Name: FUNCTION has_index(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_index(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_index(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_index(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION has_inherited_tables(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_inherited_tables(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_inherited_tables(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_inherited_tables(name) TO anon;


--
-- Name: FUNCTION has_inherited_tables(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_inherited_tables(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_inherited_tables(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_inherited_tables(name, name) TO anon;


--
-- Name: FUNCTION has_inherited_tables(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_inherited_tables(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_inherited_tables(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_inherited_tables(name, text) TO anon;


--
-- Name: FUNCTION has_inherited_tables(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_inherited_tables(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_inherited_tables(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_inherited_tables(name, name, text) TO anon;


--
-- Name: FUNCTION has_language(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_language(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_language(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_language(name) TO anon;


--
-- Name: FUNCTION has_language(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_language(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_language(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_language(name, text) TO anon;


--
-- Name: FUNCTION has_leftop(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_leftop(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_leftop(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_leftop(name, name) TO anon;


--
-- Name: FUNCTION has_leftop(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_leftop(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_leftop(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_leftop(name, name, name) TO anon;


--
-- Name: FUNCTION has_leftop(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_leftop(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_leftop(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_leftop(name, name, text) TO anon;


--
-- Name: FUNCTION has_leftop(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_leftop(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_leftop(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_leftop(name, name, name, name) TO anon;


--
-- Name: FUNCTION has_leftop(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_leftop(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_leftop(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_leftop(name, name, name, text) TO anon;


--
-- Name: FUNCTION has_leftop(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_leftop(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_leftop(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_leftop(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION has_materialized_view(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_materialized_view(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_materialized_view(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_materialized_view(name) TO anon;


--
-- Name: FUNCTION has_materialized_view(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_materialized_view(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_materialized_view(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_materialized_view(name, text) TO anon;


--
-- Name: FUNCTION has_materialized_view(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_materialized_view(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_materialized_view(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_materialized_view(name, name, text) TO anon;


--
-- Name: FUNCTION has_opclass(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_opclass(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_opclass(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_opclass(name) TO anon;


--
-- Name: FUNCTION has_opclass(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_opclass(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_opclass(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_opclass(name, name) TO anon;


--
-- Name: FUNCTION has_opclass(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_opclass(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_opclass(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_opclass(name, text) TO anon;


--
-- Name: FUNCTION has_opclass(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_opclass(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_opclass(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_opclass(name, name, text) TO anon;


--
-- Name: FUNCTION has_operator(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_operator(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_operator(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_operator(name, name, name) TO anon;


--
-- Name: FUNCTION has_operator(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_operator(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, name) TO anon;


--
-- Name: FUNCTION has_operator(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_operator(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, text) TO anon;


--
-- Name: FUNCTION has_operator(name, name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_operator(name, name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, name, name) TO anon;


--
-- Name: FUNCTION has_operator(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_operator(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION has_operator(name, name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_operator(name, name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_operator(name, name, name, name, name, text) TO anon;


--
-- Name: FUNCTION has_pk(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_pk(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_pk(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_pk(name) TO anon;


--
-- Name: FUNCTION has_pk(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_pk(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_pk(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_pk(name, name) TO anon;


--
-- Name: FUNCTION has_pk(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_pk(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_pk(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_pk(name, text) TO anon;


--
-- Name: FUNCTION has_pk(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_pk(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_pk(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_pk(name, name, text) TO anon;


--
-- Name: FUNCTION has_relation(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_relation(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_relation(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_relation(name) TO anon;


--
-- Name: FUNCTION has_relation(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_relation(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_relation(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_relation(name, text) TO anon;


--
-- Name: FUNCTION has_relation(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_relation(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_relation(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_relation(name, name, text) TO anon;


--
-- Name: FUNCTION has_rightop(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rightop(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rightop(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_rightop(name, name) TO anon;


--
-- Name: FUNCTION has_rightop(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rightop(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rightop(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_rightop(name, name, name) TO anon;


--
-- Name: FUNCTION has_rightop(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rightop(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rightop(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_rightop(name, name, text) TO anon;


--
-- Name: FUNCTION has_rightop(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rightop(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rightop(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_rightop(name, name, name, name) TO anon;


--
-- Name: FUNCTION has_rightop(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rightop(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rightop(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_rightop(name, name, name, text) TO anon;


--
-- Name: FUNCTION has_rightop(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rightop(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rightop(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_rightop(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION has_role(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_role(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_role(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_role(name) TO anon;


--
-- Name: FUNCTION has_role(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_role(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_role(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_role(name, text) TO anon;


--
-- Name: FUNCTION has_rule(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rule(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rule(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_rule(name, name) TO anon;


--
-- Name: FUNCTION has_rule(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rule(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rule(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_rule(name, name, name) TO anon;


--
-- Name: FUNCTION has_rule(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rule(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rule(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_rule(name, name, text) TO anon;


--
-- Name: FUNCTION has_rule(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_rule(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_rule(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_rule(name, name, name, text) TO anon;


--
-- Name: FUNCTION has_schema(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_schema(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_schema(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_schema(name) TO anon;


--
-- Name: FUNCTION has_schema(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_schema(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_schema(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_schema(name, text) TO anon;


--
-- Name: FUNCTION has_sequence(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_sequence(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_sequence(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_sequence(name) TO anon;


--
-- Name: FUNCTION has_sequence(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_sequence(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_sequence(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_sequence(name, name) TO anon;


--
-- Name: FUNCTION has_sequence(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_sequence(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_sequence(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_sequence(name, text) TO anon;


--
-- Name: FUNCTION has_sequence(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_sequence(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_sequence(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_sequence(name, name, text) TO anon;


--
-- Name: FUNCTION has_table(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_table(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_table(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_table(name) TO anon;


--
-- Name: FUNCTION has_table(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_table(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_table(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_table(name, name) TO anon;


--
-- Name: FUNCTION has_table(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_table(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_table(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_table(name, text) TO anon;


--
-- Name: FUNCTION has_table(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_table(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_table(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_table(name, name, text) TO anon;


--
-- Name: FUNCTION has_tablespace(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_tablespace(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_tablespace(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_tablespace(name) TO anon;


--
-- Name: FUNCTION has_tablespace(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_tablespace(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_tablespace(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_tablespace(name, text) TO anon;


--
-- Name: FUNCTION has_tablespace(name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_tablespace(name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_tablespace(name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_tablespace(name, text, text) TO anon;


--
-- Name: FUNCTION has_trigger(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_trigger(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_trigger(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_trigger(name, name) TO anon;


--
-- Name: FUNCTION has_trigger(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_trigger(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_trigger(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_trigger(name, name, name) TO anon;


--
-- Name: FUNCTION has_trigger(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_trigger(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_trigger(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_trigger(name, name, text) TO anon;


--
-- Name: FUNCTION has_trigger(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_trigger(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_trigger(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_trigger(name, name, name, text) TO anon;


--
-- Name: FUNCTION has_type(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_type(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_type(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_type(name) TO anon;


--
-- Name: FUNCTION has_type(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_type(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_type(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_type(name, name) TO anon;


--
-- Name: FUNCTION has_type(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_type(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_type(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_type(name, text) TO anon;


--
-- Name: FUNCTION has_type(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_type(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_type(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_type(name, name, text) TO anon;


--
-- Name: FUNCTION has_unique(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_unique(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_unique(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_unique(name) TO anon;


--
-- Name: FUNCTION has_unique(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_unique(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_unique(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_unique(name, name) TO anon;


--
-- Name: FUNCTION has_unique(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_unique(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_unique(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_unique(name, text) TO anon;


--
-- Name: FUNCTION has_unique(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_unique(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_unique(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_unique(name, name, text) TO anon;


--
-- Name: FUNCTION has_user(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_user(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_user(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_user(name) TO anon;


--
-- Name: FUNCTION has_user(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_user(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_user(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_user(name, text) TO anon;


--
-- Name: FUNCTION has_view(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_view(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_view(name) TO authenticated;
GRANT ALL ON FUNCTION public.has_view(name) TO anon;


--
-- Name: FUNCTION has_view(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_view(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_view(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.has_view(name, name) TO anon;


--
-- Name: FUNCTION has_view(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_view(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_view(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_view(name, text) TO anon;


--
-- Name: FUNCTION has_view(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_view(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_view(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.has_view(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_cast(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_cast(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name) TO anon;


--
-- Name: FUNCTION hasnt_cast(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_cast(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_cast(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_cast(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_cast(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_cast(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_cast(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_cast(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_cast(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_cast(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_cast(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_check(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_check(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_check(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_check(name) TO anon;


--
-- Name: FUNCTION hasnt_check(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_check(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_check(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_check(name, name) TO anon;


--
-- Name: FUNCTION hasnt_check(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_check(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_check(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_check(name, text) TO anon;


--
-- Name: FUNCTION hasnt_check(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_check(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_check(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_check(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_column(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_column(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_column(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_column(name, name) TO anon;


--
-- Name: FUNCTION hasnt_column(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_column(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_column(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_column(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_column(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_column(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_column(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_column(name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_composite(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_composite(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_composite(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_composite(name) TO anon;


--
-- Name: FUNCTION hasnt_composite(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_composite(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_composite(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_composite(name, name) TO anon;


--
-- Name: FUNCTION hasnt_composite(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_composite(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_composite(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_composite(name, text) TO anon;


--
-- Name: FUNCTION hasnt_composite(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_composite(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_composite(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_composite(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_domain(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_domain(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_domain(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_domain(name) TO anon;


--
-- Name: FUNCTION hasnt_domain(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_domain(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_domain(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_domain(name, name) TO anon;


--
-- Name: FUNCTION hasnt_domain(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_domain(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_domain(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_domain(name, text) TO anon;


--
-- Name: FUNCTION hasnt_domain(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_domain(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_domain(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_domain(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_enum(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_enum(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_enum(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_enum(name) TO anon;


--
-- Name: FUNCTION hasnt_enum(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_enum(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_enum(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_enum(name, name) TO anon;


--
-- Name: FUNCTION hasnt_enum(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_enum(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_enum(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_enum(name, text) TO anon;


--
-- Name: FUNCTION hasnt_enum(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_enum(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_enum(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_enum(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_extension(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_extension(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_extension(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_extension(name) TO anon;


--
-- Name: FUNCTION hasnt_extension(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_extension(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_extension(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_extension(name, name) TO anon;


--
-- Name: FUNCTION hasnt_extension(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_extension(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_extension(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_extension(name, text) TO anon;


--
-- Name: FUNCTION hasnt_extension(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_extension(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_extension(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_extension(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_fk(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_fk(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_fk(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_fk(name) TO anon;


--
-- Name: FUNCTION hasnt_fk(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_fk(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_fk(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_fk(name, name) TO anon;


--
-- Name: FUNCTION hasnt_fk(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_fk(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_fk(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_fk(name, text) TO anon;


--
-- Name: FUNCTION hasnt_fk(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_fk(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_fk(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_fk(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_foreign_table(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_foreign_table(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_foreign_table(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_foreign_table(name) TO anon;


--
-- Name: FUNCTION hasnt_foreign_table(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_foreign_table(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_foreign_table(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_foreign_table(name, name) TO anon;


--
-- Name: FUNCTION hasnt_foreign_table(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_foreign_table(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_foreign_table(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_foreign_table(name, text) TO anon;


--
-- Name: FUNCTION hasnt_foreign_table(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_foreign_table(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_foreign_table(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_foreign_table(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_function(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_function(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_function(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_function(name) TO anon;


--
-- Name: FUNCTION hasnt_function(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_function(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_function(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_function(name, name[]) TO anon;


--
-- Name: FUNCTION hasnt_function(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_function(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_function(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_function(name, name) TO anon;


--
-- Name: FUNCTION hasnt_function(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_function(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_function(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_function(name, text) TO anon;


--
-- Name: FUNCTION hasnt_function(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_function(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_function(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_function(name, name[], text) TO anon;


--
-- Name: FUNCTION hasnt_function(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_function(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_function(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_function(name, name, name[]) TO anon;


--
-- Name: FUNCTION hasnt_function(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_function(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_function(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_function(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_function(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_function(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_function(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_function(name, name, name[], text) TO anon;


--
-- Name: FUNCTION hasnt_group(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_group(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_group(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_group(name) TO anon;


--
-- Name: FUNCTION hasnt_group(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_group(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_group(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_group(name, text) TO anon;


--
-- Name: FUNCTION hasnt_index(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_index(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_index(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_index(name, name) TO anon;


--
-- Name: FUNCTION hasnt_index(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_index(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_index(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_index(name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_index(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_index(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_index(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_index(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_index(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_index(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_index(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_index(name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_inherited_tables(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_inherited_tables(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_inherited_tables(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_inherited_tables(name) TO anon;


--
-- Name: FUNCTION hasnt_inherited_tables(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_inherited_tables(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_inherited_tables(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_inherited_tables(name, name) TO anon;


--
-- Name: FUNCTION hasnt_inherited_tables(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_inherited_tables(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_inherited_tables(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_inherited_tables(name, text) TO anon;


--
-- Name: FUNCTION hasnt_inherited_tables(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_inherited_tables(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_inherited_tables(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_inherited_tables(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_language(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_language(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_language(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_language(name) TO anon;


--
-- Name: FUNCTION hasnt_language(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_language(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_language(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_language(name, text) TO anon;


--
-- Name: FUNCTION hasnt_leftop(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_leftop(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name) TO anon;


--
-- Name: FUNCTION hasnt_leftop(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_leftop(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_leftop(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_leftop(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_leftop(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_leftop(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_leftop(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_leftop(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_leftop(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_leftop(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_leftop(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_materialized_view(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_materialized_view(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_materialized_view(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_materialized_view(name) TO anon;


--
-- Name: FUNCTION hasnt_materialized_view(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_materialized_view(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_materialized_view(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_materialized_view(name, text) TO anon;


--
-- Name: FUNCTION hasnt_materialized_view(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_materialized_view(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_materialized_view(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_materialized_view(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_opclass(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_opclass(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_opclass(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_opclass(name) TO anon;


--
-- Name: FUNCTION hasnt_opclass(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_opclass(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_opclass(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_opclass(name, name) TO anon;


--
-- Name: FUNCTION hasnt_opclass(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_opclass(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_opclass(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_opclass(name, text) TO anon;


--
-- Name: FUNCTION hasnt_opclass(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_opclass(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_opclass(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_opclass(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_operator(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_operator(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_operator(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_operator(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_operator(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_operator(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_operator(name, name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_operator(name, name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_operator(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_operator(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_operator(name, name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_operator(name, name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_operator(name, name, name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_pk(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_pk(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_pk(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_pk(name) TO anon;


--
-- Name: FUNCTION hasnt_pk(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_pk(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_pk(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_pk(name, name) TO anon;


--
-- Name: FUNCTION hasnt_pk(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_pk(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_pk(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_pk(name, text) TO anon;


--
-- Name: FUNCTION hasnt_pk(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_pk(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_pk(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_pk(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_relation(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_relation(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_relation(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_relation(name) TO anon;


--
-- Name: FUNCTION hasnt_relation(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_relation(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_relation(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_relation(name, text) TO anon;


--
-- Name: FUNCTION hasnt_relation(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_relation(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_relation(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_relation(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_rightop(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rightop(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name) TO anon;


--
-- Name: FUNCTION hasnt_rightop(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rightop(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_rightop(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rightop(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_rightop(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rightop(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_rightop(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rightop(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_rightop(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rightop(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rightop(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_role(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_role(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_role(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_role(name) TO anon;


--
-- Name: FUNCTION hasnt_role(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_role(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_role(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_role(name, text) TO anon;


--
-- Name: FUNCTION hasnt_rule(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rule(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rule(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rule(name, name) TO anon;


--
-- Name: FUNCTION hasnt_rule(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rule(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rule(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rule(name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_rule(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rule(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rule(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rule(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_rule(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_rule(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_rule(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_rule(name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_schema(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_schema(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_schema(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_schema(name) TO anon;


--
-- Name: FUNCTION hasnt_schema(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_schema(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_schema(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_schema(name, text) TO anon;


--
-- Name: FUNCTION hasnt_sequence(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_sequence(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_sequence(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_sequence(name) TO anon;


--
-- Name: FUNCTION hasnt_sequence(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_sequence(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_sequence(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_sequence(name, text) TO anon;


--
-- Name: FUNCTION hasnt_sequence(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_sequence(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_sequence(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_sequence(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_table(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_table(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_table(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_table(name) TO anon;


--
-- Name: FUNCTION hasnt_table(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_table(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_table(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_table(name, name) TO anon;


--
-- Name: FUNCTION hasnt_table(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_table(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_table(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_table(name, text) TO anon;


--
-- Name: FUNCTION hasnt_table(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_table(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_table(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_table(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_tablespace(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_tablespace(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_tablespace(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_tablespace(name) TO anon;


--
-- Name: FUNCTION hasnt_tablespace(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_tablespace(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_tablespace(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_tablespace(name, text) TO anon;


--
-- Name: FUNCTION hasnt_trigger(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_trigger(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_trigger(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_trigger(name, name) TO anon;


--
-- Name: FUNCTION hasnt_trigger(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_trigger(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_trigger(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_trigger(name, name, name) TO anon;


--
-- Name: FUNCTION hasnt_trigger(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_trigger(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_trigger(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_trigger(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_trigger(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_trigger(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_trigger(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_trigger(name, name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_type(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_type(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_type(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_type(name) TO anon;


--
-- Name: FUNCTION hasnt_type(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_type(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_type(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_type(name, name) TO anon;


--
-- Name: FUNCTION hasnt_type(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_type(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_type(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_type(name, text) TO anon;


--
-- Name: FUNCTION hasnt_type(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_type(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_type(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_type(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_unique(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_unique(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_unique(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_unique(name) TO anon;


--
-- Name: FUNCTION hasnt_unique(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_unique(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_unique(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_unique(name, name) TO anon;


--
-- Name: FUNCTION hasnt_unique(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_unique(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_unique(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_unique(name, text) TO anon;


--
-- Name: FUNCTION hasnt_unique(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_unique(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_unique(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_unique(name, name, text) TO anon;


--
-- Name: FUNCTION hasnt_user(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_user(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_user(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_user(name) TO anon;


--
-- Name: FUNCTION hasnt_user(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_user(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_user(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_user(name, text) TO anon;


--
-- Name: FUNCTION hasnt_view(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_view(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_view(name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_view(name) TO anon;


--
-- Name: FUNCTION hasnt_view(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_view(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_view(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_view(name, name) TO anon;


--
-- Name: FUNCTION hasnt_view(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_view(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_view(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_view(name, text) TO anon;


--
-- Name: FUNCTION hasnt_view(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.hasnt_view(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hasnt_view(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.hasnt_view(name, name, text) TO anon;


--
-- Name: FUNCTION ialike(anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ialike(anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ialike(anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.ialike(anyelement, text) TO anon;


--
-- Name: FUNCTION ialike(anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ialike(anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ialike(anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.ialike(anyelement, text, text) TO anon;


--
-- Name: FUNCTION imatches(anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.imatches(anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.imatches(anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.imatches(anyelement, text) TO anon;


--
-- Name: FUNCTION imatches(anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.imatches(anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.imatches(anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.imatches(anyelement, text, text) TO anon;


--
-- Name: FUNCTION in_todo(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.in_todo() FROM PUBLIC;
GRANT ALL ON FUNCTION public.in_todo() TO authenticated;
GRANT ALL ON FUNCTION public.in_todo() TO anon;


--
-- Name: FUNCTION index_is_partial(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_partial(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_partial(name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_partial(name) TO anon;


--
-- Name: FUNCTION index_is_partial(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_partial(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_partial(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_partial(name, name) TO anon;


--
-- Name: FUNCTION index_is_partial(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_partial(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_partial(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_partial(name, name, name) TO anon;


--
-- Name: FUNCTION index_is_partial(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_partial(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_partial(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_partial(name, name, name, text) TO anon;


--
-- Name: FUNCTION index_is_primary(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_primary(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_primary(name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_primary(name) TO anon;


--
-- Name: FUNCTION index_is_primary(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_primary(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_primary(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_primary(name, name) TO anon;


--
-- Name: FUNCTION index_is_primary(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_primary(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_primary(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_primary(name, name, name) TO anon;


--
-- Name: FUNCTION index_is_primary(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_primary(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_primary(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_primary(name, name, name, text) TO anon;


--
-- Name: FUNCTION index_is_type(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_type(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_type(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_type(name, name) TO anon;


--
-- Name: FUNCTION index_is_type(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_type(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_type(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_type(name, name, name) TO anon;


--
-- Name: FUNCTION index_is_type(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_type(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_type(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_type(name, name, name, name) TO anon;


--
-- Name: FUNCTION index_is_type(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_type(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_type(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_type(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION index_is_unique(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_unique(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_unique(name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_unique(name) TO anon;


--
-- Name: FUNCTION index_is_unique(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_unique(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_unique(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_unique(name, name) TO anon;


--
-- Name: FUNCTION index_is_unique(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_unique(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_unique(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_unique(name, name, name) TO anon;


--
-- Name: FUNCTION index_is_unique(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_is_unique(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_is_unique(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.index_is_unique(name, name, name, text) TO anon;


--
-- Name: FUNCTION index_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION index_owner_is(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_owner_is(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_owner_is(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.index_owner_is(name, name, name, name) TO anon;


--
-- Name: FUNCTION index_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.index_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION index_owner_is(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.index_owner_is(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.index_owner_is(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.index_owner_is(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION indexes_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.indexes_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.indexes_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.indexes_are(name, name[]) TO anon;


--
-- Name: FUNCTION indexes_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.indexes_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.indexes_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.indexes_are(name, name[], text) TO anon;


--
-- Name: FUNCTION indexes_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.indexes_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.indexes_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.indexes_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION indexes_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.indexes_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.indexes_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.indexes_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION "is"(anyelement, anyelement); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public."is"(anyelement, anyelement) FROM PUBLIC;
GRANT ALL ON FUNCTION public."is"(anyelement, anyelement) TO authenticated;
GRANT ALL ON FUNCTION public."is"(anyelement, anyelement) TO anon;


--
-- Name: FUNCTION "is"(anyelement, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public."is"(anyelement, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public."is"(anyelement, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public."is"(anyelement, anyelement, text) TO anon;


--
-- Name: FUNCTION is_aggregate(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_aggregate(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_aggregate(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_aggregate(name) TO anon;


--
-- Name: FUNCTION is_aggregate(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_aggregate(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_aggregate(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_aggregate(name, name[]) TO anon;


--
-- Name: FUNCTION is_aggregate(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_aggregate(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_aggregate(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_aggregate(name, name) TO anon;


--
-- Name: FUNCTION is_aggregate(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_aggregate(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_aggregate(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_aggregate(name, text) TO anon;


--
-- Name: FUNCTION is_aggregate(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_aggregate(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_aggregate(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_aggregate(name, name[], text) TO anon;


--
-- Name: FUNCTION is_aggregate(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_aggregate(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_aggregate(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_aggregate(name, name, name[]) TO anon;


--
-- Name: FUNCTION is_aggregate(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_aggregate(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_aggregate(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_aggregate(name, name, text) TO anon;


--
-- Name: FUNCTION is_aggregate(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_aggregate(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_aggregate(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_aggregate(name, name, name[], text) TO anon;


--
-- Name: FUNCTION is_ancestor_of(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_ancestor_of(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name) TO anon;


--
-- Name: FUNCTION is_ancestor_of(name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_ancestor_of(name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, integer) TO anon;


--
-- Name: FUNCTION is_ancestor_of(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_ancestor_of(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, text) TO anon;


--
-- Name: FUNCTION is_ancestor_of(name, name, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_ancestor_of(name, name, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, integer, text) TO anon;


--
-- Name: FUNCTION is_ancestor_of(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_ancestor_of(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, name, name) TO anon;


--
-- Name: FUNCTION is_ancestor_of(name, name, name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, integer) TO anon;


--
-- Name: FUNCTION is_ancestor_of(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION is_ancestor_of(name, name, name, name, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_ancestor_of(name, name, name, name, integer, text) TO anon;


--
-- Name: FUNCTION is_clustered(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_clustered(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_clustered(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_clustered(name) TO anon;


--
-- Name: FUNCTION is_clustered(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_clustered(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_clustered(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_clustered(name, name) TO anon;


--
-- Name: FUNCTION is_clustered(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_clustered(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_clustered(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_clustered(name, name, name) TO anon;


--
-- Name: FUNCTION is_clustered(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_clustered(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_clustered(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_clustered(name, name, name, text) TO anon;


--
-- Name: FUNCTION is_definer(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_definer(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_definer(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_definer(name) TO anon;


--
-- Name: FUNCTION is_definer(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_definer(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_definer(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_definer(name, name[]) TO anon;


--
-- Name: FUNCTION is_definer(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_definer(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_definer(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_definer(name, name) TO anon;


--
-- Name: FUNCTION is_definer(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_definer(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_definer(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_definer(name, text) TO anon;


--
-- Name: FUNCTION is_definer(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_definer(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_definer(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_definer(name, name[], text) TO anon;


--
-- Name: FUNCTION is_definer(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_definer(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_definer(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_definer(name, name, name[]) TO anon;


--
-- Name: FUNCTION is_definer(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_definer(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_definer(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_definer(name, name, text) TO anon;


--
-- Name: FUNCTION is_definer(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_definer(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_definer(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_definer(name, name, name[], text) TO anon;


--
-- Name: FUNCTION is_descendent_of(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_descendent_of(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name) TO anon;


--
-- Name: FUNCTION is_descendent_of(name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_descendent_of(name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, integer) TO anon;


--
-- Name: FUNCTION is_descendent_of(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_descendent_of(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, text) TO anon;


--
-- Name: FUNCTION is_descendent_of(name, name, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_descendent_of(name, name, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, integer, text) TO anon;


--
-- Name: FUNCTION is_descendent_of(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_descendent_of(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, name, name) TO anon;


--
-- Name: FUNCTION is_descendent_of(name, name, name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_descendent_of(name, name, name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, name, name, integer) TO anon;


--
-- Name: FUNCTION is_descendent_of(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_descendent_of(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION is_descendent_of(name, name, name, name, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_descendent_of(name, name, name, name, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, name, name, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_descendent_of(name, name, name, name, integer, text) TO anon;


--
-- Name: FUNCTION is_empty(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_empty(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_empty(text) TO authenticated;
GRANT ALL ON FUNCTION public.is_empty(text) TO anon;


--
-- Name: FUNCTION is_empty(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_empty(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_empty(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_empty(text, text) TO anon;


--
-- Name: FUNCTION is_indexed(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_indexed(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_indexed(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_indexed(name, name[]) TO anon;


--
-- Name: FUNCTION is_indexed(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_indexed(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_indexed(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_indexed(name, name) TO anon;


--
-- Name: FUNCTION is_indexed(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_indexed(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_indexed(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_indexed(name, name[], text) TO anon;


--
-- Name: FUNCTION is_indexed(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_indexed(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_indexed(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_indexed(name, name, name[]) TO anon;


--
-- Name: FUNCTION is_indexed(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_indexed(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_indexed(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_indexed(name, name, name) TO anon;


--
-- Name: FUNCTION is_indexed(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_indexed(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_indexed(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_indexed(name, name, name[], text) TO anon;


--
-- Name: FUNCTION is_indexed(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_indexed(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_indexed(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_indexed(name, name, name, text) TO anon;


--
-- Name: FUNCTION is_member_of(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_member_of(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_member_of(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_member_of(name, name[]) TO anon;


--
-- Name: FUNCTION is_member_of(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_member_of(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_member_of(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_member_of(name, name) TO anon;


--
-- Name: FUNCTION is_member_of(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_member_of(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_member_of(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_member_of(name, name[], text) TO anon;


--
-- Name: FUNCTION is_member_of(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_member_of(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_member_of(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_member_of(name, name, text) TO anon;


--
-- Name: FUNCTION is_normal_function(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_normal_function(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_normal_function(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_normal_function(name) TO anon;


--
-- Name: FUNCTION is_normal_function(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_normal_function(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_normal_function(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_normal_function(name, name[]) TO anon;


--
-- Name: FUNCTION is_normal_function(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_normal_function(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_normal_function(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_normal_function(name, name) TO anon;


--
-- Name: FUNCTION is_normal_function(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_normal_function(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_normal_function(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_normal_function(name, text) TO anon;


--
-- Name: FUNCTION is_normal_function(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_normal_function(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_normal_function(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_normal_function(name, name[], text) TO anon;


--
-- Name: FUNCTION is_normal_function(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_normal_function(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_normal_function(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_normal_function(name, name, name[]) TO anon;


--
-- Name: FUNCTION is_normal_function(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_normal_function(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_normal_function(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_normal_function(name, name, text) TO anon;


--
-- Name: FUNCTION is_normal_function(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_normal_function(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_normal_function(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_normal_function(name, name, name[], text) TO anon;


--
-- Name: FUNCTION is_partition_of(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_partition_of(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_partition_of(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_partition_of(name, name) TO anon;


--
-- Name: FUNCTION is_partition_of(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_partition_of(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_partition_of(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_partition_of(name, name, text) TO anon;


--
-- Name: FUNCTION is_partition_of(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_partition_of(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_partition_of(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_partition_of(name, name, name, name) TO anon;


--
-- Name: FUNCTION is_partition_of(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_partition_of(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_partition_of(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_partition_of(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION is_partitioned(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_partitioned(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_partitioned(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_partitioned(name) TO anon;


--
-- Name: FUNCTION is_partitioned(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_partitioned(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_partitioned(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_partitioned(name, name) TO anon;


--
-- Name: FUNCTION is_partitioned(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_partitioned(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_partitioned(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_partitioned(name, text) TO anon;


--
-- Name: FUNCTION is_partitioned(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_partitioned(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_partitioned(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_partitioned(name, name, text) TO anon;


--
-- Name: FUNCTION is_procedure(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_procedure(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_procedure(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_procedure(name) TO anon;


--
-- Name: FUNCTION is_procedure(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_procedure(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_procedure(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_procedure(name, name[]) TO anon;


--
-- Name: FUNCTION is_procedure(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_procedure(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_procedure(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_procedure(name, name) TO anon;


--
-- Name: FUNCTION is_procedure(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_procedure(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_procedure(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_procedure(name, text) TO anon;


--
-- Name: FUNCTION is_procedure(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_procedure(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_procedure(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_procedure(name, name[], text) TO anon;


--
-- Name: FUNCTION is_procedure(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_procedure(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_procedure(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_procedure(name, name, name[]) TO anon;


--
-- Name: FUNCTION is_procedure(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_procedure(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_procedure(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_procedure(name, name, text) TO anon;


--
-- Name: FUNCTION is_procedure(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_procedure(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_procedure(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_procedure(name, name, name[], text) TO anon;


--
-- Name: FUNCTION is_strict(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_strict(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_strict(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_strict(name) TO anon;


--
-- Name: FUNCTION is_strict(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_strict(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_strict(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_strict(name, name[]) TO anon;


--
-- Name: FUNCTION is_strict(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_strict(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_strict(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_strict(name, name) TO anon;


--
-- Name: FUNCTION is_strict(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_strict(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_strict(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_strict(name, text) TO anon;


--
-- Name: FUNCTION is_strict(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_strict(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_strict(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_strict(name, name[], text) TO anon;


--
-- Name: FUNCTION is_strict(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_strict(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_strict(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_strict(name, name, name[]) TO anon;


--
-- Name: FUNCTION is_strict(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_strict(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_strict(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_strict(name, name, text) TO anon;


--
-- Name: FUNCTION is_strict(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_strict(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_strict(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_strict(name, name, name[], text) TO anon;


--
-- Name: FUNCTION is_superuser(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_superuser(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_superuser(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_superuser(name) TO anon;


--
-- Name: FUNCTION is_superuser(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_superuser(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_superuser(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_superuser(name, text) TO anon;


--
-- Name: FUNCTION is_window(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_window(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_window(name) TO authenticated;
GRANT ALL ON FUNCTION public.is_window(name) TO anon;


--
-- Name: FUNCTION is_window(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_window(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_window(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_window(name, name[]) TO anon;


--
-- Name: FUNCTION is_window(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_window(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_window(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.is_window(name, name) TO anon;


--
-- Name: FUNCTION is_window(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_window(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_window(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_window(name, text) TO anon;


--
-- Name: FUNCTION is_window(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_window(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_window(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_window(name, name[], text) TO anon;


--
-- Name: FUNCTION is_window(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_window(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_window(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.is_window(name, name, name[]) TO anon;


--
-- Name: FUNCTION is_window(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_window(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_window(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.is_window(name, name, text) TO anon;


--
-- Name: FUNCTION is_window(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_window(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_window(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.is_window(name, name, name[], text) TO anon;


--
-- Name: FUNCTION isa_ok(anyelement, regtype); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isa_ok(anyelement, regtype) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isa_ok(anyelement, regtype) TO authenticated;
GRANT ALL ON FUNCTION public.isa_ok(anyelement, regtype) TO anon;


--
-- Name: FUNCTION isa_ok(anyelement, regtype, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isa_ok(anyelement, regtype, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isa_ok(anyelement, regtype, text) TO authenticated;
GRANT ALL ON FUNCTION public.isa_ok(anyelement, regtype, text) TO anon;


--
-- Name: FUNCTION isnt(anyelement, anyelement); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt(anyelement, anyelement) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt(anyelement, anyelement) TO authenticated;
GRANT ALL ON FUNCTION public.isnt(anyelement, anyelement) TO anon;


--
-- Name: FUNCTION isnt(anyelement, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt(anyelement, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt(anyelement, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt(anyelement, anyelement, text) TO anon;


--
-- Name: FUNCTION isnt_aggregate(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_aggregate(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_aggregate(name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_aggregate(name) TO anon;


--
-- Name: FUNCTION isnt_aggregate(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_aggregate(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name[]) TO anon;


--
-- Name: FUNCTION isnt_aggregate(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_aggregate(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name) TO anon;


--
-- Name: FUNCTION isnt_aggregate(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_aggregate(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, text) TO anon;


--
-- Name: FUNCTION isnt_aggregate(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_aggregate(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_aggregate(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_aggregate(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name, name[]) TO anon;


--
-- Name: FUNCTION isnt_aggregate(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_aggregate(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_aggregate(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_aggregate(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_aggregate(name, name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_ancestor_of(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_ancestor_of(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name) TO anon;


--
-- Name: FUNCTION isnt_ancestor_of(name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_ancestor_of(name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, integer) TO anon;


--
-- Name: FUNCTION isnt_ancestor_of(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_ancestor_of(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_ancestor_of(name, name, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_ancestor_of(name, name, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, integer, text) TO anon;


--
-- Name: FUNCTION isnt_ancestor_of(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name) TO anon;


--
-- Name: FUNCTION isnt_ancestor_of(name, name, name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, integer) TO anon;


--
-- Name: FUNCTION isnt_ancestor_of(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION isnt_ancestor_of(name, name, name, name, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_ancestor_of(name, name, name, name, integer, text) TO anon;


--
-- Name: FUNCTION isnt_definer(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_definer(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_definer(name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_definer(name) TO anon;


--
-- Name: FUNCTION isnt_definer(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_definer(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_definer(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_definer(name, name[]) TO anon;


--
-- Name: FUNCTION isnt_definer(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_definer(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_definer(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_definer(name, name) TO anon;


--
-- Name: FUNCTION isnt_definer(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_definer(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_definer(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_definer(name, text) TO anon;


--
-- Name: FUNCTION isnt_definer(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_definer(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_definer(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_definer(name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_definer(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_definer(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_definer(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_definer(name, name, name[]) TO anon;


--
-- Name: FUNCTION isnt_definer(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_definer(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_definer(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_definer(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_definer(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_definer(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_definer(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_definer(name, name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_descendent_of(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_descendent_of(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name) TO anon;


--
-- Name: FUNCTION isnt_descendent_of(name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_descendent_of(name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, integer) TO anon;


--
-- Name: FUNCTION isnt_descendent_of(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_descendent_of(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_descendent_of(name, name, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_descendent_of(name, name, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, integer, text) TO anon;


--
-- Name: FUNCTION isnt_descendent_of(name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name) TO anon;


--
-- Name: FUNCTION isnt_descendent_of(name, name, name, name, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, integer) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, integer) TO anon;


--
-- Name: FUNCTION isnt_descendent_of(name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, text) TO anon;


--
-- Name: FUNCTION isnt_descendent_of(name, name, name, name, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_descendent_of(name, name, name, name, integer, text) TO anon;


--
-- Name: FUNCTION isnt_empty(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_empty(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_empty(text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_empty(text) TO anon;


--
-- Name: FUNCTION isnt_empty(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_empty(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_empty(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_empty(text, text) TO anon;


--
-- Name: FUNCTION isnt_member_of(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_member_of(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_member_of(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_member_of(name, name[]) TO anon;


--
-- Name: FUNCTION isnt_member_of(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_member_of(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_member_of(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_member_of(name, name) TO anon;


--
-- Name: FUNCTION isnt_member_of(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_member_of(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_member_of(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_member_of(name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_member_of(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_member_of(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_member_of(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_member_of(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_normal_function(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_normal_function(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_normal_function(name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_normal_function(name) TO anon;


--
-- Name: FUNCTION isnt_normal_function(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_normal_function(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name[]) TO anon;


--
-- Name: FUNCTION isnt_normal_function(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_normal_function(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name) TO anon;


--
-- Name: FUNCTION isnt_normal_function(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_normal_function(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, text) TO anon;


--
-- Name: FUNCTION isnt_normal_function(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_normal_function(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_normal_function(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_normal_function(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name, name[]) TO anon;


--
-- Name: FUNCTION isnt_normal_function(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_normal_function(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_normal_function(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_normal_function(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_normal_function(name, name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_partitioned(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_partitioned(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_partitioned(name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_partitioned(name) TO anon;


--
-- Name: FUNCTION isnt_partitioned(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_partitioned(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_partitioned(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_partitioned(name, name) TO anon;


--
-- Name: FUNCTION isnt_partitioned(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_partitioned(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_partitioned(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_partitioned(name, text) TO anon;


--
-- Name: FUNCTION isnt_partitioned(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_partitioned(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_partitioned(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_partitioned(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_procedure(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_procedure(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_procedure(name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_procedure(name) TO anon;


--
-- Name: FUNCTION isnt_procedure(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_procedure(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name[]) TO anon;


--
-- Name: FUNCTION isnt_procedure(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_procedure(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name) TO anon;


--
-- Name: FUNCTION isnt_procedure(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_procedure(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_procedure(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_procedure(name, text) TO anon;


--
-- Name: FUNCTION isnt_procedure(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_procedure(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_procedure(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_procedure(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name, name[]) TO anon;


--
-- Name: FUNCTION isnt_procedure(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_procedure(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_procedure(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_procedure(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_procedure(name, name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_strict(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_strict(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_strict(name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_strict(name) TO anon;


--
-- Name: FUNCTION isnt_strict(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_strict(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_strict(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_strict(name, name[]) TO anon;


--
-- Name: FUNCTION isnt_strict(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_strict(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_strict(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_strict(name, name) TO anon;


--
-- Name: FUNCTION isnt_strict(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_strict(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_strict(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_strict(name, text) TO anon;


--
-- Name: FUNCTION isnt_strict(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_strict(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_strict(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_strict(name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_strict(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_strict(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_strict(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_strict(name, name, name[]) TO anon;


--
-- Name: FUNCTION isnt_strict(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_strict(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_strict(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_strict(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_strict(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_strict(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_strict(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_strict(name, name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_superuser(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_superuser(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_superuser(name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_superuser(name) TO anon;


--
-- Name: FUNCTION isnt_superuser(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_superuser(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_superuser(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_superuser(name, text) TO anon;


--
-- Name: FUNCTION isnt_window(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_window(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_window(name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_window(name) TO anon;


--
-- Name: FUNCTION isnt_window(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_window(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_window(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_window(name, name[]) TO anon;


--
-- Name: FUNCTION isnt_window(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_window(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_window(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_window(name, name) TO anon;


--
-- Name: FUNCTION isnt_window(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_window(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_window(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_window(name, text) TO anon;


--
-- Name: FUNCTION isnt_window(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_window(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_window(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_window(name, name[], text) TO anon;


--
-- Name: FUNCTION isnt_window(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_window(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_window(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_window(name, name, name[]) TO anon;


--
-- Name: FUNCTION isnt_window(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_window(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_window(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_window(name, name, text) TO anon;


--
-- Name: FUNCTION isnt_window(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.isnt_window(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.isnt_window(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.isnt_window(name, name, name[], text) TO anon;


--
-- Name: FUNCTION language_is_trusted(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.language_is_trusted(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.language_is_trusted(name) TO authenticated;
GRANT ALL ON FUNCTION public.language_is_trusted(name) TO anon;


--
-- Name: FUNCTION language_is_trusted(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.language_is_trusted(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.language_is_trusted(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.language_is_trusted(name, text) TO anon;


--
-- Name: FUNCTION language_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.language_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.language_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.language_owner_is(name, name) TO anon;


--
-- Name: FUNCTION language_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.language_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.language_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.language_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION language_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.language_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.language_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.language_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION language_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.language_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.language_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.language_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION languages_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.languages_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.languages_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.languages_are(name[]) TO anon;


--
-- Name: FUNCTION languages_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.languages_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.languages_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.languages_are(name[], text) TO anon;


--
-- Name: FUNCTION lives_ok(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.lives_ok(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.lives_ok(text) TO authenticated;
GRANT ALL ON FUNCTION public.lives_ok(text) TO anon;


--
-- Name: FUNCTION lives_ok(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.lives_ok(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.lives_ok(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.lives_ok(text, text) TO anon;


--
-- Name: FUNCTION matches(anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.matches(anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.matches(anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.matches(anyelement, text) TO anon;


--
-- Name: FUNCTION matches(anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.matches(anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.matches(anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.matches(anyelement, text, text) TO anon;


--
-- Name: FUNCTION materialized_view_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.materialized_view_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.materialized_view_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.materialized_view_owner_is(name, name) TO anon;


--
-- Name: FUNCTION materialized_view_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.materialized_view_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.materialized_view_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.materialized_view_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION materialized_view_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.materialized_view_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.materialized_view_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.materialized_view_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION materialized_view_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.materialized_view_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.materialized_view_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.materialized_view_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION materialized_views_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.materialized_views_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.materialized_views_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.materialized_views_are(name[]) TO anon;


--
-- Name: FUNCTION materialized_views_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.materialized_views_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.materialized_views_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.materialized_views_are(name[], text) TO anon;


--
-- Name: FUNCTION materialized_views_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.materialized_views_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.materialized_views_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.materialized_views_are(name, name[]) TO anon;


--
-- Name: FUNCTION materialized_views_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.materialized_views_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.materialized_views_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.materialized_views_are(name, name[], text) TO anon;


--
-- Name: FUNCTION no_plan(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.no_plan() FROM PUBLIC;
GRANT ALL ON FUNCTION public.no_plan() TO authenticated;
GRANT ALL ON FUNCTION public.no_plan() TO anon;


--
-- Name: FUNCTION num_failed(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.num_failed() FROM PUBLIC;
GRANT ALL ON FUNCTION public.num_failed() TO authenticated;
GRANT ALL ON FUNCTION public.num_failed() TO anon;


--
-- Name: FUNCTION ok(boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ok(boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ok(boolean) TO authenticated;
GRANT ALL ON FUNCTION public.ok(boolean) TO anon;


--
-- Name: FUNCTION ok(boolean, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ok(boolean, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ok(boolean, text) TO authenticated;
GRANT ALL ON FUNCTION public.ok(boolean, text) TO anon;


--
-- Name: FUNCTION opclass_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.opclass_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.opclass_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.opclass_owner_is(name, name) TO anon;


--
-- Name: FUNCTION opclass_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.opclass_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.opclass_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.opclass_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION opclass_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.opclass_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.opclass_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.opclass_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION opclass_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.opclass_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.opclass_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.opclass_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION opclasses_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.opclasses_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.opclasses_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.opclasses_are(name[]) TO anon;


--
-- Name: FUNCTION opclasses_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.opclasses_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.opclasses_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.opclasses_are(name[], text) TO anon;


--
-- Name: FUNCTION opclasses_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.opclasses_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.opclasses_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.opclasses_are(name, name[]) TO anon;


--
-- Name: FUNCTION opclasses_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.opclasses_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.opclasses_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.opclasses_are(name, name[], text) TO anon;


--
-- Name: FUNCTION operators_are(text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.operators_are(text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.operators_are(text[]) TO authenticated;
GRANT ALL ON FUNCTION public.operators_are(text[]) TO anon;


--
-- Name: FUNCTION operators_are(text[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.operators_are(text[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.operators_are(text[], text) TO authenticated;
GRANT ALL ON FUNCTION public.operators_are(text[], text) TO anon;


--
-- Name: FUNCTION operators_are(name, text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.operators_are(name, text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.operators_are(name, text[]) TO authenticated;
GRANT ALL ON FUNCTION public.operators_are(name, text[]) TO anon;


--
-- Name: FUNCTION operators_are(name, text[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.operators_are(name, text[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.operators_are(name, text[], text) TO authenticated;
GRANT ALL ON FUNCTION public.operators_are(name, text[], text) TO anon;


--
-- Name: FUNCTION os_name(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.os_name() FROM PUBLIC;
GRANT ALL ON FUNCTION public.os_name() TO authenticated;
GRANT ALL ON FUNCTION public.os_name() TO anon;


--
-- Name: FUNCTION partitions_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.partitions_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.partitions_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.partitions_are(name, name[]) TO anon;


--
-- Name: FUNCTION partitions_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.partitions_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.partitions_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.partitions_are(name, name[], text) TO anon;


--
-- Name: FUNCTION partitions_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.partitions_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.partitions_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.partitions_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION partitions_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.partitions_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.partitions_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.partitions_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION pass(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pass() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pass() TO authenticated;
GRANT ALL ON FUNCTION public.pass() TO anon;


--
-- Name: FUNCTION pass(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pass(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pass(text) TO authenticated;
GRANT ALL ON FUNCTION public.pass(text) TO anon;


--
-- Name: FUNCTION performs_ok(text, numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.performs_ok(text, numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.performs_ok(text, numeric) TO authenticated;
GRANT ALL ON FUNCTION public.performs_ok(text, numeric) TO anon;


--
-- Name: FUNCTION performs_ok(text, numeric, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.performs_ok(text, numeric, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.performs_ok(text, numeric, text) TO authenticated;
GRANT ALL ON FUNCTION public.performs_ok(text, numeric, text) TO anon;


--
-- Name: FUNCTION performs_within(text, numeric, numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.performs_within(text, numeric, numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.performs_within(text, numeric, numeric) TO authenticated;
GRANT ALL ON FUNCTION public.performs_within(text, numeric, numeric) TO anon;


--
-- Name: FUNCTION performs_within(text, numeric, numeric, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.performs_within(text, numeric, numeric, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.performs_within(text, numeric, numeric, integer) TO authenticated;
GRANT ALL ON FUNCTION public.performs_within(text, numeric, numeric, integer) TO anon;


--
-- Name: FUNCTION performs_within(text, numeric, numeric, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.performs_within(text, numeric, numeric, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.performs_within(text, numeric, numeric, text) TO authenticated;
GRANT ALL ON FUNCTION public.performs_within(text, numeric, numeric, text) TO anon;


--
-- Name: FUNCTION performs_within(text, numeric, numeric, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.performs_within(text, numeric, numeric, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.performs_within(text, numeric, numeric, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.performs_within(text, numeric, numeric, integer, text) TO anon;


--
-- Name: FUNCTION pg_version(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pg_version() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pg_version() TO authenticated;
GRANT ALL ON FUNCTION public.pg_version() TO anon;


--
-- Name: FUNCTION pg_version_num(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pg_version_num() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pg_version_num() TO authenticated;
GRANT ALL ON FUNCTION public.pg_version_num() TO anon;


--
-- Name: FUNCTION pgtap_version(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pgtap_version() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pgtap_version() TO authenticated;
GRANT ALL ON FUNCTION public.pgtap_version() TO anon;


--
-- Name: FUNCTION plan(integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.plan(integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.plan(integer) TO authenticated;
GRANT ALL ON FUNCTION public.plan(integer) TO anon;


--
-- Name: FUNCTION policies_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policies_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policies_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.policies_are(name, name[]) TO anon;


--
-- Name: FUNCTION policies_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policies_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policies_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.policies_are(name, name[], text) TO anon;


--
-- Name: FUNCTION policies_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policies_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policies_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.policies_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION policies_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policies_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policies_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.policies_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION policy_cmd_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policy_cmd_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policy_cmd_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.policy_cmd_is(name, name, text) TO anon;


--
-- Name: FUNCTION policy_cmd_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policy_cmd_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policy_cmd_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.policy_cmd_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION policy_cmd_is(name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policy_cmd_is(name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policy_cmd_is(name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.policy_cmd_is(name, name, text, text) TO anon;


--
-- Name: FUNCTION policy_cmd_is(name, name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policy_cmd_is(name, name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policy_cmd_is(name, name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.policy_cmd_is(name, name, name, text, text) TO anon;


--
-- Name: FUNCTION policy_roles_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policy_roles_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policy_roles_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.policy_roles_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION policy_roles_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policy_roles_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policy_roles_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.policy_roles_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION policy_roles_are(name, name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policy_roles_are(name, name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policy_roles_are(name, name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.policy_roles_are(name, name, name, name[]) TO anon;


--
-- Name: FUNCTION policy_roles_are(name, name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.policy_roles_are(name, name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.policy_roles_are(name, name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.policy_roles_are(name, name, name, name[], text) TO anon;


--
-- Name: FUNCTION relation_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.relation_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.relation_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.relation_owner_is(name, name) TO anon;


--
-- Name: FUNCTION relation_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.relation_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.relation_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.relation_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION relation_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.relation_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.relation_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.relation_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION relation_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.relation_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.relation_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.relation_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION results_eq(refcursor, anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(refcursor, anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(refcursor, anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(refcursor, anyarray) TO anon;


--
-- Name: FUNCTION results_eq(refcursor, refcursor); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(refcursor, refcursor) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(refcursor, refcursor) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(refcursor, refcursor) TO anon;


--
-- Name: FUNCTION results_eq(refcursor, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(refcursor, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(refcursor, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(refcursor, text) TO anon;


--
-- Name: FUNCTION results_eq(text, anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(text, anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(text, anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(text, anyarray) TO anon;


--
-- Name: FUNCTION results_eq(text, refcursor); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(text, refcursor) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(text, refcursor) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(text, refcursor) TO anon;


--
-- Name: FUNCTION results_eq(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(text, text) TO anon;


--
-- Name: FUNCTION results_eq(refcursor, anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(refcursor, anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(refcursor, anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(refcursor, anyarray, text) TO anon;


--
-- Name: FUNCTION results_eq(refcursor, refcursor, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(refcursor, refcursor, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(refcursor, refcursor, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(refcursor, refcursor, text) TO anon;


--
-- Name: FUNCTION results_eq(refcursor, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(refcursor, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(refcursor, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(refcursor, text, text) TO anon;


--
-- Name: FUNCTION results_eq(text, anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(text, anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(text, anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(text, anyarray, text) TO anon;


--
-- Name: FUNCTION results_eq(text, refcursor, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(text, refcursor, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(text, refcursor, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(text, refcursor, text) TO anon;


--
-- Name: FUNCTION results_eq(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_eq(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_eq(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_eq(text, text, text) TO anon;


--
-- Name: FUNCTION results_ne(refcursor, anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(refcursor, anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(refcursor, anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(refcursor, anyarray) TO anon;


--
-- Name: FUNCTION results_ne(refcursor, refcursor); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(refcursor, refcursor) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(refcursor, refcursor) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(refcursor, refcursor) TO anon;


--
-- Name: FUNCTION results_ne(refcursor, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(refcursor, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(refcursor, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(refcursor, text) TO anon;


--
-- Name: FUNCTION results_ne(text, anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(text, anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(text, anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(text, anyarray) TO anon;


--
-- Name: FUNCTION results_ne(text, refcursor); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(text, refcursor) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(text, refcursor) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(text, refcursor) TO anon;


--
-- Name: FUNCTION results_ne(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(text, text) TO anon;


--
-- Name: FUNCTION results_ne(refcursor, anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(refcursor, anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(refcursor, anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(refcursor, anyarray, text) TO anon;


--
-- Name: FUNCTION results_ne(refcursor, refcursor, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(refcursor, refcursor, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(refcursor, refcursor, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(refcursor, refcursor, text) TO anon;


--
-- Name: FUNCTION results_ne(refcursor, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(refcursor, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(refcursor, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(refcursor, text, text) TO anon;


--
-- Name: FUNCTION results_ne(text, anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(text, anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(text, anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(text, anyarray, text) TO anon;


--
-- Name: FUNCTION results_ne(text, refcursor, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(text, refcursor, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(text, refcursor, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(text, refcursor, text) TO anon;


--
-- Name: FUNCTION results_ne(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.results_ne(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.results_ne(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.results_ne(text, text, text) TO anon;


--
-- Name: FUNCTION roles_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.roles_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.roles_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.roles_are(name[]) TO anon;


--
-- Name: FUNCTION roles_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.roles_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.roles_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.roles_are(name[], text) TO anon;


--
-- Name: FUNCTION row_eq(text, anyelement); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.row_eq(text, anyelement) FROM PUBLIC;
GRANT ALL ON FUNCTION public.row_eq(text, anyelement) TO authenticated;
GRANT ALL ON FUNCTION public.row_eq(text, anyelement) TO anon;


--
-- Name: FUNCTION row_eq(text, anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.row_eq(text, anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.row_eq(text, anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.row_eq(text, anyelement, text) TO anon;


--
-- Name: FUNCTION rule_is_instead(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rule_is_instead(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rule_is_instead(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.rule_is_instead(name, name) TO anon;


--
-- Name: FUNCTION rule_is_instead(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rule_is_instead(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rule_is_instead(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.rule_is_instead(name, name, name) TO anon;


--
-- Name: FUNCTION rule_is_instead(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rule_is_instead(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rule_is_instead(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.rule_is_instead(name, name, text) TO anon;


--
-- Name: FUNCTION rule_is_instead(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rule_is_instead(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rule_is_instead(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.rule_is_instead(name, name, name, text) TO anon;


--
-- Name: FUNCTION rule_is_on(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rule_is_on(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rule_is_on(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.rule_is_on(name, name, text) TO anon;


--
-- Name: FUNCTION rule_is_on(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rule_is_on(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rule_is_on(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.rule_is_on(name, name, name, text) TO anon;


--
-- Name: FUNCTION rule_is_on(name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rule_is_on(name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rule_is_on(name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.rule_is_on(name, name, text, text) TO anon;


--
-- Name: FUNCTION rule_is_on(name, name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rule_is_on(name, name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rule_is_on(name, name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.rule_is_on(name, name, name, text, text) TO anon;


--
-- Name: FUNCTION rules_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rules_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rules_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.rules_are(name, name[]) TO anon;


--
-- Name: FUNCTION rules_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rules_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rules_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.rules_are(name, name[], text) TO anon;


--
-- Name: FUNCTION rules_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rules_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rules_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.rules_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION rules_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rules_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rules_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.rules_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION runtests(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.runtests() FROM PUBLIC;
GRANT ALL ON FUNCTION public.runtests() TO authenticated;
GRANT ALL ON FUNCTION public.runtests() TO anon;


--
-- Name: FUNCTION runtests(name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.runtests(name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.runtests(name) TO authenticated;
GRANT ALL ON FUNCTION public.runtests(name) TO anon;


--
-- Name: FUNCTION runtests(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.runtests(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.runtests(text) TO authenticated;
GRANT ALL ON FUNCTION public.runtests(text) TO anon;


--
-- Name: FUNCTION runtests(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.runtests(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.runtests(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.runtests(name, text) TO anon;


--
-- Name: FUNCTION schema_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.schema_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.schema_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.schema_owner_is(name, name) TO anon;


--
-- Name: FUNCTION schema_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.schema_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.schema_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.schema_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION schema_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.schema_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.schema_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.schema_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION schema_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.schema_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.schema_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.schema_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION schemas_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.schemas_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.schemas_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.schemas_are(name[]) TO anon;


--
-- Name: FUNCTION schemas_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.schemas_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.schemas_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.schemas_are(name[], text) TO anon;


--
-- Name: FUNCTION sequence_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequence_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequence_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.sequence_owner_is(name, name) TO anon;


--
-- Name: FUNCTION sequence_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequence_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequence_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.sequence_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION sequence_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequence_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequence_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.sequence_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION sequence_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequence_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequence_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.sequence_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION sequence_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequence_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequence_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.sequence_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION sequence_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequence_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequence_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.sequence_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION sequence_privs_are(name, name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequence_privs_are(name, name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequence_privs_are(name, name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.sequence_privs_are(name, name, name, name[]) TO anon;


--
-- Name: FUNCTION sequence_privs_are(name, name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequence_privs_are(name, name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequence_privs_are(name, name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.sequence_privs_are(name, name, name, name[], text) TO anon;


--
-- Name: FUNCTION sequences_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequences_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequences_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.sequences_are(name[]) TO anon;


--
-- Name: FUNCTION sequences_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequences_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequences_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.sequences_are(name[], text) TO anon;


--
-- Name: FUNCTION sequences_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequences_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequences_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.sequences_are(name, name[]) TO anon;


--
-- Name: FUNCTION sequences_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sequences_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sequences_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.sequences_are(name, name[], text) TO anon;


--
-- Name: FUNCTION server_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.server_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.server_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.server_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION server_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.server_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.server_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.server_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION set_eq(text, anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_eq(text, anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_eq(text, anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.set_eq(text, anyarray) TO anon;


--
-- Name: FUNCTION set_eq(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_eq(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_eq(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_eq(text, text) TO anon;


--
-- Name: FUNCTION set_eq(text, anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_eq(text, anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_eq(text, anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_eq(text, anyarray, text) TO anon;


--
-- Name: FUNCTION set_eq(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_eq(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_eq(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_eq(text, text, text) TO anon;


--
-- Name: FUNCTION set_has(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_has(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_has(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_has(text, text) TO anon;


--
-- Name: FUNCTION set_has(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_has(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_has(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_has(text, text, text) TO anon;


--
-- Name: FUNCTION set_hasnt(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_hasnt(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_hasnt(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_hasnt(text, text) TO anon;


--
-- Name: FUNCTION set_hasnt(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_hasnt(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_hasnt(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_hasnt(text, text, text) TO anon;


--
-- Name: FUNCTION set_ne(text, anyarray); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_ne(text, anyarray) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_ne(text, anyarray) TO authenticated;
GRANT ALL ON FUNCTION public.set_ne(text, anyarray) TO anon;


--
-- Name: FUNCTION set_ne(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_ne(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_ne(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_ne(text, text) TO anon;


--
-- Name: FUNCTION set_ne(text, anyarray, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_ne(text, anyarray, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_ne(text, anyarray, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_ne(text, anyarray, text) TO anon;


--
-- Name: FUNCTION set_ne(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_ne(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_ne(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.set_ne(text, text, text) TO anon;


--
-- Name: FUNCTION skip(integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.skip(integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.skip(integer) TO authenticated;
GRANT ALL ON FUNCTION public.skip(integer) TO anon;


--
-- Name: FUNCTION skip(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.skip(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.skip(text) TO authenticated;
GRANT ALL ON FUNCTION public.skip(text) TO anon;


--
-- Name: FUNCTION skip(integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.skip(integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.skip(integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.skip(integer, text) TO anon;


--
-- Name: FUNCTION skip(why text, how_many integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.skip(why text, how_many integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.skip(why text, how_many integer) TO authenticated;
GRANT ALL ON FUNCTION public.skip(why text, how_many integer) TO anon;


--
-- Name: FUNCTION table_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.table_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.table_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.table_owner_is(name, name) TO anon;


--
-- Name: FUNCTION table_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.table_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.table_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.table_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION table_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.table_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.table_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.table_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION table_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.table_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.table_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.table_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION table_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.table_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.table_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.table_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION table_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.table_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.table_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.table_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION table_privs_are(name, name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.table_privs_are(name, name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.table_privs_are(name, name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.table_privs_are(name, name, name, name[]) TO anon;


--
-- Name: FUNCTION table_privs_are(name, name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.table_privs_are(name, name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.table_privs_are(name, name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.table_privs_are(name, name, name, name[], text) TO anon;


--
-- Name: FUNCTION tables_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tables_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tables_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.tables_are(name[]) TO anon;


--
-- Name: FUNCTION tables_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tables_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tables_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.tables_are(name[], text) TO anon;


--
-- Name: FUNCTION tables_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tables_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tables_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.tables_are(name, name[]) TO anon;


--
-- Name: FUNCTION tables_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tables_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tables_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.tables_are(name, name[], text) TO anon;


--
-- Name: FUNCTION tablespace_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tablespace_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tablespace_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.tablespace_owner_is(name, name) TO anon;


--
-- Name: FUNCTION tablespace_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tablespace_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tablespace_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.tablespace_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION tablespace_privs_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tablespace_privs_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tablespace_privs_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.tablespace_privs_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION tablespace_privs_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tablespace_privs_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tablespace_privs_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.tablespace_privs_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION tablespaces_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tablespaces_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tablespaces_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.tablespaces_are(name[]) TO anon;


--
-- Name: FUNCTION tablespaces_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tablespaces_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tablespaces_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.tablespaces_are(name[], text) TO anon;


--
-- Name: FUNCTION throws_ilike(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ilike(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ilike(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ilike(text, text) TO anon;


--
-- Name: FUNCTION throws_ilike(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ilike(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ilike(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ilike(text, text, text) TO anon;


--
-- Name: FUNCTION throws_imatching(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_imatching(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_imatching(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_imatching(text, text) TO anon;


--
-- Name: FUNCTION throws_imatching(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_imatching(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_imatching(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_imatching(text, text, text) TO anon;


--
-- Name: FUNCTION throws_like(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_like(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_like(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_like(text, text) TO anon;


--
-- Name: FUNCTION throws_like(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_like(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_like(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_like(text, text, text) TO anon;


--
-- Name: FUNCTION throws_matching(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_matching(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_matching(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_matching(text, text) TO anon;


--
-- Name: FUNCTION throws_matching(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_matching(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_matching(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_matching(text, text, text) TO anon;


--
-- Name: FUNCTION throws_ok(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ok(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ok(text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ok(text) TO anon;


--
-- Name: FUNCTION throws_ok(text, integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ok(text, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ok(text, integer) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ok(text, integer) TO anon;


--
-- Name: FUNCTION throws_ok(text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ok(text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ok(text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ok(text, text) TO anon;


--
-- Name: FUNCTION throws_ok(text, integer, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ok(text, integer, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ok(text, integer, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ok(text, integer, text) TO anon;


--
-- Name: FUNCTION throws_ok(text, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ok(text, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ok(text, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ok(text, text, text) TO anon;


--
-- Name: FUNCTION throws_ok(text, character, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ok(text, character, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ok(text, character, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ok(text, character, text, text) TO anon;


--
-- Name: FUNCTION throws_ok(text, integer, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.throws_ok(text, integer, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.throws_ok(text, integer, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.throws_ok(text, integer, text, text) TO anon;


--
-- Name: FUNCTION todo(how_many integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.todo(how_many integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.todo(how_many integer) TO authenticated;
GRANT ALL ON FUNCTION public.todo(how_many integer) TO anon;


--
-- Name: FUNCTION todo(why text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.todo(why text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.todo(why text) TO authenticated;
GRANT ALL ON FUNCTION public.todo(why text) TO anon;


--
-- Name: FUNCTION todo(how_many integer, why text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.todo(how_many integer, why text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.todo(how_many integer, why text) TO authenticated;
GRANT ALL ON FUNCTION public.todo(how_many integer, why text) TO anon;


--
-- Name: FUNCTION todo(why text, how_many integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.todo(why text, how_many integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.todo(why text, how_many integer) TO authenticated;
GRANT ALL ON FUNCTION public.todo(why text, how_many integer) TO anon;


--
-- Name: FUNCTION todo_end(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.todo_end() FROM PUBLIC;
GRANT ALL ON FUNCTION public.todo_end() TO authenticated;
GRANT ALL ON FUNCTION public.todo_end() TO anon;


--
-- Name: FUNCTION todo_start(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.todo_start() FROM PUBLIC;
GRANT ALL ON FUNCTION public.todo_start() TO authenticated;
GRANT ALL ON FUNCTION public.todo_start() TO anon;


--
-- Name: FUNCTION todo_start(text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.todo_start(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.todo_start(text) TO authenticated;
GRANT ALL ON FUNCTION public.todo_start(text) TO anon;


--
-- Name: FUNCTION trigger_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trigger_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.trigger_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.trigger_is(name, name, name) TO anon;


--
-- Name: FUNCTION trigger_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trigger_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.trigger_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.trigger_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION trigger_is(name, name, name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trigger_is(name, name, name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.trigger_is(name, name, name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.trigger_is(name, name, name, name, name) TO anon;


--
-- Name: FUNCTION trigger_is(name, name, name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trigger_is(name, name, name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.trigger_is(name, name, name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.trigger_is(name, name, name, name, name, text) TO anon;


--
-- Name: FUNCTION triggers_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.triggers_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.triggers_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.triggers_are(name, name[]) TO anon;


--
-- Name: FUNCTION triggers_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.triggers_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.triggers_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.triggers_are(name, name[], text) TO anon;


--
-- Name: FUNCTION triggers_are(name, name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.triggers_are(name, name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.triggers_are(name, name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.triggers_are(name, name, name[]) TO anon;


--
-- Name: FUNCTION triggers_are(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.triggers_are(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.triggers_are(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.triggers_are(name, name, name[], text) TO anon;


--
-- Name: FUNCTION type_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.type_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.type_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.type_owner_is(name, name) TO anon;


--
-- Name: FUNCTION type_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.type_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.type_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.type_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION type_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.type_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.type_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.type_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION type_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.type_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.type_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.type_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION types_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.types_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.types_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.types_are(name[]) TO anon;


--
-- Name: FUNCTION types_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.types_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.types_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.types_are(name[], text) TO anon;


--
-- Name: FUNCTION types_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.types_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.types_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.types_are(name, name[]) TO anon;


--
-- Name: FUNCTION types_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.types_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.types_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.types_are(name, name[], text) TO anon;


--
-- Name: FUNCTION unalike(anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.unalike(anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.unalike(anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.unalike(anyelement, text) TO anon;


--
-- Name: FUNCTION unalike(anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.unalike(anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.unalike(anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.unalike(anyelement, text, text) TO anon;


--
-- Name: FUNCTION unialike(anyelement, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.unialike(anyelement, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.unialike(anyelement, text) TO authenticated;
GRANT ALL ON FUNCTION public.unialike(anyelement, text) TO anon;


--
-- Name: FUNCTION unialike(anyelement, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.unialike(anyelement, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.unialike(anyelement, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.unialike(anyelement, text, text) TO anon;


--
-- Name: FUNCTION users_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.users_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.users_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.users_are(name[]) TO anon;


--
-- Name: FUNCTION users_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.users_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.users_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.users_are(name[], text) TO anon;


--
-- Name: FUNCTION view_owner_is(name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.view_owner_is(name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.view_owner_is(name, name) TO authenticated;
GRANT ALL ON FUNCTION public.view_owner_is(name, name) TO anon;


--
-- Name: FUNCTION view_owner_is(name, name, name); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.view_owner_is(name, name, name) FROM PUBLIC;
GRANT ALL ON FUNCTION public.view_owner_is(name, name, name) TO authenticated;
GRANT ALL ON FUNCTION public.view_owner_is(name, name, name) TO anon;


--
-- Name: FUNCTION view_owner_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.view_owner_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.view_owner_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.view_owner_is(name, name, text) TO anon;


--
-- Name: FUNCTION view_owner_is(name, name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.view_owner_is(name, name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.view_owner_is(name, name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.view_owner_is(name, name, name, text) TO anon;


--
-- Name: FUNCTION views_are(name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.views_are(name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.views_are(name[]) TO authenticated;
GRANT ALL ON FUNCTION public.views_are(name[]) TO anon;


--
-- Name: FUNCTION views_are(name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.views_are(name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.views_are(name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.views_are(name[], text) TO anon;


--
-- Name: FUNCTION views_are(name, name[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.views_are(name, name[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.views_are(name, name[]) TO authenticated;
GRANT ALL ON FUNCTION public.views_are(name, name[]) TO anon;


--
-- Name: FUNCTION views_are(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.views_are(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.views_are(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.views_are(name, name[], text) TO anon;


--
-- Name: FUNCTION volatility_is(name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.volatility_is(name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.volatility_is(name, text) TO authenticated;
GRANT ALL ON FUNCTION public.volatility_is(name, text) TO anon;


--
-- Name: FUNCTION volatility_is(name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.volatility_is(name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.volatility_is(name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.volatility_is(name, name[], text) TO anon;


--
-- Name: FUNCTION volatility_is(name, name, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.volatility_is(name, name, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.volatility_is(name, name, text) TO authenticated;
GRANT ALL ON FUNCTION public.volatility_is(name, name, text) TO anon;


--
-- Name: FUNCTION volatility_is(name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.volatility_is(name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.volatility_is(name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.volatility_is(name, text, text) TO anon;


--
-- Name: FUNCTION volatility_is(name, name[], text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.volatility_is(name, name[], text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.volatility_is(name, name[], text, text) TO authenticated;
GRANT ALL ON FUNCTION public.volatility_is(name, name[], text, text) TO anon;


--
-- Name: FUNCTION volatility_is(name, name, name[], text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.volatility_is(name, name, name[], text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.volatility_is(name, name, name[], text) TO authenticated;
GRANT ALL ON FUNCTION public.volatility_is(name, name, name[], text) TO anon;


--
-- Name: FUNCTION volatility_is(name, name, text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.volatility_is(name, name, text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.volatility_is(name, name, text, text) TO authenticated;
GRANT ALL ON FUNCTION public.volatility_is(name, name, text, text) TO anon;


--
-- Name: FUNCTION volatility_is(name, name, name[], text, text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.volatility_is(name, name, name[], text, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.volatility_is(name, name, name[], text, text) TO authenticated;
GRANT ALL ON FUNCTION public.volatility_is(name, name, name[], text, text) TO anon;


--
-- Name: FUNCTION now(); Type: ACL; Schema: test_overrides; Owner: -
--

REVOKE ALL ON FUNCTION test_overrides.now() FROM PUBLIC;
GRANT ALL ON FUNCTION test_overrides.now() TO anon;
GRANT ALL ON FUNCTION test_overrides.now() TO authenticated;
GRANT ALL ON FUNCTION test_overrides.now() TO service_role;


--
-- Name: FUNCTION authenticate_as(identifier text); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.authenticate_as(identifier text) FROM PUBLIC;
GRANT ALL ON FUNCTION tests.authenticate_as(identifier text) TO anon;
GRANT ALL ON FUNCTION tests.authenticate_as(identifier text) TO authenticated;
GRANT ALL ON FUNCTION tests.authenticate_as(identifier text) TO service_role;


--
-- Name: FUNCTION authenticate_as_service_role(); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.authenticate_as_service_role() FROM PUBLIC;
GRANT ALL ON FUNCTION tests.authenticate_as_service_role() TO anon;
GRANT ALL ON FUNCTION tests.authenticate_as_service_role() TO authenticated;
GRANT ALL ON FUNCTION tests.authenticate_as_service_role() TO service_role;


--
-- Name: FUNCTION clear_authentication(); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.clear_authentication() FROM PUBLIC;
GRANT ALL ON FUNCTION tests.clear_authentication() TO anon;
GRANT ALL ON FUNCTION tests.clear_authentication() TO authenticated;
GRANT ALL ON FUNCTION tests.clear_authentication() TO service_role;


--
-- Name: FUNCTION create_supabase_user(identifier text, email text, phone text, metadata jsonb); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.create_supabase_user(identifier text, email text, phone text, metadata jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION tests.create_supabase_user(identifier text, email text, phone text, metadata jsonb) TO anon;
GRANT ALL ON FUNCTION tests.create_supabase_user(identifier text, email text, phone text, metadata jsonb) TO authenticated;
GRANT ALL ON FUNCTION tests.create_supabase_user(identifier text, email text, phone text, metadata jsonb) TO service_role;


--
-- Name: FUNCTION freeze_time(frozen_time timestamp with time zone); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.freeze_time(frozen_time timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION tests.freeze_time(frozen_time timestamp with time zone) TO anon;
GRANT ALL ON FUNCTION tests.freeze_time(frozen_time timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION tests.freeze_time(frozen_time timestamp with time zone) TO service_role;


--
-- Name: FUNCTION get_supabase_uid(identifier text); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.get_supabase_uid(identifier text) FROM PUBLIC;
GRANT ALL ON FUNCTION tests.get_supabase_uid(identifier text) TO anon;
GRANT ALL ON FUNCTION tests.get_supabase_uid(identifier text) TO authenticated;
GRANT ALL ON FUNCTION tests.get_supabase_uid(identifier text) TO service_role;


--
-- Name: FUNCTION get_supabase_user(identifier text); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.get_supabase_user(identifier text) FROM PUBLIC;
GRANT ALL ON FUNCTION tests.get_supabase_user(identifier text) TO anon;
GRANT ALL ON FUNCTION tests.get_supabase_user(identifier text) TO authenticated;
GRANT ALL ON FUNCTION tests.get_supabase_user(identifier text) TO service_role;


--
-- Name: FUNCTION rls_enabled(testing_schema text); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.rls_enabled(testing_schema text) FROM PUBLIC;
GRANT ALL ON FUNCTION tests.rls_enabled(testing_schema text) TO anon;
GRANT ALL ON FUNCTION tests.rls_enabled(testing_schema text) TO authenticated;
GRANT ALL ON FUNCTION tests.rls_enabled(testing_schema text) TO service_role;


--
-- Name: FUNCTION rls_enabled(testing_schema text, testing_table text); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.rls_enabled(testing_schema text, testing_table text) FROM PUBLIC;
GRANT ALL ON FUNCTION tests.rls_enabled(testing_schema text, testing_table text) TO anon;
GRANT ALL ON FUNCTION tests.rls_enabled(testing_schema text, testing_table text) TO authenticated;
GRANT ALL ON FUNCTION tests.rls_enabled(testing_schema text, testing_table text) TO service_role;


--
-- Name: FUNCTION unfreeze_time(); Type: ACL; Schema: tests; Owner: -
--

REVOKE ALL ON FUNCTION tests.unfreeze_time() FROM PUBLIC;
GRANT ALL ON FUNCTION tests.unfreeze_time() TO anon;
GRANT ALL ON FUNCTION tests.unfreeze_time() TO authenticated;
GRANT ALL ON FUNCTION tests.unfreeze_time() TO service_role;


--
-- Name: TABLE mfa_factors; Type: ACL; Schema: auth; Owner: -
--

GRANT SELECT ON TABLE auth.mfa_factors TO authenticated;
GRANT SELECT ON TABLE auth.mfa_factors TO anon;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: -; Owner: -
--

-- Was 'ALTER DEFAULT PRIVILEGES FOR ROLE sr ...' - pg_dump's trailer, naming whichever
-- macOS account happened to run the dump. Nothing downstream needs a role called sr to
-- exist; the intent (functions this role creates are not PUBLIC-executable by default)
-- applies to whoever is running the shim, so it now says that instead of one operator's
-- username. Found running the clean-room on a second machine on 23 Aug: the artefact
-- whose whole purpose is reproducibility had never actually been run anywhere else.
ALTER DEFAULT PRIVILEGES FOR ROLE CURRENT_USER REVOKE ALL ON FUNCTIONS FROM PUBLIC;


--
-- PostgreSQL database dump complete
--

\unrestrict K8buk8LKxJi4nXJD9GqydRpRy3CwY2t9Rmg3c5UaKSXR1DOxCAxQaG3KPFb0OiF

