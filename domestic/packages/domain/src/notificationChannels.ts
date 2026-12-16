/**
 * The delivery channels a notification can take, in ONE place.
 *
 * Why this file exists. The channel list used to be written out by hand in five places: the
 * adapter message type, the processor's recipient row, its dispatch insert, its recipient resolver,
 * and a zod enum inside the PRE_ALERT_SENT payload contract. Adding WhatsApp meant finding all
 * five, and the one nobody found would not have failed loudly. The send pass chose its adapter with
 * `channel === 'email' ? adapters.email : adapters.in_app`, so a third channel would have been
 * handed to the in-app sink and recorded as SENT. Everything now derives from this list, and the
 * send pass no longer has a fall-through.
 *
 * It mirrors the database enum `public.notification_channel`. The platform created `in_app` and
 * `email` (it is the platform's own enum, shared with its `notifications` table) and migration 107
 * added `whatsapp`. A database-backed test compares the two, so they cannot drift apart.
 */
export const NOTIFICATION_CHANNELS = ['email', 'in_app', 'whatsapp'] as const;

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const isNotificationChannel = (value: unknown): value is NotificationChannel =>
  typeof value === 'string' && (NOTIFICATION_CHANNELS as readonly string[]).includes(value);
