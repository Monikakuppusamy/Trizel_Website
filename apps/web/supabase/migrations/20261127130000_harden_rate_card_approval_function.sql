-- =====================================================
-- TS-014c: rate card approval functions, grants and checks.
--
-- Newest definition on the chain before this file:
--   public.process_rate_card_approval(uuid, text, text)
--     20250901115235_fix_rate_card_approval_column_conflicts.sql
--   public.submit_rate_card_for_approval(uuid, jsonb)
--     20260218134018_fix_lsp_assigned_submission_permission.sql
--   public.update_rate_card_approvers(uuid, jsonb)
--     20251209114721_fix_vendor_manage_approvers_permission.sql
--
-- WHAT THIS CHANGES
--
-- 1. public.process_rate_card_approval(uuid, text, text) is replaced (same signature, same return
--    shape, same side effects on a decision). It now enforces, inside the function:
--      * the approval token must exist and be pending (as before);
--      * the rate card must still be awaiting a decision (approval_status submitted, under_review or
--        pending_approval); a rejected, approved, archived or draft card is refused, so a stale
--        pending token cannot turn a rejected or expired card back into an approved, active one;
--      * token_expires_at must be in the future (a NULL expiry is treated as expired);
--      * the approval SEQUENCE: no approval of the same card with a lower approval_sequence may
--        still be pending (approved, rejected and expired rows are history and do not block);
--      * the approval is final only when no OTHER approval of the card is still pending. The stored
--        is_final_approver flag is no longer consulted for that decision;
--      * a REJECTION CLOSES THE ROUND (done by the trigger in item 6, not by this function): every
--        other pending approval of the card is marked expired (kept as history, never deleted). The
--        card can be set back to an awaiting state without going through submit (the app does this
--        directly in two places), and without this a later approver's old link would still pass, be
--        final, and approve the card over the rejection. An expired row is not a live approver, does
--        not block a later round, and cannot be reissued;
--      * WHEN the caller carries a JWT with an email, that email must equal approver_email; a caller
--        that is anon or authenticated and carries no email is refused instead of being treated as a
--        trusted server call. This is a defensive check in the function body and NOT a guarantee the
--        database gives for the app as deployed: EXECUTE is service_role only (item 2) and the admin
--        client that calls the function carries no email, so the email test is skipped on the path the
--        app takes. WHO MAY DECIDE IS ENFORCED IN THE APP, which resolves the named approver (the
--        signed-in page checks the user against the approval row, the emailed link holds the token);
--        the database decides only on the token, the card state, the expiry and the sequence;
--      * LOCKS: the rate card row is locked first (SELECT ... FOR UPDATE), then the approval row.
--        submit_rate_card_for_approval, update_rate_card_approvers and the reissue function below
--        take the card first too, so none of them can wait on another. The card lock is held to the
--        end of the transaction, so a peer that decided just before has committed when this call reads
--        the other approvals (every statement of a volatile function takes a fresh snapshot under
--        READ COMMITTED, the PostgREST default). Two top-sequence peers approving at once therefore
--        run one after the other and exactly one of them is final. Every UPDATE of the card also
--        carries the awaiting-states condition, and a card update that changes no row is refused
--        with "This rate card is no longer awaiting approval" and rolls the decision back, so a
--        concurrent auto-reject or rejection is never overwritten.
--    The token-only path used by the emailed magic link stays: the server action
--    processRateCardApprovalAction (auth: false) calls the function through the service-role admin
--    client, which carries no email, and that call is still decided on the token alone, now bound
--    to expiry, sequence and the card state. The search_path is now pinned to the empty string (it
--    was public) and every table, function and type the body touches is schema-qualified, so it also
--    holds for the card triggers that fire inside it.
--
-- 2. EXECUTE on process_rate_card_approval, every overload by name, is revoked from PUBLIC, anon
--    and authenticated and granted to service_role only. The repository was searched: the only
--    caller is processRateCardApprovalAction, which uses the admin client, and every approval
--    screen (the emailed link page, the signed-in approve page, the pending list, the card detail
--    actions) goes through that action. No signed-in client calls the function as the user.
--
-- 3. public.submit_rate_card_for_approval(uuid, jsonb) keeps its signature and its notification and
--    email queueing, and is revoked from PUBLIC and anon (it is called only by a signed-in user; it
--    keeps authenticated and service_role). Changed:
--      * the permission check now comes FIRST, before the review flag or the card shape is looked at,
--        and "no such card" and "not yours" return the same refusal, so a caller holding another
--        tenant's card id learns nothing about it;
--      * a card with no partner, no vendor relationship and no vendor account (before: no permission
--        check at all) needs rate_cards.manage on the card's own account, which is what
--        update_rate_card_approvers requires for the same shape. A member without that permission, for
--        example a template editor, is therefore refused for such a card. The app action refuses such
--        a card before it reaches the function; the template-update flow calls the function as the
--        signed-in editor, so a template editor who does not hold rate_cards.manage on the owning
--        account can no longer auto-submit such a card;
--      * a card that is approved or archived cannot be submitted (draft, rejected and in-review cards
--        can).
--
-- 4. If a function public.get_rate_card_for_approval exists (it is defined only in
--    migrations_backup, not in the applied chain, and one signed-in page calls it), EXECUTE is
--    revoked from PUBLIC and anon and kept for authenticated and service_role.
--
-- 5. DECIDED APPROVALS ARE KEPT. submit_rate_card_for_approval and update_rate_card_approvers used to
--    delete every approval row of the card, decided ones included, and take the caller's sequence and
--    is_final as given. Now, in both:
--      * only rows that are still pending are deleted and replaced; an approved, rejected or expired
--        row is never deleted, changed or renumbered;
--      * the new approvers are numbered after the highest sequence of any kept row, in the
--        order the caller gave them (equal caller numbers stay equal, so peers stay peers);
--      * the caller's is_final is ignored; the stored flag is set from the data (the last sequence of
--        the card, pending rows only) for display and is not read by the decision function;
--      * update_rate_card_approvers works only while the card is awaiting a decision, so a rejected
--        card cannot be re-pointed at new approvers. It is submitted again instead, and that starts a
--        new round: the old rows stay as history (rejected and expired rows do not block, see item 1) and the
--        new approvers get higher sequences. There is no round column; the sequence numbering is the
--        round marker, and a rejection (which always rejects the card) is what closes a round;
--      * "no such card" and "not yours" are one refusal in update_rate_card_approvers too.
--    The remedy for a pending approval whose seven day link has expired is the new function
--    public.reissue_rate_card_approval_token(approval_id): for a holder of rate_cards.manage on the
--    card's account, on a card awaiting a decision, it gives that one pending approval a new token and
--    a new seven day expiry, and the old token stops working. It does not return the token and it
--    does NOT send it: no email_queue row is written and no notification is updated. THE CALLER MUST
--    DELIVER THE NEW TOKEN (read it with the admin client and email it to approver_email). No app
--    code calls this function yet, so until a caller exists, calling it makes the old link stop
--    working and leaves the approver without a new one. For that reason EXECUTE is granted to
--    service_role ONLY (revoked from PUBLIC, anon and authenticated) until a caller exists that also
--    delivers the token: a signed-in user who called it would end the approver's link with no way to
--    send a new one. The caller that is added later runs it through the admin client, or the grant to
--    authenticated is restored in the same change that adds the delivery.
--
-- 6. A TRIGGER CLOSES THE ROUND WHATEVER REJECTS THE CARD. public.rate_card_close_round() is an
--    AFTER UPDATE OF approval_status trigger on public.rate_cards (SECURITY DEFINER, search_path
--    pinned, owned by the migration role like the functions above, so it can write
--    rate_card_approvals whatever policies that table carries). It fires only when the status moves
--    FROM an awaiting state (submitted, under_review, pending_approval) to anything that is not an
--    awaiting state (rejected, approved, archived, draft, or NULL), and marks every approval of that
--    card that is still pending as expired. A one-time backfill at the end of this file does the same
--    for pending rows that already sit on cards that are not awaiting a decision when it is applied
--    (a rejection or a failed expiry-job second request before this deploy). The trigger
--    never deletes a row and never touches an approved or rejected row. This covers a rejection by an
--    approver (it replaces the step process_rate_card_approval had, which is removed because a
--    second copy would hide a broken trigger from the tests), the expiry job (which rejects the card
--    and then updates the card's pending approvals to rejected, in two requests; once this migration is
--    applied the trigger has already marked them expired in the first request's transaction, so the
--    second update matches no row and the history says expired. The job KEEPS that second update as a
--    belt for one window: when the app is deployed before this migration, no trigger exists and it is
--    what closes the approvals, as rejected), and any direct update. It does not fire in a final approval (the approver's own row is already approved
--    and the final rule means no other row is pending, so it finds nothing), in submit (draft or
--    rejected to submitted is not an awaiting-to-closed move) or when a card is set back to an awaiting
--    state. It runs inside the transaction that holds the card lock and only writes approval rows,
--    the same card-then-approvals order every function here uses, so it cannot deadlock with them.
--
-- MERGE CONDITION: TS-018 (restrictive write policies on rate_card_approvals and the token column
-- withheld from signed-in reads) must merge with or before this branch. On this branch alone a member
-- can still update an approval's status and read its token straight through the table, which defeats
-- the decision checks above.
--
-- NOT CHANGED (listed so the next reader does not assume it is covered):
--   * the pages /approve/rate-card and /approve/rate-card/[id] still read the rate card and its
--     pricing with the admin client for any token that exists, whatever its status or expiry;
--   * the table policies on public.rate_card_approvals and the token column exposure (TS-018);
--   * the expiry job's card UPDATE has no status condition (it takes the card first, so it is
--     serialised with the functions above, and it is out of this migration's scope);
--   * WHO MAY BE NAMED AS AN APPROVER. submit_rate_card_for_approval and update_rate_card_approvers
--     store the approver emails the submitting party sends, as given: nothing ties an approver to the
--     card's host account or to rate_cards.approve, and update_rate_card_approvers can replace a
--     pending final approver during a round. This migration does not change that. It is a separate
--     decision for the founder and will be its own change, so the identity check above must not be
--     read as proof that the person named may approve.
--
-- The rollback is docs/migrations-rollback/20261127130000_harden_rate_card_approval_function.down.sql.
-- =====================================================

CREATE OR REPLACE FUNCTION public.process_rate_card_approval(
  p_approval_token uuid,
  p_action text,
  p_comments text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_approval record;
  v_next_approval record;
  v_result jsonb;
  v_user_email text;
  v_role text;
  v_user_id uuid;
  v_is_final boolean;
  v_card_id uuid;
  v_card_status text;
  v_rows integer;
BEGIN
  -- Caller identity, when there is one. The admin client (service role) carries no email, so on the
  -- path the app takes v_user_email stays NULL and the email test below is not applied.
  BEGIN
    v_user_email := nullif(auth.jwt()->>'email', '');
  EXCEPTION
    WHEN OTHERS THEN
      v_user_email := NULL;
  END;
  v_role := coalesce(nullif(current_setting('role', true), 'none'), '');

  -- A signed-in or anonymous caller with no email has no identity to check, so it is refused
  -- here instead of falling through to the token-only path that is meant for the server.
  IF v_user_email IS NULL AND v_role IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'Invalid approval token or approval already processed';
  END IF;

  -- LOCK ORDER: the rate card row first, then the approval row. submit_rate_card_for_approval,
  -- update_rate_card_approvers and the expiry job also take the card first, so no two of them can
  -- wait on each other. The card lock is held to the end of the transaction, so a peer that decided
  -- a moment earlier has committed before this call reads anything below: every statement of a
  -- volatile function takes a fresh snapshot under READ COMMITTED (the PostgREST default), which is
  -- what makes the "no other approval pending" test further down see the peer's decision.
  SELECT a.rate_card_id
  INTO v_card_id
  FROM public.rate_card_approvals a
  WHERE a.approval_token = p_approval_token;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid approval token or approval already processed';
  END IF;

  SELECT rc.approval_status
  INTO v_card_status
  FROM public.rate_cards rc
  WHERE rc.id = v_card_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid approval token or approval already processed';
  END IF;

  -- Then the approval row, re-read under the card lock, so one token cannot decide twice at once.
  SELECT
    a.id AS approval_id,
    a.rate_card_id,
    a.account_id,
    a.approver_email,
    a.approver_name,
    a.token_expires_at,
    a.approval_sequence
  INTO v_approval
  FROM public.rate_card_approvals a
  WHERE a.approval_token = p_approval_token
  AND a.approval_status = 'pending'
  FOR UPDATE OF a;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid approval token or approval already processed';
  END IF;

  -- When there is a JWT email it must be the named approver. As deployed this is skipped: the only
  -- caller is the admin client, which carries no email, and identity is enforced in the app.
  IF v_user_email IS NOT NULL AND v_approval.approver_email IS DISTINCT FROM v_user_email THEN
    RAISE EXCEPTION 'Invalid approval token or approval already processed';
  END IF;

  -- The rate card must still be awaiting a decision. A card that was rejected (by an approver or by
  -- the expiry job), approved, archived or never submitted cannot be decided by a stale token.
  IF v_card_status IS NULL
     OR v_card_status NOT IN ('submitted', 'under_review', 'pending_approval') THEN
    RAISE EXCEPTION 'This rate card is no longer awaiting approval';
  END IF;

  -- The token is bound to its expiry.
  IF v_approval.token_expires_at IS NULL OR v_approval.token_expires_at <= now() THEN
    RAISE EXCEPTION 'This approval link has expired';
  END IF;

  -- Approvers decide in order: no earlier approval may still be waiting (pending). Approved,
  -- rejected and expired rows are history: a rejection closes the round and expires the round's other
  -- pending rows (below), and the new round's approvers get higher sequences, so none of them blocks.
  IF EXISTS (
    SELECT 1
    FROM public.rate_card_approvals prev
    WHERE prev.rate_card_id = v_approval.rate_card_id
    AND prev.approval_sequence < v_approval.approval_sequence
    AND prev.approval_status = 'pending'
  ) THEN
    RAISE EXCEPTION 'A previous approver has not approved this rate card yet';
  END IF;

  -- Validate action
  IF p_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid action. Must be approve or reject';
  END IF;

  -- This approval is final only when no OTHER approval of the card is still waiting: earlier
  -- sequences are done by the check above, so what is left is a higher sequence, or a peer at the
  -- same sequence, still waiting. The stored is_final_approver flag is not consulted, so a flag set
  -- on the wrong row can neither finish the card early nor finish it twice.
  v_is_final := NOT EXISTS (
    SELECT 1
    FROM public.rate_card_approvals o
    WHERE o.rate_card_id = v_approval.rate_card_id
    AND o.id <> v_approval.approval_id
    AND o.approval_status = 'pending'
  );

  -- Update approval record
  UPDATE public.rate_card_approvals
  SET
    approval_status = CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'rejected' END,
    approved_at = now(),
    comments = p_comments
  WHERE id = v_approval.approval_id;

  -- If rejected, update rate card status and notify vendor
  IF p_action = 'reject' THEN
    UPDATE public.rate_cards
    SET
      approval_status = 'rejected',
      approval_notes = p_comments
    WHERE id = v_approval.rate_card_id
    AND approval_status IN ('submitted', 'under_review', 'pending_approval');
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      RAISE EXCEPTION 'This rate card is no longer awaiting approval';
    END IF;

    -- The rejection closes the round: the AFTER UPDATE trigger on rate_cards (item 6 of the header)
    -- marks every other pending approval of this card expired as this UPDATE finishes.

    -- Add rejection comment
    IF p_comments IS NOT NULL THEN
      -- Use auth.uid() if available, otherwise NULL
      BEGIN
        v_user_id := auth.uid();
      EXCEPTION
        WHEN OTHERS THEN
          v_user_id := NULL;
      END;

      INSERT INTO public.rate_card_comments (
        rate_card_id,
        account_id,
        user_id,
        user_name,
        user_email,
        comment_text,
        comment_type
      ) VALUES (
        v_approval.rate_card_id,
        v_approval.account_id,
        v_user_id,
        v_approval.approver_name,
        v_approval.approver_email,
        p_comments,
        'rejection'
      );
    END IF;

    -- Dismiss any related notifications
    UPDATE public.notifications
    SET dismissed = true
    WHERE related_entity = 'rate_card'
    AND related_entity_id = v_approval.rate_card_id
    AND dismissed = false;

  ELSE
    -- If approved, check if this is the final approver
    IF v_is_final THEN
      -- Final approval - update rate card status
      UPDATE public.rate_cards
      SET
        approval_status = 'approved',
        approved_at = now(),
        approval_notes = p_comments,
        is_active = true  -- Activate the rate card on approval
      WHERE id = v_approval.rate_card_id
      AND approval_status IN ('submitted', 'under_review', 'pending_approval');
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows = 0 THEN
        RAISE EXCEPTION 'This rate card is no longer awaiting approval';
      END IF;

      -- Add approval comment
      IF p_comments IS NOT NULL THEN
        -- Use auth.uid() if available, otherwise NULL
        BEGIN
          v_user_id := auth.uid();
        EXCEPTION
          WHEN OTHERS THEN
            v_user_id := NULL;
        END;

        INSERT INTO public.rate_card_comments (
          rate_card_id,
          account_id,
          user_id,
          user_name,
          user_email,
          comment_text,
          comment_type
        ) VALUES (
          v_approval.rate_card_id,
          v_approval.account_id,
          v_user_id,
          v_approval.approver_name,
          v_approval.approver_email,
          p_comments,
          'approval'
        );
      END IF;

      -- Dismiss any related notifications
      UPDATE public.notifications
      SET dismissed = true
      WHERE related_entity = 'rate_card'
      AND related_entity_id = v_approval.rate_card_id
      AND dismissed = false;
    ELSE
      -- Not final approver - update rate card status to under_review
      UPDATE public.rate_cards
      SET approval_status = 'under_review'
      WHERE id = v_approval.rate_card_id
      AND approval_status IN ('submitted', 'under_review', 'pending_approval');
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows = 0 THEN
        RAISE EXCEPTION 'This rate card is no longer awaiting approval';
      END IF;

      -- Check for next approver
      SELECT *
      INTO v_next_approval
      FROM public.rate_card_approvals
      WHERE rate_card_id = v_approval.rate_card_id
      AND approval_sequence = v_approval.approval_sequence + 1
      AND approval_status = 'pending';

      -- TODO: Send notification to next approver if exists
    END IF;
  END IF;

  v_result := jsonb_build_object(
    'success', true,
    'action', p_action,
    'rate_card_id', v_approval.rate_card_id,
    'is_final', v_is_final
  );

  RETURN v_result;
EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', SQLERRM
    );
END;
$$;

COMMENT ON FUNCTION public.process_rate_card_approval(uuid, text, text) IS 'Process rate card approval/rejection by token: card awaiting a decision, token pending and unexpired, approvers in sequence; the card row is locked first. When a JWT email is present it must be the named approver (defensive: the admin client that calls this carries none, so identity is enforced in the app). EXECUTE is service_role only.';

-- submit_rate_card_for_approval. Previous body: 20260218134018_fix_lsp_assigned_submission_permission.sql.
-- Changed here: the permission check comes first and is the same refusal for "no such card" and "not
-- yours"; a card with no partner, vendor relationship or vendor account needs rate_cards.manage on its
-- own account; an approved or archived card is refused; decided approval rows are kept and only
-- pending ones are replaced; the caller's is_final is ignored. The notification and email queueing
-- is unchanged. See the header, items 3 and 5.
CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
  p_rate_card_id uuid,
  p_approvers jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vendor_relationship_id uuid;
  v_partner_relationship_id uuid;
  v_shipper_account_id uuid;
  v_rate_card_name text;
  v_vendor_name text;
  v_vendor_account_id uuid;
  v_approver jsonb;
  v_rank bigint;
  v_base integer;
  v_user_id uuid;
  v_email_sent boolean := false;
  v_token uuid;
  v_is_lsp_assigned boolean;
  v_is_partner_card boolean;
  v_current_user uuid;
  v_approval_type varchar;
  v_approval_metadata jsonb;
  v_current_approval_status text;
  v_allowed boolean;
BEGIN
  v_current_user := auth.uid();

  -- Get rate card details including partner relationship and approval_metadata (no lock yet: a
  -- caller who may not submit this card must not be able to take a lock on it)
  SELECT
    rc.vendor_relationship_id,
    rc.partner_relationship_id,
    rc.account_id,
    rc.rate_card_name,
    rc.vendor_account_id,
    rc.approval_metadata,
    CASE
      WHEN rc.partner_relationship_id IS NOT NULL THEN true
      ELSE false
    END as is_partner_card,
    CASE
      WHEN rc.vendor_relationship_id IS NULL AND rc.vendor_account_id IS NOT NULL
      THEN true
      ELSE false
    END as is_lsp_assigned,
    CASE
      -- Partner rate cards - get name from partner's account
      WHEN rc.partner_relationship_id IS NOT NULL THEN
        COALESCE(
          (SELECT name FROM public.accounts
           WHERE primary_owner_user_id = pr.partner_user_id
           AND is_personal_account = true),
          pr.partner_code,
          'Partner'
        )
      -- Vendor relationship rate cards
      WHEN rc.vendor_relationship_id IS NOT NULL THEN
        COALESCE(vr.vendor_name, rc.vendor_name)
      -- LSP-assigned rate cards
      ELSE
        rc.vendor_name
    END
  INTO
    v_vendor_relationship_id,
    v_partner_relationship_id,
    v_shipper_account_id,
    v_rate_card_name,
    v_vendor_account_id,
    v_approval_metadata,
    v_is_partner_card,
    v_is_lsp_assigned,
    v_vendor_name
  FROM public.rate_cards rc
  LEFT JOIN public.vendor_relationships vr ON vr.id = rc.vendor_relationship_id
  LEFT JOIN public.partner_relationships pr ON pr.id = rc.partner_relationship_id
  WHERE rc.id = p_rate_card_id;

  -- A card that does not exist and a card the caller may not submit get the same answer, and the
  -- permission test runs before anything else (review flag, shape) is looked at or reported.
  v_allowed := false;
  IF FOUND AND v_current_user IS NOT NULL THEN
    -- Partner cards: user must be the partner
    IF v_is_partner_card THEN
      v_allowed := EXISTS (
        SELECT 1 FROM public.partner_relationships
        WHERE id = v_partner_relationship_id
        AND partner_user_id = v_current_user
      );
    -- Vendor cards: user must be from vendor account
    -- Check both accounts_memberships (for team accounts) AND primary_owner_user_id (for personal accounts)
    ELSIF v_vendor_relationship_id IS NOT NULL THEN
      v_allowed := EXISTS (
        SELECT 1 FROM public.vendor_relationships vr
        LEFT JOIN public.accounts_memberships am ON am.account_id = vr.vendor_account_id
        LEFT JOIN public.accounts a ON a.id = vr.vendor_account_id
        WHERE vr.id = v_vendor_relationship_id
        AND (
          -- Either user is a member of the vendor account (team accounts)
          am.user_id = v_current_user
          OR
          -- Or user is the primary owner of the vendor account (personal accounts)
          a.primary_owner_user_id = v_current_user
        )
      );
    -- LSP-assigned cards: user must be from the LSP/vendor account (v_vendor_account_id), NOT the customer account
    ELSIF v_is_lsp_assigned THEN
      v_allowed := EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE account_id = v_vendor_account_id
        AND user_id = v_current_user
      ) OR EXISTS (
        SELECT 1 FROM public.accounts
        WHERE id = v_vendor_account_id
        AND primary_owner_user_id = v_current_user
      );
    -- Every other card (no partner, no vendor relationship, no vendor account) belongs to its own
    -- account only: the caller needs rate_cards.manage on that account, which is what
    -- update_rate_card_approvers requires for the same shape. (A member without that permission,
    -- for example a template editor, is refused.)
    ELSE
      v_allowed := public.has_permission(
        v_current_user, v_shipper_account_id, 'rate_cards.manage'::public.app_permissions);
    END IF;
  END IF;

  IF NOT v_allowed THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'You do not have permission to submit this rate card'
    );
  END IF;

  -- LOCK ORDER: the card first (as process_rate_card_approval and update_rate_card_approvers do),
  -- then its approval rows. The status is read again under the lock.
  SELECT rc.approval_status
  INTO v_current_approval_status
  FROM public.rate_cards rc
  WHERE rc.id = p_rate_card_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'You do not have permission to submit this rate card'
    );
  END IF;

  -- An approved or archived card is not submitted again (a draft or rejected one may be, and a
  -- card in review may have its pending approvers replaced).
  IF v_current_approval_status IN ('approved', 'archived') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This rate card cannot be submitted in its current state'
    );
  END IF;

  -- Check if rate card needs review
  IF v_approval_metadata IS NOT NULL AND (v_approval_metadata->>'needs_review')::boolean = true THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This rate card has been flagged for review. Please resolve all validation warnings before submitting for approval.',
      'error_code', 'NEEDS_REVIEW'
    );
  END IF;

  -- Determine approval type based on rate card type
  IF v_is_partner_card THEN
    v_approval_type := 'partner_rate_card';
  ELSIF v_vendor_relationship_id IS NOT NULL THEN
    v_approval_type := 'vendor_rate_card';
  ELSE
    v_approval_type := 'lsp_rate_card';
  END IF;

  -- Update rate card status
  UPDATE public.rate_cards
  SET
    approval_status = 'submitted',
    submitted_at = NOW(),
    last_modified = NOW()
  WHERE id = p_rate_card_id;

  -- Replace the PENDING approvals only. Approved, rejected and expired rows are kept as the card's
  -- history and are never deleted or renumbered; the new approvers are numbered after the highest
  -- sequence of any kept row, in the order the caller gave them (equal numbers stay equal).
  DELETE FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id
  AND approval_status = 'pending';

  SELECT COALESCE(MAX(approval_sequence), 0)
  INTO v_base
  FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id;

  -- Process approvers if provided
  IF p_approvers IS NOT NULL AND jsonb_array_length(p_approvers) > 0 THEN
    FOR v_approver, v_rank IN
      SELECT e.value,
             dense_rank() OVER (ORDER BY COALESCE((e.value->>'sequence')::integer, 1))
      FROM jsonb_array_elements(p_approvers) AS e
    LOOP
      -- Generate unique token for this approval
      v_token := extensions.uuid_generate_v4();

      -- Check if approver is a user in the system
      SELECT id INTO v_user_id
      FROM auth.users
      WHERE email = v_approver->>'email';

      -- Insert approval record with all required fields. is_final_approver is derived below, not
      -- taken from the caller.
      INSERT INTO public.rate_card_approvals (
        rate_card_id,
        account_id,
        approval_type,
        approval_token,
        approver_email,
        approver_name,
        approval_role,
        approval_sequence,
        is_final_approver,
        approval_status,
        approver_user_id,
        token_expires_at,
        created_by
      ) VALUES (
        p_rate_card_id,
        v_shipper_account_id,
        v_approval_type,
        v_token,
        v_approver->>'email',
        v_approver->>'name',
        v_approver->>'role',
        v_base + v_rank::integer,
        false,
        'pending',
        v_user_id,
        NOW() + INTERVAL '7 days',
        v_current_user
      );

      -- Create notification for team member approvers
      IF v_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
          account_id,
          user_id,
          type,
          title,
          body,
          link,
          channel,
          dismissed,
          expires_at
        ) VALUES (
          v_shipper_account_id,
          v_user_id,
          'approval_request'::public.notification_type,
          'Rate Card Approval Request',
          format('Rate card "%s" from %s requires your approval', v_rate_card_name, v_vendor_name),
          format('/rate-cards/%s/approve?token=%s', p_rate_card_id, v_token),
          'in_app'::public.notification_channel,
          false,
          NOW() + INTERVAL '7 days'
        );
      END IF;

      -- Queue email for external approvers or all approvers
      IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'email_queue' AND table_schema = 'public') THEN
        INSERT INTO public.email_queue (
          to_email,
          subject,
          body,
          template_id,
          template_data,
          status
        ) VALUES (
          v_approver->>'email',
          format('Rate Card Approval Request: %s', v_rate_card_name),
          format('You have been requested to approve the rate card "%s" from %s. Please click the link to review and approve.', v_rate_card_name, v_vendor_name),
          'rate-card-approval-request',
          jsonb_build_object(
            'approver_name', v_approver->>'name',
            'rate_card_name', v_rate_card_name,
            'vendor_name', v_vendor_name,
            'approval_link', format('%s/rate-cards/%s/approve?token=%s',
              COALESCE(current_setting('app.base_url', true), 'http://localhost:3000'),
              p_rate_card_id,
              v_token),
            'expires_at', (NOW() + INTERVAL '7 days')::text
          ),
          'pending'
        );
      END IF;

      v_email_sent := true;
    END LOOP;
  END IF;

  -- The last pending sequence is the final one (stored for display; the decision function derives it
  -- itself and does not read this flag).
  UPDATE public.rate_card_approvals
  SET is_final_approver = (approval_sequence = (
    SELECT MAX(o.approval_sequence) FROM public.rate_card_approvals o WHERE o.rate_card_id = p_rate_card_id))
  WHERE rate_card_id = p_rate_card_id
  AND approval_status = 'pending';

  -- Return success response
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approval_status', 'submitted',
    'approvers_count', COALESCE(jsonb_array_length(p_approvers), 0),
    'emails_queued', v_email_sent
  );

EXCEPTION
  WHEN OTHERS THEN
    -- Log error and return failure
    RAISE WARNING 'Error in submit_rate_card_for_approval: %', SQLERRM;
    RETURN jsonb_build_object(
      'success', false,
      'error', SQLERRM
    );
END;
$$;

COMMENT ON FUNCTION public.submit_rate_card_for_approval(uuid, jsonb) IS 'Submits a rate card for approval. The caller must belong to the account that owns the card (partner, vendor, LSP-assigned) or hold rate_cards.manage on it (own-account card). Decided approvals are kept; only pending ones are replaced.';

-- update_rate_card_approvers. Previous body: 20251209114721_fix_vendor_manage_approvers_permission.sql.
-- Same permission branches. Changed here: "no such card" and "not yours" are one refusal; the card is
-- locked first; the card must be awaiting a decision; only PENDING approvals are replaced, decided
-- ones are kept; the caller's is_final is ignored. See the header, item 5.
CREATE OR REPLACE FUNCTION public.update_rate_card_approvers(
  p_rate_card_id uuid,
  p_approvers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_account_id uuid;
  v_vendor_relationship_id uuid;
  v_partner_relationship_id uuid;
  v_vendor_account_id uuid;
  v_result jsonb;
  v_approver jsonb;
  v_rank bigint;
  v_base integer;
  v_user_id uuid;
  v_token uuid;
  v_current_user uuid;
  v_is_lsp_assigned boolean;
  v_allowed boolean;
  v_card_status text;
BEGIN
  v_current_user := auth.uid();

  -- Get rate card details
  SELECT
    account_id,
    vendor_relationship_id,
    partner_relationship_id,
    vendor_account_id,
    CASE
      WHEN vendor_relationship_id IS NULL AND vendor_account_id IS NOT NULL
      THEN true
      ELSE false
    END as is_lsp_assigned
  INTO v_account_id, v_vendor_relationship_id, v_partner_relationship_id, v_vendor_account_id, v_is_lsp_assigned
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  v_allowed := false;
  IF FOUND AND v_current_user IS NOT NULL THEN
    -- Check permissions based on rate card type
    -- Partner cards: user must be the partner
    IF v_partner_relationship_id IS NOT NULL THEN
      v_allowed := EXISTS (
        SELECT 1 FROM public.partner_relationships
        WHERE id = v_partner_relationship_id
        AND partner_user_id = v_current_user
      ) OR public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions);
    -- Vendor cards: user must be from vendor account
    ELSIF v_vendor_relationship_id IS NOT NULL THEN
      v_allowed := (
        -- Shipper with manage permission
        public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions)
        OR
        -- Vendor who owns the rate card (check both team and personal accounts)
        EXISTS (
          SELECT 1
          FROM public.vendor_relationships vr
          LEFT JOIN public.accounts_memberships am ON am.account_id = vr.vendor_account_id
          LEFT JOIN public.accounts a ON a.id = vr.vendor_account_id
          WHERE vr.id = v_vendor_relationship_id
          AND (
            -- Either user is a member of the vendor account (team accounts)
            am.user_id = v_current_user
            OR
            -- Or user is the primary owner of the vendor account (personal accounts)
            a.primary_owner_user_id = v_current_user
          )
        )
      );
    -- LSP-assigned cards: user must be from LSP account or the assigned vendor
    ELSIF v_is_lsp_assigned THEN
      v_allowed := (
        -- LSP/Shipper with manage permission
        public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions)
        OR
        -- Vendor who is assigned to this rate card (check both team and personal accounts)
        EXISTS (
          SELECT 1 FROM public.accounts a
          LEFT JOIN public.accounts_memberships am ON am.account_id = a.id
          WHERE a.id = v_vendor_account_id
          AND (
            am.user_id = v_current_user
            OR
            a.primary_owner_user_id = v_current_user
          )
        )
      );
    ELSE
      -- For rate cards without vendor relationship, check shipper permission
      v_allowed := public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions);
    END IF;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
  END IF;

  -- LOCK ORDER: the card first, then its approval rows.
  SELECT rc.approval_status
  INTO v_card_status
  FROM public.rate_cards rc
  WHERE rc.id = p_rate_card_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
  END IF;

  -- Approvers are changed only while the card is awaiting a decision. A rejected card (the round is
  -- closed) is submitted again instead, which starts a new round; an approved, archived or draft card
  -- has nothing to change.
  IF v_card_status IS NULL OR v_card_status NOT IN ('submitted', 'under_review', 'pending_approval') THEN
    RAISE EXCEPTION 'Approvers cannot be changed for a rate card in its current state';
  END IF;

  -- Replace the PENDING approvals only; approved, rejected and expired rows are kept and never renumbered.
  DELETE FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id
  AND approval_status = 'pending';

  SELECT COALESCE(MAX(approval_sequence), 0)
  INTO v_base
  FROM public.rate_card_approvals
  WHERE rate_card_id = p_rate_card_id;

  -- Insert new approvers, numbered after the highest decided sequence in the caller's order
  FOR v_approver, v_rank IN
    SELECT e.value,
           dense_rank() OVER (ORDER BY COALESCE((e.value->>'sequence')::integer, 1))
    FROM jsonb_array_elements(p_approvers) AS e
  LOOP
    v_token := extensions.uuid_generate_v4();

    -- Try to find user by email
    SELECT id INTO v_user_id
    FROM auth.users
    WHERE email = v_approver->>'email';

    INSERT INTO public.rate_card_approvals (
      rate_card_id,
      account_id,
      approver_email,
      approver_name,
      approval_role,
      approval_sequence,
      is_final_approver,
      approval_status,
      approval_token,
      approver_user_id,
      token_expires_at,
      created_at,
      created_by
    ) VALUES (
      p_rate_card_id,
      v_account_id,
      v_approver->>'email',
      v_approver->>'name',
      v_approver->>'role',
      v_base + v_rank::integer,
      false,
      'pending',
      v_token,
      v_user_id,
      NOW() + INTERVAL '7 days',
      now(),
      v_current_user
    );
  END LOOP;

  -- The last pending sequence is the final one (stored for display only)
  UPDATE public.rate_card_approvals
  SET is_final_approver = (approval_sequence = (
    SELECT MAX(o.approval_sequence) FROM public.rate_card_approvals o WHERE o.rate_card_id = p_rate_card_id))
  WHERE rate_card_id = p_rate_card_id
  AND approval_status = 'pending';

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'rate_card_id', p_rate_card_id,
    'approvers_updated', jsonb_array_length(p_approvers)
  );

  RETURN v_result;

EXCEPTION
  WHEN OTHERS THEN
    -- Log error and return failure
    RAISE WARNING 'Error in update_rate_card_approvers: %', SQLERRM;
    RETURN jsonb_build_object(
      'success', false,
      'message', SQLERRM
    );
END;
$$;

COMMENT ON FUNCTION public.update_rate_card_approvers(uuid, jsonb) IS 'Replaces the pending approvers of a rate card that is awaiting a decision. Decided approvals are kept. Same permission branches as before.';

-- reissue_rate_card_approval_token: the one remedy for a pending approval whose link has expired,
-- now that decided approvals are no longer erased. For a holder of rate_cards.manage on the card's
-- account, on a card that is awaiting a decision, it gives ONE pending approval a new token and a new
-- seven day expiry; the old token stops working. It does not return the token and it does not send
-- it: THE CALLER MUST DELIVER THE NEW TOKEN to the approver (no email_queue row is written here, and
-- no app code calls this function yet).
CREATE OR REPLACE FUNCTION public.reissue_rate_card_approval_token(p_approval_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_current_user uuid;
  v_card_id uuid;
  v_account_id uuid;
  v_card_status text;
  v_expires timestamptz;
BEGIN
  v_current_user := auth.uid();

  SELECT a.rate_card_id, rc.account_id
  INTO v_card_id, v_account_id
  FROM public.rate_card_approvals a
  JOIN public.rate_cards rc ON rc.id = a.rate_card_id
  WHERE a.id = p_approval_id;

  -- "no such approval" and "not yours" are one refusal
  IF NOT FOUND
     OR v_current_user IS NULL
     OR NOT public.has_permission(v_current_user, v_account_id, 'rate_cards.manage'::public.app_permissions) THEN
    RAISE EXCEPTION 'You do not have permission to manage approvers for this rate card';
  END IF;

  -- LOCK ORDER: the card first, then the approval row.
  SELECT rc.approval_status
  INTO v_card_status
  FROM public.rate_cards rc
  WHERE rc.id = v_card_id
  FOR UPDATE;

  IF NOT FOUND OR v_card_status IS NULL
     OR v_card_status NOT IN ('submitted', 'under_review', 'pending_approval') THEN
    RAISE EXCEPTION 'Approvers cannot be changed for a rate card in its current state';
  END IF;

  UPDATE public.rate_card_approvals
  SET approval_token = extensions.uuid_generate_v4(),
      token_expires_at = NOW() + INTERVAL '7 days',
      updated_at = now(),
      updated_by = v_current_user
  WHERE id = p_approval_id
  AND approval_status = 'pending'
  RETURNING token_expires_at INTO v_expires;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a pending approval can be reissued';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'approval_id', p_approval_id,
    'token_expires_at', v_expires
  );
EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', SQLERRM
    );
END;
$$;

COMMENT ON FUNCTION public.reissue_rate_card_approval_token(uuid) IS 'Gives one pending rate card approval a new token and a new seven day expiry. Needs rate_cards.manage on the card''s account. The old token stops working. The new token is neither returned nor sent: the caller must deliver it. EXECUTE is service_role only until a caller exists.';

-- The round-closing trigger (header, item 6).
CREATE OR REPLACE FUNCTION public.rate_card_close_round()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.rate_card_approvals
  SET approval_status = 'expired',
      updated_at = now()
  WHERE rate_card_id = NEW.id
  AND approval_status = 'pending';

  RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.rate_card_close_round() IS 'Trigger function: when a rate card leaves an awaiting state for rejected, approved, archived or draft, its still-pending approvals are marked expired (kept as history).';

DROP TRIGGER IF EXISTS rate_cards_close_approval_round ON public.rate_cards;
CREATE TRIGGER rate_cards_close_approval_round
  AFTER UPDATE OF approval_status ON public.rate_cards
  FOR EACH ROW
  WHEN (
    OLD.approval_status IN ('submitted', 'under_review', 'pending_approval')
    AND (
      NEW.approval_status IS NULL
      OR NEW.approval_status NOT IN ('submitted', 'under_review', 'pending_approval')
    )
  )
  EXECUTE FUNCTION public.rate_card_close_round();

REVOKE ALL ON FUNCTION public.rate_card_close_round() FROM PUBLIC, anon, authenticated;

-- BACKFILL, run once when this migration is applied (idempotent: a second run finds nothing). The
-- trigger above acts only on future status changes. A pending approval that already exists on a card
-- that is not awaiting a decision (a rejection before this deploy left later approvers' rows pending,
-- or the expiry job's second request failed) would otherwise stay live: if the app set the card back
-- to submitted, that old link would pass every check and approve the card over the rejection. Those
-- rows are marked expired. Nothing is deleted, a card with a NULL status counts as not awaiting, and
-- rows of cards that are awaiting a decision are left pending, with one exception: a pending row
-- that was created BEFORE a rejection on the same card (rejected row's approved_at is later than the
-- pending row's created_at) belongs to the round that rejection closed, even if the card has since
-- been set back to an awaiting state. A round that starts after a rejection creates its rows after
-- it, so a live round is never caught, which is also why a later re-run changes nothing.
UPDATE public.rate_card_approvals a
SET approval_status = 'expired',
    updated_at = now()
WHERE a.approval_status = 'pending'
AND (
  NOT EXISTS (
    SELECT 1
    FROM public.rate_cards rc
    WHERE rc.id = a.rate_card_id
    AND rc.approval_status IN ('submitted', 'under_review', 'pending_approval')
  )
  OR EXISTS (
    SELECT 1
    FROM public.rate_card_approvals r
    WHERE r.rate_card_id = a.rate_card_id
    AND r.approval_status = 'rejected'
    AND r.approved_at > a.created_at
  )
);

-- Grants. Every overload by name, so one left over from a hand-applied change is closed too.
DO $do$
DECLARE
  v_fn regprocedure;
BEGIN
  FOR v_fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'process_rate_card_approval'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_fn);
  END LOOP;

  FOR v_fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
    AND p.proname IN ('submit_rate_card_for_approval', 'update_rate_card_approvers',
                      'get_rate_card_for_approval')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', v_fn);
  END LOOP;

  -- The reissue function sends nothing and has no caller yet (item 5 of the header): service_role only.
  FOR v_fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'reissue_rate_card_approval_token'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_fn);
  END LOOP;
END
$do$;
