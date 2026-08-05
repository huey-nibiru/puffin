import {
  pgTable,
  text,
  timestamp,
  integer,
  primaryKey,
  uuid,
  boolean,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";

/* ─────────────────────────────────────────────
   Auth.js tables — from @auth/drizzle-adapter's
   published schema. Kept verbatim so future
   next-auth updates line up cleanly.
   ───────────────────────────────────────────── */

export const users = pgTable("users", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: text("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationTokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

/* ─────────────────────────────────────────────
   Tenant model. Named `tenants` — not `accounts` —
   to avoid colliding with Auth.js's provider-link
   table above.
   ───────────────────────────────────────────── */

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  shopifyDomain: text("shopify_domain"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/* Membership joins a Google-signed-in user to a tenant with a role.
   Invite-only: a row must already exist for that email before sign-in
   succeeds. Sign-in never creates a membership. */
export const memberships = pgTable(
  "memberships",
  {
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    role: text("role").notNull(),                          // 'owner' | 'agent'
    approvalLimitCents: integer("approval_limit_cents"),   // null for owner
    invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
    invitedAt: timestamp("invited_at", { withTimezone: true }).defaultNow().notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.tenantId] })],
);

/* Pending invites — a membership row keyed on email for people who
   haven't signed in yet. On first successful Google sign-in whose
   verified email matches, this row's user_id is filled in and it
   becomes an active membership. */
export const pendingInvites = pgTable("pending_invites", {
  email: text("email").primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  approvalLimitCents: integer("approval_limit_cents"),
  invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
  invitedAt: timestamp("invited_at", { withTimezone: true }).defaultNow().notNull(),
});
