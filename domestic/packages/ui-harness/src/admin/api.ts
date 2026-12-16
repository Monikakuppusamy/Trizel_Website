/**
 * The administration screens' only data path: the demo API on 8797, called as a real authenticated
 * session (RLS in force server-side). Vite proxies /auth, /plt and /rpt to it, so this file has no
 * base URL and no mock anywhere.
 *
 * DEMO ONLY: sign-in is field_personas username + secret (Supabase Auth replaces it on landing,
 * T-1602). The token lives in memory for the tab's lifetime, never in localStorage.
 *
 * Note what `signIn` returns and what `whoami` returns. The first is what the DEMO table said; the
 * second is what the PLATFORM says. The screens show both, because two answers to one question is
 * exactly the state this lane was built to end, and hiding one of them would hide the fix.
 */
// The auth client (tokens, refresh, sign-out) is shared by all five desk surfaces: ../shell/session.ts.
// These names are re-exported so no screen import changes.
import { ApiError, authedFetch } from '../shell/session';
export { ApiError, authedFetch, authHeaders, signIn, signOut, currentSession, onSessionExpired } from '../shell/session';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await authedFetch(path, init);
  if (!r.ok) {
    const body = await r.json().catch(() => ({} as any));
    throw new ApiError(body.message ?? `The server could not load ${path}.`, r.status);
  }
  return r.json() as Promise<T>;
}

/* ── shapes ───────────────────────────────────────────────────────────── */

export interface Authority {
  account_role: string;
  persona: string | null;
  accepted_personas: string[];
  permissions: string[];
}
export interface WhoAmI {
  name: string; user_id: string; account_id: string;
  demo_persona: string;
  platform: Authority | null;
  agrees: boolean;
  /** null when this seat does not hold members.manage or roles.manage on the account (dom114): the
   *  census was NOT asked for, which is a different answer from an empty one. */
  drift_on_this_account: Array<{ display_name: string; persona: string; account_role: string | null; problem: string }> | null;
}

export interface DomesticRole {
  role_name: string; display_name: string; client_source: string;
  surface: 'mobile' | 'desktop' | 'both';
  persona: string | null; sees_cost: boolean; sees_gp: boolean;
  hierarchy_level: number; permissions: string[];
}
export interface RolesPage {
  domestic: DomesticRole[];
  all_roles: Array<{ role_name: string; hierarchy_level: number; display_name: string | null; surface: string | null; permissions: string[] }>;
  members: Array<{ account_role: string; people: number; names: string[] }>;
}

export interface MemberRow {
  user_id: string; email: string | null; display_name: string;
  account_role: string; hierarchy_level: number; role_display_name: string | null;
  persona: string | null; accepted_personas: string[] | null; persona_agrees: boolean;
  permission_count: number; is_primary_owner: boolean; is_self: boolean;
  can_action: boolean; cannot_action_because: string | null; member_since: string;
}
export interface AssignableRole {
  role_name: string; hierarchy_level: number; display_name: string;
  client_source: string | null; surface: string | null; is_domestic: boolean;
  permission_count: number; people: number; assignable: boolean; reason: string;
}
export interface MembersPage {
  account_id: string; members: MemberRow[]; roles: AssignableRole[];
  domestic_roles: string[]; can_invite: boolean;
}
export interface Invitation {
  id: number; email: string; role: string; role_display: string; hierarchy_level: number;
  invited_by: string; created_at: string; expires_at: string; is_expired: boolean;
}
export interface AuditEntry {
  id: string; action: 'role_changed' | 'invited' | 'invite_revoked';
  from_role: string | null; to_role: string | null; target_email: string | null;
  note: string | null; occurred_at: string; actor: string; target: string;
}

export interface ReferenceData {
  airports: Array<{ id: string; location_code: string; description: string | null; city_name: string | null; state_province: string | null; is_active: boolean }>;
  states: string[];
  cities: Array<{ city_name: string; state_province: string | null; location_codes: string[]; airport_codes: string[] }>;
  charge_codes: Array<{ id: string; charge_code: string; display_name: string; sac_code: string | null; gst_rate_pct: number; is_disbursement: boolean; is_active: boolean; sort_order: number }>;
  weight_brackets: Array<{ id: string; bracket_name: string | null; weight_from_kg: number; weight_to_kg: number | null; rate_paise: number; minimum_charge_paise: number | null; is_active: boolean; side: 'sell' | 'buy' }>;
  can_manage: boolean;
}

export interface NotificationSettings {
  settings_owner: 'ops_managed' | 'customer_editable';
  can_manage: boolean;
  customers: Array<{
    customer_id: string; customer_code: string; customer_name: string;
    contacts: Array<{ id: string; kind: string; name: string; email: string | null; is_default: boolean; is_active: boolean }>;
    configs: Array<{ event_type: string; client_label: string | null; our_label: string; client_ref: string | null; on_client_list: boolean; channel: string; id: string | null; enabled: boolean; configured: boolean; contact_ids: string[] }>;
  }>;
  unavailable_channels: Array<{ channel: string; reason: string }>;
}

export interface VendorRow {
  vendor_id: string; vendor_code: string; vendor_name: string; category: string;
  contact_email: string | null; gstin: string | null; is_active: boolean;
  rate_count: number; rates_current: number; rates_expired: number; rates_future: number;
  earliest_from: string | null; latest_to: string | null;
}
export interface VendorDetail {
  vendor: { vendor_id: string; vendor_code: string; vendor_name: string; category: string; contact_email: string | null; contact_phone: string | null; gstin: string | null; is_active: boolean; notes: string | null };
  rates: Array<{
    rate_id: string; cost_code: string; mode: string | null; rate_basis: string;
    rate_paise: number | null; percent_bp: number | null; percent_of_cost_code: string | null;
    minimum_charge_paise: number | null; currency: string;
    effective_from: string; effective_to: string | null; is_active: boolean;
    window_state: 'current' | 'future' | 'expired' | 'inactive';
    origin_code: string | null; destination_code: string | null;
    contract_reference: string | null; bracket_count: number;
  }>;
}

/* ── calls ────────────────────────────────────────────────────────────── */

export const whoami = () => call<WhoAmI>('/plt/whoami');
export const getRoles = () => call<RolesPage>('/plt/roles');
export const getReference = () => call<ReferenceData>('/plt/reference');
export const getNotifications = () => call<NotificationSettings>('/plt/notification-settings');
export const getVendors = (category?: string) =>
  call<{ count: number; vendors: VendorRow[] }>(`/plt/vendors${category ? `?category=${encodeURIComponent(category)}` : ''}`);
export const getVendor = (id: string) => call<VendorDetail>(`/plt/vendors/${id}`);

export const upsertAirport = (b: { location_code: string; description?: string; city_name?: string; state_province?: string; is_active?: boolean }) =>
  call<{ id: string; location_code: string; created: boolean }>('/plt/reference/airports', { method: 'POST', body: JSON.stringify(b) });

export const upsertChargeCode = (b: { charge_code: string; display_name: string; sac_code?: string | null; gst_rate_pct: number; is_disbursement?: boolean; is_active?: boolean; sort_order?: number }) =>
  call<ReferenceData['charge_codes'][number]>('/plt/reference/charge-codes', { method: 'POST', body: JSON.stringify(b) });

export const editBracket = (b: { id: string; rate_paise?: number; minimum_charge_paise?: number | null; bracket_name?: string; is_active?: boolean }) =>
  call<ReferenceData['weight_brackets'][number]>('/plt/reference/brackets', { method: 'POST', body: JSON.stringify(b) });

export const setNotificationConfig = (b: { customer_id: string; event_type: string; channel: string; enabled: boolean; contact_ids?: string[] }) =>
  call<{ id: string; enabled: boolean }>('/plt/notification-settings', { method: 'POST', body: JSON.stringify(b) });

export const setRateWindow = (vendorId: string, b: { rate_id: string; effective_from?: string | null; effective_to?: string | null; is_active?: boolean }) =>
  call<{ rate: unknown }>(`/plt/vendors/${vendorId}`, { method: 'PATCH', body: JSON.stringify(b) });

/* ── AT-PLT-013 · people and seats ────────────────────────────────────── */

export const getMembers = () => call<MembersPage>('/rol/members');
export const getInvitations = () => call<{ count: number; invitations: Invitation[] }>('/rol/invitations');
export const getAudit = () => call<{ count: number; entries: AuditEntry[] }>('/rol/audit');

export const setMemberRole = (userId: string, role: string, note?: string) =>
  call<{ user_id: string; display_name: string; from_role: string; to_role: string;
         persona_before: string | null; persona_after: string | null; audit_id: string }>(
    '/rol/members/role', { method: 'POST', body: JSON.stringify({ user_id: userId, role, note }) });

/** No token comes back: it is a credential (dom135). The invitation is created here; the platform's Members page sends the link, with Resend. */
export const inviteMember = (email: string, role: string, note?: string) =>
  call<{ id: number; email: string; role: string; role_display: string; persona: string | null;
         expires_at: string; audit_id: string }>(
    '/rol/invitations', { method: 'POST', body: JSON.stringify({ email, role, note }) });

export const revokeInvitation = (id: number) =>
  call<{ id: number; email: string; role: string }>(
    '/rol/invitations/revoke', { method: 'POST', body: JSON.stringify({ id }) });

/** Paise are integers everywhere in this build (FIN found floating point cannot hold money). */
export const rupees = (paise: number | null | undefined) =>
  paise === null || paise === undefined ? '·' : (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ── AT-PLTX-008 · tenant settings ────────────────────────────────────── */

/**
 * One registered configuration key, as the SERVER assembled it from
 * packages/domain/src/settingsConfig.ts. Nothing on this screen is a form field someone typed:
 * `group`, `label`, `control` and `options` all arrive from the registry, so registering a key
 * anywhere in the domain package makes it appear here with no edit to this file.
 */
export interface SettingKey {
  key: string;
  group: string;
  label: string;
  control: 'text' | 'textarea' | 'number' | 'boolean' | 'select';
  options: string[] | null;
  unit: string | null;
  /** The docs/14 demo assumption this key is the swap point for, when it is one. */
  assumption: string | null;
  /** Read with getRequired: removing the stored row makes a caller throw, not fall back. */
  required: boolean;
  scope: 'tenant' | 'customer';
  description: string;
  default_value: unknown;
  read_only?: boolean;
  registered: true;
  stored: boolean;
  value: unknown;
  effective_value: unknown;
  on_default: boolean;
  updated_at: string | null;
  updated_by_name: string | null;
}

export interface SupplierIdentity {
  legal_name: string | null; address: string | null; city: string | null; pin: string | null;
  state: string | null; gstin: string | null; pan: string | null; cin: string | null;
  lut_number: string | null; email: string | null; bank_details: string | null;
  is_configured: boolean;
  identifiers_verified: boolean;
  placeholder_fields: string[];
  is_placeholder: boolean;
  show_placeholder_banner: boolean;
  swap_point: string;
}

export interface SettingsPage {
  account_id: string;
  can_manage: boolean;
  read_only_keys: string[];
  counts: { registered: number; stored: number; unregistered: number; customer_overrides: number; on_default: number };
  groups: Array<{ group: string; keys: SettingKey[] }>;
  /** Stored rows no module registered. Shown, never filtered out - an undeclared key is a finding. */
  unregistered: Array<{ key: string; value: unknown; updated_at: string | null; updated_by_name: string | null }>;
  supplier: SupplierIdentity;
}

export const getSettings = () => call<SettingsPage>('/cfg/settings');

export const setSetting = (key: string, value: unknown) =>
  call<{ key: string; value: unknown; updated_at: string; updated_by_name: string | null }>(
    '/cfg/settings', { method: 'POST', body: JSON.stringify({ key, value }) });

export const unsetSetting = (key: string) =>
  call<{ key: string; removed: boolean; now_using: unknown; required: boolean }>(
    `/cfg/settings?key=${encodeURIComponent(key)}`, { method: 'DELETE' });

/* ── AT-OPS-015 · the fleet ────────────────────────────────────────────── */

/**
 * One driver, with all THREE tables' answers about the same human side by side. That is the shape
 * on purpose: `drivers` is what the person is to operations, `field_personas` is the demo handset
 * identity, and `accounts_memberships` is the authority the other two answer to. Showing one of
 * them and hiding the rest is how a person ends up half-deleted.
 */
export interface FleetDriver {
  driver_id: string; full_name: string; phone: string; licence_number: string | null; is_active: boolean;
  user_id: string | null; email: string | null;
  account_role: string | null; role_display: string | null;
  persona: string | null; persona_phone: string | null; persona_active: boolean | null; demo_username: string | null;
  lorry_receipts: number; transport_legs: number; documents_signed: number; events_recorded: number;
  history_total: number; may_delete: boolean;
  problems: string[];
}
export interface FleetVehicle {
  vehicle_id: string; vehicle_number: string; vehicle_type: string | null; is_active: boolean;
  lorry_receipts: number; transport_legs: number; history_total: number; may_delete: boolean;
}
export interface FleetCandidate {
  user_id: string; email: string | null; display_name: string;
  account_role: string; persona: string | null; already_linked: boolean; linked_to: string | null;
}
export interface FleetDrift {
  account_id: string; driver_id: string | null; user_id: string | null;
  who: string; problem: string; detail: string;
}
export interface FleetPage {
  account_id: string;
  drivers: FleetDriver[];
  vehicles: FleetVehicle[];
  candidates: FleetCandidate[];
  /** Returned WHOLE and not only per driver: the worst shape has no drivers row to hang off. */
  drift: FleetDrift[];
  can_manage: boolean;
  can_manage_identity: boolean;
}

export const getFleet = () => call<FleetPage>('/flt/fleet');

// `| undefined`: the Fleet form passes `x || undefined` and JSON.stringify drops the key. See the
// note above createCustomer in cusApi.ts.
export const createDriver = (b: { full_name: string; phone: string; licence_number?: string | undefined }) =>
  call<FleetDriver>('/flt/drivers', { method: 'POST', body: JSON.stringify(b) });

export const updateDriver = (b: { driver_id: string; full_name?: string; phone?: string; licence_number?: string | null }) =>
  call<FleetDriver>('/flt/drivers/update', { method: 'POST', body: JSON.stringify(b) });

export const setDriverActive = (driver_id: string, is_active: boolean) =>
  call<{ driver_id: string; full_name: string; is_active: boolean; persona_active: boolean | null;
         handset_disabled: boolean; history_total: number }>(
    '/flt/drivers/active', { method: 'POST', body: JSON.stringify({ driver_id, is_active }) });

/** THE ONE TRANSACTION: the driver record, the handset identity and the seat, or none of them. */
export const linkDriverLogin = (driver_id: string, user_id: string) =>
  call<{ driver_id: string; full_name: string; user_id: string; account_role: string;
         persona: string; persona_created: boolean; phone_aligned: boolean }>(
    '/flt/drivers/login', { method: 'POST', body: JSON.stringify({ driver_id, user_id }) });

export const unlinkDriverLogin = (driver_id: string) =>
  call<{ driver_id: string; full_name: string; persona_retired: boolean }>(
    '/flt/drivers/login/remove', { method: 'POST', body: JSON.stringify({ driver_id }) });

export const createVehicle = (b: { vehicle_number: string; vehicle_type?: string | undefined }) =>
  call<FleetVehicle>('/flt/vehicles', { method: 'POST', body: JSON.stringify(b) });

export const updateVehicle = (b: { vehicle_id: string; vehicle_number?: string; vehicle_type?: string | null }) =>
  call<FleetVehicle>('/flt/vehicles/update', { method: 'POST', body: JSON.stringify(b) });

export const setVehicleActive = (vehicle_id: string, is_active: boolean) =>
  call<FleetVehicle>('/flt/vehicles/active', { method: 'POST', body: JSON.stringify({ vehicle_id, is_active }) });
