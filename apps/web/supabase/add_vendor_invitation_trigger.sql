-- Run this SQL in Supabase Studio (SQL Editor) to add the vendor_invitations webhook trigger

drop trigger if exists "vendor_invitations_insert" on "public"."vendor_invitations";

create trigger "vendor_invitations_insert"
    after insert
    on "public"."vendor_invitations"
    for each row
execute function "supabase_functions"."http_request"(
        'http://host.docker.internal:3000/api/db/webhook',
        'POST',
        '{"Content-Type":"application/json", "X-Supabase-Event-Signature":"WEBHOOKSECRET"}',
        '{}',
        '5000'
);
