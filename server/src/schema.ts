// ============================================================================
// VeriPeers — database schema (Drizzle / SQLite)
// ============================================================================
// Read this first if you are a VeriPeers developer:
//
// DATA MODEL OVERVIEW
// -------------------
// The product is a three-sided verified graph: Founders, Mentors, Mentees.
//
//   users            — login accounts (email + password hash). One row per
//                      person. `role` is chosen at sign-up and drives which
//                      VPID prefix they get and which actions they may take.
//                      A fourth role, "Admin" (staff), is never chosen at
//                      sign-up and has NO profiles row — see the role
//                      column comment. Admin actions live in actions.ts §17.
//   profiles         — the public professional identity for a user, 1:1 with
//                      users. Holds the VPID, sector/city (directory filters),
//                      and the verification record (what was checked, what
//                      was NOT checked, when, and the status). Verification
//                      transparency is a product requirement (Strategy §1.4
//                      D1): a VPID page must show checked AND not-checked
//                      lists, so both are stored explicitly as JSON arrays.
//   problems         — Founder Problem Discovery, the centre of the product
//                      (Strategy §3.1). A problem moves:
//                        open → (responses arrive) → intro accepted →
//                        outcome marked: resolved / in_progress / not_resolved
//                      `status` carries that lifecycle; `outcomeNote` is the
//                      founder's closing note. The outcome graph built from
//                      these rows is the long-term moat — never delete rows.
//   responses        — one person's answer to a problem. When the problem
//                      owner accepts a response, `isIntroAccepted` flips to 1
//                      and that acceptance IS the "intro" in the
//                      problem → response → intro → outcome chain.
//   communities      — the 3 official broadcast communities plus specialised
//                      communities created by verified Founders/Mentors.
//   communityMembers — join table (who belongs to which community).
//   mentorOffers     — a mentor's bookable offer: availability text, a 1:1
//                      call price and a mentorship-package price (two bands,
//                      see the pricing note on the sessions table).
//   sessions         — a booking request against a mentor offer and its
//                      lifecycle: requested → accepted / declined → completed,
//                      or no_show (an accepted session one side did not attend
//                      — feeds the accountability metrics, see actions.ts).
//   clinics          — Problem Clinics: a problem converted into a scheduled
//                      group session. Panel = up to 3 verified responders
//                      (clinicPanelists); observers register a seat
//                      (clinicRegistrations). Completing a clinic writes its
//                      outcome back onto the original problem row.
//   reviews          — outcome-verified reviews. A review row can only exist
//                      when a completed chain links reviewer and reviewee
//                      (an accepted intro on a problem, or a completed
//                      session); `outcomeLabel` stores the linked outcome
//                      text shown with the review ("Helped resolve: …").
//                      There are deliberately no free-floating testimonials.
//
// DERIVED RECORDS (not tables): the Outcome Record, the Accountability
// metrics and the Help Score shown on profiles are COMPUTED from problems /
// responses / sessions on every read (see computeStatsMap in actions.ts).
// They are never stored, so they can never drift from the underlying chain.
//   notifications    — in-app notifications (response received, intro
//                      accepted, session accepted/declined, community join).
//   communityPosts   — discussion inside specialised communities (edit
//                      v6): member posts + one level of replies.
//   conversations /  — "talk in personal" (edit v6): one thread per pair
//   directMessages     of members; is_read drives the unread badges.
//   problemRooms /   — THE uncopyable core (edit v6): auto-created when an
//   roomMessages       intro is accepted; checklist + two-sided outcome
//                      confirmation; closing a room writes its outcome
//                      onto the problem row (the signed outcome data).
//   meta             — tiny key/value table: the demo-seed guard flag and the
//                      per-role VPID sequence counters (see actions.ts,
//                      `nextVpid`, for why counters live here).
//
// `isDemo` flags seed rows. Demo data is labelled in the UI everywhere it
// appears and must never be mixed into headline counts without the label.
// ============================================================================

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  // MVP auth: SHA-256 hash of the password (see hashPassword in actions.ts).
  // Developers: swap for OAuth (Google) + a proper password KDF before any
  // public launch — the strategy's anti-spam plan prefers Google OAuth.
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  // ADMIN (admin edit): a fourth value, "Admin", exists alongside the
  // three member roles. An admin is VeriPeers staff, NOT a member: the
  // account has NO row in `profiles` (no VPID of its own), so it can
  // never appear in the directory, matching, the leaderboard or a
  // community — every one of those lists is built from profiles. Admin
  // accounts are created only by the guarded demo seed (seedAdminDemo)
  // or, in production, directly by the company — never by sign-up
  // (the signUp request schema accepts only the three member roles).
  role: text("role", { enum: ["Founder", "Mentor", "Mentee", "Admin"] }).notNull(),
  // Account security (safety v2 edit): the last successful sign-in, shown
  // in the dashboard ("Last sign-in: …"), and a session version that
  // "Sign out everywhere" bumps — any stored session carrying an older
  // version is signed out by the client (checkSession action).
  lastSignInAt: integer("last_sign_in_at", { mode: "timestamp_ms" }),
  sessionVersion: integer("session_version").notNull().default(1),
  // ACCOUNT DELETION (production-hardening edit, §15 in actions.ts):
  // 1 once the member has deleted their account. The row is KEPT (the
  // VPID must still resolve on the public Verify page as "Deleted", and
  // both-confirmed outcomes stay as anonymised counts), but the row is
  // anonymised in place: name becomes "Verified member (deleted)", the
  // email becomes a non-routable deleted-<id> address, and the password
  // hash is replaced with a hash of a random value nobody knows.
  isDeleted: integer("is_deleted").notNull().default(0),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const profiles = sqliteTable("profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .unique()
    .references(() => users.id),
  // VPID — VeriPeers Professional Identity, e.g. CN-MTR-2026-000001.
  // Format: CN-<role code>-<year>-<6-digit per-role sequence>. Generated once
  // at profile creation by nextVpid() in actions.ts and never changed.
  vpid: text("vpid").notNull().unique(),
  headline: text("headline").notNull().default(""),
  sector: text("sector").notNull().default(""),
  city: text("city").notNull().default(""),
  bio: text("bio").notNull().default(""),
  skills: text("skills").notNull().default(""), // comma-separated, free text
  // Sign-up wizard step 2 ("About you", edit v6): the member's college or
  // company, and — in their own words — what they need (Mentees/Founders)
  // or what they can help with (Mentors). Plain recorded declarations.
  affiliation: text("affiliation").notNull().default(""),
  needText: text("need_text").notNull().default(""),
  // Sign-up wizard step 3 ("Verification", edit v6): a document / registry
  // reference the member typed in themselves (e.g. a CIN, a college ID
  // number). It is RECORDED for manual review — the app never claims it was
  // auto-verified against MCA/DPIIT or any registry. Shown on the receipt
  // as "recorded, manual review".
  docRef: text("doc_ref").notNull().default(""),
  // Verification record. `verificationStatus` is deliberately modest wording:
  // "Basic checks complete" — the MVP performs identity/profile checks only.
  // Registry checks (MCA/DPIIT/employer) are NOT automated in the MVP, so
  // they appear in `notCheckedJson`, never in `checkedJson`. Do not add a
  // check to `checkedJson` until the code actually performs it.
  // SAFETY V2 (this edit) — member-chosen privacy + age + review flags.
  // msgPrivacy: who may send this member a Message Request —
  //   "verified" (default) | "founders_mentors" | "communities" | "nobody".
  //   Enforced in startConversation for non-connected pairs only; people
  //   already connected can always continue an existing conversation.
  // visibility: who may see the full public profile —
  //   "public" (default for Founders/Mentors) | "members" (default for
  //   Mentees) | "private" (only people connected with me). Enforced in
  //   listDirectory / getProfile / verifyVpid by redacting the member
  //   payload to initials + role + city + VPID status + receipt summary.
  // isYoung: 1 = Young Mentee (under 18 at sign-up). Young Mentees cannot
  //   receive Message Requests from strangers at all — 1:1 chat is only
  //   with a mentor they have a booked session with (startConversation).
  // underReview: 1 = flagged "Possible impersonation — review" because the
  //   name is very similar to an existing Verified profile. Cleared when
  //   the Trust Shield report is decided (resolveReport).
  msgPrivacy: text("msg_privacy").notNull().default("verified"),
  visibility: text("visibility").notNull().default("public"),
  isYoung: integer("is_young").notNull().default(0),
  underReview: integer("under_review").notNull().default(0),
  // ACCOUNT DELETION (production-hardening edit): when the member deleted
  // their account. The public Verify page shows ONLY this date on the
  // receipt ("Account deleted by the member") — no personal details.
  // verificationStatus becomes "Deleted" at the same moment.
  deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  verificationStatus: text("verification_status").notNull().default("Basic checks complete"),
  // SUSPENSION RESTORE (admin edit, migration 0010): the verification
  // status the member had at the moment they were suspended — written by
  // applyStrike (Strike 3) and by the admin suspend action, read by the
  // admin Reinstate action so the member gets their exact status back.
  // Null for members who have never been suspended.
  statusBeforeSuspension: text("status_before_suspension"),
  checkedJson: text("checked_json").notNull().default("[]"),
  notCheckedJson: text("not_checked_json").notNull().default("[]"),
  verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const problems = sqliteTable("problems", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  authorUserId: integer("author_user_id")
    .notNull()
    .references(() => users.id),
  title: text("title").notNull(),
  sector: text("sector").notNull().default(""),
  stage: text("stage").notNull().default(""), // Idea / Pre-revenue / Revenue / Growth
  description: text("description").notNull(),
  // Anonymous-ask (Strategy §1.2, the Reddit lesson): the problem is public
  // but the author's name/VPID are hidden in public views when this is 1.
  // The author still sees it as theirs in their dashboard.
  isAnonymous: integer("is_anonymous").notNull().default(0),
  // Lifecycle: open → in_progress (an intro was accepted) → resolved /
  // not_resolved (owner marks the outcome). Owner may also set in_progress
  // directly. See markOutcome in actions.ts.
  status: text("status", {
    enum: ["open", "in_progress", "resolved", "not_resolved"],
  })
    .notNull()
    .default("open"),
  outcomeNote: text("outcome_note").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const responses = sqliteTable("responses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  problemId: integer("problem_id")
    .notNull()
    .references(() => problems.id),
  responderUserId: integer("responder_user_id")
    .notNull()
    .references(() => users.id),
  body: text("body").notNull(),
  // 1 once the problem owner accepts this response as an intro.
  isIntroAccepted: integer("is_intro_accepted").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const communities = sqliteTable("communities", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  sector: text("sector").notNull().default(""),
  // "official" = one of the 3 VeriPeers broadcast communities (Founders /
  // Mentors / Mentees). "specialised" = created by a verified Founder/Mentor.
  kind: text("kind", { enum: ["official", "specialised"] })
    .notNull()
    .default("specialised"),
  // Who may join, chosen by the host in step 2 of the create wizard
  // (edit v6): a JSON array of roles, e.g. ["Founder","Mentor"]. Enforced
  // in joinCommunity. Official communities keep the all-roles default.
  allowedRolesJson: text("allowed_roles_json").notNull().default('["Founder","Mentor","Mentee"]'),
  // Slow Mode (safety edit): host can turn this on — one post per member
  // per 10 minutes in this community's discussion (see SAFETY_LIMITS).
  slowMode: integer("slow_mode").notNull().default(0),
  // COMMUNITY PARTNER (partner edit): a community becomes a Partner
  // Community ONLY through the create wizard's Partner choice — never
  // pre-listed. `isPartner` = 1 rows get the gold Partner badge, the
  // approval-based joining, the invite code and the Partner Admin tools.
  // `isFoundingPartner` is stamped at creation when the partner count is
  // still under 50 (honestly computed from the real table, see
  // createCommunity in actions.ts §16). `aboutText` + `partnerCity` are
  // the admin's own identity block (their story, city, offline activity).
  // `inviteCode` is the community's ONE live invite code (VP-XXXXXX-XXXX);
  // regenerating replaces it and the old code stops resolving.
  // `intakeOpen` = 1 means anyone (in the allowed roles) joins instantly;
  // 0 (the partner default) means joining is by admin approval through
  // communityJoinRequests. `pinnedPostId` is the admin's ONE pinned post.
  isPartner: integer("is_partner").notNull().default(0),
  isFoundingPartner: integer("is_founding_partner").notNull().default(0),
  aboutText: text("about_text").notNull().default(""),
  partnerCity: text("partner_city").notNull().default(""),
  inviteCode: text("invite_code"),
  intakeOpen: integer("intake_open").notNull().default(0),
  pinnedPostId: integer("pinned_post_id"),
  // COMMUNITY MAGNET (magnet edit, migration 0011, actions.ts §18): the
  // federation layer on top of the Partner system. `track` says WHICH
  // onboarding track a Partner Community belongs to — "community"
  // (founder/interest communities, the default), "ecell" (college
  // E-Cells — they appear in the Problem League) or "corporate" (company
  // communities — they get the client board + consent-based talent
  // window). Normal (non-partner) communities keep the default and none
  // of the magnet tools. `sponsorOptIn` is the Director's switch for the
  // Sponsorship Marketplace: only opted-in communities are listed for
  // sponsors and can receive proposals. `foundedYear` is the community's
  // own founding year as declared by its Director (shown on the Verified
  // Community Seal) — the community's real-world age, not its VeriPeers
  // join date; null when the Director has not stated one.
  track: text("track", { enum: ["community", "ecell", "corporate"] })
    .notNull()
    .default("community"),
  sponsorOptIn: integer("sponsor_opt_in").notNull().default(0),
  foundedYear: integer("founded_year"),
  creatorUserId: integer("creator_user_id").references(() => users.id),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const communityMembers = sqliteTable("community_members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  // Partner edit: 1 when this membership came through the community's
  // invite code (sign-up with code, code lookup join, or an approved
  // request that started from the code). Powers the admin dashboard's
  // honest "Joined via invite: N" count.
  viaInvite: integer("via_invite").notNull().default(0),
  // Magnet edit (§18): the member's city chapter inside a multi-chapter
  // Partner Community (communityChapters). Null = not in a chapter (the
  // member belongs to the parent community only). Set by the member
  // joining a chapter, by an approved chapter join request, or by the
  // Director/Chapter Lead assigning one.
  chapterId: integer("chapter_id").references(() => communityChapters.id),
  joinedAt: integer("joined_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// COMMUNITY JOIN REQUESTS (partner edit) — approval-based joining for
// Partner Communities. A row is created by requestToJoinCommunity (from
// the community page, the invite-code lookup, or sign-up with a code) and
// decided by the Partner Admin (decideJoinRequest): approved → a
// communityMembers row is written (viaInvite carried over) and the member
// gets a welcome notification; rejected → the requester is told politely
// and may request again later. Normal communities never use this table —
// they stay open-join.
// ---------------------------------------------------------------------------
export const communityJoinRequests = sqliteTable("community_join_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("pending"),
  viaInvite: integer("via_invite").notNull().default(0),
  // Magnet edit (§18): the chapter the requester asked to join, when the
  // community has chapters. A Chapter Lead may decide requests for their
  // own chapter; the Director may decide any. On approval the membership
  // is written with this chapter.
  chapterId: integer("chapter_id").references(() => communityChapters.id),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
});

export const mentorOffers = sqliteTable("mentor_offers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  mentorUserId: integer("mentor_user_id")
    .notNull()
    .unique()
    .references(() => users.id),
  availability: text("availability").notNull().default(""), // free text, e.g. "Weekdays 6–8 PM IST"
  // Two separate price bands (Week-1 pricing decision, from Topmate market
  // data in the strategy research): 1:1 calls ₹299–₹1,199; mentorship
  // packages ₹499–₹2,999. Enforced in the setMentorOffer action schema.
  callPriceInr: integer("call_price_inr"),
  packagePriceInr: integer("package_price_inr"),
  packageDescription: text("package_description").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  mentorUserId: integer("mentor_user_id")
    .notNull()
    .references(() => users.id),
  requesterUserId: integer("requester_user_id")
    .notNull()
    .references(() => users.id),
  kind: text("kind", { enum: ["call", "package"] }).notNull(),
  priceInr: integer("price_inr").notNull(), // snapshot of the offer price at request time
  requestedSlot: text("requested_slot").notNull().default(""), // free text from requester
  note: text("note").notNull().default(""),
  status: text("status", {
    enum: ["requested", "accepted", "declined", "completed", "no_show"],
  })
    .notNull()
    .default("requested"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// Problem Clinics (differentiator #6). A clinic is a scheduled group session
// for ONE problem. The host is the problem's founder; the panel is up to 3
// members who responded to that problem; observers (mentees especially)
// register a paid seat. When the host completes the clinic, its outcome is
// written back onto the problem (status + outcome note) so the outcome graph
// stays in one place.
// ---------------------------------------------------------------------------
export const clinics = sqliteTable("clinics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  problemId: integer("problem_id")
    .notNull()
    .references(() => problems.id),
  hostUserId: integer("host_user_id")
    .notNull()
    .references(() => users.id),
  scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }).notNull(),
  seatPriceInr: integer("seat_price_inr").notNull(), // observer seat, call band ₹299–₹1,199
  // Magnet edit (§18): a clinic may be HOSTED BY a Partner Community
  // (communityId set by the clinic's founder, who must be that
  // community's Director). `communitySharePct` is the community fund's
  // share of every seat — set by the Director at creation, 0–20%;
  // VeriPeers always keeps its 10% and the host receives the rest. The
  // split is printed on the clinic everywhere and LOCKED at creation:
  // no action updates these two columns after the clinic exists.
  communityId: integer("community_id").references(() => communities.id),
  communitySharePct: integer("community_share_pct").notNull().default(0),
  status: text("status", { enum: ["scheduled", "completed", "cancelled"] })
    .notNull()
    .default("scheduled"),
  outcomeNote: text("outcome_note").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const clinicPanelists = sqliteTable("clinic_panelists", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  clinicId: integer("clinic_id")
    .notNull()
    .references(() => clinics.id),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
});

export const clinicRegistrations = sqliteTable("clinic_registrations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  clinicId: integer("clinic_id")
    .notNull()
    .references(() => clinics.id),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  registeredAt: integer("registered_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// Outcome-verified reviews (differentiator #7). Eligibility is enforced in
// the createReview action: the reviewer must share a completed chain with
// the reviewee — an accepted intro on a problem (problemId set) or a
// completed session (sessionId set). `outcomeLabel` is the human-readable
// link rendered with the review, e.g. "Helped resolve: GST filing problem".
// ---------------------------------------------------------------------------
export const reviews = sqliteTable("reviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  reviewerUserId: integer("reviewer_user_id")
    .notNull()
    .references(() => users.id),
  revieweeUserId: integer("reviewee_user_id")
    .notNull()
    .references(() => users.id),
  problemId: integer("problem_id").references(() => problems.id),
  sessionId: integer("session_id").references(() => sessions.id),
  rating: integer("rating").notNull(), // 1–5, validated in the action schema
  body: text("body").notNull(),
  outcomeLabel: text("outcome_label").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// Vouches (differentiator #10). A verified member vouches for ONE specific
// skill of another member, with a written reason. Rules enforced in the
// vouch action: the voucher must hold a VPID (every member does — the vouch
// is worthless without an accountable identity behind it, which is exactly
// what LinkedIn endorsements lack), the skill must be one the vouchee lists
// on their profile, one vouch per (voucher, vouchee, skill), and no
// self-vouches. Each vouch received adds +1 to the member's Help Score
// (see computeStatsMap in actions.ts).
// ---------------------------------------------------------------------------
export const vouches = sqliteTable("vouches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  voucherUserId: integer("voucher_user_id")
    .notNull()
    .references(() => users.id),
  voucheeUserId: integer("vouchee_user_id")
    .notNull()
    .references(() => users.id),
  skill: text("skill").notNull(), // one skill from the vouchee's profile list
  reason: text("reason").notNull(), // written reason — a vouch must say why
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// Trust Shield reports (differentiator #12). Any signed-in user can report a
// profile, a response or a session. Each report gets a human reference ID
// (TS-2026-0001, sequence in `meta` like the VPID counters) and an SLA
// status that moves received → under_review → resolved. The reporter tracks
// it from their dashboard; the demo admin view lists every report. Statuses
// are advanced by the updateReportStatus action (in production this is the
// trust team's queue — here it is a working demo of the same flow).
// ---------------------------------------------------------------------------
export const reports = sqliteTable("reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  referenceId: text("reference_id").notNull().unique(),
  reporterUserId: integer("reporter_user_id")
    .notNull()
    .references(() => users.id),
  // Safety edit: targetType also covers "conversation" (a 1:1 chat reported
  // from inside the chat, optionally paused) and "filter" (an automatic
  // record created by the content filter for a blocked scam/illegal
  // attempt — the attempt text is kept in sampleText, shown ONLY in the
  // Trust Shield demo view, never delivered or posted publicly).
  targetType: text("target_type", { enum: ["profile", "response", "session", "conversation", "filter"] }).notNull(),
  targetId: integer("target_id").notNull(), // user id / response id / session id / conversation id, per targetType
  // The member a strike lands on if this report is UPHELD (safety edit).
  // Null for older/manual reports where the target user is derived from
  // the target itself (profile → that user, response → its author…).
  targetUserId: integer("target_user_id"),
  category: text("category").notNull(), // e.g. "Impersonation", "Spam", "No-show dispute"
  description: text("description").notNull(),
  status: text("status", { enum: ["received", "under_review", "resolved"] })
    .notNull()
    .default("received"),
  // Safety edit: how a resolved report was decided — "upheld" (a strike is
  // added to targetUserId) or "dismissed" (no strike). "" while open.
  resolution: text("resolution").notNull().default(""),
  // 1 when the safety filter created this record automatically.
  isAuto: integer("is_auto").notNull().default(0),
  // Blocked-attempt sample for auto records (mild, truncated; demo view only).
  sampleText: text("sample_text").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// Community discussion (edit v6, brief §C). Specialised communities get a
// simple discussion area: members post short messages; a post with
// `parentPostId` set is a reply to that post (one level is enough — the UI
// renders replies indented under their parent). Only members may post
// (enforced in postCommunityPost). Official broadcast communities do not
// use this table — the team-posts-only rule there is unchanged.
// ---------------------------------------------------------------------------
export const communityPosts = sqliteTable("community_posts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  authorUserId: integer("author_user_id")
    .notNull()
    .references(() => users.id),
  body: text("body").notNull(),
  // Payment safety (safety v2 edit): same receiver-side warning flag as
  // direct_messages — a borderline pay-outside pattern shows the
  // "Never pay outside VeriPeers" banner under the post.
  paymentWarning: integer("payment_warning").notNull().default(0),
  // Partner edit: 1 = an Announcement posted by the Partner Admin
  // (postAnnouncement action — admin-only, passes the same safety filter
  // as any post, and broadcasts a notification to every member). Rendered
  // visually distinct from discussion posts.
  isAnnouncement: integer("is_announcement").notNull().default(0),
  // Magnet edit (§18): a chapter announcement carries the chapter it was
  // posted to (by the Director for one chapter, or by that chapter's
  // Lead). Null = a whole-community post/announcement.
  chapterId: integer("chapter_id").references(() => communityChapters.id),
  parentPostId: integer("parent_post_id"), // null = top-level post
  // Host moderation (safety edit): a host-removed post stays in the table
  // (audit trail + moderation log) but is never shown in the discussion.
  isRemoved: integer("is_removed").notNull().default(0),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// Direct messages — "Talk in personal" (edit v6, brief §D). A conversation
// is one row per unordered pair of members (userAId < userBId, enforced in
// startConversation so a pair can never fork into two threads). Messages
// carry `isRead` for the RECIPIENT side only in effect: a message is unread
// for the person who did not send it until they open the conversation
// (getConversation marks the other side's messages read).
// ---------------------------------------------------------------------------
export const conversations = sqliteTable("conversations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userAId: integer("user_a_id")
    .notNull()
    .references(() => users.id),
  userBId: integer("user_b_id")
    .notNull()
    .references(() => users.id),
  // MESSAGE REQUESTS (safety edit): a conversation between two people with
  // no prior connection starts as "requested" — the first message is a
  // request the receiver can Accept or Decline. Conversations between
  // already-connected people (accepted intro, Problem Room, same
  // community) start "accepted". Existing/demo rows default to accepted.
  status: text("status", { enum: ["requested", "accepted", "declined"] })
    .notNull()
    .default("accepted"),
  requestedByUserId: integer("requested_by_user_id"),
  // Pause (safety edit): set when a participant reports this conversation
  // and chooses "Pause this conversation" — no new messages until the
  // report is reviewed (resolved in Trust Shield).
  isPaused: integer("is_paused").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// PROFESSIONAL SAFETY / ANTI-SPAM (safety edit) — all rule-based, in-app,
// no paid moderation APIs. The rules themselves (word lists, patterns,
// limits) live in actions.ts §13 with comments for developers to tune.
//
//   userSafety       — one row per member: strike count (3-strike system),
//                      24h read-only restriction end, suspension flag, the
//                      two first-use pledges (first message / first post),
//                      and a spam-hold end (same text sent to 3+ people).
//   blocks           — one row per block: blocker → blocked. A block works
//                      BOTH ways for messaging (neither side can send or
//                      request) and hides the blocked person's content
//                      from the blocker in lists the server filters.
//   moderationLogs   — every blocked attempt (filter, contact shield,
//                      rate/spam hold) is logged here with its category
//                      and a truncated sample. Never shown publicly; the
//                      Trust Shield demo view reads the auto reports that
//                      serious categories also create in `reports`.
//   communityModerationLogs — host actions (remove post/member, slow
//                      mode on/off), shown in the community page footer.
// ---------------------------------------------------------------------------
export const userSafety = sqliteTable("user_safety", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id),
  strikes: integer("strikes").notNull().default(0),
  restrictedUntil: integer("restricted_until", { mode: "timestamp_ms" }),
  isSuspended: integer("is_suspended").notNull().default(0),
  pledgeMessages: integer("pledge_messages").notNull().default(0),
  pledgePosts: integer("pledge_posts").notNull().default(0),
  spamHoldUntil: integer("spam_hold_until", { mode: "timestamp_ms" }),
});

export const blocks = sqliteTable("blocks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  blockerUserId: integer("blocker_user_id")
    .notNull()
    .references(() => users.id),
  blockedUserId: integer("blocked_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const moderationLogs = sqliteTable("moderation_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  actorUserId: integer("actor_user_id"), // who attempted the blocked action
  targetUserId: integer("target_user_id"), // intended recipient, when there is one
  kind: text("kind").notNull().default("filter_block"), // filter_block | contact_shield | spam_hold | duplicate | rate_limit
  category: text("category").notNull().default(""),
  sampleText: text("sample_text").notNull().default(""),
  detail: text("detail").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const communityModerationLogs = sqliteTable("community_moderation_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  actorUserId: integer("actor_user_id")
    .notNull()
    .references(() => users.id),
  action: text("action").notNull().default(""), // remove_post | remove_member | slow_mode_on | slow_mode_off
  targetUserId: integer("target_user_id"),
  targetPostId: integer("target_post_id"),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const directMessages = sqliteTable("direct_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  conversationId: integer("conversation_id")
    .notNull()
    .references(() => conversations.id),
  senderUserId: integer("sender_user_id")
    .notNull()
    .references(() => users.id),
  body: text("body").notNull(),
  // Payment safety (safety v2 edit): 1 when the text matched a BORDERLINE
  // pay-outside-VeriPeers pattern (see PAYMENT_WARN_PATTERNS in actions.ts
  // §14). The message is delivered, but the RECEIVER sees the warning
  // banner "Never pay outside VeriPeers…" on it. Hard payment requests
  // are still blocked outright by FILTER_PAYMENT (§13).
  paymentWarning: integer("payment_warning").notNull().default(0),
  isRead: integer("is_read").notNull().default(0), // read by the recipient
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// PROBLEM ROOMS — the uncopyable core (edit v6, brief §E). When a founder
// accepts a response as an intro, acceptIntro auto-creates ONE room for
// that response (unique per responseId). The room is private to the
// founder, the responder, and an optional observer Mentee the founder adds.
//   checklist: stepNextDone ("Agreed next step"), stepCallDone ("Call
//   done") — either side can tick; the third step, the outcome, needs BOTH
//   sides: each side confirms an outcome (`founderOutcome` /
//   `responderOutcome`); when both are set and EQUAL, the room closes and
//   the outcome is written onto the problem — that confirmed, two-sided
//   record is the "signed outcome data" competitors cannot copy, because
//   it is a history between real verified people, not a button.
// `updatedAt` + `lastActorUserId` drive the dashboard "room update"
// indicator in the Today box.
// ---------------------------------------------------------------------------
export const problemRooms = sqliteTable("problem_rooms", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  problemId: integer("problem_id")
    .notNull()
    .references(() => problems.id),
  responseId: integer("response_id")
    .notNull()
    .unique()
    .references(() => responses.id),
  founderUserId: integer("founder_user_id")
    .notNull()
    .references(() => users.id),
  responderUserId: integer("responder_user_id")
    .notNull()
    .references(() => users.id),
  observerUserId: integer("observer_user_id").references(() => users.id),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  stepNextDone: integer("step_next_done").notNull().default(0),
  stepCallDone: integer("step_call_done").notNull().default(0),
  founderOutcome: text("founder_outcome").notNull().default(""), // "" | resolved | not_resolved
  responderOutcome: text("responder_outcome").notNull().default(""),
  outcomeNote: text("outcome_note").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  lastActorUserId: integer("last_actor_user_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const roomMessages = sqliteTable("room_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomId: integer("room_id")
    .notNull()
    .references(() => problemRooms.id),
  senderUserId: integer("sender_user_id")
    .notNull()
    .references(() => users.id),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const notifications = sqliteTable("notifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  text: text("text").notNull(),
  isRead: integer("is_read").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// LOGIN THROTTLE (safety v2 edit) — one row per email that has failed a
// sign-in. 5 failed sign-ins lock sign-in for that email for 15 minutes
// (LOGIN_LIMITS in actions.ts §14). A successful sign-in clears the row.
// Rule-based and free — no external auth service involved.
// ---------------------------------------------------------------------------
export const loginAttempts = sqliteTable("login_attempts", {
  email: text("email").primaryKey(),
  fails: integer("fails").notNull().default(0),
  lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------------------------------------------------------------------------
// COMMUNITY MAGNET — the federation layer (magnet edit, actions.ts §18).
// Everything below is ADDITIVE on top of the Community Partner system
// (§16): the existing individual system is untouched. The design rules
// (founder decisions, 4 Dec 2026):
//   · Federation, not absorption — the community's own name/identity
//     leads; the creator becomes its Community DIRECTOR (badge on the
//     same VPID in-app, gold Director card as the shareable image).
//   · The Verified Community Seal always shows the EXACT real member
//     count — computed live, never stored, never rounded into a range.
//   · Chapters are built in the first version: one parent community +
//     city chapters, each with its own Chapter Lead.
//   · Three roles — Director (everything), Chapter Lead (their chapter
//     only: member approvals + posts + chapter announcements; NO member
//     export, NO other chapters, NO sponsorship decisions), Moderator
//     (posts only: remove posts, slow mode; NO member approvals).
//   · Money: the Director sets the community share per clinic 0–20%
//     (VeriPeers always 10%, host gets the rest, split locked at
//     creation); sponsorships are negotiated per deal by the Director
//     with VeriPeers fixed at 10% (community keeps 90%); the Director
//     can withdraw the community fund at any time.
//   · Sponsors never receive member lists, emails or phones — only
//     aggregate verified numbers, and only for opted-in communities.
//   · Corporate talent access is consent-per-request: a member's full
//     profile is visible to a corporate requester ONLY while an approved
//     talentRequests row exists for that exact pair.
// ---------------------------------------------------------------------------

// City chapters of a Partner Community (eChai / T-Hub shape): one parent
// community, many chapters, each with its own Lead (also recorded as a
// communityRoles row so all role checks read one table).
export const communityChapters = sqliteTable("community_chapters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  name: text("name").notNull(), // e.g. "Pune Chapter"
  city: text("city").notNull().default(""),
  leadUserId: integer("lead_user_id").references(() => users.id),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Appointed roles inside a Partner Community. The Director is NOT a row
// here — the Director is the community's creator (communities.creatorUserId),
// exactly as the Partner Admin was in §16. Rows here are the appointed
// team: ChapterLead (chapterId always set — power stops at their chapter)
// and Moderator (chapterId set = chapter moderator; null = whole community).
export const communityRoles = sqliteTable("community_roles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  role: text("role", { enum: ["ChapterLead", "Moderator"] }).notNull(),
  chapterId: integer("chapter_id").references(() => communityChapters.id),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// SPONSORSHIP MARKETPLACE (§18). A Founder (sponsor) proposes; the
// community's Director decides — accept, reject, or counter with a
// different amount (the Director negotiates; VeriPeers never sets the
// price and always keeps exactly 10% of the AGREED amount). Payment is
// recorded inside VeriPeers (paySponsorship), then delivery is confirmed
// by BOTH sides (directorConfirmed / sponsorConfirmed) like a Problem
// Room outcome — only then is the deal "delivered" and the community's
// 90% credited to its fund. Status flow:
//   proposed → accepted → paid → delivered
//   proposed → countered → accepted (sponsor accepts the counter) …
//   proposed/countered → rejected
export const sponsorshipProposals = sqliteTable("sponsorship_proposals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  sponsorUserId: integer("sponsor_user_id")
    .notNull()
    .references(() => users.id),
  companyName: text("company_name").notNull().default(""), // the sponsor's company, as they state it
  amountInr: integer("amount_inr").notNull(), // the sponsor's proposed amount
  deliverables: text("deliverables").notNull().default(""), // what the sponsor asks for (logo, slot, table…)
  datesText: text("dates_text").notNull().default(""), // when — free text from the sponsor
  status: text("status", {
    enum: ["proposed", "countered", "accepted", "rejected", "paid", "delivered"],
  })
    .notNull()
    .default("proposed"),
  counterAmountInr: integer("counter_amount_inr"), // the Director's counter-offer
  agreedAmountInr: integer("agreed_amount_inr"), // set on acceptance — the amount the 90/10 split runs on
  paidAt: integer("paid_at", { mode: "timestamp_ms" }),
  directorConfirmed: integer("director_confirmed").notNull().default(0),
  sponsorConfirmed: integer("sponsor_confirmed").notNull().default(0),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// COMMUNITY FUND withdrawals. The fund itself is NOT a stored balance —
// it is computed live (clinic community shares from clinicRegistrations
// + 90% of delivered/paid sponsorships) minus these withdrawal rows, so
// the balance can never drift from the underlying money events. A
// withdrawal is the Director taking the community's money out to the
// community's bank account (in this MVP the payout is recorded here; the
// For Developers page documents wiring a real payout in production).
export const communityFundWithdrawals = sqliteTable("community_fund_withdrawals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  directorUserId: integer("director_user_id")
    .notNull()
    .references(() => users.id),
  amountInr: integer("amount_inr").notNull(),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// CORPORATE CLIENT BOARD (§18): a corporate community posts a genuine
// business requirement; verified Founders/Mentors express interest
// (corporateClientInterests) and talk through the normal channels; when
// work actually happens, the poster closes the request naming the member
// they worked with — that two-sided record is the outcome (the deal
// VALUE is never claimed; only the confirmed pairing is recorded).
export const corporateClientRequests = sqliteTable("corporate_client_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  authorUserId: integer("author_user_id")
    .notNull()
    .references(() => users.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  status: text("status", { enum: ["open", "closed_confirmed", "closed"] })
    .notNull()
    .default("open"),
  confirmedWithUserId: integer("confirmed_with_user_id").references(() => users.id),
  outcomeNote: text("outcome_note").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const corporateClientInterests = sqliteTable("corporate_client_interests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  requestId: integer("request_id")
    .notNull()
    .references(() => corporateClientRequests.id),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// TALENT WINDOW (§18) — consent-per-request, the anti-LinkedIn promise.
// A member of a corporate community asks to see ONE member's full
// profile for a stated purpose. Nothing is shared while the row is
// pending; an approval opens the full profile to that requester only
// (enforced in getProfile); a decline shares nothing. The member can
// revoke an approval later (decideTalentRequest "revoked").
export const talentRequests = sqliteTable("talent_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  communityId: integer("community_id")
    .notNull()
    .references(() => communities.id),
  requesterUserId: integer("requester_user_id")
    .notNull()
    .references(() => users.id),
  targetUserId: integer("target_user_id")
    .notNull()
    .references(() => users.id),
  purpose: text("purpose").notNull().default(""),
  status: text("status", { enum: ["pending", "approved", "declined", "revoked"] })
    .notNull()
    .default("pending"),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
});

export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
