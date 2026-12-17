// ============================================================================
// VeriPeers — server actions (the only client ↔ server boundary)
// ============================================================================
// HOW TO READ THIS FILE (for VeriPeers developers)
// -------------------------------------------------
// Every exported entry in `Actions` is one RPC the React client can call.
// Sections, in order:
//   0. Helpers        — password hashing, VPID generation, verification
//                       checklists, notification writer, row → API mappers.
//   1. Stats          — real counts computed from the tables (never
//                       hard-coded; the live-site audit failed on this).
//   2. Auth & profile — sign up / sign in / complete profile.
//   3. Verification   — public VPID lookup (the /verify page data source).
//   4. Directory      — public searchable member directory.
//   5. Problems       — Founder Problem Discovery: post → respond → accept
//                       intro → mark outcome (the product's core loop).
//   6. Communities    — list / create / join / detail.
//   7. Sessions       — mentor offers + booking lifecycle.
//   8. Dashboard      — everything one signed-in user needs in one call.
//   9. Differentiators — the modules no researched competitor offers:
//                       Outcome Graph stats + Verification Receipt (helpers
//                       in §0), member profiles with Outcome Record /
//                       Accountability / Help Score, the Help Leaderboard,
//                       Problem Clinics, and outcome-verified reviews.
//  10. Demo seed      — one-time, clearly-labelled demo data (guarded).
//  14. Safety v2 — (this edit) message-privacy controls + Block+Report,
//                       payment-warning flags, impersonation flags,
//                       Young Mentee rules, profile-visibility redaction,
//                       login throttle + sign-out-everywhere (§14 helpers).
//  12. Simple-UX core — (edit v6) community discussion posts, direct
//                       messages, Problem Rooms (auto-created by
//                       acceptIntro; two-sided outcome confirmation closes
//                       the room and writes the outcome to the problem),
//                       and getTodayBox (the daily-return counts). Sign-up
//                       is the 3-step wizard: doc/registry references are
//                       RECORDED for manual review, never auto-verified.
//  15. Production hardening + business ethics — (this edit) the CLAIMS
//                       CHECK block below, fair-pricing commission split
//                       (COMMISSION_PCT + priceSplit), sign-up consent,
//                       and deleteAccount (anonymise in place; the VPID
//                       stays resolvable as "Deleted"; confirmed outcomes
//                       survive only as anonymised counts).
//  17. Admin — (admin edit) the staff "Admin" role and the Admin Panel:
//                       verification approvals (the manual review sign-up
//                       promises), Trust Shield decisions gated to admins,
//                       suspend / reinstate, and Partner Community badge
//                       removal. EVERY §17 action calls requireAdmin()
//                       first — the role is checked on the server, never
//                       trusted from the client. Admins cannot change
//                       outcomes, Help Scores or verified history: no
//                       action here writes to problems / responses /
//                       sessions / vouches, and none ever will.
//  18. Community Magnet — (magnet edit) the FEDERATION layer, additive on
//                       top of §16's Partner system (the governing rule:
//                       the existing individual system stays exactly as
//                       it is). Community Director identity (badge on the
//                       same VPID + gold Director card), the Verified
//                       Community Seal (exact real member count, always),
//                       Chapters with Chapter Leads, the three roles
//                       (Director / Chapter Lead / Moderator), clinic
//                       community share set per event by the Director
//                       (0–20%, VeriPeers always 10%, locked at creation),
//                       the Sponsorship Marketplace (Director negotiates
//                       per deal, VeriPeers fixed 10%, two-sided delivery
//                       confirmation, community fund + Director
//                       withdrawals), the corporate track (client board +
//                       consent-per-request talent window) and the E-Cell
//                       Problem League. NO community is ever named or
//                       listed as a partner by this code — a community
//                       becomes a partner only when its own admin creates
//                       it here (§16 rule, unchanged).
//
// AUTH MODEL (MVP): sign-up stores a SHA-256 password hash; sign-in returns
// the user + profile and the client keeps the user id in localStorage.
// There is no server session token in this MVP — treat every action that
// takes `userId` as "the client asserts who it is". Before a public launch,
// replace this with real sessions / Google OAuth (strategy anti-spam plan).
// The check that matters for correctness today — role gating (only Founders
// post problems, only verified Founders/Mentors create communities, only
// the problem owner accepts intros / marks outcomes, only the mentor
// accepts/declines their sessions) — is enforced server-side in each action.
//
// CLAIMS DISCIPLINE (Strategy §1.3): copy in this app must never claim DPIIT
// verification, cryptographic/unforgeable credentials, or partner acceptance
// of VPID. The verification checklists below are the single source of truth
// for what the public /verify page says was and was not checked.
//
// ============================================================================
// §15. BUSINESS ETHICS — AUTOMATED CLAIMS CHECK (production-hardening edit)
// ============================================================================
// Business ethics on VeriPeers is enforced in code, not just written on the
// "Our Ethics" page. Before ANY release, a developer runs this check:
//
//   grep -rniE "dpiit verified|cryptograph|unforgeable|india's (largest|\
//   biggest|#1)|no\.? ?1|guaranteed (returns|job|funding|placement)|\
//   partners? (accept|recognise|recognize) (your )?vpid" \
//     client/src server/src
//
// Every hit must be either (a) inside a comment like this one explaining
// that the claim is FORBIDDEN, or (b) a "we do NOT …" sentence in user
// copy. There is no third case. The live-site audit (Nov 2026) failed on
// exactly these claims; this grep is the regression test for that audit.
//
// The ethics rules the code itself enforces (not just the copy):
//   1. NO FAKE NUMBERS — every count/percent on any page is computed from
//      the tables by getStats / computeStatsMap / getTrustStats. There is
//      no code path that returns a hard-coded count.
//   2. NO PAID RANKING — directory order is name order within filters;
//      matching order is fit (sector/city/skills) + Help Score ONLY
//      (matchForProblem). No table has a "boost"/"sponsored" column and no
//      action accepts payment to change any ordering. Do not add one.
//   3. NO DATA SALE — there is no export/advertising/analytics action in
//      this module at all. Member data leaves only through the member's
//      own public VPID page, redacted by their visibility setting (§14).
//   4. FAIR PRICING — every price shown carries its split (priceSplit
//      below): full price, mentor's share, VeriPeers' fee. One line, no
//      hidden charges, prices only in ₹.
//   5. DELETION IS REAL — deleteAccount (§15) removes/anonymises personal
//      data; it is not a "deactivate" flag that keeps everything.
//   6. NO DARK PATTERNS — consent and pledge checkboxes are never
//      pre-ticked in the client; decline buttons use the same button
//      system/sizes as accept buttons; no countdowns or fake urgency copy
//      anywhere (the grep above plus a copy read-through covers this).
// ============================================================================

import { defineAction, z, type ActionsModule, type Ctx } from "./sdk";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import * as schema from "./schema";

// ---------------------------------------------------------------------------
// 0. Helpers
// ---------------------------------------------------------------------------

/** SHA-256 hex digest. MVP password storage — see the auth note above. */
async function hashPassword(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`veripeers:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Role → VPID code segment. VPID format: CN-<code>-<year>-<seq>. */
const ROLE_CODES: Record<string, string> = {
  Founder: "FND",
  Mentor: "MTR",
  Mentee: "MTE",
};

type Db = ReturnType<Ctx["db"]>;

/**
 * VPID generation.
 * The sequence is per-role and lives in the `meta` table (keys like
 * `vpid_seq_MTR`) so VPIDs stay unique and gapless-ish across restarts:
 * read counter → increment → store → format CN-MTR-2026-000001.
 * The year segment is the profile-creation year.
 */
async function nextVpid(db: Db, role: string): Promise<string> {
  const code = ROLE_CODES[role] ?? "MTE";
  const key = `vpid_seq_${code}`;
  const rows = await db.select().from(schema.meta).where(eq(schema.meta.key, key));
  const current = rows[0] ? Number.parseInt(rows[0].value, 10) || 0 : 0;
  const next = current + 1;
  if (rows[0]) {
    await db.update(schema.meta).set({ value: String(next) }).where(eq(schema.meta.key, key));
  } else {
    await db.insert(schema.meta).values({ key, value: String(next) });
  }
  const year = new Date().getFullYear();
  return `CN-${code}-${year}-${String(next).padStart(6, "0")}`;
}

/**
 * Verification checklists — WHAT THE MVP ACTUALLY CHECKS.
 * These lists are shown verbatim on the public verification page. The rule
 * for developers: a check may move from `notChecked` to `checked` only in
 * the same change that implements it. Founders/Mentors get the full basic
 * set; Mentees have no mandatory verification (product decision), so their
 * checklist says so plainly.
 */
function checklistsFor(role: string): { checked: string[]; notChecked: string[] } {
  if (role === "Mentee") {
    return {
      checked: [
        "Account email confirmed at sign-up",
        "Profile details recorded as declared by the member",
      ],
      notChecked: [
        "Government-issued identity document",
        "College enrolment or degree",
        "Employment or experience history",
        "Mentees are not required to complete Founder/Mentor verification",
      ],
    };
  }
  const roleSpecific =
    role === "Founder"
      ? "Startup / venture details recorded as declared by the founder"
      : "Employment and experience details recorded as declared by the mentor";
  return {
    checked: [
      "Account email confirmed at sign-up",
      "Full name and role declaration recorded",
      roleSpecific,
      "Profile completeness review (headline, sector, city, bio)",
    ],
    notChecked: [
      "Government-issued identity document (not yet collected)",
      "MCA / company registry filing status",
      "DPIIT / Startup India recognition status",
      "Degree or credential authenticity with the issuing institution",
      "Employer confirmation of current role",
    ],
  };
}

/** Write an in-app notification. Fire-and-forget inside other actions. */
async function notify(db: Db, userId: number, text: string): Promise<void> {
  await db.insert(schema.notifications).values({ userId, text });
}

// --- Row → API mappers (keep response shapes in one place) -----------------

type UserRow = typeof schema.users.$inferSelect;
type ProfileRow = typeof schema.profiles.$inferSelect;

function publicMember(user: UserRow, profile: ProfileRow, stats?: MemberStats) {
  return {
    userId: user.id,
    name: user.name,
    role: user.role,
    isDemo: user.isDemo === 1,
    vpid: profile.vpid,
    headline: profile.headline,
    sector: profile.sector,
    city: profile.city,
    bio: profile.bio,
    skills: profile.skills,
    // Wizard step-2 fields (edit v6) ride along so profiles and cards can
    // show "what I need / what I can help with" without extra calls.
    affiliation: profile.affiliation,
    needText: profile.needText,
    verificationStatus: profile.verificationStatus,
    verifiedAt: profile.verifiedAt ? profile.verifiedAt.toISOString() : null,
    // Safety v2: the account's session version (the client compares it in
    // checkSession so "Sign out everywhere" can end other sessions) and
    // the Young Mentee flag (under-18 safety rules, see §14).
    sessionVersion: user.sessionVersion,
    isYoung: profile.isYoung === 1,
    // Outcome-graph summary rides on every member payload so directory
    // cards can show Help Score + resolved outcomes without extra calls.
    helpScore: stats?.helpScore ?? 0,
    outcomesResolved: stats?.outcomesResolved ?? 0,
  };
}

const memberShape = z.object({
  userId: z.number(),
  name: z.string(),
  role: z.string(),
  isDemo: z.boolean(),
  vpid: z.string(),
  headline: z.string(),
  sector: z.string(),
  city: z.string(),
  bio: z.string(),
  skills: z.string(),
  affiliation: z.string(),
  needText: z.string(),
  verificationStatus: z.string(),
  verifiedAt: z.string().nullable(),
  sessionVersion: z.number(),
  isYoung: z.boolean(),
  helpScore: z.number(),
  outcomesResolved: z.number(),
});

/** "Priya Nair" → "P. N." — the only name form a redacted (non-public)
 *  profile ever shows. Used by the visibility enforcement in §14. */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts.map((p) => `${p.charAt(0).toUpperCase()}.`).join(" ");
}

type MemberOut = ReturnType<typeof publicMember>;

/**
 * PROFILE VISIBILITY redaction (safety v2, §14): a member whose profile
 * is not visible to this viewer is reduced to name initials, role, city,
 * VPID and verification status. Headline, bio, skills, affiliation and
 * need-text are blanked and the outcome numbers hidden — the public page
 * then shows only what the brief allows, plus the receipt summary (the
 * receipt is returned separately and is NOT redacted: what was and was
 * not checked is the trust record, and it names no contact details).
 */
function redactMember(m: MemberOut): MemberOut {
  return {
    ...m,
    name: initialsOf(m.name),
    headline: "",
    sector: "",
    bio: "",
    skills: "",
    affiliation: "",
    needText: "",
    helpScore: 0,
    outcomesResolved: 0,
  };
}

const problemShape = z.object({
  id: z.number(),
  title: z.string(),
  sector: z.string(),
  stage: z.string(),
  description: z.string(),
  isAnonymous: z.boolean(),
  status: z.string(),
  outcomeNote: z.string(),
  isDemo: z.boolean(),
  createdAt: z.string(),
  // Anonymous-ask display: when the author is hidden this reads
  // "Verified Founder — identity hidden" and authorVpid is "". authorCity
  // stays visible either way — anonymous asks show sector/city only.
  authorName: z.string(),
  authorVpid: z.string(),
  authorRole: z.string(),
  authorCity: z.string(),
  authorUserId: z.number(),
  responseCount: z.number(),
});

type ProblemRow = typeof schema.problems.$inferSelect;

/**
 * ANONYMOUS ASK, VERIFIED ANSWER (differentiator #3).
 * An anonymous problem is public, but the founder's name/VPID are hidden
 * from everyone EXCEPT: (a) the founder themselves, and (b) a responder
 * whose response the founder accepted as an intro — accepting the intro is
 * the moment the founder chooses to reveal their identity, and only to that
 * responder. Callers pass `viewerHasAcceptedIntro` for case (b).
 * Responders are always fully named and verified — that asymmetry is the
 * feature: anonymous question, accountable answers.
 */
function problemOut(
  p: ProblemRow,
  author: { name: string; vpid: string; role: string; city: string } | undefined,
  responseCount: number,
  viewerUserId?: number,
  viewerHasAcceptedIntro = false,
) {
  const hideAuthor =
    p.isAnonymous === 1 && viewerUserId !== p.authorUserId && !viewerHasAcceptedIntro;
  return {
    id: p.id,
    title: p.title,
    sector: p.sector,
    stage: p.stage,
    description: p.description,
    isAnonymous: p.isAnonymous === 1,
    status: p.status,
    outcomeNote: p.outcomeNote,
    isDemo: p.isDemo === 1,
    createdAt: p.createdAt.toISOString(),
    authorName: hideAuthor ? "Verified Founder — identity hidden" : (author?.name ?? "Member"),
    authorVpid: hideAuthor ? "" : (author?.vpid ?? ""),
    authorRole: author?.role ?? "Founder",
    authorCity: author?.city ?? "",
    authorUserId: p.authorUserId,
    responseCount,
  };
}

/** Load author name/vpid/role/city for a set of user ids, as a lookup map. */
async function authorMap(db: Db, userIds: number[]) {
  const map = new Map<number, { name: string; vpid: string; role: string; city: string }>();
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return map;
  const us = await db.select().from(schema.users).where(inArray(schema.users.id, unique));
  const ps = await db.select().from(schema.profiles).where(inArray(schema.profiles.userId, unique));
  const byUser = new Map(ps.map((p) => [p.userId, p]));
  for (const u of us) {
    const prof = byUser.get(u.id);
    map.set(u.id, { name: u.name, vpid: prof?.vpid ?? "", role: u.role, city: prof?.city ?? "" });
  }
  return map;
}

// ---------------------------------------------------------------------------
// DIFFERENTIATOR HELPERS — Outcome Graph, Accountability, Help Score, Receipt
// ---------------------------------------------------------------------------
// Competitor context (from the strategy research): ADPList and Topmate
// track sessions and sales; nobody tracks OUTCOMES. LinkedIn/Peerlist
// reputation is likes and followers; Topmate's "proven" is sales volume.
// VeriPeers instead derives every reputation number from the
// problem → response → intro → session → outcome chain, computed live from
// the tables on each read — never stored, never editable, never purchasable.

/** Everything the UI shows about one member's track record. */
type MemberStats = {
  // Outcome Record (differentiator #1)
  problemsHelped: number; // distinct problems this member responded to
  introsCompleted: number; // their responses a founder accepted as an intro
  outcomesResolved: number; // distinct helped problems now marked resolved
  resolutionRatePct: number | null; // resolved ÷ helped problems that reached an outcome
  // Help Score (differentiator #5) — formula documented at computeStatsMap
  helpScore: number;
  // Vouches (differentiator #10): skill-specific vouches from other verified
  // VPIDs. Each one also adds +1 to the Help Score (see computeStatsMap).
  vouchesReceived: number;
  // Community help (magnet edit): Help Score points earned by ANSWERING
  // other members inside community discussions — replies to someone
  // else's post, capped (see computeStatsMap for the anti-gaming rules).
  communityHelpPoints: number;
  // Accountability (differentiator #4) — behaviour, not sales
  responseRatePct: number | null; // session requests received that got a decision
  medianResponseHours: number | null; // median time to their first response on a problem
  sessionCompletionRatePct: number | null; // completed ÷ (completed + no-show) sessions
  noShowCount: number; // sessions involving them marked no-show
};

const memberStatsShape = z.object({
  problemsHelped: z.number(),
  introsCompleted: z.number(),
  outcomesResolved: z.number(),
  resolutionRatePct: z.number().nullable(),
  helpScore: z.number(),
  vouchesReceived: z.number(),
  communityHelpPoints: z.number(),
  responseRatePct: z.number().nullable(),
  medianResponseHours: z.number().nullable(),
  sessionCompletionRatePct: z.number().nullable(),
  noShowCount: z.number(),
});

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const v = sorted.length % 2 === 1 ? sorted[mid] : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  return Math.round((v ?? 0) * 10) / 10;
}

const HOUR_MS = 3_600_000;

// ---------------------------------------------------------------------------
// FAIR PRICING (§15, production-hardening edit) — the commission constants.
// ---------------------------------------------------------------------------
// VeriPeers keeps COMMISSION_PCT of every session and clinic-seat price;
// the mentor/host receives the rest. This is the ONLY commission in the
// product, and it is shown to the user wherever a price appears — one
// line: full price, mentor's share, VeriPeers' fee, "No hidden charges."
// (client PriceSplit component renders it; the client mirrors this
// constant — if you change it here, change COMMISSION_PCT in App.tsx in
// the same commit, and the For Developers page lists it as a tuning
// constant). Price bands (product policy, enforced in action schemas):
//   1:1 calls ₹299–₹1,199 · packages ₹499–₹2,999 · clinic seats ₹299–₹1,199.
const COMMISSION_PCT = 10;

/** Splits a full price into the mentor's share and VeriPeers' fee.
 *  The mentor's share is rounded to whole rupees; VeriPeers keeps the
 *  remainder, so mentor + fee always equals the full price exactly. */
function priceSplit(priceInr: number): { mentorGetsInr: number; veripeersKeepsInr: number } {
  const mentorGetsInr = Math.round((priceInr * (100 - COMMISSION_PCT)) / 100);
  return { mentorGetsInr, veripeersKeepsInr: priceInr - mentorGetsInr };
}

/**
 * Computes MemberStats for every user in one pass over problems, responses
 * and sessions. The dataset is small (an MVP directory), so a full scan is
 * simpler and safer than per-user queries; if the tables grow, this is the
 * one function to replace with indexed aggregates.
 *
 * HELP SCORE FORMULA (differentiator #5): reputation from verified outcomes
 * only — +10 for each problem you helped that was marked RESOLVED, +3 for
 * each response accepted as an intro, +2 for each session you completed as
 * the mentor, +1 for each skill vouch received from another verified VPID
 * (differentiator #10 — small weight on purpose: a vouch is a person staking
 * their own verified identity, but an outcome still outweighs ten vouches).
 * Magnet edit: +1 for each ANSWER you give inside a community discussion
 * (a reply to SOMEONE ELSE's post), capped at COMMUNITY_HELP_CAP points —
 * the anti-gaming rules: top-level posts earn nothing, replying to your
 * own post earns nothing, host-removed posts earn nothing, and the cap
 * means community chatter can never outweigh a single confirmed outcome
 * (+10). Posting for its own sake, following, liking and paying earn
 * nothing anywhere in this product.
 */
async function computeStatsMap(db: Db): Promise<Map<number, MemberStats>> {
  const allProblems = await db.select().from(schema.problems);
  const allResponses = await db.select().from(schema.responses);
  const allSessions = await db.select().from(schema.sessions);
  const allVouches = await db.select().from(schema.vouches);
  const problemById = new Map(allProblems.map((p) => [p.id, p]));

  const stats = new Map<number, MemberStats>();
  const blank = (): MemberStats => ({
    problemsHelped: 0, introsCompleted: 0, outcomesResolved: 0, resolutionRatePct: null,
    helpScore: 0, vouchesReceived: 0, communityHelpPoints: 0, responseRatePct: null, medianResponseHours: null,
    sessionCompletionRatePct: null, noShowCount: 0,
  });
  const get = (userId: number): MemberStats => {
    let s = stats.get(userId);
    if (!s) { s = blank(); stats.set(userId, s); }
    return s;
  };

  // --- Problem-side: helped / intros / resolved / first-response times.
  const helpedProblems = new Map<number, Set<number>>();
  const closedHelped = new Map<number, number>(); // helped problems with an outcome (resolved or not)
  const firstResponseHours = new Map<number, Map<number, number>>(); // user → problem → earliest hours
  for (const r of allResponses) {
    const s = get(r.responderUserId);
    let helped = helpedProblems.get(r.responderUserId);
    if (!helped) { helped = new Set(); helpedProblems.set(r.responderUserId, helped); }
    helped.add(r.problemId);
    if (r.isIntroAccepted === 1) s.introsCompleted += 1;
    const problem = problemById.get(r.problemId);
    if (problem) {
      const hours = (r.createdAt.getTime() - problem.createdAt.getTime()) / HOUR_MS;
      let perProblem = firstResponseHours.get(r.responderUserId);
      if (!perProblem) { perProblem = new Map(); firstResponseHours.set(r.responderUserId, perProblem); }
      const prev = perProblem.get(r.problemId);
      if (prev == null || hours < prev) perProblem.set(r.problemId, Math.max(0, hours));
    }
  }
  for (const [userId, helped] of helpedProblems) {
    const s = get(userId);
    s.problemsHelped = helped.size;
    let resolved = 0;
    let closed = 0;
    for (const pid of helped) {
      const p = problemById.get(pid);
      if (!p) continue;
      if (p.status === "resolved") { resolved += 1; closed += 1; }
      else if (p.status === "not_resolved") { closed += 1; }
    }
    s.outcomesResolved = resolved;
    closedHelped.set(userId, closed);
    s.resolutionRatePct = closed > 0 ? Math.round((resolved / closed) * 100) : null;
    s.medianResponseHours = median([...(firstResponseHours.get(userId)?.values() ?? [])]);
  }

  // --- Session-side: decision rate, completion rate, no-shows, help credit.
  const received = new Map<number, { total: number; decided: number }>();
  const finished = new Map<number, { completed: number; noShow: number }>();
  for (const sess of allSessions) {
    // Response rate is about the MENTOR answering requests sent to them.
    const rec = received.get(sess.mentorUserId) ?? { total: 0, decided: 0 };
    rec.total += 1;
    if (sess.status !== "requested") rec.decided += 1;
    received.set(sess.mentorUserId, rec);
    // Completion / no-show involves both parties.
    for (const uid of [sess.mentorUserId, sess.requesterUserId]) {
      const f = finished.get(uid) ?? { completed: 0, noShow: 0 };
      if (sess.status === "completed") f.completed += 1;
      if (sess.status === "no_show") f.noShow += 1;
      finished.set(uid, f);
    }
    if (sess.status === "completed") get(sess.mentorUserId).helpScore += 2;
  }
  for (const [userId, rec] of received) {
    get(userId).responseRatePct = rec.total > 0 ? Math.round((rec.decided / rec.total) * 100) : null;
  }
  for (const [userId, f] of finished) {
    const s = get(userId);
    s.noShowCount = f.noShow;
    const denom = f.completed + f.noShow;
    s.sessionCompletionRatePct = denom > 0 ? Math.round((f.completed / denom) * 100) : null;
  }

  // --- Vouches: count per vouchee (voucher identity is verified by the
  //     vouch action itself — only VPID holders can vouch).
  for (const v of allVouches) {
    get(v.voucheeUserId).vouchesReceived += 1;
  }

  // --- Community help (magnet edit): answers inside community
  //     discussions. A reply counts only when it answers SOMEONE ELSE's
  //     post and the post was not removed by a host; the per-member cap
  //     keeps the community channel a supplement, never a farm.
  const allCommunityPosts = await db.select().from(schema.communityPosts);
  const postAuthorById = new Map(allCommunityPosts.map((p) => [p.id, p.authorUserId]));
  for (const p of allCommunityPosts) {
    if (p.parentPostId == null || p.isRemoved === 1) continue;
    const parentAuthor = postAuthorById.get(p.parentPostId);
    if (parentAuthor == null || parentAuthor === p.authorUserId) continue;
    const s = get(p.authorUserId);
    if (s.communityHelpPoints < COMMUNITY_HELP_CAP) s.communityHelpPoints += 1;
  }

  // --- Help Score: outcome-weighted (see formula note above).
  for (const s of stats.values()) {
    s.helpScore += s.outcomesResolved * 10 + s.introsCompleted * 3 + s.vouchesReceived * 1 + s.communityHelpPoints;
  }
  return stats;
}

/** Magnet edit: the most Help Score a member can earn from community
 *  discussion answers — deliberately below one confirmed outcome (+10)
 *  times two, so outcomes stay the reputation that matters. */
const COMMUNITY_HELP_CAP = 20;

// ---------------------------------------------------------------------------
// VERIFICATION RECEIPT (differentiator #2)
// ---------------------------------------------------------------------------
// No researched competitor publishes what was NOT checked. The receipt turns
// the stored checked / not-checked lists into an auditable per-check record:
// name, source/method, date checked, re-check (expiry) date and status.
// Methods describe what the MVP genuinely does — most checks today are
// sign-up declarations recorded as stated, and the receipt says so. When a
// real registry check is implemented, its method string changes here and
// ONLY here, in the same change (same rule as checklistsFor above).

const receiptEntryShape = z.object({
  name: z.string(),
  method: z.string(),
  checkedAt: z.string().nullable(),
  recheckAt: z.string().nullable(),
  status: z.string(), // "Recorded" for performed checks, "Not checked" otherwise
});

type ReceiptEntry = z.infer<typeof receiptEntryShape>;

/** How each performed check was actually done — matched by checklist text. */
function methodFor(checkName: string): string {
  const n = checkName.toLowerCase();
  if (n.includes("email")) return "Confirmation recorded when the account email was verified at sign-up";
  if (n.includes("name and role")) return "Full name and role declaration recorded at sign-up";
  if (n.includes("startup / venture")) return "Venture details declared by the founder and recorded as stated";
  if (n.includes("employment and experience")) return "Employment and experience details declared by the mentor and recorded as stated";
  if (n.includes("completeness")) return "Profile completeness review — headline, sector, city and bio present";
  // Wizard step 3 (edit v6): the member typed a document/registry reference
  // themselves. It is RECORDED for manual review — never describe this as
  // an automatic MCA/DPIIT/registry verification, because it is not one.
  if (n.includes("manual review")) return "Reference typed by the member at sign-up and recorded for manual review — NOT auto-verified against MCA, DPIIT or any registry";
  if (n.includes("profile details")) return "Profile details declared by the member and recorded as stated";
  return "Recorded at sign-up";
}

function parseJsonList(s: string): string[] {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Builds the receipt for one profile. Re-check is due 12 months after the
 *  original check — verification is a dated record, not a lifetime badge. */
function verificationReceipt(profile: ProfileRow): ReceiptEntry[] {
  const checkedAt = profile.verifiedAt ? profile.verifiedAt.toISOString() : null;
  const recheckAt = profile.verifiedAt
    ? new Date(profile.verifiedAt.getTime() + 365 * 24 * HOUR_MS).toISOString()
    : null;
  const done: ReceiptEntry[] = parseJsonList(profile.checkedJson).map((name) => ({
    name,
    method: methodFor(name),
    checkedAt,
    recheckAt,
    status: "Recorded",
  }));
  const notDone: ReceiptEntry[] = parseJsonList(profile.notCheckedJson).map((name) => ({
    name,
    method: "Not performed — listed so nobody has to guess",
    checkedAt: null,
    recheckAt: null,
    status: "Not checked",
  }));
  // DELETION (§15): a deleted account's public receipt shows ONLY the
  // deletion record — the date the member deleted their account. The
  // checked / not-checked lists are personal history and are not shown;
  // no name, city, or any other personal detail appears on this page.
  if (profile.verificationStatus === "Deleted") {
    return [
      {
        name: "Account deleted by the member",
        method: "The member used “Delete my account”. Personal details were removed from VeriPeers; only this VPID and the deletion date remain on the public record.",
        checkedAt: profile.deletedAt ? profile.deletedAt.toISOString() : null,
        recheckAt: null,
        status: "Deleted",
      },
    ];
  }
  // SUSPENSION (safety edit, strike 3): the public receipt notes the
  // suspension itself — never the private reasons or report details.
  if (profile.verificationStatus === "Suspended") {
    return [
      ...done,
      {
        name: "Account suspended — VPID status: Suspended",
        method: "Suspended under the three-strike Professional Rules after repeated confirmed rule breaks. No private details are shown.",
        checkedAt: null,
        recheckAt: null,
        status: "Suspended",
      },
      ...notDone,
    ];
  }
  return [...done, ...notDone];
}

// --- Shared shapes for clinics & reviews -----------------------------------

const reviewShape = z.object({
  id: z.number(),
  rating: z.number(),
  body: z.string(),
  outcomeLabel: z.string(),
  isDemo: z.boolean(),
  createdAt: z.string(),
  reviewerName: z.string(),
  reviewerRole: z.string(),
  reviewerVpid: z.string(),
});

type ReviewRow = typeof schema.reviews.$inferSelect;

function reviewOut(r: ReviewRow, authors: Map<number, { name: string; vpid: string; role: string; city: string }>) {
  const a = authors.get(r.reviewerUserId);
  return {
    id: r.id,
    rating: r.rating,
    body: r.body,
    outcomeLabel: r.outcomeLabel,
    isDemo: r.isDemo === 1,
    createdAt: r.createdAt.toISOString(),
    reviewerName: a?.name ?? "Member",
    reviewerRole: a?.role ?? "",
    reviewerVpid: a?.vpid ?? "",
  };
}

const clinicShape = z.object({
  id: z.number(),
  problemId: z.number(),
  problemTitle: z.string(),
  problemStatus: z.string(),
  sector: z.string(),
  scheduledAt: z.string(),
  seatPriceInr: z.number(),
  // FAIR PRICING (§15): commission % so the seat price can be shown with
  // its full split (host's share / VeriPeers' fee) wherever it appears.
  commissionPct: z.number(),
  // Magnet edit (§18): when a Partner Community hosts this clinic, the
  // Director-set community share (0–20%) and the full three-way split of
  // one seat — host / community fund / VeriPeers — computed by
  // clinicSplit and shown before anyone registers. Locked at creation.
  communityId: z.number().nullable(),
  communityName: z.string(),
  communitySharePct: z.number(),
  hostGetsInr: z.number(),
  communityGetsInr: z.number(),
  veripeersKeepsInr: z.number(),
  status: z.string(),
  outcomeNote: z.string(),
  isDemo: z.boolean(),
  host: memberShape,
  panelists: z.array(memberShape),
  observerCount: z.number(),
});

/** Assembles the clinic payload shared by list/get/create responses. */
async function clinicOut(db: Db, clinic: typeof schema.clinics.$inferSelect) {
  const problems = await db.select().from(schema.problems).where(eq(schema.problems.id, clinic.problemId));
  const problem = problems[0];
  const panelRows = await db.select().from(schema.clinicPanelists).where(eq(schema.clinicPanelists.clinicId, clinic.id));
  const regRows = await db.select().from(schema.clinicRegistrations).where(eq(schema.clinicRegistrations.clinicId, clinic.id));
  const userIds = [clinic.hostUserId, ...panelRows.map((p) => p.userId), ...regRows.map((r) => r.userId)];
  const us = await db.select().from(schema.users).where(inArray(schema.users.id, [...new Set(userIds)]));
  const ps = await db.select().from(schema.profiles).where(inArray(schema.profiles.userId, [...new Set(userIds)]));
  const statsMap = await computeStatsMap(db);
  const userById = new Map(us.map((u) => [u.id, u]));
  const profByUser = new Map(ps.map((p) => [p.userId, p]));
  const memberOf = (uid: number) => {
    const u = userById.get(uid);
    const p = profByUser.get(uid);
    return u && p ? publicMember(u, p, statsMap.get(uid)) : null;
  };
  const host = memberOf(clinic.hostUserId);
  if (!host) return null;
  // Magnet edit (§18): the hosting community (if any) + the three-way
  // split of one seat. For a non-community clinic the community share is
  // 0 and the split reduces to the classic two-way priceSplit.
  let communityName = "";
  if (clinic.communityId) {
    const commRows = await db.select().from(schema.communities).where(eq(schema.communities.id, clinic.communityId));
    communityName = commRows[0]?.name ?? "";
  }
  const split3 = clinicSplit(clinic.seatPriceInr, clinic.communityId ? clinic.communitySharePct : 0);
  return {
    clinic: {
      id: clinic.id,
      problemId: clinic.problemId,
      problemTitle: problem?.title ?? "Problem",
      problemStatus: problem?.status ?? "open",
      sector: problem?.sector ?? "",
      scheduledAt: clinic.scheduledAt.toISOString(),
      seatPriceInr: clinic.seatPriceInr,
      commissionPct: COMMISSION_PCT,
      communityId: clinic.communityId ?? null,
      communityName,
      communitySharePct: clinic.communityId ? clinic.communitySharePct : 0,
      hostGetsInr: split3.hostGetsInr,
      communityGetsInr: split3.communityGetsInr,
      veripeersKeepsInr: split3.veripeersKeepsInr,
      status: clinic.status,
      outcomeNote: clinic.outcomeNote,
      isDemo: clinic.isDemo === 1,
      host,
      panelists: panelRows.flatMap((p) => {
        const m = memberOf(p.userId);
        return m ? [m] : [];
      }),
      observerCount: regRows.length,
    },
    observers: regRows.flatMap((r) => {
      const m = memberOf(r.userId);
      return m ? [m] : [];
    }),
    problemAuthorUserId: problem?.authorUserId ?? clinic.hostUserId,
  };
}

// --- Shared shapes for the v2 differentiators (Library, Matching, Vouch,
//     Daily Return, Trust Shield) ------------------------------------------
// KNOWLEDGE LIBRARY articles are DERIVED from resolved problems (see
// listLibrary) — there is deliberately no articles table, so an article can
// never drift from the problem/outcome it came from.

const vouchShape = z.object({
  id: z.number(),
  skill: z.string(),
  reason: z.string(),
  isDemo: z.boolean(),
  createdAt: z.string(),
  voucher: memberShape, // the verified member who staked their VPID on this
});

type VouchRow = typeof schema.vouches.$inferSelect;

function vouchOut(v: VouchRow, voucher: z.infer<typeof memberShape>) {
  return {
    id: v.id,
    skill: v.skill,
    reason: v.reason,
    isDemo: v.isDemo === 1,
    createdAt: v.createdAt.toISOString(),
    voucher,
  };
}

const reportShape = z.object({
  id: z.number(),
  referenceId: z.string(),
  targetType: z.string(),
  targetId: z.number(),
  targetLabel: z.string(), // human label resolved server-side ("Profile: …", "Response on: …")
  category: z.string(),
  description: z.string(),
  status: z.string(), // received → under_review → resolved (Trust Shield SLA)
  isDemo: z.boolean(),
  createdAt: z.string(),
  reporterName: z.string(),
  reporterVpid: z.string(),
  // Safety edit: decision on a resolved report ("upheld" adds a strike to
  // the reported member, "dismissed" never does), whether the safety
  // filter created this record automatically, and — for auto records only
  // — the blocked attempt sample (demo view only, never public).
  resolution: z.string(),
  isAuto: z.boolean(),
  sampleText: z.string(),
  targetUserId: z.number().nullable(),
});

type ReportRow = typeof schema.reports.$inferSelect;

/** Resolves a report's target to a human label so the reporter and the
 *  admin view never see a bare numeric id. */
async function reportOut(db: Db, r: ReportRow) {
  let targetLabel = "";
  if (r.targetType === "profile") {
    const a = (await authorMap(db, [r.targetId])).get(r.targetId);
    targetLabel = a ? `Profile: ${a.name} (${a.vpid})` : "Profile (member not found)";
  } else if (r.targetType === "response") {
    const rs = await db.select().from(schema.responses).where(eq(schema.responses.id, r.targetId));
    const resp = rs[0];
    if (resp) {
      const ps = await db.select().from(schema.problems).where(eq(schema.problems.id, resp.problemId));
      const a = (await authorMap(db, [resp.responderUserId])).get(resp.responderUserId);
      targetLabel = `Response by ${a?.name ?? "a member"} on: ${ps[0]?.title ?? "a problem"}`;
    } else targetLabel = "Response (not found)";
  } else if (r.targetType === "session") {
    const ss = await db.select().from(schema.sessions).where(eq(schema.sessions.id, r.targetId));
    const sess = ss[0];
    if (sess) {
      const a = await authorMap(db, [sess.mentorUserId, sess.requesterUserId]);
      targetLabel = `Session: ${a.get(sess.requesterUserId)?.name ?? "Member"} with mentor ${a.get(sess.mentorUserId)?.name ?? "Member"} (${sess.requestedSlot})`;
    } else targetLabel = "Session (not found)";
  } else if (r.targetType === "conversation") {
    const a = (await authorMap(db, [r.targetUserId ?? r.targetId])).get(r.targetUserId ?? r.targetId);
    targetLabel = a ? `Conversation with ${a.name} (${a.vpid})` : "Conversation";
  } else {
    // "filter" — an automatic record from the safety filter.
    const a = (await authorMap(db, [r.targetUserId ?? r.targetId])).get(r.targetUserId ?? r.targetId);
    targetLabel = a ? `Blocked attempt by ${a.name} (${a.vpid})` : "Blocked attempt (safety filter)";
  }
  const reporter = (await authorMap(db, [r.reporterUserId])).get(r.reporterUserId);
  return {
    id: r.id,
    referenceId: r.referenceId,
    targetType: r.targetType,
    targetId: r.targetId,
    targetLabel,
    category: r.category,
    description: r.description,
    status: r.status,
    isDemo: r.isDemo === 1,
    createdAt: r.createdAt.toISOString(),
    reporterName: r.isAuto === 1 ? "Safety filter (automatic)" : (reporter?.name ?? "Member"),
    reporterVpid: r.isAuto === 1 ? "" : (reporter?.vpid ?? ""),
    resolution: r.resolution,
    isAuto: r.isAuto === 1,
    sampleText: r.sampleText,
    targetUserId: r.targetUserId,
  };
}

// ---------------------------------------------------------------------------
// PROBLEM ROOM helpers (edit v6, brief §E) — shared by getDashboard,
// listMyRooms and getTodayBox so the room summary shape never drifts.
// ---------------------------------------------------------------------------

/** One row of "My Problem Rooms": the room, its problem, the OTHER main
 *  party from the viewer's perspective, and whether the outcome is waiting
 *  on the viewer's confirmation (the strongest "come back" signal). */
const roomSummaryShape = z.object({
  id: z.number(),
  problemId: z.number(),
  problemTitle: z.string(),
  status: z.string(), // "open" | "closed"
  isDemo: z.boolean(),
  myRole: z.string(), // "founder" | "responder" | "observer"
  otherName: z.string(),
  otherRole: z.string(),
  otherVpid: z.string(),
  stepNextDone: z.boolean(),
  stepCallDone: z.boolean(),
  needsMyConfirm: z.boolean(),
  hasUpdate: z.boolean(), // last activity was by someone else
  updatedAt: z.string(),
});

async function roomSummariesFor(db: Db, userId: number) {
  const rooms = await db.select().from(schema.problemRooms);
  const mine = rooms
    .filter(
      (r) => r.founderUserId === userId || r.responderUserId === userId || r.observerUserId === userId,
    )
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  if (mine.length === 0) return [];
  const problems = await db.select().from(schema.problems);
  const titleById = new Map(problems.map((p) => [p.id, p.title]));
  const people = await authorMap(
    db,
    mine.flatMap((r) => [r.founderUserId, r.responderUserId]),
  );
  return mine.map((r) => {
    const myRole = r.founderUserId === userId ? "founder" : r.responderUserId === userId ? "responder" : "observer";
    const otherId = myRole === "founder" ? r.responderUserId : r.founderUserId;
    const other = people.get(otherId);
    const myOutcome = myRole === "founder" ? r.founderOutcome : myRole === "responder" ? r.responderOutcome : "done";
    return {
      id: r.id,
      problemId: r.problemId,
      problemTitle: titleById.get(r.problemId) ?? "Problem",
      status: r.status,
      isDemo: r.isDemo === 1,
      myRole,
      otherName: other?.name ?? "Member",
      otherRole: other?.role ?? "",
      otherVpid: other?.vpid ?? "",
      stepNextDone: r.stepNextDone === 1,
      stepCallDone: r.stepCallDone === 1,
      needsMyConfirm: r.status === "open" && myRole !== "observer" && myOutcome === "",
      hasUpdate: r.lastActorUserId != null && r.lastActorUserId !== userId,
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

/** Loads member payloads for a set of user ids (with computed stats). */
async function membersByIds(db: Db, userIds: number[]) {
  const unique = [...new Set(userIds)];
  const map = new Map<number, z.infer<typeof memberShape>>();
  if (unique.length === 0) return map;
  const us = await db.select().from(schema.users).where(inArray(schema.users.id, unique));
  const ps = await db.select().from(schema.profiles).where(inArray(schema.profiles.userId, unique));
  const statsMap = await computeStatsMap(db);
  const profByUser = new Map(ps.map((p) => [p.userId, p]));
  for (const u of us) {
    const p = profByUser.get(u.id);
    if (p) map.set(u.id, publicMember(u, p, statsMap.get(u.id)));
  }
  return map;
}

// ---------------------------------------------------------------------------
// SMART MATCHING (differentiator #9)
// ---------------------------------------------------------------------------
// When a founder posts a problem, directories make them search. VeriPeers
// instead scores every other member against the problem from REAL profile
// data: same sector (+40), same city (+25), each skill word that appears in
// the problem text (+10, capped at +30), plus a capped slice of their Help
// Score (max +20) so proven helpers surface first. Only Founders and
// Mentors are matched (mentees observe and learn; they are not sold as
// accountable helpers). Every match carries its reasons — a score nobody
// can explain is a score nobody trusts.

const matchShape = z.object({
  member: memberShape,
  score: z.number(),
  reasons: z.array(z.string()),
});

type MatchEntry = z.infer<typeof matchShape>;

async function matchForProblem(
  db: Db,
  problem: ProblemRow,
  limit: number,
): Promise<MatchEntry[]> {
  const us = await db.select().from(schema.users);
  const ps = await db.select().from(schema.profiles);
  const profByUser = new Map(ps.map((p) => [p.userId, p]));
  const statsMap = await computeStatsMap(db);
  const text = `${problem.title} ${problem.description} ${problem.sector}`.toLowerCase();
  const scored: MatchEntry[] = [];
  for (const u of us) {
    if (u.id === problem.authorUserId) continue;
    // Deleted accounts (§15) are never matched to anyone.
    if (u.isDeleted === 1) continue;
    if (u.role !== "Founder" && u.role !== "Mentor") continue;
    const p = profByUser.get(u.id);
    if (!p) continue;
    const stats = statsMap.get(u.id);
    let score = 0;
    const reasons: string[] = [];
    if (problem.sector && p.sector === problem.sector) {
      score += 40;
      reasons.push(`Same sector — ${p.sector}`);
    }
    const authorProfile = profByUser.get(problem.authorUserId);
    if (authorProfile?.city && p.city === authorProfile.city) {
      score += 25;
      reasons.push(`Same city — ${p.city}`);
    }
    const skillWords = p.skills
      .split(/[,/]/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length >= 4);
    let skillHits = 0;
    for (const w of skillWords) {
      if (text.includes(w)) skillHits += 1;
    }
    if (skillHits > 0) {
      score += Math.min(30, skillHits * 10);
      reasons.push(`Skills match this problem (${skillHits} skill${skillHits === 1 ? "" : "s"})`);
    }
    const help = Math.min(20, stats?.helpScore ?? 0);
    if (help > 0) {
      score += help;
      reasons.push(`Help Score ${stats?.helpScore ?? 0} from verified outcomes`);
    }
    if (score <= 0) continue;
    scored.push({ member: publicMember(u, p, stats), score, reasons });
  }
  return scored
    .sort((a, b) => b.score - a.score || b.member.helpScore - a.member.helpScore || a.member.name.localeCompare(b.member.name))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// HELP STREAK (differentiator #11, personal half)
// ---------------------------------------------------------------------------
// A help event = responding to a problem, having an intro accepted,
// completing a session (either side), or giving a vouch. The streak counts
// consecutive weeks (Monday-start) with at least one event, ending this
// week — or last week if this week has none yet, because a streak should
// not read "broken" on a Monday morning before the user has had a chance.

function weekStartMs(d: Date): number {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  return x.getTime();
}

async function helpStreakWeeks(db: Db, userId: number): Promise<number> {
  const weeks = new Set<number>();
  const mark = (d: Date) => weeks.add(weekStartMs(d));
  const rs = await db.select().from(schema.responses).where(eq(schema.responses.responderUserId, userId));
  for (const r of rs) mark(r.createdAt);
  const ss = await db.select().from(schema.sessions);
  for (const s of ss) {
    if (s.status === "completed" && (s.mentorUserId === userId || s.requesterUserId === userId)) mark(s.createdAt);
  }
  const vs = await db.select().from(schema.vouches).where(eq(schema.vouches.voucherUserId, userId));
  for (const v of vs) mark(v.createdAt);
  if (weeks.size === 0) return 0;
  const WEEK = 7 * 24 * HOUR_MS;
  let cursor = weekStartMs(new Date());
  if (!weeks.has(cursor)) cursor -= WEEK; // grace: current week still open
  let streak = 0;
  while (weeks.has(cursor)) {
    streak += 1;
    cursor -= WEEK;
  }
  return streak;
}

// ===========================================================================
// 13. PROFESSIONAL SAFETY / ANTI-SPAM — helpers (the rules live here)
// ===========================================================================
// GOAL: VeriPeers stays a professional network — no spam, no abuse, no
// scams, no illegal trade in messages, posts, problems or responses.
// Everything is FREE and rule-based, in-app only: word/pattern lists +
// rate limits + a strike system. No paid moderation API is called.
//
// ★ DEVELOPERS — TUNING THIS SYSTEM ★
//   · LIMITS: change the numbers in SAFETY_LIMITS below. Nothing else
//     hard-codes a limit.
//   · WORD/PATTERN LISTS: add or remove entries in the FILTER_* lists
//     below. Each list is one category. Keep entries lower-case; matching
//     is case-insensitive and also checks a "squashed" copy of the text
//     (spaces/punctuation removed) so "c r y p t o  d o u b l e" still hits.
//   · WHAT A HIT DOES: a flagged message/post is NEVER saved or delivered.
//     The sender sees a plain message. The attempt is written to
//     moderation_logs. Serious categories (scam, drugs, threats, sexual,
//     payment requests, abuse) add a STRIKE and — for scam/illegal — an
//     automatic Trust Shield report (reports table, is_auto = 1) whose
//     sample is visible only in the Trust Shield demo view.
//   · STRIKES: 1 = warning · 2 = 24-hour read-only · 3 = suspended
//     (VPID status becomes "Suspended" on the public Verify page).
//     Strikes also come from UPHELD reports (resolveReport) — a dismissed
//     report never adds one.
// ===========================================================================

/** ★ All safety limits in one place — tune here. */
const SAFETY_LIMITS = {
  // Under-review / new accounts (verificationStatus is not "Verified"):
  UNDER_REVIEW_MAX_REQUESTS_PER_DAY: 3, // new message requests per day
  UNDER_REVIEW_MAX_MESSAGES_PER_DAY: 20, // total direct messages per day
  // Verified accounts (seeded demo members carry "Verified"; in production
  // this is anyone whose manual review completed):
  VERIFIED_MAX_REQUESTS_PER_DAY: 20,
  VERIFIED_MAX_MESSAGES_PER_DAY: 200,
  // Same (or near-identical) text sent to this many DIFFERENT people
  // triggers a spam hold:
  MASS_SPAM_DISTINCT_RECIPIENTS: 3,
  SPAM_HOLD_HOURS: 24, // sending paused after a mass-spam trigger
  STRIKE2_RESTRICTION_HOURS: 24, // strike 2 = read-only for this long
  SLOW_MODE_MINUTES: 10, // community slow mode: 1 post per member per 10 min
} as const;

/** Plain user-facing lines — the UI shows these word for word. */
const SAFETY_COPY = {
  contactShield:
    "Contact details are not allowed in a first message. Build trust inside VeriPeers first.",
  filterBlocked: "This message was not sent. It breaks VeriPeers' professional rules.",
  postBlocked: "This was not posted. It breaks VeriPeers' professional rules.",
} as const;

// --- CONTACT-DETAIL & LINK SHIELD patterns ---------------------------------
// Blocked in a first/request message, and for under-review accounts
// everywhere. Verified accounts in an ACCEPTED conversation may share
// links — but payment requests are always blocked (FILTER_PAYMENT below).
const CONTACT_PATTERNS: RegExp[] = [
  /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/, // Indian mobile number
  /\b[\w.+-]+@[\w-]+\.[\w.]+\b/, // email address
  /https?:\/\/|www\.|\b[\w-]+\.(?:com|in|io|co|net|org|me|link)\b/i, // URL / domain
  /wa\.me|whatsapp\.com|t\.me\/|telegram\.me/i, // WhatsApp / Telegram links
  /\b(?:whatsapp|telegram)\b[^.]{0,40}(?:number|no\.?|id|handle|@)/i, // "WhatsApp me on…"
  /\b[\w.\-]{2,}@(?:ybl|paytm|okaxis|okbizaxis|okhdfcbank|okicici|oksbi|upi|apl|axl|ibl|sbi)\b/i, // UPI id
  /\bupi\s*(?:id)?\s*[:\-]/i, // "UPI id: …"
];

// --- ABUSE & ILLEGAL CONTENT FILTER lists ----------------------------------
// ★ EDIT THESE LISTS to tune the filter. Lower-case words/phrases. The
// lists are deliberately practical, not exhaustive — pair them with the
// report + strike system for anything they miss.

// Abusive / profane language (English + common Hinglish abuse).
const FILTER_ABUSE: string[] = [
  "fuck", "fucking", "bitch", "bastard", "asshole", "whore", "slut",
  "dickhead", "motherfucker", "son of a bitch",
  // Hinglish abuse (transliterated — how it is actually typed in India):
  "chutiya", "chutiye", "madarchod", "bhosdike", "bhosdi", "behenchod",
  "bhenchod", "haramkhor", "kamina", "kaminey", "saala kutta",
  "gandu", "lavde", "jhantu",
  // NOTE for developers: short transliterations that also appear inside
  // innocent English words (e.g. "randi" inside "branding") are kept OUT
  // on purpose — substring matching would false-positive on real talk.
];
// Sexual content / solicitation.
const FILTER_SEXUAL: string[] = [
  "porn", "pornography", "nude photo", "nudes", "sex chat", "sexting",
  "escort service", "call girl", "adult service", "onlyfans",
  "send nudes", "hook up tonight", "horny",
];
// Threats / harassment.
const FILTER_THREATS: string[] = [
  "i will kill you", "kill you", "i'll kill", "burn your", "destroy you",
  "i know where you live", "beat you up", "thrash you", "acid attack",
  "rape threat", "will murder", "hunt you down",
];
// Scams — crypto doubling, MLM/pyramid, work-from-home fees, lottery,
// fake job/internship fees, gift-card/payment scams.
const FILTER_SCAM: string[] = [
  "double your money", "crypto doubling", "bitcoin doubling",
  "guaranteed returns", "guaranteed profit", "200% return", "300% return",
  "mlm", "pyramid scheme", "chain marketing", "binary plan",
  "work from home fee", "joining fee", "registration fee to start",
  "pay joining fee", "pay a joining", "earn money fast",
  "earn rs", "daily income guaranteed", "part time income guaranteed",
  "you won a lottery", "lottery winner", "claim your prize",
  "won a prize", "lucky draw winner",
  "pay fee for job", "job fee", "internship fee", "pay for internship",
  "security deposit for job", "gift card scam", "buy gift cards and",
  "send gift card", "itunes card code", "google play card code",
  "investment plan daily profit", "telegram investment", "trading tips guaranteed",
];
// Drugs / illegal trade.
const FILTER_DRUGS: string[] = [
  "buy cocaine", "sell cocaine", "heroin for sale", "buy heroin",
  "mdma for sale", "buy mdma", "ganja for sale", "buy ganja",
  "weed for sale", "buy weed", "charas", "smack for sale",
  "drugs for sale", "buy drugs", "sell drugs", "fake degree certificate",
  "fake marksheet", "buy fake certificate", "hacked accounts for sale",
];
// Payment requests — ALWAYS flagged, even between verified accounts in an
// accepted conversation (money moves only through recorded sessions).
const FILTER_PAYMENT: string[] = [
  "send money to", "pay me on upi", "upi me", "transfer money to my",
  "send payment to", "pay the fee to", "send ₹", "send rs.",
  "gpay me", "phonepe me", "paytm me", "scan this qr and pay",
  "advance payment personally",
];
// Sales spam — bulk marketing templates.
const FILTER_SALES_SPAM: string[] = [
  "buy now limited offer", "90% discount today only", "bulk sms service",
  "promote your business to 1 lakh", "database of leads for sale",
  "buy followers", "buy instagram followers", "buy likes",
  "cheap followers", "social media marketing package rs",
  "loan approved instantly no documents", "instant loan no cibil",
];

type FilterHit = { category: string; strike: boolean; autoReport: boolean };

/** Squash text for matching: lower-case, and a copy with spaces/punct
 *  removed so spaced-out evasions ("c r y p t o") still match phrases.
 *  ★ The ₹ symbol is normalised to "rs" on BOTH sides, never stripped:
 *  stripping it turned the pattern "send ₹" into the bare fragment
 *  "send", which false-matched innocent words like "sending" and cost a
 *  member a strike (found by the gap-closing click-through test,
 *  2026-11-29). Squashed patterns shorter than 4 characters are also
 *  skipped — a fragment that short matches inside ordinary words; the
 *  raw-text check above still catches those patterns written normally. */
function filterHit(text: string): FilterHit | null {
  const lower = ` ${text.toLowerCase()} `;
  const squash = (s: string): string => s.toLowerCase().replace(/₹/g, "rs").replace(/[^a-z0-9]/g, "");
  const squashed = squash(text);
  const inList = (list: string[]): boolean =>
    list.some((w) => {
      if (lower.includes(w)) return true;
      const sw = squash(w);
      return sw.length >= 4 && squashed.includes(sw);
    });
  // Order matters: the most serious categories are checked first.
  if (inList(FILTER_PAYMENT)) return { category: "Payment request", strike: true, autoReport: true };
  if (inList(FILTER_SCAM)) return { category: "Scam", strike: true, autoReport: true };
  if (inList(FILTER_DRUGS)) return { category: "Drugs / illegal trade", strike: true, autoReport: true };
  if (inList(FILTER_THREATS)) return { category: "Threats / harassment", strike: true, autoReport: true };
  if (inList(FILTER_SEXUAL)) return { category: "Sexual content", strike: true, autoReport: true };
  if (inList(FILTER_ABUSE)) return { category: "Abusive language", strike: true, autoReport: false };
  if (inList(FILTER_SALES_SPAM)) return { category: "Sales spam", strike: false, autoReport: false };
  return null;
}

function hasContactDetail(text: string): boolean {
  return CONTACT_PATTERNS.some((re) => re.test(text));
}

/** Normalised text for duplicate / mass-spam comparison. */
function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

type SafetyRow = typeof schema.userSafety.$inferSelect;

/** Loads (creating if needed) the member's safety record. */
async function getSafety(db: Db, userId: number): Promise<SafetyRow> {
  const rows = await db.select().from(schema.userSafety).where(eq(schema.userSafety.userId, userId));
  if (rows[0]) return rows[0];
  const inserted = await db.insert(schema.userSafety).values({ userId }).returning();
  const row = inserted[0];
  if (!row) throw new Error("Safety record could not be created.");
  return row;
}

/** "Verified" for safety limits = the profile carries the Verified status
 *  (demo members, and in production anyone whose manual review passed).
 *  Everyone else is "under review" and gets the lower limits + shield. */
async function isVerifiedMember(db: Db, userId: number): Promise<boolean> {
  const ps = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
  return ps[0]?.verificationStatus === "Verified";
}

/**
 * READ-ONLY GATE: suspended accounts and strike-2 restricted accounts can
 * READ everything but cannot send or post. Spam-held accounts cannot send
 * messages. Every send/post action calls this first; the error text is
 * plain and says why, and until when.
 */
async function assertCanSend(db: Db, userId: number, opts?: { messageOnly?: boolean }): Promise<SafetyRow> {
  const s = await getSafety(db, userId);
  // Suspension state = the isSuspended switch alone (admin edit):
  // applyStrike sets it at Strike 3, admins set/clear it directly.
  // Strikes are the member's history, never a second switch — an admin
  // reinstate lifts a suspension without erasing that history.
  if (s.isSuspended === 1) {
    throw new Error("Your account is suspended under VeriPeers' Professional Rules (3 strikes). Your VPID now shows “Suspended”. You can read, but you cannot send or post.");
  }
  if (s.restrictedUntil && s.restrictedUntil.getTime() > Date.now()) {
    throw new Error(`You are in read-only mode until ${s.restrictedUntil.toLocaleString("en-IN")} (Strike 2). You can read everything, but you cannot send messages or post until then.`);
  }
  if (opts?.messageOnly && s.spamHoldUntil && s.spamHoldUntil.getTime() > Date.now()) {
    throw new Error(`Sending is paused until ${s.spamHoldUntil.toLocaleString("en-IN")} — the same message was sent to many people, which looks like spam. Please wait, then write to people one by one.`);
  }
  return s;
}

/** Next Trust Shield reference ID (TS-YYYY-NNNN) — shared by manual
 *  reports, auto filter reports and the demo seed. */
async function nextReportRef(db: Db): Promise<string> {
  const key = "report_seq";
  const rows = await db.select().from(schema.meta).where(eq(schema.meta.key, key));
  const next = (rows[0] ? Number.parseInt(rows[0].value, 10) || 0 : 0) + 1;
  if (rows[0]) {
    await db.update(schema.meta).set({ value: String(next) }).where(eq(schema.meta.key, key));
  } else {
    await db.insert(schema.meta).values({ key, value: String(next) });
  }
  return `TS-${new Date().getFullYear()}-${String(next).padStart(4, "0")}`;
}

// ===========================================================================
// 16. COMMUNITY PARTNER — helpers (partner edit)
// ===========================================================================
// A community becomes a Partner Community ONLY by choosing "Partner
// Community" in the create wizard — there is no admin panel, no seed and
// no code path that lists a community as a partner before its own admin
// creates it here. The helpers below power §16's actions (createCommunity
// partner branch, invite codes, join requests, the Partner Admin tools).

/** How many Partner Communities exist right now — the honest counter
 *  behind the "Founding Community Partner" tag (first 50 partners). */
async function partnerCommunityCount(db: Db): Promise<number> {
  const rows = await db.select().from(schema.communities).where(eq(schema.communities.isPartner, 1));
  return rows.length;
}

/**
 * Generates a fresh invite code: VP-XXXXXX-XXXX from an unambiguous
 * alphabet (no 0/O/1/I), checked unique against every live code. One code
 * per community — regenerating replaces the stored code, so the old one
 * stops resolving the moment the new one is saved.
 */
async function generateInviteCode(db: Db): Promise<string> {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pick = (n: number) =>
    Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => alphabet[b % alphabet.length]).join("");
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = `VP-${pick(6)}-${pick(4)}`;
    const clash = await db.select().from(schema.communities).where(eq(schema.communities.inviteCode, code));
    if (!clash[0]) return code;
  }
  // Practically unreachable; fall back to a timestamp-flavoured code.
  return `VP-${pick(6)}-${String(Date.now() % 10000).padStart(4, "0")}`;
}

/** Normalises a typed invite code for lookup (case/space-insensitive). */
function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

/** Finds the Partner Community a code belongs to (null when the code is
 *  unknown or was regenerated away). Only partner communities have codes. */
async function communityByInviteCode(db: Db, rawCode: string) {
  const code = normalizeInviteCode(rawCode);
  if (!code) return null;
  const rows = await db.select().from(schema.communities).where(eq(schema.communities.inviteCode, code));
  const c = rows[0];
  return c && c.isPartner === 1 ? c : null;
}

/** A member's VPID by user id ("" when no profile exists). */
async function vpidOf(db: Db, userId: number): Promise<string> {
  const ps = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
  return ps[0]?.vpid ?? "";
}

/** The partner fields every community payload carries (list + detail).
 *  Magnet edit: the federation fields (track / sponsor opt-in / founded
 *  year) ride along from the same one place (§18 helpers). */
function partnerFields(c: typeof schema.communities.$inferSelect) {
  return {
    isPartner: c.isPartner === 1,
    isFoundingPartner: c.isFoundingPartner === 1,
    aboutText: c.aboutText,
    partnerCity: c.partnerCity,
    intakeOpen: c.intakeOpen === 1,
    track: c.track,
    sponsorOptIn: c.sponsorOptIn === 1,
    foundedYear: c.foundedYear ?? null,
  };
}

/** Writes one row to the moderation log (every blocked attempt lands here). */
async function logModeration(
  db: Db,
  entry: { actorUserId: number; targetUserId?: number; kind: string; category: string; sample: string; detail: string },
): Promise<void> {
  await db.insert(schema.moderationLogs).values({
    actorUserId: entry.actorUserId,
    targetUserId: entry.targetUserId ?? null,
    kind: entry.kind,
    category: entry.category,
    sampleText: entry.sample.slice(0, 200),
    detail: entry.detail,
  });
}

/**
 * Adds ONE strike and applies the three-strike ladder:
 *   Strike 1 → warning notification + dashboard "My standing" box.
 *   Strike 2 → 24-hour read-only restriction.
 *   Strike 3 → suspended; the profile's public verification status becomes
 *              "Suspended" (Verify page + receipt note it, no details).
 */
async function applyStrike(db: Db, userId: number, reason: string): Promise<number> {
  const s = await getSafety(db, userId);
  const strikes = Math.min(3, s.strikes + 1);
  const patch: Partial<SafetyRow> = { strikes };
  if (strikes === 2) {
    patch.restrictedUntil = new Date(Date.now() + SAFETY_LIMITS.STRIKE2_RESTRICTION_HOURS * HOUR_MS);
  }
  if (strikes >= 3) {
    patch.isSuspended = 1;
    // Record the status held BEFORE this suspension (admin edit) so an
    // admin Reinstate can restore it exactly — see §17.
    const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
    const prof = profs[0];
    await db
      .update(schema.profiles)
      .set({
        verificationStatus: "Suspended",
        statusBeforeSuspension: prof && prof.verificationStatus !== "Suspended" ? prof.verificationStatus : (prof?.statusBeforeSuspension ?? null),
      })
      .where(eq(schema.profiles.userId, userId));
  }
  await db.update(schema.userSafety).set(patch).where(eq(schema.userSafety.userId, userId));
  const msg =
    strikes === 1
      ? `Warning — Strike 1 of 3: ${reason} Please follow the Professional Rules; two more strikes suspend the account.`
      : strikes === 2
        ? `Strike 2 of 3: ${reason} Your account is read-only for 24 hours. One more strike suspends it.`
        : `Strike 3 of 3: ${reason} Your account is suspended and your VPID now shows “Suspended”.`;
  await notify(db, userId, msg);
  return strikes;
}

/** Auto-creates a Trust Shield record for a serious blocked attempt. The
 *  sample is stored here only — it is never delivered or posted. */
async function createAutoReport(
  db: Db,
  entry: { offenderUserId: number; reporterUserId: number; category: string; sample: string; detail: string },
): Promise<void> {
  await db.insert(schema.reports).values({
    referenceId: await nextReportRef(db),
    reporterUserId: entry.reporterUserId,
    targetType: "filter",
    targetId: entry.offenderUserId,
    targetUserId: entry.offenderUserId,
    category: entry.category,
    description: entry.detail,
    isAuto: 1,
    sampleText: entry.sample.slice(0, 200),
  });
}

// ===========================================================================
// 17. ADMIN — helpers (admin edit)
// ===========================================================================
// The Admin Panel is staff tooling, not a member feature. The rules:
//
//   · EVERY admin action calls requireAdmin() as its first step. The
//     caller's role is read from the users table on the server — the
//     client hiding the Admin Panel link is only presentation.
//   · Admins review and decide; they never rewrite history. No admin
//     action writes to problems, responses, sessions, rooms, reviews or
//     vouches, and Help Score / outcome numbers are computed from those
//     tables on every read — so there is nothing here that CAN fake an
//     outcome. The panel states this in its UI as well.
//   · Suspension is one switch (user_safety.is_suspended) shared with
//     the Strike-3 path, so an admin suspension behaves exactly like a
//     Strike-3 suspension everywhere: Verify page shows "Suspended",
//     assertCanSend blocks sending/posting, reading still works.

/** The one gate every admin action passes through. Throws unless the
 *  caller is a live Admin account. */
async function requireAdmin(db: Db, adminUserId: number): Promise<UserRow> {
  const rows = await db.select().from(schema.users).where(eq(schema.users.id, adminUserId));
  const u = rows[0];
  if (!u || u.role !== "Admin" || u.isDeleted === 1) {
    throw new Error("Admin access only. This action is restricted to the VeriPeers admin account.");
  }
  return u;
}

/** Suspends a member the admin way: same switch as Strike 3, plus the
 *  member's current verification status is remembered so Reinstate can
 *  restore it exactly. Strikes are NOT changed by an admin suspension. */
async function suspendAccount(db: Db, userId: number): Promise<void> {
  const s = await getSafety(db, userId);
  const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
  const prof = profs[0];
  if (prof && prof.verificationStatus !== "Suspended") {
    await db
      .update(schema.profiles)
      .set({ verificationStatus: "Suspended", statusBeforeSuspension: prof.verificationStatus })
      .where(eq(schema.profiles.userId, userId));
  }
  if (s.isSuspended !== 1) {
    await db.update(schema.userSafety).set({ isSuspended: 1 }).where(eq(schema.userSafety.userId, userId));
  }
}

/** Reinstates a member: clears ONLY the suspension switch and restores
 *  the verification status recorded at suspension time. The strike
 *  count and any restriction / spam-hold times are HISTORY — an admin
 *  reinstate must never erase them (standing is read-only for admins;
 *  a strike earned from an upheld report stays earned). A restriction
 *  that has not yet expired simply runs out on its own clock. Because
 *  applyStrike always sets isSuspended = 1 when Strike 3 lands, the
 *  switch alone is the suspension state everywhere (assertCanSend,
 *  getMySafety, the panel) — strikes never double as a second switch. */
async function reinstateAccount(db: Db, userId: number): Promise<void> {
  await getSafety(db, userId); // ensure the row exists before updating
  await db
    .update(schema.userSafety)
    .set({ isSuspended: 0 })
    .where(eq(schema.userSafety.userId, userId));
  const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
  const prof = profs[0];
  if (prof && prof.verificationStatus === "Suspended") {
    await db
      .update(schema.profiles)
      .set({
        verificationStatus: prof.statusBeforeSuspension ?? "Verification recorded — under review",
        statusBeforeSuspension: null,
      })
      .where(eq(schema.profiles.userId, userId));
  }
}

/** One member + their safety standing, for the Admin Panel's account
 *  list. Read-only: standing is REPORTED here, never edited here. */
const adminStandingShape = z.object({
  member: memberShape,
  strikes: z.number(),
  isSuspended: z.boolean(),
  restrictedUntil: z.string().nullable(),
  spamHoldUntil: z.string().nullable(),
});

/** The admin form of a Trust Shield report: the public report shape plus
 *  the reported member's VPID and whether the conversation this report
 *  paused is still paused (brief §2b — both parties' VPIDs + pause state). */
const adminReportShape = reportShape.extend({
  targetVpid: z.string(),
  conversationPaused: z.boolean(),
});

async function adminReportOut(db: Db, r: ReportRow) {
  const base = await reportOut(db, r);
  let conversationPaused = false;
  if (r.targetType === "conversation" && r.status !== "resolved") {
    const convs = await db.select().from(schema.conversations).where(eq(schema.conversations.id, r.targetId));
    conversationPaused = convs[0]?.isPaused === 1;
  }
  return {
    ...base,
    targetVpid: r.targetUserId ? await vpidOf(db, r.targetUserId) : "",
    conversationPaused,
  };
}

/** Is there a block between these two members, in EITHER direction? A
 *  block stops messages and requests both ways. */
async function blockedEitherWay(db: Db, a: number, b: number): Promise<boolean> {
  const rows = await db.select().from(schema.blocks);
  return rows.some(
    (r) =>
      (r.blockerUserId === a && r.blockedUserId === b) ||
      (r.blockerUserId === b && r.blockedUserId === a),
  );
}

/** All user ids this member has blocked (for hiding content in lists). */
async function blockedIdsFor(db: Db, userId: number): Promise<Set<number>> {
  const rows = await db.select().from(schema.blocks).where(eq(schema.blocks.blockerUserId, userId));
  return new Set(rows.map((r) => r.blockedUserId));
}

/**
 * CONNECTION CHECK for message requests: two members are "connected" (and
 * may chat directly, no request step) when ANY of these is true —
 *   · an intro between them was accepted (either direction),
 *   · they share a Problem Room,
 *   · they are members of the same community,
 *   · they already have an accepted conversation.
 */
async function areConnected(db: Db, a: number, b: number): Promise<boolean> {
  const convs = await db.select().from(schema.conversations);
  if (
    convs.some(
      (c) =>
        c.status === "accepted" &&
        ((c.userAId === a && c.userBId === b) || (c.userAId === b && c.userBId === a)),
    )
  ) return true;
  const problems = await db.select().from(schema.problems);
  const authorByProblem = new Map(problems.map((p) => [p.id, p.authorUserId]));
  const responses = await db.select().from(schema.responses);
  if (
    responses.some(
      (r) =>
        r.isIntroAccepted === 1 &&
        ((authorByProblem.get(r.problemId) === a && r.responderUserId === b) ||
          (authorByProblem.get(r.problemId) === b && r.responderUserId === a)),
    )
  ) return true;
  const rooms = await db.select().from(schema.problemRooms);
  const pair = (x: number, y: number, z: number | null) =>
    (x === a && (y === b || z === b)) || (x === b && (y === a || z === a));
  if (rooms.some((r) => pair(r.founderUserId, r.responderUserId, r.observerUserId))) return true;
  const members = await db.select().from(schema.communityMembers);
  const commsOf = (uid: number) => new Set(members.filter((m) => m.userId === uid).map((m) => m.communityId));
  const ca = commsOf(a);
  for (const cid of commsOf(b)) if (ca.has(cid)) return true;
  return false;
}

/**
 * THE CONTENT GATE — every message, post, problem, response and room
 * message passes through here before it is saved.
 *   context "first"    → a first/request message: contact shield ON.
 *   context "accepted" → an accepted conversation: shield OFF for verified
 *                        senders (links allowed), ON for under-review.
 *   context "public"   → community post / problem / response / room:
 *                        shield ON only for under-review senders.
 * Payment requests and the abuse/illegal filter apply in EVERY context.
 * On a block: log it, apply strike/auto-report where the category says
 * so, and throw the plain user-facing line. Returns nothing on success.
 */
async function enforceContent(
  db: Db,
  opts: { userId: number; targetUserId?: number; text: string; context: "first" | "accepted" | "public"; isPost?: boolean },
): Promise<void> {
  const verified = await isVerifiedMember(db, opts.userId);
  const shieldOn = opts.context === "first" || !verified;
  if (shieldOn && hasContactDetail(opts.text)) {
    await logModeration(db, {
      actorUserId: opts.userId,
      targetUserId: opts.targetUserId,
      kind: "contact_shield",
      category: "Contact details in first message",
      sample: opts.text,
      detail: "Blocked by the contact-detail shield (phone/email/link/handle/UPI pattern). No strike — a warning rule, not a ban rule.",
    });
    throw new Error(SAFETY_COPY.contactShield);
  }
  const hit = filterHit(opts.text);
  if (hit) {
    await logModeration(db, {
      actorUserId: opts.userId,
      targetUserId: opts.targetUserId,
      kind: "filter_block",
      category: hit.category,
      sample: opts.text,
      detail: `Blocked by the content filter (${hit.category}). ${hit.strike ? "Strike added." : "No strike for this category."}`,
    });
    if (hit.autoReport) {
      await createAutoReport(db, {
        offenderUserId: opts.userId,
        reporterUserId: opts.targetUserId ?? opts.userId,
        category: hit.category,
        sample: opts.text,
        detail: `Automatic Trust Shield record: a ${opts.isPost ? "post" : "message"} was blocked by the safety filter (${hit.category}). The attempt was not delivered. Sample is shown in this demo view only.`,
      });
    }
    if (hit.strike) {
      await applyStrike(db, opts.userId, `A ${opts.isPost ? "post" : "message"} was blocked by the safety filter (${hit.category}).`);
    }
    throw new Error(opts.isPost ? SAFETY_COPY.postBlocked : SAFETY_COPY.filterBlocked);
  }
}

// ===========================================================================
// 14. SAFETY V2 — privacy controls, payment warnings, impersonation,
//     young-mentee rules, profile visibility, account security
// ===========================================================================
// This edit adds the second layer of safety on top of §13. Same rules as
// §13: everything is free, rule-based and in-app; limits live in named
// constants; user-facing lines are plain words. ★ DEVELOPERS: tune the
// pattern lists and limits HERE, in this section.

// --- PAYMENT WARNING patterns (borderline, NOT blocked) --------------------
// §13's FILTER_PAYMENT blocks hard payment requests ("pay me on UPI").
// These BORDERLINE phrases suggest paying outside VeriPeers without
// demanding it outright ("we can settle directly", "cash is fine"). The
// message IS delivered, but flagged payment_warning = 1 so the RECEIVER
// sees: "Never pay outside VeriPeers. Real sessions are paid only inside
// the app." — the warning protects the receiver without censoring talk.
const PAYMENT_WARN_PATTERNS: RegExp[] = [
  /\bpay\b[^.]{0,30}\boutside\b/i,
  /\boutside\s+(?:the\s+)?(?:app|veripeers|platform)\b/i,
  /\bdirect\s+(?:upi|payment|transfer)\b/i,
  /\bupi\s+direct\b/i,
  /\bbank\s+transfer\b/i,
  /\bpay\s+(?:me\s+)?(?:in\s+)?cash\b/i,
  /\bcash\s+(?:payment|only|works|is\s+fine)\b/i,
  /\bpay\s+me\s+personally\b/i,
  /\bsettle\s+(?:it\s+)?(?:directly|outside|offline)\b/i,
  /\bno\s+need\s+to\s+(?:pay|book)\s+(?:here|on\s+veripeers|in\s+the\s+app)\b/i,
];

/** True when a message/post carries a borderline pay-outside pattern.
 *  Hard payment requests never reach here — the §13 filter blocks them
 *  first — so this only flags the grey zone. */
function paymentWarningHit(text: string): boolean {
  return PAYMENT_WARN_PATTERNS.some((re) => re.test(text));
}

// --- MESSAGE PRIVACY (who may send me a Message Request) -------------------
// The receiver's setting lives on profiles.msg_privacy. It gates NEW
// requests only — two people who are already connected (intro, Problem
// Room, same community, accepted chat) can always keep talking.

/** May `sender` open a NEW conversation with `target` under the target's
 *  message-privacy setting? Returns a plain refusal line, or null when
 *  the request is allowed. Called from startConversation only for pairs
 *  that are NOT already connected. */
async function msgPrivacyRefusal(
  db: Db,
  sender: { id: number; role: string },
  targetUserId: number,
): Promise<string | null> {
  const ps = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, targetUserId));
  const setting = ps[0]?.msgPrivacy ?? "verified";
  if (setting === "nobody") {
    return "This member does not accept message requests. You can still meet them in a community or through a problem they posted.";
  }
  if (setting === "founders_mentors" && sender.role === "Mentee") {
    return "This member accepts message requests from Founders and Mentors only.";
  }
  if (setting === "communities") {
    // Not connected (checked by the caller) also means no shared
    // community — areConnected() counts a shared community as connected.
    return "This member accepts message requests only from people in their communities. Join one of their communities first.";
  }
  // Default "verified": the sender must be a Verified member (manual
  // review completed). Under-review accounts are told how to qualify.
  if (!(await isVerifiedMember(db, sender.id))) {
    return "This member accepts message requests from verified members only. Your account is still under review — once your verification review is complete, you will be able to send requests.";
  }
  return null;
}

// --- YOUNG MENTEE safety (under 18) -----------------------------------------
// A Young Mentee can use communities, problems and booked mentor
// sessions — but 1:1 chat is allowed ONLY with a mentor they have a
// booked session with (any session row between the pair counts: it was
// booked through the platform, so it is visible and recorded).

/** Is either side of this pair a Young Mentee? */
async function youngInPair(db: Db, a: number, b: number): Promise<boolean> {
  const ps = await db
    .select()
    .from(schema.profiles)
    .where(inArray(schema.profiles.userId, [a, b]));
  return ps.some((p) => p.isYoung === 1);
}

/** Does a booked session exist between these two members? */
async function hasBookedSessionBetween(db: Db, a: number, b: number): Promise<boolean> {
  const rows = await db.select().from(schema.sessions);
  return rows.some(
    (s) =>
      (s.mentorUserId === a && s.requesterUserId === b) ||
      (s.mentorUserId === b && s.requesterUserId === a),
  );
}

// --- IMPERSONATION protection -----------------------------------------------
// A new sign-up whose name is very similar to an existing VERIFIED
// member's name is flagged automatically: the profile is marked
// under_review and a Trust Shield record ("Possible impersonation —
// review") is created for a human to decide. Similarity = same name
// ignoring case/spaces, one name inside the other, or a small edit
// distance (typosquatting like "Priya Niar"). Deliberately conservative:
// it flags for REVIEW, it never blocks or punishes by itself.

/** Classic Levenshtein edit distance (names are short — cost is trivial). */
function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      cur.push(Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost));
    }
    prev = cur;
  }
  return prev[n] ?? 0;
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z]/g, "");
}

function namesVerySimilar(a: string, b: string): boolean {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const shorter = Math.min(x.length, y.length);
  const longer = Math.max(x.length, y.length);
  // One name inside the other ("Priya Nair" vs "Priya Nair Sharma") with
  // a close length ratio — a near-copy, not a common first name.
  if (shorter >= 6 && (x.includes(y) || y.includes(x)) && shorter / longer >= 0.7) return true;
  // Small typo distance on reasonably long names.
  if (longer >= 7 && editDistance(x, y) <= 2) return true;
  return false;
}

/** Runs once at sign-up: flags the NEW profile if its name is very
 *  similar to an existing Verified profile's name. */
async function checkImpersonation(db: Db, newUserId: number, newName: string): Promise<void> {
  const allUsers = await db.select().from(schema.users);
  const allProfiles = await db.select().from(schema.profiles);
  const verifiedIds = new Set(
    allProfiles.filter((p) => p.verificationStatus === "Verified").map((p) => p.userId),
  );
  const clash = allUsers.find(
    (u) => u.id !== newUserId && verifiedIds.has(u.id) && namesVerySimilar(newName, u.name),
  );
  if (!clash) return;
  await db
    .update(schema.profiles)
    .set({ underReview: 1 })
    .where(eq(schema.profiles.userId, newUserId));
  await db.insert(schema.reports).values({
    referenceId: await nextReportRef(db),
    reporterUserId: newUserId,
    targetType: "profile",
    targetId: newUserId,
    targetUserId: newUserId,
    category: "Possible impersonation — review",
    description: `Automatic flag at sign-up: this new profile's name is very similar to the Verified member ${clash.name}. The profile is marked "Under review" until this report is decided. Review the two profiles and decide: Uphold if it is an impersonation attempt, Dismiss if it is a genuine different person.`,
    isAuto: 1,
  });
  await notify(
    db,
    newUserId,
    "Your profile is under review: your name is very similar to an existing verified member's name, so our team is checking it is really you. You can use VeriPeers meanwhile — the review is normally quick.",
  );
}

// --- PROFILE VISIBILITY -------------------------------------------------------
// profiles.visibility: "public" | "members" | "private".
//   public  → anyone, signed in or not, sees the full profile.
//   members → signed-in members see it; the public (signed-out) view is
//             redacted to initials + role + city + VPID status + receipt.
//   private → only the member themselves and people CONNECTED with them
//             see it in full; everyone else gets the redacted form.
// Enforced in listDirectory, getProfile and verifyVpid via this helper.

async function profileVisibleTo(
  db: Db,
  profile: ProfileRow,
  viewerUserId: number | undefined,
): Promise<boolean> {
  if (profile.visibility === "public") return true;
  if (!viewerUserId) return false; // signed-out viewer: members/private redact
  if (viewerUserId === profile.userId) return true;
  if (profile.visibility === "members") return true;
  // "private": only people connected with the member.
  return areConnected(db, viewerUserId, profile.userId);
}

// --- LOGIN THROTTLE (account security) ---------------------------------------
// 5 failed sign-ins for one email lock sign-in for that email for 15
// minutes. Plain message, no lockout of the ACCOUNT itself — the right
// password works again after the wait, and a successful sign-in clears
// the counter. Rows live in login_attempts (one per email).
const LOGIN_LIMITS = {
  MAX_FAILS: 5,
  LOCK_MINUTES: 15,
} as const;

/** Throws the plain lock message when this email is currently locked. */
async function assertNotLoginLocked(db: Db, email: string): Promise<void> {
  const rows = await db.select().from(schema.loginAttempts).where(eq(schema.loginAttempts.email, email));
  const row = rows[0];
  if (row?.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((row.lockedUntil.getTime() - Date.now()) / 60_000));
    throw new Error(`Too many wrong sign-in attempts for this email. Sign-in is locked for about ${mins} more minute${mins === 1 ? "" : "s"}. Please wait, then try again with the correct password.`);
  }
}

/** Records one failed sign-in; locks the email at the limit. */
async function recordLoginFail(db: Db, email: string): Promise<void> {
  const rows = await db.select().from(schema.loginAttempts).where(eq(schema.loginAttempts.email, email));
  const row = rows[0];
  const fails = (row?.fails ?? 0) + 1;
  const lockedUntil =
    fails >= LOGIN_LIMITS.MAX_FAILS
      ? new Date(Date.now() + LOGIN_LIMITS.LOCK_MINUTES * 60_000)
      : (row?.lockedUntil ?? null);
  if (row) {
    await db
      .update(schema.loginAttempts)
      .set({ fails, lockedUntil, updatedAt: new Date() })
      .where(eq(schema.loginAttempts.email, email));
  } else {
    await db.insert(schema.loginAttempts).values({ email, fails, lockedUntil, updatedAt: new Date() });
  }
}

/** A successful sign-in clears the failure counter for that email. */
async function clearLoginFails(db: Db, email: string): Promise<void> {
  await db.delete(schema.loginAttempts).where(eq(schema.loginAttempts.email, email));
}

// ===========================================================================
// 18. COMMUNITY MAGNET — helpers (magnet edit)
// ===========================================================================
// The federation layer. Every rule the founder decided on 4 Dec 2026 is
// enforced HERE, on the server, not by hiding buttons in the client:
//   · The Director is the community's creator (same person §16 called the
//     Partner Admin — one identity, now with the Director title, badge
//     and gold card). Appointed roles live in community_roles.
//   · Chapter Lead power stops at their chapter: join approvals and
//     announcements check the chapter on every call; export and
//     sponsorship actions have no Chapter Lead path at all.
//   · The community fund is COMPUTED from money events (clinic seats on
//     community-hosted clinics + paid/delivered sponsorships) minus
//     recorded withdrawals — never a stored balance that can drift.
//   · Sponsorship split: community 90% / VeriPeers 10% of the AGREED
//     amount. The Director negotiates the amount; this code never sets
//     or changes a deal price.
//   · Clinic split: VeriPeers 10% (COMMISSION_PCT), community share set
//     by the Director per clinic (0–20%), host keeps the remainder.

type CommunityRow = typeof schema.communities.$inferSelect;

/**
 * MILESTONE PREMIUM ACCESS (magnet edit, founder's tiers): as a Partner
 * Community's REAL joined-member count grows, its Director unlocks
 * premium access in tiers — 50 members: sponsor details (the sponsor
 * directory); 100: mentor office-hours priority; 250: featured
 * discovery placement (the community leads the Communities list and
 * carries the Featured tag). Every check reads the live member count;
 * nothing here is granted by hand or by payment.
 */
const MILESTONE_TIERS = [
  { at: 50, key: "sponsor_details", label: "Sponsor details access — the sponsor directory opens for your community" },
  { at: 100, key: "mentor_priority", label: "Mentor office-hours priority for your members" },
  { at: 250, key: "featured", label: "Featured placement in community discovery" },
] as const;

/** The milestone state for one member count: which tiers are unlocked,
 *  the next tier, and progress (0–100) toward it. */
function milestoneState(memberCount: number) {
  const tiers = MILESTONE_TIERS.map((t) => ({ at: t.at, key: t.key as string, label: t.label, unlocked: memberCount >= t.at }));
  const next = tiers.find((t) => !t.unlocked) ?? null;
  const prevAt = tiers.filter((t) => t.unlocked).at(-1)?.at ?? 0;
  const progressPct = next ? Math.min(100, Math.round(((memberCount - prevAt) / (next.at - prevAt)) * 100)) : 100;
  return { memberCount, tiers, nextAt: next?.at ?? null, progressPct, sponsorDetailsUnlocked: memberCount >= 50, featured: memberCount >= 250 };
}

const milestoneShape = z.object({
  memberCount: z.number(),
  tiers: z.array(z.object({ at: z.number(), key: z.string(), label: z.string(), unlocked: z.boolean() })),
  nextAt: z.number().nullable(),
  progressPct: z.number(),
  sponsorDetailsUnlocked: z.boolean(),
  featured: z.boolean(),
});

/** The caller's role inside one community: "Director" (the creator),
 *  "ChapterLead" / "Moderator" (appointed rows), or null. Chapter-scoped
 *  roles carry their chapterId; a community-wide Moderator's is null. */
async function communityRoleOf(
  db: Db,
  community: CommunityRow,
  userId: number,
): Promise<{ role: "Director" | "ChapterLead" | "Moderator" | null; chapterId: number | null }> {
  if (community.creatorUserId === userId) return { role: "Director", chapterId: null };
  const rows = await db
    .select()
    .from(schema.communityRoles)
    .where(
      and(eq(schema.communityRoles.communityId, community.id), eq(schema.communityRoles.userId, userId)),
    );
  const lead = rows.find((r) => r.role === "ChapterLead");
  if (lead) return { role: "ChapterLead", chapterId: lead.chapterId };
  const mod = rows.find((r) => r.role === "Moderator");
  if (mod) return { role: "Moderator", chapterId: mod.chapterId };
  return { role: null, chapterId: null };
}

/** Gate: the caller must be this Partner Community's Director. */
async function requireDirector(db: Db, communityId: number, userId: number): Promise<CommunityRow> {
  const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, communityId));
  const community = cs[0];
  if (!community || community.isPartner !== 1) throw new Error("We could not find this Partner Community.");
  if (community.creatorUserId !== userId) {
    throw new Error("Only this community's Director can do that.");
  }
  return community;
}

/** Partner Communities this member DIRECTS (creator + partner) — powers
 *  the Director badge on profiles / the Verify page and the gold card. */
async function directorCommunitiesOf(db: Db, userId: number) {
  const rows = await db
    .select()
    .from(schema.communities)
    .where(and(eq(schema.communities.creatorUserId, userId), eq(schema.communities.isPartner, 1)))
    .orderBy(schema.communities.createdAt);
  return rows.map((c) => ({ id: c.id, name: c.name, track: c.track }));
}

const chapterShape = z.object({
  id: z.number(),
  name: z.string(),
  city: z.string(),
  lead: memberShape.nullable(),
  memberCount: z.number(),
  isMyChapter: z.boolean(),
});

type ChapterRow = typeof schema.communityChapters.$inferSelect;

/** Chapter payloads for one community, with each chapter's Lead as a full
 *  member and its EXACT member count (memberships carrying chapterId). */
async function chaptersOut(db: Db, communityId: number, viewerUserId?: number) {
  const chapters = await db
    .select()
    .from(schema.communityChapters)
    .where(eq(schema.communityChapters.communityId, communityId))
    .orderBy(schema.communityChapters.createdAt);
  const ms = await db
    .select()
    .from(schema.communityMembers)
    .where(eq(schema.communityMembers.communityId, communityId));
  const leads = await membersByIds(db, chapters.flatMap((c) => (c.leadUserId ? [c.leadUserId] : [])));
  return chapters.map((c) => ({
    id: c.id,
    name: c.name,
    city: c.city,
    lead: c.leadUserId ? (leads.get(c.leadUserId) ?? null) : null,
    memberCount: ms.filter((m) => m.chapterId === c.id).length,
    isMyChapter: viewerUserId ? ms.some((m) => m.userId === viewerUserId && m.chapterId === c.id) : false,
  }));
}

/** The appointed team of one community (Chapter Leads + Moderators) with
 *  member payloads — shown on the community page and in the Director's
 *  tools. The Director is not in this list (they are the creator). */
async function communityRolesOut(db: Db, communityId: number) {
  const rows = await db
    .select()
    .from(schema.communityRoles)
    .where(eq(schema.communityRoles.communityId, communityId))
    .orderBy(schema.communityRoles.createdAt);
  const members = await membersByIds(db, rows.map((r) => r.userId));
  const chapters = await db
    .select()
    .from(schema.communityChapters)
    .where(eq(schema.communityChapters.communityId, communityId));
  const chapterName = new Map(chapters.map((c) => [c.id, c.name]));
  return rows.flatMap((r) => {
    const m = members.get(r.userId);
    return m
      ? [{
          id: r.id,
          role: r.role,
          chapterId: r.chapterId,
          chapterName: r.chapterId ? (chapterName.get(r.chapterId) ?? "") : "",
          member: m,
        }]
      : [];
  });
}

const communityRoleShape = z.object({
  id: z.number(),
  role: z.string(),
  chapterId: z.number().nullable(),
  chapterName: z.string(),
  member: memberShape,
});

/**
 * COMMUNITY ACTIVITY — the honest numbers behind the Seal, the
 * sponsor-ready profile and the E-Cell League. Everything is counted
 * from the members' real activity: problems they answered, outcomes
 * confirmed on problems they helped with, clinics they hosted or that
 * were hosted BY this community, and how many members are Verified.
 * Nothing here is stored or editable.
 */
async function communityActivity(db: Db, communityId: number) {
  const ms = await db
    .select()
    .from(schema.communityMembers)
    .where(eq(schema.communityMembers.communityId, communityId));
  const memberIds = new Set(ms.map((m) => m.userId));
  const profiles = await db.select().from(schema.profiles);
  const statusByUser = new Map(profiles.map((p) => [p.userId, p.verificationStatus]));
  const verifiedMembers = ms.filter((m) => statusByUser.get(m.userId) === "Verified").length;
  const allResponses = await db.select().from(schema.responses);
  const memberResponses = allResponses.filter((r) => memberIds.has(r.responderUserId));
  const answeredProblems = new Set(memberResponses.map((r) => r.problemId));
  const allProblems = await db.select().from(schema.problems);
  const problemById = new Map(allProblems.map((p) => [p.id, p]));
  let outcomesConfirmed = 0;
  for (const pid of answeredProblems) {
    if (problemById.get(pid)?.status === "resolved") outcomesConfirmed += 1;
  }
  const allClinics = await db.select().from(schema.clinics);
  const clinicsHeld = allClinics.filter(
    (c) => c.communityId === communityId || memberIds.has(c.hostUserId),
  ).length;
  return {
    memberCount: ms.length,
    verifiedMembers,
    pctVerified: ms.length > 0 ? Math.round((verifiedMembers / ms.length) * 100) : 0,
    problemsAnswered: answeredProblems.size,
    outcomesConfirmed,
    clinicsHeld,
  };
}

/** Three-way split of ONE clinic seat (magnet edit): VeriPeers always
 *  COMMISSION_PCT (10%), the host community's fund takes the Director-set
 *  share (0–20%), the host keeps the rest. Whole rupees; the three parts
 *  always add back to the seat price exactly. */
function clinicSplit(seatPriceInr: number, communitySharePct: number) {
  const veripeersKeepsInr = seatPriceInr - Math.round((seatPriceInr * (100 - COMMISSION_PCT)) / 100);
  const communityGetsInr = Math.round((seatPriceInr * communitySharePct) / 100);
  return {
    hostGetsInr: seatPriceInr - veripeersKeepsInr - communityGetsInr,
    communityGetsInr,
    veripeersKeepsInr,
  };
}

/** Sponsorship split of an agreed amount: community 90 / VeriPeers 10. */
function sponsorshipSplit(agreedAmountInr: number) {
  const communityGetsInr = Math.round((agreedAmountInr * 90) / 100);
  return { communityGetsInr, veripeersKeepsInr: agreedAmountInr - communityGetsInr };
}

const fundLineShape = z.object({
  label: z.string(),
  amountInr: z.number(),
  at: z.string(),
});

/**
 * THE COMMUNITY FUND — computed, never stored. Credits: (a) the community
 * share of every seat sold on a clinic this community hosted (share %
 * locked on the clinic row at creation), (b) 90% of every sponsorship
 * that reached paid/delivered. Debits: the Director's recorded
 * withdrawals. The balance is credits − debits, so it cannot drift.
 */
async function communityFund(db: Db, communityId: number) {
  const lines: Array<{ label: string; amountInr: number; at: string }> = [];
  let clinicCreditsInr = 0;
  const hostedClinics = await db
    .select()
    .from(schema.clinics)
    .where(eq(schema.clinics.communityId, communityId));
  for (const clinic of hostedClinics) {
    if (clinic.communitySharePct <= 0) continue;
    const regs = await db
      .select()
      .from(schema.clinicRegistrations)
      .where(eq(schema.clinicRegistrations.clinicId, clinic.id));
    if (regs.length === 0) continue;
    const perSeat = Math.round((clinic.seatPriceInr * clinic.communitySharePct) / 100);
    const total = perSeat * regs.length;
    clinicCreditsInr += total;
    const problemRows = await db.select().from(schema.problems).where(eq(schema.problems.id, clinic.problemId));
    lines.push({
      label: `Clinic seats — “${problemRows[0]?.title ?? "Problem Clinic"}” (${regs.length} seat${regs.length === 1 ? "" : "s"} × ${inrShort(perSeat)} community share)`,
      amountInr: total,
      at: clinic.scheduledAt.toISOString(),
    });
  }
  let sponsorshipCreditsInr = 0;
  const deals = await db
    .select()
    .from(schema.sponsorshipProposals)
    .where(eq(schema.sponsorshipProposals.communityId, communityId));
  for (const d of deals) {
    if ((d.status === "paid" || d.status === "delivered") && d.agreedAmountInr) {
      const credit = sponsorshipSplit(d.agreedAmountInr).communityGetsInr;
      sponsorshipCreditsInr += credit;
      lines.push({
        label: `Sponsorship — ${d.companyName || "Sponsor"} (community's 90% of ${inrShort(d.agreedAmountInr)})`,
        amountInr: credit,
        at: (d.paidAt ?? d.updatedAt).toISOString(),
      });
    }
  }
  const withdrawals = await db
    .select()
    .from(schema.communityFundWithdrawals)
    .where(eq(schema.communityFundWithdrawals.communityId, communityId))
    .orderBy(desc(schema.communityFundWithdrawals.createdAt));
  const withdrawnInr = withdrawals.reduce((sum, w) => sum + w.amountInr, 0);
  lines.sort((a, b) => b.at.localeCompare(a.at));
  return {
    clinicCreditsInr,
    sponsorshipCreditsInr,
    withdrawnInr,
    balanceInr: clinicCreditsInr + sponsorshipCreditsInr - withdrawnInr,
    lines: lines.slice(0, 20),
    withdrawals: withdrawals.map((w) => ({
      id: w.id,
      amountInr: w.amountInr,
      note: w.note,
      createdAt: w.createdAt.toISOString(),
    })),
  };
}

/** "₹1,250" — the server-side twin of the client's inr() for fund lines. */
function inrShort(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

const sponsorshipShape = z.object({
  id: z.number(),
  communityId: z.number(),
  communityName: z.string(),
  companyName: z.string(),
  amountInr: z.number(),
  deliverables: z.string(),
  datesText: z.string(),
  status: z.string(),
  counterAmountInr: z.number().nullable(),
  agreedAmountInr: z.number().nullable(),
  communityGetsInr: z.number().nullable(),
  veripeersKeepsInr: z.number().nullable(),
  directorConfirmed: z.boolean(),
  sponsorConfirmed: z.boolean(),
  isDemo: z.boolean(),
  createdAt: z.string(),
  sponsor: memberShape.nullable(),
});

type SponsorshipRow = typeof schema.sponsorshipProposals.$inferSelect;

/** Sponsorship payload: the deal, its live 90/10 split (on the agreed
 *  amount once accepted; on the proposed amount before that, so both
 *  sides always see the money shape), and the sponsor's member identity. */
async function sponsorshipOut(db: Db, row: SponsorshipRow) {
  const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, row.communityId));
  const sponsorMap = await membersByIds(db, [row.sponsorUserId]);
  const split = row.agreedAmountInr ? sponsorshipSplit(row.agreedAmountInr) : null;
  return {
    id: row.id,
    communityId: row.communityId,
    communityName: cs[0]?.name ?? "Community",
    companyName: row.companyName,
    amountInr: row.amountInr,
    deliverables: row.deliverables,
    datesText: row.datesText,
    status: row.status,
    counterAmountInr: row.counterAmountInr,
    agreedAmountInr: row.agreedAmountInr,
    communityGetsInr: split?.communityGetsInr ?? null,
    veripeersKeepsInr: split?.veripeersKeepsInr ?? null,
    directorConfirmed: row.directorConfirmed === 1,
    sponsorConfirmed: row.sponsorConfirmed === 1,
    isDemo: row.isDemo === 1,
    createdAt: row.createdAt.toISOString(),
    sponsor: sponsorMap.get(row.sponsorUserId) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export const Actions = {
  // -------------------------------------------------------------------------
  // 1. Stats — every number on the home page is a COUNT over real rows.
  // -------------------------------------------------------------------------
  getStats: defineAction({
    description: "Returns real member, problem, community and session counts computed from the database.",
    request: z.object({}),
    response: z.object({
      members: z.number(),
      founders: z.number(),
      mentors: z.number(),
      mentees: z.number(),
      problems: z.number(),
      problemsResolved: z.number(),
      communities: z.number(),
      sessions: z.number(),
      cities: z.number(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users);
      const ps = await db.select().from(schema.problems);
      const cs = await db.select().from(schema.communities);
      const ss = await db.select().from(schema.sessions);
      const profs = await db.select().from(schema.profiles);
      // ADMIN (admin edit): staff accounts are not members — the public
      // member count covers only the three member roles.
      const memberUsers = us.filter((u) => u.role !== "Admin");
      return {
        members: memberUsers.length,
        founders: memberUsers.filter((u) => u.role === "Founder").length,
        mentors: memberUsers.filter((u) => u.role === "Mentor").length,
        mentees: memberUsers.filter((u) => u.role === "Mentee").length,
        problems: ps.length,
        problemsResolved: ps.filter((p) => p.status === "resolved").length,
        communities: cs.length,
        sessions: ss.length,
        cities: new Set(profs.map((p) => p.city.trim()).filter(Boolean)).size,
      };
    },
  }),

  // -------------------------------------------------------------------------
  // 2. Auth & profile
  // -------------------------------------------------------------------------
  signUp: defineAction({
    description: "Creates an account through the 3-step wizard (account → about you → verification checklist), generates the member's VPID, records what was provided for manual review, and returns the signed-in user.",
    request: z.object({
      name: z.string().trim().min(2).max(80),
      email: z.string().trim().email().max(120),
      // ACCOUNT SECURITY (safety v2): a strong password is required —
      // at least 8 characters AND at least one number. The messages are
      // plain words and are shown next to the password field.
      password: z
        .string()
        .min(8, "Password needs at least 8 characters.")
        .max(72)
        .regex(/\d/, "Password needs at least one number (0–9)."),
      role: z.enum(["Founder", "Mentor", "Mentee"]),
      // AGE CONFIRMATION (safety v2): the sign-up form asks "I am 18 or
      // older". If false, the account becomes a Young Mentee account
      // (role is forced to Mentee in the handler) with the under-18
      // safety rules from §14.
      isAdult: z.boolean().default(true),
      // CONSENT (§15, business ethics): step 3 of the wizard shows one
      // plain consent line with links to the Privacy Policy, Terms and
      // Professional Rules, and a tick box that is NEVER pre-ticked.
      // Sign-up is refused without it — consent is a server rule, not a
      // client nicety. (No timestamp is stored in this MVP; production
      // should store consent text version + timestamp — see the For
      // Developers page.)
      consent: z.boolean().default(false),
      headline: z.string().trim().max(120).default(""),
      sector: z.string().trim().max(60).default(""),
      city: z.string().trim().max(60).default(""),
      bio: z.string().trim().max(600).default(""),
      skills: z.string().trim().max(200).default(""),
      // Wizard step 2 (edit v6): college/company + what you need / can
      // help with, in your own words.
      affiliation: z.string().trim().max(120).default(""),
      needText: z.string().trim().max(400).default(""),
      // Wizard step 3 (edit v6): a document / registry reference the member
      // typed in (CIN, college ID…). RECORDED for manual review only —
      // this app performs NO automatic MCA/DPIIT/registry verification,
      // and the receipt wording below says exactly that.
      docRef: z.string().trim().max(80).default(""),
      // COMMUNITY INVITE CODE (partner edit): optional, step 1 of the
      // wizard. When it matches a Partner Community, sign-up finishes
      // with a join request already waiting for that community's admin
      // (or instant membership when the admin left intake open). An
      // unknown code never blocks sign-up — it is simply ignored, and
      // the member can still join from the Communities page.
      inviteCode: z.string().trim().max(24).default(""),
    }),
    response: z.object({ user: memberShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // CONSENT (§15): no tick, no account. Checked first, before any row
      // is written, with a plain correction the form shows at the box.
      if (!args.consent) {
        throw new Error("Please tick the consent box to finish — it confirms you have read the Privacy Policy, the Terms and the Professional Rules.");
      }
      const email = args.email.toLowerCase();
      const existing = await db.select().from(schema.users).where(eq(schema.users.email, email));
      if (existing[0]) throw new Error("An account with this email already exists. Sign in instead.");
      // YOUNG MENTEE rule (safety v2): an under-18 account is always a
      // Mentee account — the under-18 safety rules are written for
      // learners, not for people offering services or raising money.
      const role = args.isAdult ? args.role : "Mentee";
      const passwordHash = await hashPassword(args.password);
      const inserted = await db
        .insert(schema.users)
        .values({ email, passwordHash, name: args.name, role, lastSignInAt: new Date() })
        .returning();
      const user = inserted[0];
      if (!user) throw new Error("Sign-up failed. Please try again.");
      // Profile completion is what triggers VPID generation: one VPID per
      // member, minted here and never re-issued.
      const vpid = await nextVpid(db, role);
      const lists = checklistsFor(role);
      // Wizard step 3 honesty rule: if the member gave a document/registry
      // reference, it joins the RECORDED list with the words "manual
      // review" in its name — it never joins a "verified" list, and the
      // NOT-checked list (MCA/DPIIT/degrees…) stays exactly as it was.
      const checked = args.docRef
        ? [...lists.checked, "Document / registry reference recorded — manual review pending"]
        : lists.checked;
      const profileRows = await db
        .insert(schema.profiles)
        .values({
          userId: user.id,
          vpid,
          headline: args.headline,
          sector: args.sector,
          city: args.city,
          bio: args.bio,
          skills: args.skills,
          affiliation: args.affiliation,
          needText: args.needText,
          docRef: args.docRef,
          // Safety v2 defaults, stated on the sign-up form: message
          // requests from verified members only; profile visibility
          // Public for Founders/Mentors, Members only for Mentees. Both
          // are changeable any time in the dashboard.
          msgPrivacy: "verified",
          visibility: role === "Mentee" ? "members" : "public",
          isYoung: args.isAdult ? 0 : 1,
          // New sign-ups are "recorded — under review" (edit v6). Only the
          // seeded demo members carry the "Verified" status, and only
          // because their demo records were created as verified examples.
          verificationStatus: "Verification recorded — under review",
          checkedJson: JSON.stringify(checked),
          notCheckedJson: JSON.stringify(lists.notChecked),
          verifiedAt: new Date(),
        })
        .returning();
      const profile = profileRows[0];
      if (!profile) throw new Error("Profile creation failed. Please try again.");
      // IMPERSONATION check (§14): a name very similar to an existing
      // Verified member's flags this profile "Under review" and creates
      // a Trust Shield record for a human decision. Never blocks sign-up.
      await checkImpersonation(db, user.id, args.name);
      await notify(db, user.id, `Welcome to VeriPeers. Your VPID is ${vpid} — share it from your dashboard.`);
      // COMMUNITY INVITE CODE (partner edit): if the new member typed a
      // Partner Community's code at step 1, land them with a pending
      // join request to that community (or straight in, when the admin
      // left intake open). The community's role gate still applies, and
      // joining never changes the member's VPID, role or other
      // communities — it only adds this one request/membership.
      if (args.inviteCode.trim()) {
        const partner = await communityByInviteCode(db, args.inviteCode);
        if (partner) {
          const allowed = parseJsonList(partner.allowedRolesJson);
          if (allowed.length === 0 || allowed.includes(role)) {
            if (partner.intakeOpen === 1) {
              await db.insert(schema.communityMembers).values({ communityId: partner.id, userId: user.id, viaInvite: 1 });
              await notify(db, user.id, `You joined "${partner.name}" with its invite code. Welcome!`);
              if (partner.creatorUserId) {
                await notify(db, partner.creatorUserId, `${args.name} joined "${partner.name}" using your invite code.`);
              }
            } else {
              await db.insert(schema.communityJoinRequests).values({ communityId: partner.id, userId: user.id, viaInvite: 1 });
              await notify(db, user.id, `Your request to join "${partner.name}" was sent to its Community Partner Admin. You will be notified when they decide.`);
              if (partner.creatorUserId) {
                await notify(db, partner.creatorUserId, `${args.name} asked to join "${partner.name}" using your invite code. Approve or reject it in your dashboard, under "My Partner Community".`);
              }
            }
          }
        }
      }
      ctx.invalidateQueries();
      // Re-read the profile so an impersonation flag set above is in the
      // returned payload (isYoung rides on publicMember already).
      const finalProfile = (await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id)))[0] ?? profile;
      return { user: publicMember(user, finalProfile) };
    },
  }),

  signIn: defineAction({
    description: "Signs in with email and password and returns the user with their profile and VPID.",
    request: z.object({
      email: z.string().trim().email().max(120),
      password: z.string().min(1).max(72),
    }),
    response: z.object({ user: memberShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const email = args.email.toLowerCase();
      // LOGIN THROTTLE (§14): 5 failed attempts lock this email for 15
      // minutes — checked BEFORE the password, so even the right
      // password waits out the lock. Plain message, no silent failures.
      await assertNotLoginLocked(db, email);
      const rows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, email));
      const user = rows[0];
      if (!user) {
        await recordLoginFail(db, email);
        throw new Error("No account found for this email. Sign up first.");
      }
      // DELETED account (§15): deletion is final — the anonymised row can
      // never sign in again (its email and password hash were replaced).
      if (user.isDeleted === 1) {
        throw new Error("This account has been deleted. If you want to rejoin VeriPeers, please sign up again with a new account.");
      }
      const hash = await hashPassword(args.password);
      if (hash !== user.passwordHash) {
        await recordLoginFail(db, email);
        throw new Error("Incorrect password. Please try again.");
      }
      // ADMIN (admin edit, §17): an Admin account has NO profile and NO
      // VPID — it is staff, not a member. Sign-in returns a clearly
      // marked staff payload instead of a member payload: the VPID field
      // carries the literal text "Staff account" so no screen can ever
      // mistake it for a member VPID, and the client routes the admin
      // straight to the Admin Panel. Because there is no profiles row,
      // the admin can never appear in the directory, matching, the
      // leaderboard or any community member list.
      if (user.role === "Admin") {
        await clearLoginFails(db, email);
        const signedInAt = new Date();
        await db.update(schema.users).set({ lastSignInAt: signedInAt }).where(eq(schema.users.id, user.id));
        return {
          user: {
            userId: user.id,
            name: user.name,
            role: user.role,
            isDemo: user.isDemo === 1,
            vpid: "Staff account — no VPID",
            headline: "VeriPeers admin (staff). Admins are not members and hold no VPID.",
            sector: "",
            city: "",
            bio: "",
            skills: "",
            affiliation: "",
            needText: "",
            verificationStatus: "Staff account",
            verifiedAt: null,
            sessionVersion: user.sessionVersion,
            isYoung: false,
            helpScore: 0,
            outcomesResolved: 0,
          },
        };
      }
      const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id));
      const profile = profs[0];
      if (!profile) throw new Error("This account has no profile yet.");
      // Success: clear the failure counter and stamp the sign-in time —
      // the dashboard shows it as "Last sign-in: …" (account security).
      await clearLoginFails(db, email);
      const signedInAt = new Date();
      await db.update(schema.users).set({ lastSignInAt: signedInAt }).where(eq(schema.users.id, user.id));
      return { user: publicMember({ ...user, lastSignInAt: signedInAt }, profile) };
    },
  }),

  /**
   * SESSION CHECK (safety v2): the client stores the sessionVersion it
   * signed in with. "Sign out everywhere" bumps the version on the
   * account; any client still holding an older version gets
   * valid = false here and signs itself out. (MVP auth has no server
   * session token — see the auth note at the top of this file — so this
   * version check is the mechanism that ends other sessions.)
   */
  checkSession: defineAction({
    description: "Checks whether the client's stored session version is still current for the account (used after 'Sign out everywhere').",
    request: z.object({
      userId: z.number().int().positive(),
      sessionVersion: z.number().int().positive(),
    }),
    response: z.object({ valid: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = rows[0];
      if (!user || user.isDeleted === 1) return { valid: false };
      return { valid: user.sessionVersion === args.sessionVersion };
    },
  }),

  /**
   * SIGN OUT EVERYWHERE (safety v2): bumps the account's session
   * version. Every other stored session (another phone, a shared
   * computer) fails its next checkSession and signs out. The CALLER
   * receives the new version so this device can stay signed in.
   */
  signOutEverywhere: defineAction({
    description: "Signs the account out on every other device/session by bumping its session version; returns the new version so this device stays signed in.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true), sessionVersion: z.number() }),
    async handler(ctx, args): Promise<{ ok: true; sessionVersion: number }> {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = rows[0];
      if (!user) throw new Error("Account not found. Please sign in again.");
      const next = user.sessionVersion + 1;
      await db.update(schema.users).set({ sessionVersion: next }).where(eq(schema.users.id, user.id));
      await notify(db, user.id, "You signed out everywhere. All other sessions for this account have been ended.");
      ctx.invalidateQueries();
      return { ok: true, sessionVersion: next };
    },
  }),

  /**
   * PRIVACY SETTINGS (safety v2): the two member-chosen controls from
   * the dashboard "Privacy & security" section —
   *   msgPrivacy: who may send me a Message Request,
   *   visibility: who may see my full public profile.
   * Both are enforced server-side (§14 helpers); this action only saves
   * the choice.
   */
  updatePrivacySettings: defineAction({
    description: "Saves the member's message-request privacy (verified / founders_mentors / communities / nobody) and profile visibility (public / members / private).",
    request: z.object({
      userId: z.number().int().positive(),
      msgPrivacy: z.enum(["verified", "founders_mentors", "communities", "nobody"]),
      visibility: z.enum(["public", "members", "private"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.profiles)
        .set({ msgPrivacy: args.msgPrivacy, visibility: args.visibility })
        .where(eq(schema.profiles.userId, args.userId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateProfile: defineAction({
    description: "Updates the signed-in member's headline, sector, city, bio and skills.",
    request: z.object({
      userId: z.number().int().positive(),
      headline: z.string().trim().max(120),
      sector: z.string().trim().max(60),
      city: z.string().trim().max(60),
      bio: z.string().trim().max(600),
      skills: z.string().trim().max(200),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.profiles)
        .set({
          headline: args.headline,
          sector: args.sector,
          city: args.city,
          bio: args.bio,
          skills: args.skills,
        })
        .where(eq(schema.profiles.userId, args.userId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 3. Verification — public VPID lookup (anyone, no sign-in needed)
  // -------------------------------------------------------------------------
  verifyVpid: defineAction({
    description: "Public lookup: given a VPID, returns the member, verification status and date, exactly what was and was not checked, and the full Verification Receipt (per-check method, date and re-check date).",
    request: z.object({ vpid: z.string().trim().min(4).max(24) }),
    response: z.object({
      found: z.boolean(),
      member: memberShape.nullable(),
      checked: z.array(z.string()),
      notChecked: z.array(z.string()),
      receipt: z.array(receiptEntryShape),
      // Safety v2: true when the member's visibility setting redacts
      // this public page (initials + role + city + status + receipt only).
      isRedacted: z.boolean(),
      // Safety v2: true when the profile is flagged "Under review" for
      // a possible-impersonation check (§14) — shown plainly on the page.
      underReview: z.boolean(),
      // §15: true when this VPID belongs to a deleted account. The page
      // then shows only "Deleted", the deletion date on the receipt, and
      // no personal details at all.
      isDeleted: z.boolean(),
      // Magnet edit (§18): names of the Partner Communities this member
      // DIRECTS — the Director badge on the public Verify page. Shown
      // only when the profile itself is visible (never on redacted or
      // deleted pages).
      directorOf: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const profs = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.vpid, args.vpid.toUpperCase()));
      const profile = profs[0];
      if (!profile) return { found: false, member: null, checked: [], notChecked: [], receipt: [], isRedacted: false, underReview: false, isDeleted: false, directorOf: [] };
      const us = await db.select().from(schema.users).where(eq(schema.users.id, profile.userId));
      const user = us[0];
      if (!user) return { found: false, member: null, checked: [], notChecked: [], receipt: [], isRedacted: false, underReview: false, isDeleted: false, directorOf: [] };
      // DELETED ACCOUNT (§15): the VPID still resolves — that is the point
      // of a public identity record — but it resolves to the anonymised
      // shell only: "Verified member (deleted)", role, VPID, status
      // "Deleted" and the deletion receipt. The stored checked/not-checked
      // lists are personal history and are NOT returned.
      if (user.isDeleted === 1 || profile.verificationStatus === "Deleted") {
        const shell = publicMember(user, profile);
        return {
          found: true,
          member: { ...shell, name: "Verified member (deleted)", headline: "", sector: "", city: "", bio: "", skills: "", affiliation: "", needText: "", helpScore: 0, outcomesResolved: 0 },
          checked: [],
          notChecked: [],
          receipt: verificationReceipt(profile),
          isRedacted: true,
          underReview: false,
          isDeleted: true,
          directorOf: [],
        };
      }
      // The checklists are stored as JSON at profile creation so the public
      // page always shows the standard that applied to THIS member.
      const statsMap = await computeStatsMap(db);
      // PROFILE VISIBILITY (§14): the public Verify page is a signed-out
      // view. A Members-only or Private profile shows only initials,
      // role, city, VPID status and the receipt summary here.
      const visible = await profileVisibleTo(db, profile, undefined);
      const full = publicMember(user, profile, statsMap.get(user.id));
      const directed = visible ? await directorCommunitiesOf(db, user.id) : [];
      return {
        found: true,
        member: visible ? full : redactMember(full),
        checked: parseJsonList(profile.checkedJson),
        notChecked: parseJsonList(profile.notCheckedJson),
        receipt: verificationReceipt(profile),
        isRedacted: !visible,
        underReview: profile.underReview === 1,
        isDeleted: false,
        directorOf: directed.map((c) => c.name),
      };
    },
  }),

  // -------------------------------------------------------------------------
  // 4. Directory — public discovery with role / sector / city / text filters
  // -------------------------------------------------------------------------
  listDirectory: defineAction({
    description: "Lists members for the public directory, filtered by role, sector, city and a name/skills search term. Members the viewer has blocked are hidden.",
    request: z.object({
      role: z.enum(["All", "Founder", "Mentor", "Mentee"]).default("All"),
      sector: z.string().max(60).default(""),
      city: z.string().max(60).default(""),
      query: z.string().max(80).default(""),
      viewerUserId: z.number().int().positive().optional(),
    }),
    response: z.object({
      members: z.array(memberShape),
      sectors: z.array(z.string()),
      cities: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users);
      const ps = await db.select().from(schema.profiles);
      const byUser = new Map(ps.map((p) => [p.userId, p]));
      const sectors = [...new Set(ps.map((p) => p.sector.trim()).filter(Boolean))].sort();
      const cities = [...new Set(ps.map((p) => p.city.trim()).filter(Boolean))].sort();
      const q = args.query.trim().toLowerCase();
      const statsMap = await computeStatsMap(db);
      const hidden = args.viewerUserId ? await blockedIdsFor(db, args.viewerUserId) : new Set<number>();
      const filtered = us
        .filter((u) => !hidden.has(u.id))
        // DELETED accounts (§15) never appear in the directory — deletion
        // removes the member from discovery, matching and messaging.
        .filter((u) => u.isDeleted !== 1)
        .filter((u) => (args.role === "All" ? true : u.role === args.role))
        .map((u) => ({ u, p: byUser.get(u.id) }))
        .filter((x): x is { u: UserRow; p: ProfileRow } => x.p != null)
        .filter(({ p }) => (args.sector ? p.sector === args.sector : true))
        .filter(({ p }) => (args.city ? p.city === args.city : true))
        .filter(({ u, p }) =>
          q
            ? [u.name, p.headline, p.skills, p.sector, p.city]
                .join(" ")
                .toLowerCase()
                .includes(q)
            : true,
        )
        .sort((a, b) => a.u.name.localeCompare(b.u.name));
      // PROFILE VISIBILITY (§14): filters run on the real data above;
      // the OUTPUT is redacted per member for viewers who may not see
      // that profile in full (initials + role + city + VPID status).
      const members: MemberOut[] = [];
      for (const { u, p } of filtered) {
        const full = publicMember(u, p, statsMap.get(u.id));
        members.push((await profileVisibleTo(db, p, args.viewerUserId)) ? full : redactMember(full));
      }
      return { members, sectors, cities };
    },
  }),

  // -------------------------------------------------------------------------
  // 5. Problems — the core loop: post → respond → accept intro → outcome
  // -------------------------------------------------------------------------
  listProblems: defineAction({
    description: "Lists problems for the public problem board, newest first, with response counts and author details (anonymised where chosen).",
    request: z.object({
      status: z.enum(["all", "open", "in_progress", "resolved", "not_resolved"]).default("all"),
      sector: z.string().max(60).default(""),
      viewerUserId: z.number().int().positive().optional(),
    }),
    response: z.object({ problems: z.array(problemShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      let rows = await db
        .select()
        .from(schema.problems)
        .orderBy(desc(schema.problems.createdAt));
      if (args.status !== "all") rows = rows.filter((p) => p.status === args.status);
      if (args.sector) rows = rows.filter((p) => p.sector === args.sector);
      const allResponses = await db.select().from(schema.responses);
      const counts = new Map<number, number>();
      for (const r of allResponses) counts.set(r.problemId, (counts.get(r.problemId) ?? 0) + 1);
      // Anonymous-ask reveal rule: the founder's identity is visible to a
      // viewer whose response on that problem was accepted as an intro.
      const revealedToViewer = new Set(
        args.viewerUserId
          ? allResponses
              .filter((r) => r.responderUserId === args.viewerUserId && r.isIntroAccepted === 1)
              .map((r) => r.problemId)
          : [],
      );
      const authors = await authorMap(db, rows.map((p) => p.authorUserId));
      return {
        problems: rows.map((p) =>
          problemOut(p, authors.get(p.authorUserId), counts.get(p.id) ?? 0, args.viewerUserId, revealedToViewer.has(p.id)),
        ),
      };
    },
  }),

  getProblem: defineAction({
    description: "Returns one problem with all its responses, for the problem detail view. Anonymous authors are revealed only to the owner and to responders whose intro was accepted; also returns the linked clinic (if any) and which responders the viewer has already reviewed.",
    request: z.object({
      problemId: z.number().int().positive(),
      viewerUserId: z.number().int().positive().optional(),
    }),
    response: z.object({
      problem: problemShape.nullable(),
      responses: z.array(
        z.object({
          id: z.number(),
          body: z.string(),
          isIntroAccepted: z.boolean(),
          createdAt: z.string(),
          responder: memberShape,
        }),
      ),
      clinicId: z.number().nullable(),
      reviewedResponderIds: z.array(z.number()),
      // Problem Room for this problem (edit v6) — only revealed when the
      // viewer is a room participant (founder, responder or observer);
      // everyone else gets null, because the room is private.
      roomId: z.number().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.problems).where(eq(schema.problems.id, args.problemId));
      const problem = rows[0];
      if (!problem) return { problem: null, responses: [], clinicId: null, reviewedResponderIds: [], roomId: null };
      const rs = await db
        .select()
        .from(schema.responses)
        .where(eq(schema.responses.problemId, args.problemId))
        .orderBy(desc(schema.responses.createdAt));
      const authors = await authorMap(db, [problem.authorUserId]);
      const us = await db.select().from(schema.users);
      const ps = await db.select().from(schema.profiles);
      const userById = new Map(us.map((u) => [u.id, u]));
      const profByUser = new Map(ps.map((p) => [p.userId, p]));
      const statsMap = await computeStatsMap(db);
      const responses = rs.flatMap((r) => {
        const u = userById.get(r.responderUserId);
        const p = profByUser.get(r.responderUserId);
        if (!u || !p) return [];
        return [
          {
            id: r.id,
            body: r.body,
            isIntroAccepted: r.isIntroAccepted === 1,
            createdAt: r.createdAt.toISOString(),
            responder: publicMember(u, p, statsMap.get(u.id)),
          },
        ];
      });
      // Reveal: viewer is a responder on this problem whose intro was accepted.
      const viewerRevealed = args.viewerUserId
        ? rs.some((r) => r.responderUserId === args.viewerUserId && r.isIntroAccepted === 1)
        : false;
      const clinicRows = await db.select().from(schema.clinics).where(eq(schema.clinics.problemId, problem.id));
      const reviewRows = args.viewerUserId
        ? await db.select().from(schema.reviews).where(
            and(eq(schema.reviews.reviewerUserId, args.viewerUserId), eq(schema.reviews.problemId, problem.id)),
          )
        : [];
      // The viewer's Problem Room on this problem, if they are in one.
      let roomId: number | null = null;
      if (args.viewerUserId) {
        const roomRows = await db
          .select()
          .from(schema.problemRooms)
          .where(eq(schema.problemRooms.problemId, problem.id));
        const mine = roomRows.find(
          (r) =>
            r.founderUserId === args.viewerUserId ||
            r.responderUserId === args.viewerUserId ||
            r.observerUserId === args.viewerUserId,
        );
        roomId = mine?.id ?? null;
      }
      return {
        problem: problemOut(problem, authors.get(problem.authorUserId), rs.length, args.viewerUserId, viewerRevealed),
        responses,
        clinicId: clinicRows[0]?.id ?? null,
        reviewedResponderIds: reviewRows.map((r) => r.revieweeUserId),
        roomId,
      };
    },
  }),

  postProblem: defineAction({
    description: "Posts a new founder problem (Founders only) to the problem board.",
    request: z.object({
      userId: z.number().int().positive(),
      title: z.string().trim().min(8).max(140),
      sector: z.string().trim().min(1).max(60),
      stage: z.enum(["Idea", "Pre-revenue", "Revenue", "Growth"]),
      description: z.string().trim().min(20).max(2000),
      isAnonymous: z.boolean().default(false),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) throw new Error("Sign in to post a problem.");
      // Role gate: Problem Discovery is founder-led by design (Strategy §3.1).
      if (user.role !== "Founder") throw new Error("Only Founders can post problems. Mentors and Mentees can respond from the problem board.");
      // SAFETY (see §13): read-only/suspended accounts cannot post; the
      // title + description pass the content filter; and posting the same
      // problem again is blocked as a duplicate (mass-spam control).
      await assertCanSend(db, user.id);
      await enforceContent(db, { userId: user.id, text: `${args.title}\n${args.description}`, context: "public", isPost: true });
      const mine = await db.select().from(schema.problems).where(eq(schema.problems.authorUserId, user.id));
      const normTitle = normalizeText(args.title);
      if (mine.some((p) => normalizeText(p.title) === normTitle)) {
        await logModeration(db, { actorUserId: user.id, kind: "duplicate", category: "Duplicate problem", sample: args.title, detail: "Same problem title posted again by the same founder — blocked as duplicate." });
        throw new Error("You already posted this problem. Posting the same problem again is blocked — open your existing problem instead.");
      }
      const inserted = await db
        .insert(schema.problems)
        .values({
          authorUserId: user.id,
          title: args.title,
          sector: args.sector,
          stage: args.stage,
          description: args.description,
          isAnonymous: args.isAnonymous ? 1 : 0,
        })
        .returning({ id: schema.problems.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not post the problem. Please try again.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  respondToProblem: defineAction({
    description: "Adds a response to a problem and notifies the problem owner.",
    request: z.object({
      userId: z.number().int().positive(),
      problemId: z.number().int().positive(),
      body: z.string().trim().min(10).max(1500),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) throw new Error("Sign in to respond.");
      const ps = await db.select().from(schema.problems).where(eq(schema.problems.id, args.problemId));
      const problem = ps[0];
      if (!problem) throw new Error("Problem not found.");
      if (problem.authorUserId === user.id) throw new Error("You can't respond to your own problem — accept a response as an intro instead.");
      // SAFETY (§13): read-only gate + content filter on responses too.
      await assertCanSend(db, user.id);
      await enforceContent(db, { userId: user.id, targetUserId: problem.authorUserId, text: args.body, context: "public", isPost: true });
      const inserted = await db
        .insert(schema.responses)
        .values({ problemId: problem.id, responderUserId: user.id, body: args.body })
        .returning({ id: schema.responses.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save your response.");
      await notify(db, problem.authorUserId, `${user.name} (${user.role}) responded to your problem "${problem.title}".`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  acceptIntro: defineAction({
    description: "Problem owner accepts a response as an intro: the response is marked accepted, the problem moves to in progress, a private Problem Room is auto-created for the two of them, and both sides are notified.",
    request: z.object({
      userId: z.number().int().positive(),
      responseId: z.number().int().positive(),
    }),
    // roomId: the Problem Room opened by this acceptance (brief §E) — the
    // client sends the founder straight into it.
    response: z.object({ ok: z.literal(true), roomId: z.number().nullable() }),
    async handler(ctx, args): Promise<{ ok: true; roomId: number | null }> {
      const db = ctx.db<typeof schema>();
      const rs = await db.select().from(schema.responses).where(eq(schema.responses.id, args.responseId));
      const response = rs[0];
      if (!response) throw new Error("Response not found.");
      const ps = await db.select().from(schema.problems).where(eq(schema.problems.id, response.problemId));
      const problem = ps[0];
      if (!problem) throw new Error("Problem not found.");
      // Ownership gate: only the problem's author can turn a response into an intro.
      if (problem.authorUserId !== args.userId) throw new Error("Only the problem owner can accept an intro.");
      await db
        .update(schema.responses)
        .set({ isIntroAccepted: 1 })
        .where(eq(schema.responses.id, response.id));
      // Accepting an intro moves the problem into "in progress" unless the
      // owner already closed it with an outcome.
      if (problem.status === "open") {
        await db
          .update(schema.problems)
          .set({ status: "in_progress" })
          .where(eq(schema.problems.id, problem.id));
      }
      await notify(db, response.responderUserId, `Your response to "${problem.title}" was accepted as an intro. You can now connect with the founder.`);
      // PROBLEM ROOM (brief §E): accepting an intro opens a private room
      // for founder + responder. One room per response (unique index);
      // re-accepting an already-accepted response returns the same room.
      let roomId: number | null = null;
      const existingRoom = await db
        .select()
        .from(schema.problemRooms)
        .where(eq(schema.problemRooms.responseId, response.id));
      if (existingRoom[0]) {
        roomId = existingRoom[0].id;
      } else {
        const roomRows = await db
          .insert(schema.problemRooms)
          .values({
            problemId: problem.id,
            responseId: response.id,
            founderUserId: problem.authorUserId,
            responderUserId: response.responderUserId,
            isDemo: problem.isDemo,
            lastActorUserId: args.userId,
          })
          .returning({ id: schema.problemRooms.id });
        roomId = roomRows[0]?.id ?? null;
        if (roomId != null) {
          await db.insert(schema.roomMessages).values({
            roomId,
            senderUserId: problem.authorUserId,
            body: "This Problem Room opened because the intro was accepted. Agree your next step here, do the call, then both of you confirm the outcome — that confirmed outcome is recorded on both VPIDs.",
          });
          await notify(db, response.responderUserId, `A Problem Room opened for "${problem.title}" — agree the next step with the founder there.`);
          await notify(db, problem.authorUserId, `A Problem Room opened for "${problem.title}" — work the problem privately with your responder there.`);
        }
      }
      ctx.invalidateQueries();
      return { ok: true, roomId };
    },
  }),

  markOutcome: defineAction({
    description: "Problem owner records the outcome of a problem: resolved, in progress, or not resolved, with an optional note. This closes the problem → outcome loop.",
    request: z.object({
      userId: z.number().int().positive(),
      problemId: z.number().int().positive(),
      outcome: z.enum(["resolved", "in_progress", "not_resolved"]),
      note: z.string().trim().max(500).default(""),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const ps = await db.select().from(schema.problems).where(eq(schema.problems.id, args.problemId));
      const problem = ps[0];
      if (!problem) throw new Error("Problem not found.");
      if (problem.authorUserId !== args.userId) throw new Error("Only the problem owner can mark its outcome.");
      await db
        .update(schema.problems)
        .set({ status: args.outcome, outcomeNote: args.note })
        .where(eq(schema.problems.id, problem.id));
      // Tell everyone who responded how it ended — outcome feedback is what
      // brings responders back (Strategy §3.2, outcome follow-through).
      const rs = await db.select().from(schema.responses).where(eq(schema.responses.problemId, problem.id));
      for (const r of rs) {
        if (r.responderUserId !== args.userId) {
          await notify(db, r.responderUserId, `Outcome recorded on "${problem.title}": ${args.outcome.replace("_", " ")}.`);
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 6. Communities
  // -------------------------------------------------------------------------
  listCommunities: defineAction({
    description: "Lists all communities with member counts and their hosts.",
    request: z.object({}),
    response: z.object({
      communities: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          description: z.string(),
          sector: z.string(),
          kind: z.string(),
          isDemo: z.boolean(),
          memberCount: z.number(),
          hostName: z.string(),
          hostVpid: z.string(),
          // Roles the host allows to join (create-wizard step 2, edit v6).
          allowedRoles: z.array(z.string()),
          // Partner edit: the gold Partner badge + Founding tag ride on
          // every list payload; intakeOpen tells the card whether joining
          // is instant or by approval.
          isPartner: z.boolean(),
          isFoundingPartner: z.boolean(),
          intakeOpen: z.boolean(),
          partnerCity: z.string(),
          // Magnet edit (§18): the federation track (community / ecell /
          // corporate) and whether the Director opted this community
          // into the Sponsorship Marketplace.
          track: z.string(),
          sponsorOptIn: z.boolean(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).orderBy(desc(schema.communities.createdAt));
      const ms = await db.select().from(schema.communityMembers);
      const counts = new Map<number, number>();
      for (const m of ms) counts.set(m.communityId, (counts.get(m.communityId) ?? 0) + 1);
      const hosts = await authorMap(db, cs.flatMap((c) => (c.creatorUserId ? [c.creatorUserId] : [])));
      // Magnet edit: FEATURED placement is the 250-member milestone —
      // Partner Communities at that tier lead the list (newest first
      // inside each group). It is earned by real member count only;
      // no payment or admin action can feature a community.
      const featuredFirst = [...cs].sort((a, b) => {
        const af = a.isPartner === 1 && (counts.get(a.id) ?? 0) >= 250 ? 0 : 1;
        const bf = b.isPartner === 1 && (counts.get(b.id) ?? 0) >= 250 ? 0 : 1;
        return af - bf;
      });
      return {
        communities: featuredFirst.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          sector: c.sector,
          kind: c.kind,
          isDemo: c.isDemo === 1,
          memberCount: counts.get(c.id) ?? 0,
          hostName: c.creatorUserId ? (hosts.get(c.creatorUserId)?.name ?? "VeriPeers") : "VeriPeers",
          hostVpid: c.creatorUserId ? (hosts.get(c.creatorUserId)?.vpid ?? "") : "",
          allowedRoles: parseJsonList(c.allowedRolesJson),
          isPartner: c.isPartner === 1,
          isFoundingPartner: c.isFoundingPartner === 1,
          intakeOpen: c.intakeOpen === 1,
          partnerCity: c.partnerCity,
          track: c.track,
          sponsorOptIn: c.sponsorOptIn === 1,
        })),
      };
    },
  }),

  getCommunity: defineAction({
    description: "Returns one community with its member list and whether the given user has joined.",
    request: z.object({
      communityId: z.number().int().positive(),
      userId: z.number().int().positive().optional(),
    }),
    response: z.object({
      community: z
        .object({
          id: z.number(),
          name: z.string(),
          description: z.string(),
          sector: z.string(),
          kind: z.string(),
          isDemo: z.boolean(),
          allowedRoles: z.array(z.string()),
          // Slow Mode (safety edit): one post per member per 10 minutes.
          slowMode: z.boolean(),
          // Partner edit: partner identity + joining mode for the page's
          // branding block ("[Name]" biggest, "Hosted on VeriPeers"
          // small) and its Request-to-Join / Join-now area.
          isPartner: z.boolean(),
          isFoundingPartner: z.boolean(),
          aboutText: z.string(),
          partnerCity: z.string(),
          intakeOpen: z.boolean(),
          // Magnet edit (§18): federation track, sponsor opt-in and the
          // Director-declared founding year (Seal).
          track: z.string(),
          sponsorOptIn: z.boolean(),
          foundedYear: z.number().nullable(),
        })
        .nullable(),
      // The host as a full member (name, VPID, role) — the community page
      // shows the host's verified identity at the top (brief §C). For a
      // Partner Community this person is the Community Partner Admin.
      host: memberShape.nullable(),
      members: z.array(memberShape),
      joined: z.boolean(),
      // Partner edit: the viewer's own join-request state for this
      // community — "none" | "pending" | "rejected" (approved requests
      // become memberships, so `joined` covers that case).
      myRequestStatus: z.string(),
      // Host moderation log (safety edit) — shown in the page footer
      // under "Moderated by [host]".
      moderationLog: z.array(
        z.object({ id: z.number(), action: z.string(), detail: z.string(), createdAt: z.string() }),
      ),
      // Magnet edit (§18): the community's city chapters (with Leads and
      // exact member counts), its appointed team (Chapter Leads +
      // Moderators), and the VIEWER's own role — "Director" |
      // "ChapterLead" | "Moderator" | "Member" | "" (not a member /
      // signed out). myChapterId is the viewer's own chapter, if any.
      chapters: z.array(chapterShape),
      roles: z.array(communityRoleShape),
      myRole: z.string(),
      myChapterId: z.number().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community) return { community: null, host: null, members: [], joined: false, myRequestStatus: "none", moderationLog: [], chapters: [], roles: [], myRole: "", myChapterId: null };
      const ms = await db
        .select()
        .from(schema.communityMembers)
        .where(eq(schema.communityMembers.communityId, community.id));
      const us = await db.select().from(schema.users);
      const ps = await db.select().from(schema.profiles);
      const userById = new Map(us.map((u) => [u.id, u]));
      const profByUser = new Map(ps.map((p) => [p.userId, p]));
      const statsMap = await computeStatsMap(db);
      const members = ms.flatMap((m) => {
        const u = userById.get(m.userId);
        const p = profByUser.get(m.userId);
        return u && p ? [publicMember(u, p, statsMap.get(u.id))] : [];
      });
      const hostMember = community.creatorUserId
        ? (members.find((m) => m.userId === community.creatorUserId) ??
          (await membersByIds(db, [community.creatorUserId])).get(community.creatorUserId) ??
          null)
        : null;
      const modLogs = await db
        .select()
        .from(schema.communityModerationLogs)
        .where(eq(schema.communityModerationLogs.communityId, community.id))
        .orderBy(desc(schema.communityModerationLogs.createdAt));
      // The viewer's pending/rejected join request, if any (partner edit).
      let myRequestStatus = "none";
      if (args.userId) {
        const reqs = await db
          .select()
          .from(schema.communityJoinRequests)
          .where(
            and(
              eq(schema.communityJoinRequests.communityId, community.id),
              eq(schema.communityJoinRequests.userId, args.userId),
            ),
          )
          .orderBy(desc(schema.communityJoinRequests.createdAt));
        const latest = reqs[0];
        if (latest && latest.status !== "approved") myRequestStatus = latest.status;
      }
      // Magnet edit (§18): chapters, the appointed team, and the viewer's
      // own role/chapter inside this community.
      const chapters = community.isPartner === 1 ? await chaptersOut(db, community.id, args.userId) : [];
      const teamRoles = community.isPartner === 1 ? await communityRolesOut(db, community.id) : [];
      let myRole = "";
      let myChapterId: number | null = null;
      if (args.userId) {
        const mine = ms.find((m) => m.userId === args.userId);
        if (mine) myChapterId = mine.chapterId ?? null;
        const roleInfo = await communityRoleOf(db, community, args.userId);
        myRole = roleInfo.role ?? (mine ? "Member" : "");
      }
      return {
        community: {
          id: community.id,
          name: community.name,
          description: community.description,
          sector: community.sector,
          kind: community.kind,
          isDemo: community.isDemo === 1,
          allowedRoles: parseJsonList(community.allowedRolesJson),
          slowMode: community.slowMode === 1,
          ...partnerFields(community),
        },
        host: hostMember,
        members,
        joined: args.userId ? ms.some((m) => m.userId === args.userId) : false,
        myRequestStatus,
        moderationLog: modLogs.slice(0, 10).map((l) => ({
          id: l.id,
          action: l.action,
          detail: l.detail,
          createdAt: l.createdAt.toISOString(),
        })),
        chapters,
        roles: teamRoles,
        myRole,
        myChapterId,
      };
    },
  }),

  createCommunity: defineAction({
    description: "Creates a specialised community through the 3-step wizard. Only Founders and Mentors may create communities; the creator becomes host and first member. Choosing 'partner' at step 1 creates a Partner Community: the creator becomes its Community Partner Admin, it gets an invite code, approval-based joining, and the Founding Community Partner tag while the partner count is under 50.",
    request: z.object({
      userId: z.number().int().positive(),
      name: z.string().trim().min(4).max(80),
      description: z.string().trim().min(10).max(500),
      sector: z.string().trim().min(1).max(60),
      // Wizard step 2 (edit v6): who can join. At least one role required;
      // enforced again in joinCommunity so the rule holds for every path.
      allowedRoles: z
        .array(z.enum(["Founder", "Mentor", "Mentee"]))
        .min(1)
        .max(3)
        .default(["Founder", "Mentor", "Mentee"]),
      // Wizard step 1 (partner edit): "normal" (default — unchanged
      // behaviour) or "partner" — the creator runs an existing community
      // outside VeriPeers and brings it here with its own identity.
      // Magnet edit (§18): two more federation tracks join the same
      // choice — "ecell" (a college E-Cell; joins the Problem League)
      // and "corporate" (a company community; gets the client board +
      // talent window). All three are Partner Communities underneath:
      // same invite code, approval joining, Director tools.
      communityType: z.enum(["normal", "partner", "ecell", "corporate"]).default("normal"),
      // Partner identity block (partner edit, wizard step 3): the
      // community's own story + what it does offline (meetups, demo
      // days…), and its home city. Shown on the community page under the
      // community's own name — their identity leads.
      aboutText: z.string().trim().max(1000).default(""),
      partnerCity: z.string().trim().max(60).default(""),
      // Magnet edit (§18): the year the community was founded in the
      // real world, as declared by its Director — shown on the Verified
      // Community Seal. Optional; the Seal falls back to the VeriPeers
      // join year when unset.
      foundedYear: z.number().int().min(1950).max(2026).optional(),
    }),
    response: z.object({
      id: z.number(),
      // The new Partner Community's invite code (null for normal ones) —
      // the wizard shows it to the admin right away so they can start
      // inviting their members.
      inviteCode: z.string().nullable(),
      isFoundingPartner: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) throw new Error("Sign in to create a community.");
      if (user.role === "Mentee") throw new Error("Communities are created by verified Founders and Mentors. Mentees can join communities and post in them.");
      const isPartner = args.communityType !== "normal";
      // Magnet edit (§18): the federation track. "partner" is the
      // general community track; ecell/corporate get their own tools.
      const track = args.communityType === "ecell" ? "ecell" : args.communityType === "corporate" ? "corporate" : "community";
      // FOUNDING TAG (partner edit): honestly computed from the live
      // table — a partner community created while fewer than 50 partner
      // communities exist is a Founding Community Partner. The tag is
      // stamped at creation and never granted later or by hand.
      const isFoundingPartner = isPartner && (await partnerCommunityCount(db)) < 50;
      const inviteCode = isPartner ? await generateInviteCode(db) : null;
      const inserted = await db
        .insert(schema.communities)
        .values({
          name: args.name,
          description: args.description,
          sector: args.sector,
          kind: "specialised",
          allowedRolesJson: JSON.stringify(args.allowedRoles),
          creatorUserId: user.id,
          isPartner: isPartner ? 1 : 0,
          isFoundingPartner: isFoundingPartner ? 1 : 0,
          aboutText: isPartner ? args.aboutText : "",
          partnerCity: isPartner ? args.partnerCity : "",
          inviteCode,
          track,
          foundedYear: isPartner ? (args.foundedYear ?? null) : null,
          // Partner communities are approval-based by default; the admin
          // can open intake any time from the Partner Admin tools.
          intakeOpen: 0,
        })
        .returning({ id: schema.communities.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not create the community.");
      // The creator is automatically the first member/host — and, for a
      // Partner Community, its Community Partner Admin.
      await db.insert(schema.communityMembers).values({ communityId: row.id, userId: user.id });
      if (isPartner) {
        await notify(db, user.id, `Your Partner Community "${args.name}" is live. You are its Community Partner Admin. Share your invite code ${inviteCode ?? ""} with your members — your partner tools are in your dashboard, under "My Partner Community".`);
      }
      ctx.invalidateQueries();
      return { id: row.id, inviteCode, isFoundingPartner };
    },
  }),

  joinCommunity: defineAction({
    description: "Joins the signed-in user to a community (idempotent) and notifies the host.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.communityMembers)
        .where(
          and(
            eq(schema.communityMembers.communityId, args.communityId),
            eq(schema.communityMembers.userId, args.userId),
          ),
        );
      if (existing[0]) return { ok: true };
      // Who-can-join rule (edit v6): the host chose which roles may join
      // in the create wizard. The host themselves is already a member, so
      // this gate only ever blocks non-hosts joining the wrong room.
      const csPre = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const communityPre = csPre[0];
      if (!communityPre) throw new Error("Community not found.");
      const joinerRows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const joinerPre = joinerRows[0];
      if (!joinerPre) throw new Error("Sign in to join.");
      const allowed = parseJsonList(communityPre.allowedRolesJson);
      if (allowed.length > 0 && !allowed.includes(joinerPre.role)) {
        throw new Error(`This community is for ${allowed.join(" and ")} members only — the host set who can join.`);
      }
      // PARTNER APPROVAL GATE (partner edit): a Partner Community with
      // intake closed joins by admin approval only — direct joins are
      // refused here so every path (list button, deep link, stale UI)
      // lands on the request flow instead. The host is already a member,
      // and an open intake joins instantly as before.
      if (
        communityPre.isPartner === 1 &&
        communityPre.intakeOpen === 0 &&
        communityPre.creatorUserId !== args.userId
      ) {
        throw new Error("This is a Partner Community — joining is by approval. Please use “Request to join” on the community page, or join with the community's invite code.");
      }
      await db
        .insert(schema.communityMembers)
        .values({ communityId: args.communityId, userId: args.userId });
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const joiner = us[0];
      if (community?.creatorUserId && joiner && community.creatorUserId !== args.userId) {
        await notify(db, community.creatorUserId, `${joiner.name} joined your community "${community.name}".`);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 16. COMMUNITY PARTNER (partner edit) — invite codes, approval-based
  // joining, and the Partner Admin's special tools. Everything here is
  // partner-only: normal communities never touch these actions and keep
  // their open-join behaviour exactly as before.
  // -------------------------------------------------------------------------

  /** Invite-code lookup: a signed-in member types the code (from the
   *  Communities page) and sees WHICH community it belongs to, who runs
   *  it (name + Community Partner Admin badge + VPID) and how joining
   *  works there — before deciding to request. Unknown/regenerated codes
   *  return found = false, never an error page. */
  lookupInviteCode: defineAction({
    description: "Looks up a Partner Community invite code and returns the community's public summary (name, admin, member count, joining mode) plus the viewer's membership/request state.",
    request: z.object({
      code: z.string().trim().min(4).max(24),
      userId: z.number().int().positive(),
    }),
    response: z.object({
      found: z.boolean(),
      community: z
        .object({
          id: z.number(),
          name: z.string(),
          description: z.string(),
          sector: z.string(),
          partnerCity: z.string(),
          aboutText: z.string(),
          isFoundingPartner: z.boolean(),
          intakeOpen: z.boolean(),
          memberCount: z.number(),
          admin: memberShape.nullable(),
        })
        .nullable(),
      joined: z.boolean(),
      requestStatus: z.string(), // "none" | "pending" | "rejected"
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const community = await communityByInviteCode(db, args.code);
      if (!community) return { found: false, community: null, joined: false, requestStatus: "none" };
      const ms = await db
        .select()
        .from(schema.communityMembers)
        .where(eq(schema.communityMembers.communityId, community.id));
      const admin = community.creatorUserId
        ? ((await membersByIds(db, [community.creatorUserId])).get(community.creatorUserId) ?? null)
        : null;
      const reqs = await db
        .select()
        .from(schema.communityJoinRequests)
        .where(
          and(
            eq(schema.communityJoinRequests.communityId, community.id),
            eq(schema.communityJoinRequests.userId, args.userId),
          ),
        )
        .orderBy(desc(schema.communityJoinRequests.createdAt));
      const latest = reqs[0];
      return {
        found: true,
        community: {
          id: community.id,
          name: community.name,
          description: community.description,
          sector: community.sector,
          partnerCity: community.partnerCity,
          aboutText: community.aboutText,
          isFoundingPartner: community.isFoundingPartner === 1,
          intakeOpen: community.intakeOpen === 1,
          memberCount: ms.length,
          admin,
        },
        joined: ms.some((m) => m.userId === args.userId),
        requestStatus: latest && latest.status !== "approved" ? latest.status : "none",
      };
    },
  }),

  /** Request to join a Partner Community (or join instantly when the
   *  admin left intake open). Used by the community page, the invite-code
   *  lookup and — with viaInvite = true — any flow that started from the
   *  code. Idempotent: an existing member or an already-pending request
   *  returns its current state instead of duplicating rows. Joining never
   *  changes the member's VPID, role or other communities. */
  requestToJoinCommunity: defineAction({
    description: "Requests to join a Partner Community (admin approves), or joins instantly when its intake is open. Records whether the join came through the invite code.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      viaInvite: z.boolean().default(false),
      // Magnet edit (§18): the chapter the member asks to join, when the
      // community has chapters. The chapter's Lead can decide it.
      chapterId: z.number().int().positive().optional(),
    }),
    response: z.object({
      status: z.enum(["joined", "pending", "already_member"]),
    }),
    async handler(ctx, args): Promise<{ status: "joined" | "pending" | "already_member" }> {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community) throw new Error("We could not find this community. It may have been removed.");
      if (community.isPartner !== 1) {
        throw new Error("This is a normal community — just tap Join community, no approval needed.");
      }
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) throw new Error("Sign in to join.");
      if (user.isDeleted === 1) throw new Error("This account has been deleted.");
      // The community's role gate (wizard step 2) applies to requests too.
      const allowed = parseJsonList(community.allowedRolesJson);
      if (allowed.length > 0 && !allowed.includes(user.role) && community.creatorUserId !== user.id) {
        throw new Error(`This community is for ${allowed.join(" and ")} members only — the admin set who can join.`);
      }
      // Magnet edit (§18): a chosen chapter must belong to THIS community.
      let chapter: ChapterRow | null = null;
      if (args.chapterId) {
        const chs = await db.select().from(schema.communityChapters).where(eq(schema.communityChapters.id, args.chapterId));
        chapter = chs[0] ?? null;
        if (!chapter || chapter.communityId !== community.id) {
          throw new Error("That chapter is not part of this community.");
        }
      }
      const existing = await db
        .select()
        .from(schema.communityMembers)
        .where(
          and(
            eq(schema.communityMembers.communityId, community.id),
            eq(schema.communityMembers.userId, user.id),
          ),
        );
      if (existing[0]) return { status: "already_member" };
      // OPEN INTAKE: the admin chose instant joining — member right away.
      if (community.intakeOpen === 1) {
        await db.insert(schema.communityMembers).values({
          communityId: community.id, userId: user.id, viaInvite: args.viaInvite ? 1 : 0,
          chapterId: chapter?.id ?? null,
        });
        await notify(db, user.id, `Welcome to "${community.name}"! You are a member now — say hello in the discussion.`);
        if (community.creatorUserId && community.creatorUserId !== user.id) {
          await notify(db, community.creatorUserId, `${user.name} joined your Partner Community "${community.name}"${args.viaInvite ? " using your invite code" : ""}.`);
        }
        ctx.invalidateQueries();
        return { status: "joined" };
      }
      // APPROVAL-BASED (the partner default): one pending request per
      // member; a fresh request after a rejection is allowed.
      const pending = await db
        .select()
        .from(schema.communityJoinRequests)
        .where(
          and(
            eq(schema.communityJoinRequests.communityId, community.id),
            eq(schema.communityJoinRequests.userId, user.id),
            eq(schema.communityJoinRequests.status, "pending"),
          ),
        );
      if (pending[0]) return { status: "pending" };
      await db.insert(schema.communityJoinRequests).values({
        communityId: community.id, userId: user.id, viaInvite: args.viaInvite ? 1 : 0,
        chapterId: chapter?.id ?? null,
      });
      if (community.creatorUserId) {
        await notify(db, community.creatorUserId, `${user.name} (${user.role}, ${await vpidOf(db, user.id)}) asked to join your Partner Community "${community.name}"${chapter ? ` (${chapter.name})` : ""}${args.viaInvite ? " using your invite code" : ""}. Approve or reject it in your dashboard, under "My Partner Community".`);
      }
      // Magnet edit (§18): the chapter's Lead is told too — they can
      // decide requests for their own chapter.
      if (chapter?.leadUserId && chapter.leadUserId !== community.creatorUserId) {
        await notify(db, chapter.leadUserId, `${user.name} (${user.role}, ${await vpidOf(db, user.id)}) asked to join your chapter "${chapter.name}" in "${community.name}". As Chapter Lead you can approve or reject it from the community page.`);
      }
      ctx.invalidateQueries();
      return { status: "pending" };
    },
  }),

  /** Partner Admin decision on a pending join request. Approve → the
   *  membership is written (invite origin carried over) and the member
   *  gets the welcome notification; reject → the requester is told
   *  plainly and may request again another time. Admin only.
   *  Magnet edit (§18): a Chapter Lead may ALSO decide a request — but
   *  ONLY when the request names their own chapter. A Lead calling this
   *  for any other request is refused here, on the server. */
  decideJoinRequest: defineAction({
    description: "Approves or rejects a pending Partner Community join request. The Director (creator) can decide any request; a Chapter Lead can decide only requests for their own chapter.",
    request: z.object({
      userId: z.number().int().positive(),
      requestId: z.number().int().positive(),
      decision: z.enum(["approved", "rejected"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rs = await db.select().from(schema.communityJoinRequests).where(eq(schema.communityJoinRequests.id, args.requestId));
      const req = rs[0];
      if (!req) throw new Error("That join request could not be found.");
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, req.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) throw new Error("That community could not be found.");
      const isDirector = community.creatorUserId === args.userId;
      if (!isDirector) {
        const roleInfo = await communityRoleOf(db, community, args.userId);
        const leadOfThisChapter =
          roleInfo.role === "ChapterLead" && req.chapterId != null && roleInfo.chapterId === req.chapterId;
        if (!leadOfThisChapter) {
          throw new Error("Only this community's Director can decide join requests — a Chapter Lead can decide only requests for their own chapter.");
        }
      }
      if (req.status !== "pending") throw new Error("This request was already decided.");
      await db
        .update(schema.communityJoinRequests)
        .set({ status: args.decision, decidedAt: new Date() })
        .where(eq(schema.communityJoinRequests.id, req.id));
      if (args.decision === "approved") {
        const already = await db
          .select()
          .from(schema.communityMembers)
          .where(
            and(
              eq(schema.communityMembers.communityId, community.id),
              eq(schema.communityMembers.userId, req.userId),
            ),
          );
        if (!already[0]) {
          await db.insert(schema.communityMembers).values({
            communityId: community.id, userId: req.userId, viaInvite: req.viaInvite,
            chapterId: req.chapterId ?? null,
          });
        } else if (req.chapterId) {
          // Already a member of the parent community: approving a chapter
          // request simply places them in that chapter.
          await db
            .update(schema.communityMembers)
            .set({ chapterId: req.chapterId })
            .where(
              and(
                eq(schema.communityMembers.communityId, community.id),
                eq(schema.communityMembers.userId, req.userId),
              ),
            );
        }
        await notify(db, req.userId, `Welcome to "${community.name}"! Your request was approved — you are a member now. Say hello in the discussion.`);
      } else {
        await notify(db, req.userId, `Your request to join "${community.name}" was not approved this time. You can request again later, or join other communities on VeriPeers.`);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** The Partner Admin's dashboard payload for ONE partner community:
   *  real counts only (members, joined-via-invite, requests via invite,
   *  verified vs under review, pending), the invite kit (code + ready
   *  share text), the pending queue, and the exportable member list
   *  (name, role, VPID, city, joined date — never emails or phones).
   *  Admin only: anyone else gets an error, not a partial payload. */
  getPartnerAdmin: defineAction({
    description: "Returns the Partner Admin dashboard data for one Partner Community: counts, invite code, pending join requests and the member export list. Creator only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
    }),
    response: z.object({
      communityId: z.number(),
      name: z.string(),
      isFoundingPartner: z.boolean(),
      intakeOpen: z.boolean(),
      inviteCode: z.string(),
      shareText: z.string(),
      aboutText: z.string(),
      partnerCity: z.string(),
      // Magnet edit (§18): federation track + sponsor opt-in, chapters,
      // the appointed team, the community fund summary and the Director's
      // own member payload (for the gold Director card).
      track: z.string(),
      sponsorOptIn: z.boolean(),
      foundedYear: z.number().nullable(),
      chapters: z.array(chapterShape),
      roles: z.array(communityRoleShape),
      // Milestone premium access: tier states from the REAL member count.
      premium: milestoneShape,
      fund: z.object({
        balanceInr: z.number(),
        clinicCreditsInr: z.number(),
        sponsorshipCreditsInr: z.number(),
        withdrawnInr: z.number(),
      }),
      director: memberShape.nullable(),
      counts: z.object({
        members: z.number(),
        joinedViaInvite: z.number(),
        requestsViaInvite: z.number(),
        verifiedMembers: z.number(),
        underReviewMembers: z.number(),
        pendingRequests: z.number(),
      }),
      pending: z.array(
        z.object({
          requestId: z.number(),
          viaInvite: z.boolean(),
          createdAt: z.string(),
          chapterName: z.string(),
          member: memberShape,
        }),
      ),
      // The export list — exactly what the admin may take with them:
      // name, role, VPID, city and joined date. No emails, no phones.
      exportMembers: z.array(
        z.object({
          name: z.string(),
          role: z.string(),
          vpid: z.string(),
          city: z.string(),
          joinedAt: z.string(),
          viaInvite: z.boolean(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) throw new Error("We could not find this Partner Community.");
      if (community.creatorUserId !== args.userId) {
        throw new Error("Only this community's Partner Admin can open these tools.");
      }
      const ms = await db
        .select()
        .from(schema.communityMembers)
        .where(eq(schema.communityMembers.communityId, community.id))
        .orderBy(schema.communityMembers.joinedAt);
      const memberPayloads = await membersByIds(db, ms.map((m) => m.userId));
      const profiles = await db.select().from(schema.profiles);
      const statusByUser = new Map(profiles.map((p) => [p.userId, p.verificationStatus]));
      const reqs = await db
        .select()
        .from(schema.communityJoinRequests)
        .where(eq(schema.communityJoinRequests.communityId, community.id))
        .orderBy(desc(schema.communityJoinRequests.createdAt));
      const pendingRows = reqs.filter((r) => r.status === "pending");
      const pendingMembers = await membersByIds(db, pendingRows.map((r) => r.userId));
      const inviteCode = community.inviteCode ?? "";
      // Magnet edit (§18): chapters, team, fund and the Director's own
      // payload for the Director tools (gold card + chapter manager).
      const chapterRows = await db
        .select()
        .from(schema.communityChapters)
        .where(eq(schema.communityChapters.communityId, community.id));
      const chapterNameById = new Map(chapterRows.map((c) => [c.id, c.name]));
      const fund = await communityFund(db, community.id);
      const directorMap = await membersByIds(db, [args.userId]);
      return {
        communityId: community.id,
        name: community.name,
        isFoundingPartner: community.isFoundingPartner === 1,
        intakeOpen: community.intakeOpen === 1,
        inviteCode,
        // The ready-to-send WhatsApp text — the admin copies it as-is.
        shareText: `Our community is now on VeriPeers — verified, no spam. Join with our code: ${inviteCode}`,
        aboutText: community.aboutText,
        partnerCity: community.partnerCity,
        track: community.track,
        sponsorOptIn: community.sponsorOptIn === 1,
        foundedYear: community.foundedYear ?? null,
        chapters: await chaptersOut(db, community.id),
        roles: await communityRolesOut(db, community.id),
        premium: milestoneState(ms.length),
        fund: {
          balanceInr: fund.balanceInr,
          clinicCreditsInr: fund.clinicCreditsInr,
          sponsorshipCreditsInr: fund.sponsorshipCreditsInr,
          withdrawnInr: fund.withdrawnInr,
        },
        director: directorMap.get(args.userId) ?? null,
        counts: {
          members: ms.length,
          joinedViaInvite: ms.filter((m) => m.viaInvite === 1).length,
          requestsViaInvite: reqs.filter((r) => r.viaInvite === 1).length,
          verifiedMembers: ms.filter((m) => statusByUser.get(m.userId) === "Verified").length,
          underReviewMembers: ms.filter((m) => statusByUser.get(m.userId) !== "Verified").length,
          pendingRequests: pendingRows.length,
        },
        pending: pendingRows.flatMap((r) => {
          const m = pendingMembers.get(r.userId);
          return m ? [{ requestId: r.id, viaInvite: r.viaInvite === 1, createdAt: r.createdAt.toISOString(), chapterName: r.chapterId ? (chapterNameById.get(r.chapterId) ?? "") : "", member: m }] : [];
        }),
        exportMembers: ms.flatMap((m) => {
          const p = memberPayloads.get(m.userId);
          return p
            ? [{
                name: p.name, role: p.role, vpid: p.vpid, city: p.city,
                joinedAt: m.joinedAt.toISOString(), viaInvite: m.viaInvite === 1,
              }]
            : [];
        }),
      };
    },
  }),

  /** Regenerate the invite code. The old code stops working the moment
   *  the new one is saved (lookup is by the stored code only). */
  regenerateInviteCode: defineAction({
    description: "Replaces a Partner Community's invite code with a fresh one; the old code stops working immediately. Partner Admin only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
    }),
    response: z.object({ inviteCode: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) throw new Error("We could not find this Partner Community.");
      if (community.creatorUserId !== args.userId) throw new Error("Only this community's Partner Admin can change the invite code.");
      const inviteCode = await generateInviteCode(db);
      await db.update(schema.communities).set({ inviteCode }).where(eq(schema.communities.id, community.id));
      ctx.invalidateQueries();
      return { inviteCode };
    },
  }),

  /** Open/close member intake with one toggle. Open = anyone in the
   *  allowed roles joins instantly; closed = approval-based (default). */
  setCommunityIntake: defineAction({
    description: "Opens or closes member intake for a Partner Community. Partner Admin only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      open: z.boolean(),
    }),
    response: z.object({ ok: z.literal(true), intakeOpen: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; intakeOpen: boolean }> {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) throw new Error("We could not find this Partner Community.");
      if (community.creatorUserId !== args.userId) throw new Error("Only this community's Partner Admin can change intake.");
      await db
        .update(schema.communities)
        .set({ intakeOpen: args.open ? 1 : 0 })
        .where(eq(schema.communities.id, community.id));
      ctx.invalidateQueries();
      return { ok: true, intakeOpen: args.open };
    },
  }),

  /** Edit the partner identity block (story / offline activity + city)
   *  after creation. Partner Admin only. */
  updatePartnerCommunity: defineAction({
    description: "Updates a Partner Community's About/identity text and home city. Partner Admin only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      aboutText: z.string().trim().max(1000),
      partnerCity: z.string().trim().max(60),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) throw new Error("We could not find this Partner Community.");
      if (community.creatorUserId !== args.userId) throw new Error("Only this community's Partner Admin can edit this.");
      await db
        .update(schema.communities)
        .set({ aboutText: args.aboutText, partnerCity: args.partnerCity })
        .where(eq(schema.communities.id, community.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** Post an Announcement in a Partner Community. Admin-only, and it
   *  passes the SAME safety gate as any post (read-only gate, first-post
   *  pledge, content filter) — being the admin is not a filter bypass.
   *  Every member gets a notification: an announcement is a broadcast,
   *  not just another discussion post.
   *  Magnet edit (§18): with chapterId set, this is a CHAPTER
   *  announcement — the Director may post to any chapter, a Chapter Lead
   *  only to their own — and only that chapter's members are notified. */
  postAnnouncement: defineAction({
    description: "Posts an Announcement in a Partner Community and notifies every member (or only one chapter's members, with chapterId). Director, or the Chapter Lead of that chapter; passes the standard safety filter.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      body: z.string().trim().min(1).max(600),
      chapterId: z.number().int().positive().optional(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) throw new Error("Announcements are a Partner Community tool.");
      let chapter: ChapterRow | null = null;
      if (args.chapterId) {
        const chs = await db.select().from(schema.communityChapters).where(eq(schema.communityChapters.id, args.chapterId));
        chapter = chs[0] ?? null;
        if (!chapter || chapter.communityId !== community.id) throw new Error("That chapter is not part of this community.");
      }
      const isDirector = community.creatorUserId === args.userId;
      if (!isDirector) {
        const roleInfo = await communityRoleOf(db, community, args.userId);
        const leadOfChapter = chapter != null && roleInfo.role === "ChapterLead" && roleInfo.chapterId === chapter.id;
        if (!leadOfChapter) {
          throw new Error("Only the Community Director can post announcements here — a Chapter Lead can announce only to their own chapter.");
        }
      }
      const safety = await assertCanSend(db, args.userId);
      if (safety.pledgePosts === 0) {
        throw new Error("PLEDGE_REQUIRED: Tick the pledge first — “I will keep this professional. No spam, no abuse, no scams.”");
      }
      await enforceContent(db, { userId: args.userId, text: args.body, context: "public", isPost: true });
      const inserted = await db
        .insert(schema.communityPosts)
        .values({
          communityId: community.id,
          authorUserId: args.userId,
          body: args.body,
          isAnnouncement: 1,
          chapterId: chapter?.id ?? null,
          paymentWarning: paymentWarningHit(args.body) ? 1 : 0,
        })
        .returning({ id: schema.communityPosts.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not post the announcement. Please try again.");
      // Broadcast: every member except the poster is notified — or, for
      // a chapter announcement, only that chapter's members.
      const allMembers = await db
        .select()
        .from(schema.communityMembers)
        .where(eq(schema.communityMembers.communityId, community.id));
      const ms = chapter ? allMembers.filter((m) => m.chapterId === chapter.id) : allMembers;
      const snippet = args.body.length > 90 ? `${args.body.slice(0, 90)}…` : args.body;
      for (const m of ms) {
        if (m.userId !== args.userId) {
          await notify(db, m.userId, `Announcement in "${community.name}"${chapter ? ` (${chapter.name})` : ""}: ${snippet}`);
        }
      }
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /** Pin (or unpin) ONE post in a Partner Community. The pinned post
   *  renders at the top of the discussion for everyone. Pinning a second
   *  post replaces the first — there is only ever one pin. */
  pinCommunityPost: defineAction({
    description: "Pins one post at the top of a Partner Community's discussion (postId null unpins). Partner Admin only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      postId: z.number().int().positive().nullable(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) throw new Error("Pinning is a Partner Community tool.");
      if (community.creatorUserId !== args.userId) throw new Error("Only the Community Partner Admin can pin posts here.");
      if (args.postId !== null) {
        const ps = await db.select().from(schema.communityPosts).where(eq(schema.communityPosts.id, args.postId));
        const post = ps[0];
        if (!post || post.communityId !== community.id || post.isRemoved === 1) {
          throw new Error("That post could not be found in this community.");
        }
      }
      await db
        .update(schema.communities)
        .set({ pinnedPostId: args.postId })
        .where(eq(schema.communities.id, community.id));
      await db.insert(schema.communityModerationLogs).values({
        communityId: community.id,
        actorUserId: args.userId,
        action: args.postId === null ? "unpin_post" : "pin_post",
        targetPostId: args.postId,
        detail: args.postId === null ? "The Partner Admin removed the pinned post." : "The Partner Admin pinned a post to the top of the discussion.",
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 7. Mentorship sessions — offers and the booking lifecycle
  // -------------------------------------------------------------------------
  setMentorOffer: defineAction({
    description: "Mentor sets availability and prices: 1:1 calls within ₹299–₹1,199 and mentorship packages within ₹499–₹2,999.",
    request: z.object({
      userId: z.number().int().positive(),
      availability: z.string().trim().min(3).max(200),
      // Price bands are product policy (see schema.ts note): calls and
      // packages are separate bands, validated here at the boundary.
      callPriceInr: z.number().int().min(299).max(1199),
      packagePriceInr: z.number().int().min(499).max(2999),
      packageDescription: z.string().trim().max(400).default(""),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user || user.role !== "Mentor") throw new Error("Only Mentors can publish session offers.");
      const existing = await db
        .select()
        .from(schema.mentorOffers)
        .where(eq(schema.mentorOffers.mentorUserId, user.id));
      const values = {
        mentorUserId: user.id,
        availability: args.availability,
        callPriceInr: args.callPriceInr,
        packagePriceInr: args.packagePriceInr,
        packageDescription: args.packageDescription,
        updatedAt: new Date(),
      };
      if (existing[0]) {
        await db.update(schema.mentorOffers).set(values).where(eq(schema.mentorOffers.mentorUserId, user.id));
      } else {
        await db.insert(schema.mentorOffers).values(values);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listMentorOffers: defineAction({
    description: "Lists mentors who have published session offers, with availability and both price bands, for booking. Includes the platform commission % so every price can be shown with its full split (§15 fair pricing).",
    request: z.object({}),
    response: z.object({
      // FAIR PRICING (§15): the client renders the split line from this —
      // full price, mentor's share, VeriPeers' fee. No hidden charges.
      commissionPct: z.number(),
      offers: z.array(
        z.object({
          mentor: memberShape,
          availability: z.string(),
          callPriceInr: z.number().nullable(),
          packagePriceInr: z.number().nullable(),
          packageDescription: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const offers = await db.select().from(schema.mentorOffers);
      const us = await db.select().from(schema.users);
      const ps = await db.select().from(schema.profiles);
      const userById = new Map(us.map((u) => [u.id, u]));
      const profByUser = new Map(ps.map((p) => [p.userId, p]));
      const statsMap = await computeStatsMap(db);
      return {
        commissionPct: COMMISSION_PCT,
        offers: offers.flatMap((o) => {
          const u = userById.get(o.mentorUserId);
          const p = profByUser.get(o.mentorUserId);
          // Deleted mentors (§15) have no bookable offer.
          if (!u || !p || u.isDeleted === 1) return [];
          return [
            {
              mentor: publicMember(u, p, statsMap.get(u.id)),
              availability: o.availability,
              callPriceInr: o.callPriceInr,
              packagePriceInr: o.packagePriceInr,
              packageDescription: o.packageDescription,
            },
          ];
        }),
      };
    },
  }),

  requestSession: defineAction({
    description: "Requests a session (1:1 call or package) with a mentor at the mentor's published price; the mentor is notified.",
    request: z.object({
      userId: z.number().int().positive(),
      mentorUserId: z.number().int().positive(),
      kind: z.enum(["call", "package"]),
      requestedSlot: z.string().trim().min(3).max(120),
      note: z.string().trim().max(400).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.userId === args.mentorUserId) throw new Error("You can't book a session with yourself.");
      const offers = await db
        .select()
        .from(schema.mentorOffers)
        .where(eq(schema.mentorOffers.mentorUserId, args.mentorUserId));
      const offer = offers[0];
      if (!offer) throw new Error("This mentor has not published a session offer yet.");
      // Price is snapshotted from the offer — the client never sets a price.
      const price = args.kind === "call" ? offer.callPriceInr : offer.packagePriceInr;
      if (price == null) throw new Error("This mentor has not priced that session type yet.");
      const inserted = await db
        .insert(schema.sessions)
        .values({
          mentorUserId: args.mentorUserId,
          requesterUserId: args.userId,
          kind: args.kind,
          priceInr: price,
          requestedSlot: args.requestedSlot,
          note: args.note,
        })
        .returning({ id: schema.sessions.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not request the session.");
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const requester = us[0];
      // FAIR PRICING (§15): the mentor's notification carries the same
      // split the requester saw — full price, mentor's share, our fee.
      const split = priceSplit(price);
      await notify(
        db,
        args.mentorUserId,
        `${requester?.name ?? "A member"} requested a ${args.kind === "call" ? "1:1 call" : "mentorship package"} (₹${price} — you receive ₹${split.mentorGetsInr}, VeriPeers keeps ₹${split.veripeersKeepsInr}) — ${args.requestedSlot}. Accept or decline from your dashboard.`,
      );
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  respondToSession: defineAction({
    description: "Mentor accepts or declines a session request; either party marks an accepted session completed, or records a no-show (which feeds both parties' accountability metrics).",
    request: z.object({
      userId: z.number().int().positive(),
      sessionId: z.number().int().positive(),
      decision: z.enum(["accepted", "declined", "completed", "no_show"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const ss = await db.select().from(schema.sessions).where(eq(schema.sessions.id, args.sessionId));
      const session = ss[0];
      if (!session) throw new Error("Session not found.");
      if (args.decision === "completed" || args.decision === "no_show") {
        // Completion and no-show are facts about a session that was agreed:
        // either party may record them, and only from "accepted".
        if (session.mentorUserId !== args.userId && session.requesterUserId !== args.userId) {
          throw new Error("Only the mentor or the requester can update this session.");
        }
        if (session.status !== "accepted") throw new Error("Only an accepted session can be marked completed or no-show.");
      } else {
        // Accept/decline belongs to the mentor alone.
        if (session.mentorUserId !== args.userId) throw new Error("Only the mentor can accept or decline this request.");
        if (session.status !== "requested") throw new Error("This request has already been answered.");
      }
      await db.update(schema.sessions).set({ status: args.decision }).where(eq(schema.sessions.id, session.id));
      const other = args.decision === "completed" || args.decision === "no_show"
        ? (args.userId === session.mentorUserId ? session.requesterUserId : session.mentorUserId)
        : session.requesterUserId;
      await notify(db, other, `Session update: your session was marked ${args.decision.replace("_", "-")}.`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 8. Dashboard — one call returns everything a signed-in user needs:
  //    profile/VPID, my problems, my responses, my sessions (as mentor and
  //    as requester), my communities, my mentor offer, my notifications.
  // -------------------------------------------------------------------------
  getDashboard: defineAction({
    description: "Returns the signed-in user's profile, problems, responses, sessions, communities, mentor offer and notifications for the role dashboard.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({
      user: memberShape,
      // FAIR PRICING (§15): commission % for the split lines on the
      // dashboard's session rows and the mentor-offer editor.
      commissionPct: z.number(),
      checked: z.array(z.string()),
      notChecked: z.array(z.string()),
      receipt: z.array(receiptEntryShape),
      stats: memberStatsShape,
      reviewsReceived: z.array(reviewShape),
      // V2 differentiators on the dashboard: vouches I received (#10),
      // my Trust Shield reports with SLA status (#12), and — for Founders —
      // smart matches for each of my open problems (#9).
      vouchesReceived: z.array(vouchShape),
      myReports: z.array(reportShape),
      problemMatches: z.array(
        z.object({
          problemId: z.number(),
          problemTitle: z.string(),
          matches: z.array(matchShape),
        }),
      ),
      myClinics: z.array(
        z.object({
          id: z.number(),
          problemTitle: z.string(),
          scheduledAt: z.string(),
          status: z.string(),
          seatPriceInr: z.number(),
          asRole: z.string(), // "host" | "panelist" | "observer"
        }),
      ),
      myProblems: z.array(problemShape),
      myResponses: z.array(
        z.object({
          id: z.number(),
          body: z.string(),
          isIntroAccepted: z.boolean(),
          createdAt: z.string(),
          problemId: z.number(),
          problemTitle: z.string(),
          problemStatus: z.string(),
        }),
      ),
      sessionsAsMentor: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          priceInr: z.number(),
          requestedSlot: z.string(),
          note: z.string(),
          status: z.string(),
          createdAt: z.string(),
          otherName: z.string(),
          otherRole: z.string(),
        }),
      ),
      sessionsAsRequester: z.array(
        z.object({
          id: z.number(),
          kind: z.string(),
          priceInr: z.number(),
          requestedSlot: z.string(),
          note: z.string(),
          status: z.string(),
          createdAt: z.string(),
          otherName: z.string(),
          otherRole: z.string(),
        }),
      ),
      myCommunities: z.array(
        z.object({ id: z.number(), name: z.string(), kind: z.string(), sector: z.string() }),
      ),
      // Partner edit: Partner Communities I run as Community Partner
      // Admin — the dashboard renders the "My Partner Community" section
      // (counts, invite kit, approval queue, export) for each of these
      // via getPartnerAdmin.
      partnerCommunities: z.array(z.object({ id: z.number(), name: z.string() })),
      // Edit v6 (brief §D/§E): my Problem Rooms with activity indicators,
      // and my unread direct-message count — the daily-return numbers.
      myRooms: z.array(roomSummaryShape),
      unreadMessages: z.number(),
      // Safety v2: the dashboard "Privacy & security" section — the
      // member's two privacy choices, Young Mentee / impersonation-review
      // flags, and the account-security line (last sign-in + session
      // version for "Sign out everywhere").
      privacy: z.object({
        msgPrivacy: z.string(),
        visibility: z.string(),
        isYoung: z.boolean(),
        underReview: z.boolean(),
        lastSignInAt: z.string().nullable(),
        sessionVersion: z.number(),
      }),
      mentorOffer: z
        .object({
          availability: z.string(),
          callPriceInr: z.number().nullable(),
          packagePriceInr: z.number().nullable(),
          packageDescription: z.string(),
        })
        .nullable(),
      notifications: z.array(
        z.object({ id: z.number(), text: z.string(), isRead: z.boolean(), createdAt: z.string() }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) throw new Error("User not found. Please sign in again.");
      const ps = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id));
      const profile = ps[0];
      if (!profile) throw new Error("Profile not found.");
      const parse = parseJsonList;

      // My problems (with response counts).
      const myProblemRows = await db
        .select()
        .from(schema.problems)
        .where(eq(schema.problems.authorUserId, user.id))
        .orderBy(desc(schema.problems.createdAt));
      const allResponses = await db.select().from(schema.responses);
      const counts = new Map<number, number>();
      for (const r of allResponses) counts.set(r.problemId, (counts.get(r.problemId) ?? 0) + 1);
      const selfAuthor = { name: user.name, vpid: profile.vpid, role: user.role, city: profile.city };
      const myProblems = myProblemRows.map((p) =>
        problemOut(p, selfAuthor, counts.get(p.id) ?? 0, user.id),
      );

      // My responses, joined to their problems.
      const myResponseRows = allResponses
        .filter((r) => r.responderUserId === user.id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const problemById = new Map(
        (await db.select().from(schema.problems)).map((p) => [p.id, p]),
      );
      const myResponses = myResponseRows.flatMap((r) => {
        const p = problemById.get(r.problemId);
        if (!p) return [];
        return [
          {
            id: r.id,
            body: r.body,
            isIntroAccepted: r.isIntroAccepted === 1,
            createdAt: r.createdAt.toISOString(),
            problemId: p.id,
            problemTitle: p.title,
            problemStatus: p.status,
          },
        ];
      });

      // Sessions in both directions, with the other party's name/role.
      const allUsers = await db.select().from(schema.users);
      const userById = new Map(allUsers.map((u) => [u.id, u]));
      const sessionRows = await db
        .select()
        .from(schema.sessions)
        .orderBy(desc(schema.sessions.createdAt));
      const sessionOut = (s: (typeof sessionRows)[number], otherId: number) => {
        const other = userById.get(otherId);
        return {
          id: s.id,
          kind: s.kind,
          priceInr: s.priceInr,
          requestedSlot: s.requestedSlot,
          note: s.note,
          status: s.status,
          createdAt: s.createdAt.toISOString(),
          otherName: other?.name ?? "Member",
          otherRole: other?.role ?? "",
        };
      };
      const sessionsAsMentor = sessionRows
        .filter((s) => s.mentorUserId === user.id)
        .map((s) => sessionOut(s, s.requesterUserId));
      const sessionsAsRequester = sessionRows
        .filter((s) => s.requesterUserId === user.id)
        .map((s) => sessionOut(s, s.mentorUserId));

      // My communities.
      const memberships = await db
        .select()
        .from(schema.communityMembers)
        .where(eq(schema.communityMembers.userId, user.id));
      const allCommunities = await db.select().from(schema.communities);
      const communityById = new Map(allCommunities.map((c) => [c.id, c]));
      const myCommunities = memberships.flatMap((m) => {
        const c = communityById.get(m.communityId);
        return c ? [{ id: c.id, name: c.name, kind: c.kind, sector: c.sector }] : [];
      });
      // Partner Communities where I am the Community Partner Admin.
      const partnerCommunities = allCommunities
        .filter((c) => c.isPartner === 1 && c.creatorUserId === user.id)
        .map((c) => ({ id: c.id, name: c.name }));

      // Mentor offer (null for non-mentors / mentors who haven't set one).
      const offers = await db
        .select()
        .from(schema.mentorOffers)
        .where(eq(schema.mentorOffers.mentorUserId, user.id));
      const offer = offers[0];

      const notifRows = await db
        .select()
        .from(schema.notifications)
        .where(eq(schema.notifications.userId, user.id))
        .orderBy(desc(schema.notifications.createdAt))
        .limit(30);

      // Differentiator payload: my computed track record, my verification
      // receipt, reviews written about me, and clinics I host / sit on /
      // observe — all derived from the same tables as the public profile.
      const statsMap = await computeStatsMap(db);
      const myStats: MemberStats = statsMap.get(user.id) ?? {
        problemsHelped: 0, introsCompleted: 0, outcomesResolved: 0, resolutionRatePct: null,
        helpScore: 0, vouchesReceived: 0, communityHelpPoints: 0, responseRatePct: null, medianResponseHours: null,
        sessionCompletionRatePct: null, noShowCount: 0,
      };
      const reviewRows = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.revieweeUserId, user.id))
        .orderBy(desc(schema.reviews.createdAt));
      const reviewAuthors = await authorMap(db, reviewRows.map((r) => r.reviewerUserId));
      const reviewsReceived = reviewRows.map((r) => reviewOut(r, reviewAuthors));

      const allClinics = await db.select().from(schema.clinics).orderBy(desc(schema.clinics.scheduledAt));
      const myPanel = await db.select().from(schema.clinicPanelists).where(eq(schema.clinicPanelists.userId, user.id));
      const myRegs = await db.select().from(schema.clinicRegistrations).where(eq(schema.clinicRegistrations.userId, user.id));
      const panelClinicIds = new Set(myPanel.map((p) => p.clinicId));
      const regClinicIds = new Set(myRegs.map((r) => r.clinicId));
      const problemTitles = new Map(
        (await db.select().from(schema.problems)).map((p) => [p.id, p.title]),
      );
      const myClinics = allClinics
        .filter((c) => c.hostUserId === user.id || panelClinicIds.has(c.id) || regClinicIds.has(c.id))
        .map((c) => ({
          id: c.id,
          problemTitle: problemTitles.get(c.problemId) ?? "Problem",
          scheduledAt: c.scheduledAt.toISOString(),
          status: c.status,
          seatPriceInr: c.seatPriceInr,
          asRole: c.hostUserId === user.id ? "host" : panelClinicIds.has(c.id) ? "panelist" : "observer",
        }));

      // Vouches I received (with voucher identities) — same payload the
      // public profile shows, so the member sees exactly what the world sees.
      const myVouchRows = await db
        .select()
        .from(schema.vouches)
        .where(eq(schema.vouches.voucheeUserId, user.id))
        .orderBy(desc(schema.vouches.createdAt));
      const voucherMembers = await membersByIds(db, myVouchRows.map((v) => v.voucherUserId));
      const vouchesReceived = myVouchRows.flatMap((v) => {
        const m = voucherMembers.get(v.voucherUserId);
        return m ? [vouchOut(v, m)] : [];
      });

      // My Trust Shield reports, newest first, with SLA status.
      const myReportRows = await db
        .select()
        .from(schema.reports)
        .where(eq(schema.reports.reporterUserId, user.id))
        .orderBy(desc(schema.reports.createdAt));
      const myReports = [];
      for (const r of myReportRows) myReports.push(await reportOut(db, r));

      // Smart matches for my open problems (Founders): top 3 helpers per
      // open problem, computed from real profile data (see matchForProblem).
      const problemMatches = [];
      if (user.role === "Founder") {
        const openMine = myProblemRows.filter((p) => p.status === "open" || p.status === "in_progress").slice(0, 3);
        for (const p of openMine) {
          problemMatches.push({
            problemId: p.id,
            problemTitle: p.title,
            matches: await matchForProblem(db, p, 3),
          });
        }
      }

      // My Problem Rooms (edit v6) + unread DM count for the dashboard.
      const myRooms = await roomSummariesFor(db, user.id);
      const myConvs = await db
        .select()
        .from(schema.conversations)
        .where(
          or(eq(schema.conversations.userAId, user.id), eq(schema.conversations.userBId, user.id)),
        );
      let unreadMessages = 0;
      if (myConvs.length > 0) {
        const convIds = myConvs.map((c) => c.id);
        const msgs = await db
          .select()
          .from(schema.directMessages)
          .where(inArray(schema.directMessages.conversationId, convIds));
        unreadMessages = msgs.filter((m) => m.isRead === 0 && m.senderUserId !== user.id).length;
      }

      return {
        user: publicMember(user, profile, myStats),
        checked: parse(profile.checkedJson),
        notChecked: parse(profile.notCheckedJson),
        receipt: verificationReceipt(profile),
        stats: myStats,
        commissionPct: COMMISSION_PCT,
        reviewsReceived,
        vouchesReceived,
        myReports,
        problemMatches,
        myClinics,
        myProblems,
        myResponses,
        sessionsAsMentor,
        sessionsAsRequester,
        myCommunities,
        partnerCommunities,
        myRooms,
        unreadMessages,
        privacy: {
          msgPrivacy: profile.msgPrivacy,
          visibility: profile.visibility,
          isYoung: profile.isYoung === 1,
          underReview: profile.underReview === 1,
          lastSignInAt: user.lastSignInAt ? user.lastSignInAt.toISOString() : null,
          sessionVersion: user.sessionVersion,
        },
        mentorOffer: offer
          ? {
              availability: offer.availability,
              callPriceInr: offer.callPriceInr,
              packagePriceInr: offer.packagePriceInr,
              packageDescription: offer.packageDescription,
            }
          : null,
        notifications: notifRows.map((n) => ({
          id: n.id,
          text: n.text,
          isRead: n.isRead === 1,
          createdAt: n.createdAt.toISOString(),
        })),
      };
    },
  }),

  markNotificationsRead: defineAction({
    description: "Marks all of the user's notifications as read.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.notifications)
        .set({ isRead: 1 })
        .where(eq(schema.notifications.userId, args.userId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 9. DIFFERENTIATORS — Outcome Graph stats, profiles, leaderboard,
  //    Problem Clinics, outcome-verified reviews.
  // -------------------------------------------------------------------------

  /**
   * TRUST & OUTCOMES (differentiator #1, platform level): the public home
   * page numbers. Every figure is computed from the chain tables — problems
   * posted, share answered within 48 hours, intros completed, outcomes
   * resolved, and the median time to a first response. If a number cannot
   * be computed yet (no responses at all), it returns null and the UI shows
   * "not enough data yet" instead of inventing a figure.
   */
  getTrustStats: defineAction({
    description: "Returns platform-wide outcome-graph totals computed from real data: problems posted, % answered within 48h, intros completed, outcomes resolved, median first-response time.",
    request: z.object({}),
    response: z.object({
      problemsPosted: z.number(),
      pctAnsweredIn48h: z.number().nullable(),
      introsCompleted: z.number(),
      outcomesResolved: z.number(),
      medianFirstResponseHours: z.number().nullable(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const allProblems = await db.select().from(schema.problems);
      const allResponses = await db.select().from(schema.responses);
      const firstByProblem = new Map<number, number>();
      for (const r of allResponses) {
        const prev = firstByProblem.get(r.problemId);
        if (prev == null || r.createdAt.getTime() < prev) firstByProblem.set(r.problemId, r.createdAt.getTime());
      }
      const firstHours: number[] = [];
      let answered48 = 0;
      for (const p of allProblems) {
        const first = firstByProblem.get(p.id);
        if (first == null) continue;
        const hours = Math.max(0, (first - p.createdAt.getTime()) / HOUR_MS);
        firstHours.push(hours);
        if (hours <= 48) answered48 += 1;
      }
      return {
        problemsPosted: allProblems.length,
        pctAnsweredIn48h: allProblems.length > 0 ? Math.round((answered48 / allProblems.length) * 100) : null,
        introsCompleted: allResponses.filter((r) => r.isIntroAccepted === 1).length,
        outcomesResolved: allProblems.filter((p) => p.status === "resolved").length,
        medianFirstResponseHours: median(firstHours),
      };
    },
  }),

  /**
   * PUBLIC PROFILE: one member's Outcome Record, Accountability metrics,
   * Help Score, Verification Receipt and outcome-verified reviews. Also
   * returns the review links the VIEWER is eligible to use with this member
   * (a completed intro or session they have not reviewed yet) — the review
   * form only ever appears next to a real link.
   */
  getProfile: defineAction({
    description: "Returns a member's public profile: outcome record, accountability metrics, help score, verification receipt, outcome-verified reviews, and any review links the viewer is eligible to submit.",
    request: z.object({
      userId: z.number().int().positive(),
      viewerUserId: z.number().int().positive().optional(),
    }),
    response: z.object({
      member: memberShape.nullable(),
      stats: memberStatsShape.nullable(),
      receipt: z.array(receiptEntryShape),
      reviews: z.array(reviewShape),
      // Skill vouches (differentiator #10) — each with the voucher's own
      // verified identity attached; an anonymous vouch cannot exist.
      vouches: z.array(vouchShape),
      reviewLinks: z.array(
        z.object({
          kind: z.enum(["problem", "session"]),
          problemId: z.number().nullable(),
          sessionId: z.number().nullable(),
          label: z.string(),
        }),
      ),
      // Safety v2: true when the member's visibility setting redacts
      // this profile for the viewer (initials + receipt summary only).
      isRedacted: z.boolean(),
      // Magnet edit (§18): the Partner Communities this member DIRECTS
      // (their Director badge + gold card live off this) and the Partner
      // Communities they belong to (Member-of badges). Empty on redacted
      // profiles — community membership is profile detail.
      directorOf: z.array(z.object({ id: z.number(), name: z.string(), track: z.string() })),
      memberOfCommunities: z.array(
        z.object({ id: z.number(), name: z.string(), track: z.string(), isPartner: z.boolean() }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const emptyMagnet = { directorOf: [] as Array<{ id: number; name: string; track: string }>, memberOfCommunities: [] as Array<{ id: number; name: string; track: string; isPartner: boolean }> };
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) return { member: null, stats: null, receipt: [], reviews: [], reviewLinks: [], vouches: [], isRedacted: false, ...emptyMagnet };
      const ps = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id));
      const profile = ps[0];
      if (!profile) return { member: null, stats: null, receipt: [], reviews: [], reviewLinks: [], vouches: [], isRedacted: false, ...emptyMagnet };
      // DELETED account (§15): the profile page is gone — the client
      // shows its "We could not find this profile" view. The VPID itself
      // still resolves on the public Verify page as "Deleted".
      if (user.isDeleted === 1) return { member: null, stats: null, receipt: [], reviews: [], reviewLinks: [], vouches: [], isRedacted: false, ...emptyMagnet };
      // TALENT WINDOW (§18): an APPROVED talent request from this viewer
      // is the member's explicit consent to be seen in full by that one
      // requester — it opens the profile exactly like a connection does,
      // and for nobody else.
      const talentConsent = args.viewerUserId
        ? (await db
            .select()
            .from(schema.talentRequests)
            .where(
              and(
                eq(schema.talentRequests.targetUserId, user.id),
                eq(schema.talentRequests.requesterUserId, args.viewerUserId),
                eq(schema.talentRequests.status, "approved"),
              ),
            ))[0]
        : undefined;
      // PROFILE VISIBILITY (§14): a viewer who may not see this profile
      // in full gets the redacted member, the receipt summary, and no
      // reviews / vouches / detail stats.
      if (!talentConsent && !(await profileVisibleTo(db, profile, args.viewerUserId))) {
        const statsMap0 = await computeStatsMap(db);
        const full = publicMember(user, profile, statsMap0.get(user.id));
        return {
          member: redactMember(full),
          stats: null,
          receipt: verificationReceipt(profile),
          reviews: [],
          reviewLinks: [],
          vouches: [],
          isRedacted: true,
          ...emptyMagnet,
        };
      }
      const statsMap = await computeStatsMap(db);
      const stats = statsMap.get(user.id) ?? null;

      const reviewRows = await db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.revieweeUserId, user.id))
        .orderBy(desc(schema.reviews.createdAt));
      const authors = await authorMap(db, reviewRows.map((r) => r.reviewerUserId));
      const reviews = reviewRows.map((r) => reviewOut(r, authors));

      // Eligible review links for the viewer (completed chains only).
      const reviewLinks: Array<{ kind: "problem" | "session"; problemId: number | null; sessionId: number | null; label: string }> = [];
      if (args.viewerUserId && args.viewerUserId !== user.id) {
        const viewer = args.viewerUserId;
        const existing = await db.select().from(schema.reviews).where(eq(schema.reviews.reviewerUserId, viewer));
        const usedProblems = new Set(existing.filter((r) => r.revieweeUserId === user.id && r.problemId != null).map((r) => r.problemId));
        const usedSessions = new Set(existing.filter((r) => r.revieweeUserId === user.id && r.sessionId != null).map((r) => r.sessionId));
        // (a) Viewer authored a problem; this member's response was accepted as an intro.
        const viewerProblems = await db.select().from(schema.problems).where(eq(schema.problems.authorUserId, viewer));
        const accepted = await db.select().from(schema.responses).where(
          and(eq(schema.responses.responderUserId, user.id), eq(schema.responses.isIntroAccepted, 1)),
        );
        const acceptedProblemIds = new Set(accepted.map((r) => r.problemId));
        for (const p of viewerProblems) {
          if (acceptedProblemIds.has(p.id) && !usedProblems.has(p.id)) {
            reviewLinks.push({
              kind: "problem",
              problemId: p.id,
              sessionId: null,
              label: p.status === "resolved" ? `Helped resolve: ${p.title}` : `Intro completed on: ${p.title}`,
            });
          }
        }
        // (b) A completed session between viewer and this member (either side).
        const allSessions = await db.select().from(schema.sessions);
        for (const s of allSessions) {
          const between = (s.mentorUserId === user.id && s.requesterUserId === viewer) ||
            (s.mentorUserId === viewer && s.requesterUserId === user.id);
          if (between && s.status === "completed" && !usedSessions.has(s.id)) {
            reviewLinks.push({
              kind: "session",
              problemId: null,
              sessionId: s.id,
              label: s.kind === "call" ? "Completed a 1:1 call session" : "Completed a mentorship package",
            });
          }
        }
      }

      // Vouches received, newest first, with each voucher's member payload.
      const vouchRows = await db
        .select()
        .from(schema.vouches)
        .where(eq(schema.vouches.voucheeUserId, user.id))
        .orderBy(desc(schema.vouches.createdAt));
      const voucherMembers = await membersByIds(db, vouchRows.map((v) => v.voucherUserId));
      const vouches = vouchRows.flatMap((v) => {
        const m = voucherMembers.get(v.voucherUserId);
        return m ? [vouchOut(v, m)] : [];
      });

      // Magnet edit (§18): Director-of + Member-of community lists.
      const directorOf = await directorCommunitiesOf(db, user.id);
      const myMemberships = await db
        .select()
        .from(schema.communityMembers)
        .where(eq(schema.communityMembers.userId, user.id));
      const allComms = await db.select().from(schema.communities);
      const commById = new Map(allComms.map((c) => [c.id, c]));
      const memberOfCommunities = myMemberships.flatMap((m) => {
        const c = commById.get(m.communityId);
        return c && c.isPartner === 1 ? [{ id: c.id, name: c.name, track: c.track, isPartner: true }] : [];
      });

      return {
        member: publicMember(user, profile, stats ?? undefined),
        stats,
        receipt: verificationReceipt(profile),
        reviews,
        reviewLinks,
        vouches,
        isRedacted: false,
        directorOf,
        memberOfCommunities,
      };
    },
  }),

  /**
   * HELP LEADERBOARD (differentiator #5): members ranked by Help Score —
   * earned only from resolved outcomes, accepted intros and completed
   * sessions. Not followers, not revenue, not likes.
   */
  getLeaderboard: defineAction({
    description: "Returns members ranked by Help Score (verified outcomes only), with their outcome records.",
    request: z.object({}),
    response: z.object({
      entries: z.array(z.object({ member: memberShape, stats: memberStatsShape })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users);
      const ps = await db.select().from(schema.profiles);
      const profByUser = new Map(ps.map((p) => [p.userId, p]));
      const statsMap = await computeStatsMap(db);
      const entries = us
        .map((u) => ({ u, p: profByUser.get(u.id), s: statsMap.get(u.id) }))
        // Deleted accounts (§15) leave the leaderboard — their confirmed
        // outcomes remain only as anonymised counts in platform totals.
        .filter((x): x is { u: UserRow; p: ProfileRow; s: MemberStats } => x.p != null && x.s != null && x.s.helpScore > 0 && x.u.isDeleted !== 1)
        .sort((a, b) => b.s.helpScore - a.s.helpScore || b.s.outcomesResolved - a.s.outcomesResolved || a.u.name.localeCompare(b.u.name))
        .map(({ u, p, s }) => ({ member: publicMember(u, p, s), stats: s }));
      return { entries };
    },
  }),

  /**
   * OUTCOME-VERIFIED REVIEWS (differentiator #7): the ONLY way a review can
   * be created is through a completed chain — the reviewer authored a
   * problem and accepted this member's response as an intro, or the two
   * completed a session together. The server re-verifies the link here and
   * writes the outcome label itself; the client cannot invent one. One
   * review per link per reviewer.
   */
  createReview: defineAction({
    description: "Creates a review of a member, allowed only when the reviewer shares a completed intro or session with them; the review is stored with its linked outcome label.",
    request: z.object({
      userId: z.number().int().positive(),
      revieweeUserId: z.number().int().positive(),
      problemId: z.number().int().positive().optional(),
      sessionId: z.number().int().positive().optional(),
      rating: z.number().int().min(1).max(5),
      body: z.string().trim().min(10).max(800),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.userId === args.revieweeUserId) throw new Error("You can't review yourself.");
      if (!args.problemId && !args.sessionId) throw new Error("A review must link to a completed intro or session.");
      let outcomeLabel = "";
      if (args.problemId) {
        const ps = await db.select().from(schema.problems).where(eq(schema.problems.id, args.problemId));
        const problem = ps[0];
        if (!problem) throw new Error("Linked problem not found.");
        if (problem.authorUserId !== args.userId) throw new Error("You can only review help given on your own problem.");
        const rs = await db.select().from(schema.responses).where(
          and(
            eq(schema.responses.problemId, problem.id),
            eq(schema.responses.responderUserId, args.revieweeUserId),
            eq(schema.responses.isIntroAccepted, 1),
          ),
        );
        if (!rs[0]) throw new Error("Reviews need a completed intro: accept this member's response on your problem first.");
        outcomeLabel = problem.status === "resolved"
          ? `Helped resolve: ${problem.title}`
          : `Intro completed on: ${problem.title}`;
      } else if (args.sessionId) {
        const ss = await db.select().from(schema.sessions).where(eq(schema.sessions.id, args.sessionId));
        const session = ss[0];
        if (!session) throw new Error("Linked session not found.");
        const between = (session.mentorUserId === args.revieweeUserId && session.requesterUserId === args.userId) ||
          (session.mentorUserId === args.userId && session.requesterUserId === args.revieweeUserId);
        if (!between) throw new Error("This session does not link you with this member.");
        if (session.status !== "completed") throw new Error("Reviews need a completed session — this one is not completed yet.");
        outcomeLabel = session.kind === "call" ? "Completed a 1:1 call session" : "Completed a mentorship package";
      }
      const existing = await db.select().from(schema.reviews).where(eq(schema.reviews.reviewerUserId, args.userId));
      const dup = existing.some((r) =>
        r.revieweeUserId === args.revieweeUserId &&
        ((args.problemId != null && r.problemId === args.problemId) ||
          (args.sessionId != null && r.sessionId === args.sessionId)),
      );
      if (dup) throw new Error("You have already reviewed this intro/session.");
      const inserted = await db
        .insert(schema.reviews)
        .values({
          reviewerUserId: args.userId,
          revieweeUserId: args.revieweeUserId,
          problemId: args.problemId ?? null,
          sessionId: args.sessionId ?? null,
          rating: args.rating,
          body: args.body,
          outcomeLabel,
        })
        .returning({ id: schema.reviews.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save the review.");
      await notify(db, args.revieweeUserId, `You received an outcome-verified review (${args.rating}/5) — ${outcomeLabel}.`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  // -------------------------------------------------------------------------
  // PROBLEM CLINICS (differentiator #6): a founder converts their problem
  // into a scheduled group session — panel of up to 3 members who responded
  // to the problem, observers register a paid seat, and the clinic's outcome
  // is recorded back onto the problem, closing the loop in the outcome graph.
  // -------------------------------------------------------------------------
  createClinic: defineAction({
    description: "Converts a founder's problem into a Problem Clinic: scheduled group session with up to 3 responders as panelists and a priced observer seat.",
    request: z.object({
      userId: z.number().int().positive(),
      problemId: z.number().int().positive(),
      scheduledAt: z.string().min(10).max(40), // ISO datetime from the client form
      // Observer seats price inside the 1:1 call band (₹299–₹1,199).
      seatPriceInr: z.number().int().min(299).max(1199),
      panelistUserIds: z.array(z.number().int().positive()).max(3).default([]),
      // Magnet edit (§18): host this clinic BY a Partner Community. Only
      // that community's Director can do this (the clinic founder must
      // be the Director), and the Director sets the community fund's
      // share of every seat here — 0–20%, VeriPeers always 10%, host
      // keeps the rest. Both values are locked the moment the clinic is
      // created: no action can change them afterwards.
      communityId: z.number().int().positive().optional(),
      communitySharePct: z.number().int().min(0).max(20).default(0),
    }),
    response: z.object({ clinic: clinicShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const ps = await db.select().from(schema.problems).where(eq(schema.problems.id, args.problemId));
      const problem = ps[0];
      if (!problem) throw new Error("Problem not found.");
      if (problem.authorUserId !== args.userId) throw new Error("Only the problem's founder can turn it into a clinic.");
      const when = new Date(args.scheduledAt);
      if (Number.isNaN(when.getTime())) throw new Error("Pick a valid date and time for the clinic.");
      if (when.getTime() <= Date.now()) throw new Error("The clinic must be scheduled in the future.");
      const existing = await db.select().from(schema.clinics).where(eq(schema.clinics.problemId, problem.id));
      if (existing[0]) throw new Error("This problem already has a clinic.");
      // Magnet edit (§18): a community-hosted clinic is the Director's
      // event — the founder creating it must direct that community.
      let hostCommunity: CommunityRow | null = null;
      if (args.communityId) {
        hostCommunity = await requireDirector(db, args.communityId, args.userId);
      }
      // Panel rule: panelists must be verified responders ON this problem —
      // a clinic panel is earned by answering, not appointed.
      const rs = await db.select().from(schema.responses).where(eq(schema.responses.problemId, problem.id));
      const responderIds = new Set(rs.map((r) => r.responderUserId));
      const panelists = [...new Set(args.panelistUserIds)].filter((id) => id !== args.userId);
      for (const pid of panelists) {
        if (!responderIds.has(pid)) throw new Error("Clinic panelists must be members who responded to this problem.");
      }
      const inserted = await db
        .insert(schema.clinics)
        .values({
          problemId: problem.id,
          hostUserId: args.userId,
          scheduledAt: when,
          seatPriceInr: args.seatPriceInr,
          communityId: hostCommunity?.id ?? null,
          communitySharePct: hostCommunity ? args.communitySharePct : 0,
          isDemo: problem.isDemo,
        })
        .returning();
      const clinic = inserted[0];
      if (!clinic) throw new Error("Could not create the clinic.");
      for (const pid of panelists) {
        await db.insert(schema.clinicPanelists).values({ clinicId: clinic.id, userId: pid });
        await notify(db, pid, `You are on the panel for a Problem Clinic on "${problem.title}" — ${when.toLocaleString("en-IN")}.`);
      }
      // Magnet edit (§18): a community-hosted clinic is announced to the
      // host community's members — this is the federation compounding:
      // the community's audience is the clinic's audience.
      if (hostCommunity) {
        const cms = await db
          .select()
          .from(schema.communityMembers)
          .where(eq(schema.communityMembers.communityId, hostCommunity.id));
        for (const m of cms) {
          if (m.userId !== args.userId) {
            await notify(db, m.userId, `Your community "${hostCommunity.name}" is hosting a Problem Clinic: "${problem.title}" — ${when.toLocaleString("en-IN")}. Seats are on the Clinics page.`);
          }
        }
      }
      const out = await clinicOut(db, clinic);
      if (!out) throw new Error("Clinic created but could not be loaded.");
      ctx.invalidateQueries();
      return { clinic: out.clinic };
    },
  }),

  listClinics: defineAction({
    description: "Lists all Problem Clinics with their problem, host, panel and observer counts — upcoming first.",
    request: z.object({}),
    response: z.object({ clinics: z.array(clinicShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.clinics).orderBy(desc(schema.clinics.scheduledAt));
      const outs = [];
      for (const c of rows) {
        const o = await clinicOut(db, c);
        if (o) outs.push(o.clinic);
      }
      // Upcoming (scheduled, soonest first) before completed.
      outs.sort((a, b) => {
        if ((a.status === "scheduled") !== (b.status === "scheduled")) return a.status === "scheduled" ? -1 : 1;
        return a.status === "scheduled"
          ? a.scheduledAt.localeCompare(b.scheduledAt)
          : b.scheduledAt.localeCompare(a.scheduledAt);
      });
      return { clinics: outs };
    },
  }),

  getClinic: defineAction({
    description: "Returns one clinic with its panel, observer list, the problem description, and whether the viewer has registered.",
    request: z.object({
      clinicId: z.number().int().positive(),
      viewerUserId: z.number().int().positive().optional(),
    }),
    response: z.object({
      clinic: clinicShape.nullable(),
      observers: z.array(memberShape),
      problemDescription: z.string(),
      viewerRegistered: z.boolean(),
      viewerIsPanelist: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.clinics).where(eq(schema.clinics.id, args.clinicId));
      const clinic = rows[0];
      if (!clinic) return { clinic: null, observers: [], problemDescription: "", viewerRegistered: false, viewerIsPanelist: false };
      const out = await clinicOut(db, clinic);
      if (!out) return { clinic: null, observers: [], problemDescription: "", viewerRegistered: false, viewerIsPanelist: false };
      const ps = await db.select().from(schema.problems).where(eq(schema.problems.id, clinic.problemId));
      return {
        clinic: out.clinic,
        observers: out.observers,
        problemDescription: ps[0]?.description ?? "",
        viewerRegistered: args.viewerUserId ? out.observers.some((o) => o.userId === args.viewerUserId) : false,
        viewerIsPanelist: args.viewerUserId ? out.clinic.panelists.some((p) => p.userId === args.viewerUserId) : false,
      };
    },
  }),

  registerForClinic: defineAction({
    description: "Registers the signed-in user for an observer seat at a scheduled Problem Clinic (idempotent). Host and panelists cannot register as observers.",
    request: z.object({
      userId: z.number().int().positive(),
      clinicId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.clinics).where(eq(schema.clinics.id, args.clinicId));
      const clinic = rows[0];
      if (!clinic) throw new Error("Clinic not found.");
      if (clinic.status !== "scheduled") throw new Error("This clinic is no longer open for registration.");
      if (clinic.hostUserId === args.userId) throw new Error("You are hosting this clinic.");
      const panel = await db.select().from(schema.clinicPanelists).where(eq(schema.clinicPanelists.clinicId, clinic.id));
      if (panel.some((p) => p.userId === args.userId)) throw new Error("You are on this clinic's panel.");
      const existing = await db.select().from(schema.clinicRegistrations).where(
        and(eq(schema.clinicRegistrations.clinicId, clinic.id), eq(schema.clinicRegistrations.userId, args.userId)),
      );
      if (existing[0]) return { ok: true };
      await db.insert(schema.clinicRegistrations).values({ clinicId: clinic.id, userId: args.userId });
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      await notify(db, clinic.hostUserId, `${us[0]?.name ?? "A member"} registered to observe your Problem Clinic (seat ₹${clinic.seatPriceInr}).`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  completeClinic: defineAction({
    description: "Host records a clinic's outcome: the clinic closes and the outcome is written back onto the original problem (status + note), notifying panel, observers and responders.",
    request: z.object({
      userId: z.number().int().positive(),
      clinicId: z.number().int().positive(),
      outcome: z.enum(["resolved", "in_progress", "not_resolved"]),
      note: z.string().trim().min(3).max(500),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.clinics).where(eq(schema.clinics.id, args.clinicId));
      const clinic = rows[0];
      if (!clinic) throw new Error("Clinic not found.");
      if (clinic.hostUserId !== args.userId) throw new Error("Only the clinic host can record its outcome.");
      if (clinic.status !== "scheduled") throw new Error("This clinic's outcome is already recorded.");
      await db
        .update(schema.clinics)
        .set({ status: "completed", outcomeNote: args.note })
        .where(eq(schema.clinics.id, clinic.id));
      // The write-back: a clinic is an event ON a problem, so its outcome
      // lands on the problem row where the outcome graph reads it.
      const ps = await db.select().from(schema.problems).where(eq(schema.problems.id, clinic.problemId));
      const problem = ps[0];
      if (problem) {
        await db
          .update(schema.problems)
          .set({ status: args.outcome, outcomeNote: `Clinic outcome: ${args.note}` })
          .where(eq(schema.problems.id, problem.id));
        const panel = await db.select().from(schema.clinicPanelists).where(eq(schema.clinicPanelists.clinicId, clinic.id));
        const regs = await db.select().from(schema.clinicRegistrations).where(eq(schema.clinicRegistrations.clinicId, clinic.id));
        const rs = await db.select().from(schema.responses).where(eq(schema.responses.problemId, problem.id));
        const audience = new Set([
          ...panel.map((p) => p.userId),
          ...regs.map((r) => r.userId),
          ...rs.map((r) => r.responderUserId),
        ]);
        for (const uid of audience) {
          if (uid !== args.userId) {
            await notify(db, uid, `Clinic outcome recorded on "${problem.title}": ${args.outcome.replace("_", " ")}.`);
          }
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 11. DIFFERENTIATORS V2 — Knowledge Library, Smart Matching, Vouch
  //     System, Daily Return ("Today on VeriPeers" + Help Streak) and the
  //     Trust Shield grievance flow. Same discipline as §9: everything is
  //     computed or validated from the real tables; nothing is stored that
  //     can drift, and no copy claims more than the mechanism does.
  // -------------------------------------------------------------------------

  /**
   * KNOWLEDGE LIBRARY (differentiator #8): every RESOLVED problem becomes a
   * public Q&A article automatically — question, the verified answer (the
   * response the founder accepted as an intro; if none was accepted, the
   * earliest response), and the recorded outcome. Articles are derived on
   * read from problems/responses, never stored separately, so the library
   * can never disagree with the outcome graph. Anonymous asks stay
   * anonymous in the library too; the ANSWERER is always named with their
   * VPID — that attribution is the traffic loop: every article advertises a
   * verified person, not just an answer.
   */
  listLibrary: defineAction({
    description: "Lists Knowledge Library articles — one per resolved problem — with the verified answer summary, outcome, sector tag and answerer VPID; searchable by text and sector.",
    request: z.object({
      query: z.string().max(80).default(""),
      sector: z.string().max(60).default(""),
    }),
    response: z.object({
      articles: z.array(
        z.object({
          problemId: z.number(),
          title: z.string(),
          sector: z.string(),
          stage: z.string(),
          isDemo: z.boolean(),
          postedAt: z.string(),
          authorName: z.string(),
          authorCity: z.string(),
          answerExcerpt: z.string(),
          answererName: z.string(),
          answererVpid: z.string(),
          answererRole: z.string(),
          outcomeNote: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const resolved = await db
        .select()
        .from(schema.problems)
        .where(eq(schema.problems.status, "resolved"))
        .orderBy(desc(schema.problems.createdAt));
      const allResponses = await db.select().from(schema.responses);
      const byProblem = new Map<number, typeof allResponses>();
      for (const r of allResponses) {
        const list = byProblem.get(r.problemId) ?? [];
        list.push(r);
        byProblem.set(r.problemId, list);
      }
      const authors = await authorMap(db, [
        ...resolved.map((p) => p.authorUserId),
        ...allResponses.map((r) => r.responderUserId),
      ]);
      const q = args.query.trim().toLowerCase();
      const articles = resolved.flatMap((p) => {
        const rs = (byProblem.get(p.id) ?? []).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        // The verified answer: the accepted intro response if there is one,
        // else the earliest response. A resolved problem with no response at
        // all has no answer to publish, so it is not an article.
        const answer = rs.find((r) => r.isIntroAccepted === 1) ?? rs[0];
        if (!answer) return [];
        const answerer = authors.get(answer.responderUserId);
        const author = authors.get(p.authorUserId);
        const excerpt = answer.body.length > 220 ? `${answer.body.slice(0, 220)}…` : answer.body;
        const article = {
          problemId: p.id,
          title: p.title,
          sector: p.sector,
          stage: p.stage,
          isDemo: p.isDemo === 1,
          postedAt: p.createdAt.toISOString(),
          authorName: p.isAnonymous === 1 ? "Verified Founder — identity hidden" : (author?.name ?? "Member"),
          authorCity: author?.city ?? "",
          answerExcerpt: excerpt,
          answererName: answerer?.name ?? "Member",
          answererVpid: answerer?.vpid ?? "",
          answererRole: answerer?.role ?? "",
          outcomeNote: p.outcomeNote,
        };
        if (args.sector && p.sector !== args.sector) return [];
        if (q) {
          const hay = `${p.title} ${p.description} ${answer.body} ${p.sector} ${p.outcomeNote}`.toLowerCase();
          if (!hay.includes(q)) return [];
        }
        return [article];
      });
      return { articles };
    },
  }),

  /** One library article in full: question, verified answer, outcome, and
   *  related articles from the same sector. */
  getLibraryArticle: defineAction({
    description: "Returns one Knowledge Library article in full (question, verified answer with the answerer's identity, recorded outcome) plus related articles in the same sector.",
    request: z.object({ problemId: z.number().int().positive() }),
    response: z.object({
      article: z
        .object({
          problemId: z.number(),
          title: z.string(),
          sector: z.string(),
          stage: z.string(),
          description: z.string(),
          isDemo: z.boolean(),
          postedAt: z.string(),
          authorName: z.string(),
          authorCity: z.string(),
          answerBody: z.string(),
          answerer: memberShape.nullable(),
          outcomeNote: z.string(),
        })
        .nullable(),
      related: z.array(z.object({ problemId: z.number(), title: z.string(), sector: z.string() })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.problems).where(eq(schema.problems.id, args.problemId));
      const p = rows[0];
      if (!p || p.status !== "resolved") return { article: null, related: [] };
      const rs = await db
        .select()
        .from(schema.responses)
        .where(eq(schema.responses.problemId, p.id))
        .orderBy(schema.responses.createdAt);
      const answer = rs.find((r) => r.isIntroAccepted === 1) ?? rs[0];
      if (!answer) return { article: null, related: [] };
      const members = await membersByIds(db, [answer.responderUserId]);
      const author = (await authorMap(db, [p.authorUserId])).get(p.authorUserId);
      const siblings = await db
        .select()
        .from(schema.problems)
        .where(and(eq(schema.problems.status, "resolved"), eq(schema.problems.sector, p.sector)))
        .orderBy(desc(schema.problems.createdAt));
      return {
        article: {
          problemId: p.id,
          title: p.title,
          sector: p.sector,
          stage: p.stage,
          description: p.description,
          isDemo: p.isDemo === 1,
          postedAt: p.createdAt.toISOString(),
          authorName: p.isAnonymous === 1 ? "Verified Founder — identity hidden" : (author?.name ?? "Member"),
          authorCity: author?.city ?? "",
          answerBody: answer.body,
          answerer: members.get(answer.responderUserId) ?? null,
          outcomeNote: p.outcomeNote,
        },
        related: siblings
          .filter((s) => s.id !== p.id)
          .slice(0, 3)
          .map((s) => ({ problemId: s.id, title: s.title, sector: s.sector })),
      };
    },
  }),

  /**
   * SMART MATCHING (differentiator #9): the "Matched for you" panel for one
   * problem — top helpers by sector + city + skill overlap + Help Score,
   * each with the reasons for the match (see matchForProblem).
   */
  getMatches: defineAction({
    description: "Returns the top matched Mentors/Founders for a problem, scored from real profile data (sector, city, skills, Help Score) with the reason for each match.",
    request: z.object({ problemId: z.number().int().positive() }),
    response: z.object({ matches: z.array(matchShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.problems).where(eq(schema.problems.id, args.problemId));
      const problem = rows[0];
      if (!problem) return { matches: [] };
      return { matches: await matchForProblem(db, problem, 5) };
    },
  }),

  /**
   * VOUCH SYSTEM (differentiator #10): a verified member vouches for ONE
   * specific skill of another member, with a written reason. Server rules:
   * no self-vouch; the skill must be one the vouchee actually lists (you
   * cannot invent a skill for someone); one vouch per (voucher, vouchee,
   * skill) — vouching again for a DIFFERENT skill is allowed. The voucher's
   * VPID is stored on the row and shown wherever the vouch appears, and each
   * vouch adds +1 to the vouchee's Help Score (computeStatsMap).
   */
  vouch: defineAction({
    description: "Records a skill-specific vouch from one verified member for another, with a written reason; feeds the vouchee's Help Score.",
    request: z.object({
      userId: z.number().int().positive(),
      voucheeUserId: z.number().int().positive(),
      skill: z.string().trim().min(2).max(60),
      reason: z.string().trim().min(10).max(400),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.userId === args.voucheeUserId) throw new Error("You can't vouch for yourself.");
      const voucherRows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      if (!voucherRows[0]) throw new Error("Sign in to vouch.");
      const voucheeProfiles = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, args.voucheeUserId));
      const voucheeProfile = voucheeProfiles[0];
      if (!voucheeProfile) throw new Error("Member not found.");
      // The skill must be one the vouchee lists on their own profile.
      const listed = voucheeProfile.skills.split(/[,/]/).map((s) => s.trim()).filter(Boolean);
      const canonical = listed.find((s) => s.toLowerCase() === args.skill.toLowerCase());
      if (listed.length > 0 && !canonical) {
        throw new Error("You can only vouch for a skill this member lists on their profile.");
      }
      const skill = canonical ?? args.skill;
      const existing = await db.select().from(schema.vouches).where(
        and(eq(schema.vouches.voucherUserId, args.userId), eq(schema.vouches.voucheeUserId, args.voucheeUserId)),
      );
      if (existing.some((v) => v.skill.toLowerCase() === skill.toLowerCase())) {
        throw new Error(`You have already vouched for this member's ${skill}. You can vouch for a different skill instead.`);
      }
      const inserted = await db
        .insert(schema.vouches)
        .values({ voucherUserId: args.userId, voucheeUserId: args.voucheeUserId, skill, reason: args.reason })
        .returning({ id: schema.vouches.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not save the vouch.");
      await notify(db, args.voucheeUserId, `${voucherRows[0].name} vouched for your skill "${skill}" — it now shows on your profile and adds to your Help Score.`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /**
   * DAILY RETURN (differentiator #11): "Today on VeriPeers" — the panel
   * that gives a member a reason to open the app every morning:
   *   · new problems today in YOUR sector (all sectors when signed out),
   *   · problems waiting more than 24 hours with no answer (highlighted —
   *     these are where a single response earns the most trust),
   *   · today's Problem Clinics,
   *   · the leaderboard mover (most help events in the last 7 days),
   *   · and, for a signed-in member, their Help Streak in weeks.
   * Everything is computed from the same chain tables at read time.
   */
  getToday: defineAction({
    description: "Returns the 'Today on VeriPeers' panel: today's new problems in the viewer's sector, problems waiting over 24h unanswered, today's clinics, the 7-day leaderboard mover, and the viewer's Help Streak in weeks.",
    request: z.object({ userId: z.number().int().positive().optional() }),
    response: z.object({
      newToday: z.array(problemShape),
      waiting: z.array(z.object({ problem: problemShape, waitingHours: z.number() })),
      todaysClinics: z.array(
        z.object({ id: z.number(), problemTitle: z.string(), scheduledAt: z.string(), seatPriceInr: z.number() }),
      ),
      mover: z.object({ member: memberShape, events: z.number() }).nullable(),
      helpStreakWeeks: z.number(),
      mySector: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

      // Viewer's sector (personalises "new in your sector").
      let mySector = "";
      if (args.userId) {
        const ps = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, args.userId));
        mySector = ps[0]?.sector ?? "";
      }

      const allProblems = await db
        .select()
        .from(schema.problems)
        .orderBy(desc(schema.problems.createdAt));
      const allResponses = await db.select().from(schema.responses);
      const counts = new Map<number, number>();
      for (const r of allResponses) counts.set(r.problemId, (counts.get(r.problemId) ?? 0) + 1);
      const authors = await authorMap(db, allProblems.map((p) => p.authorUserId));

      const newToday = allProblems
        .filter((p) => p.createdAt.getTime() >= startOfToday)
        .filter((p) => (mySector ? p.sector === mySector : true))
        .slice(0, 5)
        .map((p) => problemOut(p, authors.get(p.authorUserId), counts.get(p.id) ?? 0, args.userId));

      const waiting = allProblems
        .filter((p) => p.status === "open" && (counts.get(p.id) ?? 0) === 0)
        .map((p) => ({ p, hours: (now.getTime() - p.createdAt.getTime()) / HOUR_MS }))
        .filter((x) => x.hours > 24)
        .sort((a, b) => b.hours - a.hours)
        .slice(0, 5)
        .map((x) => ({
          problem: problemOut(x.p, authors.get(x.p.authorUserId), 0, args.userId),
          waitingHours: Math.floor(x.hours),
        }));

      const clinicRows = await db.select().from(schema.clinics).orderBy(schema.clinics.scheduledAt);
      const problemTitles = new Map(allProblems.map((p) => [p.id, p.title]));
      const todaysClinics = clinicRows
        .filter((c) => {
          const t = c.scheduledAt.getTime();
          return c.status === "scheduled" && t >= startOfToday && t < startOfToday + 24 * HOUR_MS;
        })
        .slice(0, 3)
        .map((c) => ({
          id: c.id,
          problemTitle: problemTitles.get(c.problemId) ?? "Problem",
          scheduledAt: c.scheduledAt.toISOString(),
          seatPriceInr: c.seatPriceInr,
        }));

      // Leaderboard mover: most help events (responses, accepted intros as
      // the responder, completed sessions, vouches given) in the last 7 days.
      const since = now.getTime() - 7 * 24 * HOUR_MS;
      const events = new Map<number, number>();
      const bump = (uid: number) => events.set(uid, (events.get(uid) ?? 0) + 1);
      for (const r of allResponses) {
        if (r.createdAt.getTime() >= since) bump(r.responderUserId);
        if (r.isIntroAccepted === 1) {
          // Intros have no accepted-at timestamp; the response date is the
          // closest honest proxy and is what we count.
          if (r.createdAt.getTime() >= since) bump(r.responderUserId);
        }
      }
      const allSessions = await db.select().from(schema.sessions);
      for (const s of allSessions) {
        if (s.status === "completed" && s.createdAt.getTime() >= since) {
          bump(s.mentorUserId);
          bump(s.requesterUserId);
        }
      }
      const allVouchRows = await db.select().from(schema.vouches);
      for (const v of allVouchRows) {
        if (v.createdAt.getTime() >= since) bump(v.voucherUserId);
      }
      let mover: { member: z.infer<typeof memberShape>; events: number } | null = null;
      const topEntry = [...events.entries()].sort((a, b) => b[1] - a[1])[0];
      if (topEntry && topEntry[1] > 0) {
        const m = (await membersByIds(db, [topEntry[0]])).get(topEntry[0]);
        if (m) mover = { member: m, events: topEntry[1] };
      }

      return {
        newToday,
        waiting,
        todaysClinics,
        mover,
        helpStreakWeeks: args.userId ? await helpStreakWeeks(db, args.userId) : 0,
        mySector,
      };
    },
  }),

  /**
   * TRUST SHIELD (differentiator #12) — file a report. Any signed-in user
   * can report a profile, a response or a session. The report gets a
   * reference ID (TS-<year>-<seq>, counter in `meta` like VPIDs) and starts
   * at "Received"; the reporter tracks it in their dashboard against the
   * SLA timeline Received → Under review → Resolved. Targets are validated
   * to exist, and you cannot report your own profile/response/session.
   */
  createReport: defineAction({
    description: "Files a Trust Shield report on a profile, response, session or conversation and returns its reference ID; status starts at Received. A conversation report can also pause that conversation until review.",
    request: z.object({
      userId: z.number().int().positive(),
      targetType: z.enum(["profile", "response", "session", "conversation"]),
      targetId: z.number().int().positive(),
      category: z.enum([
        // Fast-track impersonation category (safety v2) — the exact
        // words a member would use; the review team treats it first.
        "This person is pretending to be someone else",
        "Impersonation or fake identity",
        "Spam or self-promotion",
        "Abusive or misleading content",
        "No-show or session dispute",
        "Payment dispute",
        "Something else",
      ]),
      description: z.string().trim().min(10).max(800),
      // Safety edit: from inside a chat — "Pause this conversation": no
      // new messages in it until this report is reviewed (resolved).
      pauseConversation: z.boolean().default(false),
    }),
    response: z.object({ id: z.number(), referenceId: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const reporterRows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      if (!reporterRows[0]) throw new Error("Sign in to file a report.");
      // Validate the target exists and is not the reporter's own content.
      if (args.targetType === "profile") {
        if (args.targetId === args.userId) throw new Error("You can't report your own profile.");
        const t = await db.select().from(schema.users).where(eq(schema.users.id, args.targetId));
        if (!t[0]) throw new Error("That profile could not be found.");
      } else if (args.targetType === "response") {
        const t = await db.select().from(schema.responses).where(eq(schema.responses.id, args.targetId));
        if (!t[0]) throw new Error("That response could not be found.");
        if (t[0].responderUserId === args.userId) throw new Error("You can't report your own response.");
      } else if (args.targetType === "session") {
        const t = await db.select().from(schema.sessions).where(eq(schema.sessions.id, args.targetId));
        if (!t[0]) throw new Error("That session could not be found.");
        if (t[0].mentorUserId !== args.userId && t[0].requesterUserId !== args.userId) {
          throw new Error("You can only report a session you took part in.");
        }
      }
      // Conversation reports (safety edit): the reporter must be in the
      // chat; the OTHER participant is who a strike lands on if upheld.
      let targetUserId: number | null = null;
      if (args.targetType === "profile") targetUserId = args.targetId;
      if (args.targetType === "response") {
        const t = await db.select().from(schema.responses).where(eq(schema.responses.id, args.targetId));
        targetUserId = t[0]?.responderUserId ?? null;
      }
      if (args.targetType === "conversation") {
        const t = await db.select().from(schema.conversations).where(eq(schema.conversations.id, args.targetId));
        if (!t[0]) throw new Error("That conversation could not be found.");
        if (t[0].userAId !== args.userId && t[0].userBId !== args.userId) {
          throw new Error("You can only report a conversation you are part of.");
        }
        targetUserId = t[0].userAId === args.userId ? t[0].userBId : t[0].userAId;
      }
      const referenceId = await nextReportRef(db);
      const inserted = await db
        .insert(schema.reports)
        .values({
          referenceId,
          reporterUserId: args.userId,
          targetType: args.targetType,
          targetId: args.targetId,
          targetUserId,
          category: args.category,
          description: args.description,
        })
        .returning({ id: schema.reports.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not file the report. Please try again.");
      // "Pause this conversation" (safety edit): freeze the chat until the
      // report is resolved in Trust Shield (resolveReport unpauses it).
      if (args.pauseConversation && args.targetType === "conversation") {
        await db
          .update(schema.conversations)
          .set({ isPaused: 1 })
          .where(eq(schema.conversations.id, args.targetId));
        if (targetUserId) {
          await notify(db, targetUserId, "A conversation you are part of was reported and paused. No new messages can be sent in it until the report is reviewed.");
        }
      }
      await notify(db, args.userId, `Trust Shield: your report ${referenceId} was received. Track its status (Received → Under review → Resolved) in your dashboard.`);
      ctx.invalidateQueries();
      return { id: row.id, referenceId };
    },
  }),

  /** Trust Shield queue (read view): every report with its target label,
   *  reporter and SLA status. Reading the queue stays public — the
   *  transparency is the point — but DECISIONS are admin-only (§17):
   *  updateReportStatus and resolveReport both require an Admin caller. */
  listReports: defineAction({
    description: "Lists all Trust Shield reports (demo admin view) with reference IDs, targets, reporters and SLA statuses.",
    request: z.object({}),
    response: z.object({ reports: z.array(reportShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.reports).orderBy(desc(schema.reports.createdAt));
      const reports = [];
      for (const r of rows) reports.push(await reportOut(db, r));
      return { reports };
    },
  }),

  /** Advances a report along the SLA timeline. ADMIN ONLY (admin edit):
   *  report decisions live in the Admin Panel now — the caller must be
   *  the Admin account, checked on the server by requireAdmin (§17). */
  updateReportStatus: defineAction({
    description: "Admin only: moves a Trust Shield report to the next SLA status (Received → Under review → Resolved) and notifies the reporter.",
    request: z.object({
      adminUserId: z.number().int().positive(),
      reportId: z.number().int().positive(),
      status: z.enum(["under_review", "resolved"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireAdmin(db, args.adminUserId);
      const rows = await db.select().from(schema.reports).where(eq(schema.reports.id, args.reportId));
      const report = rows[0];
      if (!report) throw new Error("Report not found.");
      if (report.status === "resolved") throw new Error("This report is already resolved.");
      if (report.status === "received" && args.status === "resolved") {
        throw new Error("A report moves Received → Under review → Resolved, one step at a time.");
      }
      await db.update(schema.reports).set({ status: args.status }).where(eq(schema.reports.id, report.id));
      await notify(
        db,
        report.reporterUserId,
        `Trust Shield: report ${report.referenceId} is now ${args.status === "under_review" ? "under review" : "resolved"}.`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * TRUST SHIELD DECISION (safety edit): the fair half of the strike
   * system. An admin reviews a report and chooses:
   *   UPHOLD  → report resolved as "upheld", ONE strike is added to the
   *             reported member (targetUserId), any paused conversation
   *             is unpaused, both sides are notified.
   *   DISMISS → report resolved as "dismissed", NO strike, conversation
   *             unpaused, reporter notified.
   * A dismissed report can never add a strike — that is the fairness rule.
   * ADMIN ONLY (admin edit): the decision moved into the Admin Panel;
   * requireAdmin (§17) refuses every non-admin caller on the server.
   */
  resolveReport: defineAction({
    description: "Admin only: decides a Trust Shield report — uphold (adds one strike to the reported member) or dismiss (no strike). Resolving unpauses any conversation paused by the report.",
    request: z.object({
      adminUserId: z.number().int().positive(),
      reportId: z.number().int().positive(),
      decision: z.enum(["upheld", "dismissed"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireAdmin(db, args.adminUserId);
      const rows = await db.select().from(schema.reports).where(eq(schema.reports.id, args.reportId));
      const report = rows[0];
      if (!report) throw new Error("Report not found.");
      if (report.status === "resolved") throw new Error("This report is already decided.");
      await db
        .update(schema.reports)
        .set({ status: "resolved", resolution: args.decision })
        .where(eq(schema.reports.id, report.id));
      // Unpause a conversation this report paused.
      if (report.targetType === "conversation") {
        await db
          .update(schema.conversations)
          .set({ isPaused: 0 })
          .where(eq(schema.conversations.id, report.targetId));
      }
      // IMPERSONATION review decided (§14): the profile was marked
      // "Under review" when the flag was raised; the decision — uphold
      // OR dismiss — ends the review, so the flag clears either way.
      // (An upheld decision still adds its strike above.)
      if (report.category === "Possible impersonation — review" && report.targetUserId) {
        await db
          .update(schema.profiles)
          .set({ underReview: 0 })
          .where(eq(schema.profiles.userId, report.targetUserId));
      }
      if (args.decision === "upheld" && report.targetUserId && report.targetUserId !== report.reporterUserId) {
        await applyStrike(db, report.targetUserId, `A Trust Shield report (${report.referenceId}) was reviewed and upheld.`);
      }
      await notify(
        db,
        report.reporterUserId,
        `Trust Shield: report ${report.referenceId} was ${args.decision === "upheld" ? "upheld after review — action has been taken" : "reviewed and dismissed — no action taken"}.`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 12. SIMPLE-UX CORE (edit v6) — community discussion, direct messages
  //     ("talk in personal"), Problem Rooms, and the Today box. These are
  //     the live-site behaviours the founder asked to match: Founders and
  //     Mentors run their own communities, everyone talks 1:1 in personal,
  //     and every accepted intro becomes a private Problem Room whose
  //     two-sided confirmed outcome is the data no competitor can copy.
  // -------------------------------------------------------------------------

  /** Community discussion: posts + one level of replies, oldest first so
   *  the thread reads like a conversation. Public to read; posting is
   *  members-only (postCommunityPost enforces it). */
  listCommunityPosts: defineAction({
    description: "Lists a community's discussion posts with their authors and one level of replies. Host-removed posts are hidden, and so are posts by people the viewer has blocked.",
    request: z.object({
      communityId: z.number().int().positive(),
      viewerUserId: z.number().int().positive().optional(),
    }),
    response: z.object({
      posts: z.array(
        z.object({
          id: z.number(),
          body: z.string(),
          isDemo: z.boolean(),
          createdAt: z.string(),
          paymentWarning: z.boolean(),
          // Partner edit: announcements render distinctly; the pinned
          // post (at most one) is floated to the top with isPinned.
          isAnnouncement: z.boolean(),
          isPinned: z.boolean(),
          // Magnet edit (§18): the chapter a chapter announcement was
          // posted to ("" for whole-community posts).
          chapterName: z.string(),
          author: memberShape,
          replies: z.array(
            z.object({
              id: z.number(),
              body: z.string(),
              isDemo: z.boolean(),
              createdAt: z.string(),
              paymentWarning: z.boolean(),
              isAnnouncement: z.boolean(),
              author: memberShape,
            }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const allRows = await db
        .select()
        .from(schema.communityPosts)
        .where(eq(schema.communityPosts.communityId, args.communityId))
        .orderBy(schema.communityPosts.createdAt);
      // Safety edit: removed posts never render; blocked authors are
      // hidden from the member who blocked them.
      const hiddenAuthors = args.viewerUserId ? await blockedIdsFor(db, args.viewerUserId) : new Set<number>();
      const rows = allRows.filter((r) => r.isRemoved === 0 && !hiddenAuthors.has(r.authorUserId));
      const authors = await membersByIds(db, rows.map((r) => r.authorUserId));
      const flat = rows.flatMap((r) => {
        const a = authors.get(r.authorUserId);
        return a ? [{ row: r, author: a }] : [];
      });
      const tops = flat.filter((x) => x.row.parentPostId == null);
      // Partner edit: the community's ONE pinned post floats to the top.
      const commRows = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const pinnedId = commRows[0]?.pinnedPostId ?? null;
      // Magnet edit (§18): chapter names for chapter announcements.
      const chapterRows = await db
        .select()
        .from(schema.communityChapters)
        .where(eq(schema.communityChapters.communityId, args.communityId));
      const chapterNameById = new Map(chapterRows.map((c) => [c.id, c.name]));
      const orderedTops = [...tops].sort((a, b) => {
        const ap = a.row.id === pinnedId ? 0 : 1;
        const bp = b.row.id === pinnedId ? 0 : 1;
        return ap - bp;
      });
      return {
        posts: orderedTops.map((t) => ({
          id: t.row.id,
          body: t.row.body,
          isDemo: t.row.isDemo === 1,
          createdAt: t.row.createdAt.toISOString(),
          paymentWarning: t.row.paymentWarning === 1,
          isAnnouncement: t.row.isAnnouncement === 1,
          isPinned: t.row.id === pinnedId,
          chapterName: t.row.chapterId ? (chapterNameById.get(t.row.chapterId) ?? "") : "",
          author: t.author,
          replies: flat
            .filter((x) => x.row.parentPostId === t.row.id)
            .map((x) => ({
              id: x.row.id,
              body: x.row.body,
              isDemo: x.row.isDemo === 1,
              createdAt: x.row.createdAt.toISOString(),
              paymentWarning: x.row.paymentWarning === 1,
              isAnnouncement: x.row.isAnnouncement === 1,
              author: x.author,
            })),
        })),
      };
    },
  }),

  /** Post (or reply) in a community discussion. Members only — joining is
   *  one tap, and the role gate in joinCommunity has already decided who
   *  may be a member. Official broadcast communities stay team-only. */
  postCommunityPost: defineAction({
    description: "Posts a message (or a reply, with parentPostId) in a specialised community's discussion. Members only. Passes the safety gate: first-use pledge, content filter, duplicate block and Slow Mode.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      body: z.string().trim().min(1).max(600),
      parentPostId: z.number().int().positive().optional(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community) throw new Error("Community not found.");
      if (community.kind === "official") {
        throw new Error("Official communities are broadcast-only — the VeriPeers team posts announcements there. Join a specialised community to discuss.");
      }
      const membership = await db
        .select()
        .from(schema.communityMembers)
        .where(
          and(
            eq(schema.communityMembers.communityId, args.communityId),
            eq(schema.communityMembers.userId, args.userId),
          ),
        );
      if (!membership[0]) throw new Error("Join this community first — then you can post.");
      // SAFETY (§13): read-only gate, first-post pledge, content filter,
      // duplicate block, and Slow Mode (host-set: 1 post per member per
      // SAFETY_LIMITS.SLOW_MODE_MINUTES minutes; the host is exempt so
      // they can still moderate and answer).
      const safety = await assertCanSend(db, args.userId);
      if (safety.pledgePosts === 0) {
        throw new Error("PLEDGE_REQUIRED: Tick the pledge first — “I will keep this professional. No spam, no abuse, no scams.”");
      }
      await enforceContent(db, { userId: args.userId, text: args.body, context: "public", isPost: true });
      const myPosts = await db
        .select()
        .from(schema.communityPosts)
        .where(eq(schema.communityPosts.authorUserId, args.userId))
        .orderBy(desc(schema.communityPosts.createdAt));
      const norm = normalizeText(args.body);
      if (myPosts.some((p) => p.isRemoved === 0 && normalizeText(p.body) === norm)) {
        await logModeration(db, { actorUserId: args.userId, kind: "duplicate", category: "Duplicate post", sample: args.body, detail: "Same post text posted again — blocked as duplicate." });
        throw new Error("You already posted this exact message. Posting the same thing again is blocked as spam.");
      }
      const isHost = community.creatorUserId === args.userId;
      if (community.slowMode === 1 && !isHost) {
        const lastMine = myPosts.find((p) => p.communityId === args.communityId);
        if (lastMine && Date.now() - lastMine.createdAt.getTime() < SAFETY_LIMITS.SLOW_MODE_MINUTES * 60_000) {
          const waitMin = Math.ceil((SAFETY_LIMITS.SLOW_MODE_MINUTES * 60_000 - (Date.now() - lastMine.createdAt.getTime())) / 60_000);
          throw new Error(`Slow Mode is on in this community — one post per member every ${SAFETY_LIMITS.SLOW_MODE_MINUTES} minutes. Please wait about ${waitMin} more minute${waitMin === 1 ? "" : "s"}.`);
        }
      }
      if (args.parentPostId) {
        const parent = await db
          .select()
          .from(schema.communityPosts)
          .where(eq(schema.communityPosts.id, args.parentPostId));
        if (!parent[0] || parent[0].communityId !== args.communityId) throw new Error("That post could not be found.");
      }
      const inserted = await db
        .insert(schema.communityPosts)
        .values({
          communityId: args.communityId,
          authorUserId: args.userId,
          body: args.body,
          // Payment warning (§14): borderline pay-outside pattern →
          // readers see the "Never pay outside VeriPeers" banner.
          paymentWarning: paymentWarningHit(args.body) ? 1 : 0,
          parentPostId: args.parentPostId ?? null,
        })
        .returning({ id: schema.communityPosts.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not post. Please try again.");
      // Tell the host about new discussion in their community (not their
      // own posts, and not replies to themselves — keep signal, not noise).
      if (community.creatorUserId && community.creatorUserId !== args.userId) {
        await notify(db, community.creatorUserId, `New post in your community "${community.name}".`);
      }
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /** Opens (or re-opens) the 1:1 conversation with another member. The
   *  pair is stored ordered (smaller id first) so the same two people
   *  always land in the same thread. */
  startConversation: defineAction({
    description: "Returns the conversation id for a 1:1 chat with another member, creating it if this is the first time they talk. Strangers start as a message REQUEST; connected members (intro, Problem Room, same community) start accepted. Blocked pairs cannot start one.",
    request: z.object({
      userId: z.number().int().positive(),
      otherUserId: z.number().int().positive(),
    }),
    response: z.object({ conversationId: z.number(), status: z.string(), isRequest: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.otherUserId === args.userId) throw new Error("You can't message yourself.");
      const other = await db.select().from(schema.users).where(eq(schema.users.id, args.otherUserId));
      if (!other[0]) throw new Error("That member could not be found.");
      // DELETED account (§15): a deleted member cannot be messaged —
      // deletion removed them from messaging entirely.
      if (other[0].isDeleted === 1) throw new Error("This member has deleted their VeriPeers account, so they can't be messaged.");
      // BLOCK (safety edit): a block in either direction stops new chats.
      if (await blockedEitherWay(db, args.userId, args.otherUserId)) {
        throw new Error("You cannot message this person — one of you has blocked the other.");
      }
      const [a, b] = args.userId < args.otherUserId ? [args.userId, args.otherUserId] : [args.otherUserId, args.userId];
      const existing = await db
        .select()
        .from(schema.conversations)
        .where(and(eq(schema.conversations.userAId, a), eq(schema.conversations.userBId, b)));
      if (existing[0]) {
        return {
          conversationId: existing[0].id,
          status: existing[0].status,
          isRequest: existing[0].status === "requested",
        };
      }
      // YOUNG MENTEE rule (§14): if either side is under 18, 1:1 chat is
      // allowed ONLY when the pair is already connected (intro / Problem
      // Room / same community) or has a booked mentor session between
      // them. A stranger can never open a chat with a Young Mentee.
      const connected0 = await areConnected(db, args.userId, args.otherUserId);
      if (!connected0 && (await youngInPair(db, args.userId, args.otherUserId))) {
        if (!(await hasBookedSessionBetween(db, args.userId, args.otherUserId))) {
          throw new Error("For safety, members under 18 cannot chat 1:1 with strangers. A Young Mentee can chat only with a mentor they have a booked session with — book the session on the Sessions page, and keep all talk inside VeriPeers.");
        }
      }
      // MESSAGE PRIVACY (§14): the receiver chose who may send them a
      // Message Request. Enforced for NEW, non-connected pairs only —
      // people already connected can always continue talking.
      if (!connected0) {
        const senderRows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
        const sender = senderRows[0];
        if (sender) {
          const refusal = await msgPrivacyRefusal(db, { id: sender.id, role: sender.role }, args.otherUserId);
          if (refusal) throw new Error(refusal);
        }
      }
      // MESSAGE REQUESTS (§13): no connection → the first message will be
      // a request the receiver accepts or declines. Connected → direct.
      const connected = connected0;
      const inserted = await db
        .insert(schema.conversations)
        .values({
          userAId: a,
          userBId: b,
          status: connected ? "accepted" : "requested",
          requestedByUserId: connected ? null : args.userId,
        })
        .returning({ id: schema.conversations.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not open the conversation.");
      ctx.invalidateQueries();
      return { conversationId: row.id, status: connected ? "accepted" : "requested", isRequest: !connected };
    },
  }),

  /** The Messages page list: my conversations, most recent activity first,
   *  each with the other member, the last message and MY unread count. */
  listConversations: defineAction({
    description: "Lists the signed-in user's chats (accepted conversations plus their own sent requests) and, separately, incoming message REQUESTS waiting for their Accept/Decline. Blocked and declined conversations are hidden.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({
      conversations: z.array(
        z.object({
          id: z.number(),
          other: memberShape,
          lastBody: z.string(),
          lastAt: z.string().nullable(),
          unread: z.number(),
          status: z.string(),
          isPaused: z.boolean(),
        }),
      ),
      // Incoming requests: sender identity + their first message, so the
      // receiver can decide with full information (brief §1).
      requests: z.array(
        z.object({
          id: z.number(),
          other: memberShape,
          firstBody: z.string(),
          lastAt: z.string().nullable(),
          unread: z.number(),
        }),
      ),
      totalUnread: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const allConvs = await db
        .select()
        .from(schema.conversations)
        .where(or(eq(schema.conversations.userAId, args.userId), eq(schema.conversations.userBId, args.userId)));
      // Hide declined chats and any chat with a blocked member.
      const myBlocked = await blockedIdsFor(db, args.userId);
      const convs = allConvs.filter((c) => {
        if (c.status === "declined") return false;
        const otherId = c.userAId === args.userId ? c.userBId : c.userAId;
        return !myBlocked.has(otherId);
      });
      if (convs.length === 0) return { conversations: [], requests: [], totalUnread: 0 };
      const msgs = await db
        .select()
        .from(schema.directMessages)
        .where(inArray(schema.directMessages.conversationId, convs.map((c) => c.id)))
        .orderBy(desc(schema.directMessages.createdAt));
      const others = await membersByIds(
        db,
        convs.map((c) => (c.userAId === args.userId ? c.userBId : c.userAId)),
      );
      let totalUnread = 0;
      const chats: Array<{ id: number; other: z.infer<typeof memberShape>; lastBody: string; lastAt: string | null; unread: number; status: string; isPaused: boolean; sortKey: number }> = [];
      const requests: Array<{ id: number; other: z.infer<typeof memberShape>; firstBody: string; lastAt: string | null; unread: number; sortKey: number }> = [];
      for (const c of convs) {
        const otherId = c.userAId === args.userId ? c.userBId : c.userAId;
        const other = others.get(otherId);
        if (!other) continue;
        const mine = msgs.filter((m) => m.conversationId === c.id);
        const last = mine[0];
        const first = mine[mine.length - 1];
        const unread = mine.filter((m) => m.isRead === 0 && m.senderUserId !== args.userId).length;
        const sortKey = last ? last.createdAt.getTime() : c.createdAt.getTime();
        const isIncomingRequest = c.status === "requested" && c.requestedByUserId !== args.userId;
        if (isIncomingRequest) {
          // A request with no message yet is not shown — the request IS
          // the first message, so it appears when that message is sent.
          if (!first) continue;
          totalUnread += unread;
          requests.push({
            id: c.id, other,
            firstBody: first.body,
            lastAt: last ? last.createdAt.toISOString() : c.createdAt.toISOString(),
            unread, sortKey,
          });
        } else {
          totalUnread += unread;
          chats.push({
            id: c.id, other,
            lastBody: last?.body ?? "",
            lastAt: last ? last.createdAt.toISOString() : c.createdAt.toISOString(),
            unread,
            status: c.status,
            isPaused: c.isPaused === 1,
            sortKey,
          });
        }
      }
      chats.sort((x, y) => y.sortKey - x.sortKey);
      requests.sort((x, y) => y.sortKey - x.sortKey);
      return {
        conversations: chats.map(({ sortKey: _sk, ...rest }) => rest),
        requests: requests.map(({ sortKey: _sk, ...rest }) => rest),
        totalUnread,
      };
    },
  }),

  /** One conversation thread. Opening it marks the other side's messages
   *  as read for me — that is what clears the unread badge. */
  getConversation: defineAction({
    description: "Returns one 1:1 conversation thread (other member + messages oldest first) and marks the other side's messages read for the viewer.",
    request: z.object({
      userId: z.number().int().positive(),
      conversationId: z.number().int().positive(),
    }),
    response: z.object({
      other: memberShape.nullable(),
      // Safety edit: the chat screen needs the request state (am I the
      // receiver who must Accept/Decline?), the pause state, and whether
      // a block exists between us.
      status: z.string(),
      isPaused: z.boolean(),
      requestedByUserId: z.number().nullable(),
      isBlocked: z.boolean(),
      // Safety v2: true when either side is a Young Mentee (under 18) —
      // the chat then shows the young-safety note (this chat exists only
      // because of a booked mentor session or an existing connection).
      isYoungChat: z.boolean(),
      messages: z.array(
        z.object({
          id: z.number(),
          senderUserId: z.number(),
          body: z.string(),
          createdAt: z.string(),
          // Safety v2: borderline pay-outside pattern — the receiver
          // sees the "Never pay outside VeriPeers" warning on it.
          paymentWarning: z.boolean(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.conversations).where(eq(schema.conversations.id, args.conversationId));
      const conv = cs[0];
      if (!conv || (conv.userAId !== args.userId && conv.userBId !== args.userId)) {
        throw new Error("This conversation is not yours.");
      }
      const otherId = conv.userAId === args.userId ? conv.userBId : conv.userAId;
      const other = (await membersByIds(db, [otherId])).get(otherId) ?? null;
      const msgs = await db
        .select()
        .from(schema.directMessages)
        .where(eq(schema.directMessages.conversationId, conv.id))
        .orderBy(schema.directMessages.createdAt);
      // Mark-read: only messages sent TO me, only on open.
      const unreadIds = msgs.filter((m) => m.isRead === 0 && m.senderUserId !== args.userId).map((m) => m.id);
      if (unreadIds.length > 0) {
        await db
          .update(schema.directMessages)
          .set({ isRead: 1 })
          .where(inArray(schema.directMessages.id, unreadIds));
        ctx.invalidateQueries();
      }
      return {
        other,
        status: conv.status,
        isPaused: conv.isPaused === 1,
        requestedByUserId: conv.requestedByUserId,
        isBlocked: await blockedEitherWay(db, conv.userAId, conv.userBId),
        isYoungChat: await youngInPair(db, conv.userAId, conv.userBId),
        messages: msgs.map((m) => ({
          id: m.id,
          senderUserId: m.senderUserId,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
          paymentWarning: m.paymentWarning === 1,
        })),
      };
    },
  }),

  /**
   * Sends a direct message — the most safety-guarded action in the app.
   * Order of checks (all §13, limits in SAFETY_LIMITS):
   *   1. membership + block + declined + paused gates,
   *   2. read-only / spam-hold gate (assertCanSend),
   *   3. first-message pledge (client shows the checkbox; server enforces),
   *   4. request state: the receiver cannot reply before Accept; the
   *      requester may send only the request itself until accepted,
   *   5. daily rate limits (requests/day and messages/day, by tier),
   *   6. content gate: contact shield (first message / under review) +
   *      abuse & illegal filter (blocked, logged, strike/auto-report),
   *   7. mass-spam detection: same text to 3+ different people → spam
   *      hold + Trust Shield record.
   */
  sendMessage: defineAction({
    description: "Sends a direct message in a 1:1 conversation, passing the full safety gate: blocks, pause, read-only/strike status, first-use pledge, message-request state, daily rate limits, contact shield, content filter and mass-spam detection.",
    request: z.object({
      userId: z.number().int().positive(),
      conversationId: z.number().int().positive(),
      body: z.string().trim().min(1).max(1000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.conversations).where(eq(schema.conversations.id, args.conversationId));
      const conv = cs[0];
      if (!conv || (conv.userAId !== args.userId && conv.userBId !== args.userId)) {
        throw new Error("This conversation is not yours.");
      }
      const otherId = conv.userAId === args.userId ? conv.userBId : conv.userAId;
      if (await blockedEitherWay(db, args.userId, otherId)) {
        throw new Error("You cannot message this person — one of you has blocked the other.");
      }
      if (conv.status === "declined") {
        throw new Error("This message request was declined. No messages can be sent here.");
      }
      if (conv.isPaused === 1) {
        throw new Error("This conversation is paused — a report about it is being reviewed. No new messages until the review is done.");
      }
      const safety = await assertCanSend(db, args.userId, { messageOnly: true });
      if (safety.pledgeMessages === 0) {
        throw new Error("PLEDGE_REQUIRED: Tick the pledge first — “I will keep this professional. No spam, no abuse, no scams.”");
      }
      const existing = await db
        .select()
        .from(schema.directMessages)
        .where(eq(schema.directMessages.conversationId, conv.id));
      const isFirstMessage = existing.length === 0;
      const isRequestContext = conv.status === "requested";
      if (isRequestContext && conv.requestedByUserId !== args.userId) {
        throw new Error("This is a message request. Accept it first — then you can chat freely.");
      }
      if (isRequestContext && conv.requestedByUserId === args.userId && !isFirstMessage) {
        throw new Error("Your request was sent. You can chat freely once they accept it.");
      }
      // --- Daily rate limits (SAFETY_LIMITS; tier by verification).
      const verified = await isVerifiedMember(db, args.userId);
      const maxMessages = verified
        ? SAFETY_LIMITS.VERIFIED_MAX_MESSAGES_PER_DAY
        : SAFETY_LIMITS.UNDER_REVIEW_MAX_MESSAGES_PER_DAY;
      const maxRequests = verified
        ? SAFETY_LIMITS.VERIFIED_MAX_REQUESTS_PER_DAY
        : SAFETY_LIMITS.UNDER_REVIEW_MAX_REQUESTS_PER_DAY;
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const myConvs = await db
        .select()
        .from(schema.conversations)
        .where(or(eq(schema.conversations.userAId, args.userId), eq(schema.conversations.userBId, args.userId)));
      const myMsgs = myConvs.length
        ? await db
            .select()
            .from(schema.directMessages)
            .where(inArray(schema.directMessages.conversationId, myConvs.map((c) => c.id)))
        : [];
      const sentToday = myMsgs.filter((m) => m.senderUserId === args.userId && m.createdAt.getTime() >= startOfDay.getTime());
      if (sentToday.length >= maxMessages) {
        await logModeration(db, { actorUserId: args.userId, kind: "rate_limit", category: "Daily message limit", sample: args.body, detail: `Daily message limit reached (${maxMessages}/day for ${verified ? "verified" : "under-review"} accounts).` });
        throw new Error(`You have reached today's message limit (${maxMessages} messages a day for ${verified ? "verified" : "new / under-review"} accounts). Please continue tomorrow — this limit keeps VeriPeers spam-free.`);
      }
      if (isFirstMessage && isRequestContext) {
        // Count today's NEW requests: conversations I requested where my
        // first message was sent today.
        const firstsToday = new Set<number>();
        for (const m of sentToday) {
          const c = myConvs.find((x) => x.id === m.conversationId);
          if (c && c.status === "requested" && c.requestedByUserId === args.userId) firstsToday.add(c.id);
        }
        if (firstsToday.size >= maxRequests) {
          await logModeration(db, { actorUserId: args.userId, kind: "rate_limit", category: "Daily request limit", sample: args.body, detail: `Daily new-request limit reached (${maxRequests}/day).` });
          throw new Error(`You have reached today's limit for new message requests (${maxRequests} a day for ${verified ? "verified" : "new / under-review"} accounts). People you are already connected with can still be messaged.`);
        }
      }
      // --- Content gate: contact shield on first/request messages and
      //     for under-review accounts; the abuse/illegal filter always.
      await enforceContent(db, {
        userId: args.userId,
        targetUserId: otherId,
        text: args.body,
        context: isFirstMessage || isRequestContext ? "first" : "accepted",
      });
      // --- Mass-spam detection: same/near-identical text to 3+ people.
      const norm = normalizeText(args.body);
      if (norm.length >= 12) {
        const recipients = new Set<number>();
        for (const m of myMsgs) {
          if (m.senderUserId !== args.userId || m.conversationId === conv.id) continue;
          if (normalizeText(m.body) === norm) {
            const c = myConvs.find((x) => x.id === m.conversationId);
            if (c) recipients.add(c.userAId === args.userId ? c.userBId : c.userAId);
          }
        }
        if (recipients.size + 1 >= SAFETY_LIMITS.MASS_SPAM_DISTINCT_RECIPIENTS) {
          const holdUntil = new Date(Date.now() + SAFETY_LIMITS.SPAM_HOLD_HOURS * HOUR_MS);
          await db
            .update(schema.userSafety)
            .set({ spamHoldUntil: holdUntil })
            .where(eq(schema.userSafety.userId, args.userId));
          await logModeration(db, { actorUserId: args.userId, targetUserId: otherId, kind: "spam_hold", category: "Mass spam — same message to many people", sample: args.body, detail: `Same text sent to ${recipients.size + 1} different people. Sending paused for ${SAFETY_LIMITS.SPAM_HOLD_HOURS} hours.` });
          await createAutoReport(db, {
            offenderUserId: args.userId,
            reporterUserId: otherId,
            category: "Spam or self-promotion",
            sample: args.body,
            detail: "Automatic Trust Shield record: the same message was sent to 3 or more different people. Sending was paused for 24 hours.",
          });
          await notify(db, args.userId, "Warning: the same message was sent to many people, so sending is paused for 24 hours. Write to people one by one, personally.");
          throw new Error("This message was not sent. The same message going to many people looks like spam, so sending is paused for 24 hours. A Trust Shield record was created.");
        }
      }
      // PAYMENT WARNING (§14): borderline pay-outside patterns are
      // delivered but flagged, so the RECEIVER sees the warning banner.
      // (Hard payment requests were already blocked by the §13 filter.)
      const inserted = await db
        .insert(schema.directMessages)
        .values({
          conversationId: conv.id,
          senderUserId: args.userId,
          body: args.body,
          paymentWarning: paymentWarningHit(args.body) ? 1 : 0,
        })
        .returning({ id: schema.directMessages.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not send the message.");
      const senderRows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      await notify(
        db,
        otherId,
        isRequestContext && isFirstMessage
          ? `${senderRows[0]?.name ?? "A member"} sent you a message request — open Messages → Requests to accept or decline it.`
          : `New message from ${senderRows[0]?.name ?? "a member"} — open Messages to read it.`,
      );
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /**
   * MESSAGE REQUEST DECISION (safety edit): the receiver Accepts (chat
   * opens fully) or Declines — optionally blocking the sender in the same
   * tap ("Decline + Block" in the UI).
   */
  respondToMessageRequest: defineAction({
    description: "Accepts or declines an incoming message request; declining can also block the sender. Only the request's receiver can decide.",
    request: z.object({
      userId: z.number().int().positive(),
      conversationId: z.number().int().positive(),
      decision: z.enum(["accepted", "declined"]),
      blockSender: z.boolean().default(false),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.conversations).where(eq(schema.conversations.id, args.conversationId));
      const conv = cs[0];
      if (!conv || (conv.userAId !== args.userId && conv.userBId !== args.userId)) {
        throw new Error("This conversation is not yours.");
      }
      if (conv.status !== "requested") throw new Error("This request was already decided.");
      if (conv.requestedByUserId === args.userId) throw new Error("You sent this request — the other person decides.");
      const senderId = conv.requestedByUserId ?? (conv.userAId === args.userId ? conv.userBId : conv.userAId);
      await db
        .update(schema.conversations)
        .set({ status: args.decision })
        .where(eq(schema.conversations.id, conv.id));
      if (args.decision === "declined" && args.blockSender) {
        const existing = await db.select().from(schema.blocks);
        if (!existing.some((b) => b.blockerUserId === args.userId && b.blockedUserId === senderId)) {
          await db.insert(schema.blocks).values({ blockerUserId: args.userId, blockedUserId: senderId });
        }
      }
      await notify(
        db,
        senderId,
        args.decision === "accepted"
          ? "Your message request was accepted — you can now chat freely."
          : "Your message request was declined.",
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * BLOCK / UNBLOCK (safety edit): blocking stops all messages and
   * requests BOTH ways and hides the blocked person's content from the
   * blocker (conversations list, community discussion). Available from
   * every chat, profile, room and community member list in the UI.
   */
  blockUser: defineAction({
    description: "Blocks another member: no messages or requests either way, and their content is hidden from the blocker. Unblock with the same action (block=false).",
    request: z.object({
      userId: z.number().int().positive(),
      otherUserId: z.number().int().positive(),
      block: z.boolean().default(true),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      if (args.otherUserId === args.userId) throw new Error("You can't block yourself.");
      const rows = await db.select().from(schema.blocks);
      const existing = rows.find((b) => b.blockerUserId === args.userId && b.blockedUserId === args.otherUserId);
      if (args.block && !existing) {
        await db.insert(schema.blocks).values({ blockerUserId: args.userId, blockedUserId: args.otherUserId });
        await notify(db, args.userId, "Member blocked. They cannot message you, and you will not see their posts.");
      }
      if (!args.block && existing) {
        await db.delete(schema.blocks).where(eq(schema.blocks.id, existing.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * BLOCK + REPORT (safety v2): the one-tap combination in every chat.
   * One action does both halves: (1) blocks the other member (no
   * messages or requests either way, content hidden), and (2) files a
   * Trust Shield report about the conversation (or the profile, when no
   * conversation is given) so a human reviews what happened. Returns the
   * report reference so the UI can confirm both halves happened.
   */
  blockAndReport: defineAction({
    description: "One-tap Block + Report: blocks the other member and files a Trust Shield report about the conversation (or profile) in a single action; returns the report reference ID.",
    request: z.object({
      userId: z.number().int().positive(),
      otherUserId: z.number().int().positive(),
      conversationId: z.number().int().positive().optional(),
      category: z.enum([
        "This person is pretending to be someone else",
        "Impersonation or fake identity",
        "Spam or self-promotion",
        "Abusive or misleading content",
        "No-show or session dispute",
        "Payment dispute",
        "Something else",
      ]).default("Something else"),
    }),
    response: z.object({ ok: z.literal(true), referenceId: z.string() }),
    async handler(ctx, args): Promise<{ ok: true; referenceId: string }> {
      const db = ctx.db<typeof schema>();
      if (args.otherUserId === args.userId) throw new Error("You can't block yourself.");
      const other = await db.select().from(schema.users).where(eq(schema.users.id, args.otherUserId));
      if (!other[0]) throw new Error("That member could not be found.");
      // Half 1 — the block (same rule as blockUser: insert if absent).
      const existingBlocks = await db.select().from(schema.blocks);
      if (!existingBlocks.some((b) => b.blockerUserId === args.userId && b.blockedUserId === args.otherUserId)) {
        await db.insert(schema.blocks).values({ blockerUserId: args.userId, blockedUserId: args.otherUserId });
      }
      // Half 2 — the Trust Shield report. When the tap happened inside
      // a chat, the report targets that conversation (the reviewer sees
      // the context); otherwise it targets the profile.
      let targetType: "conversation" | "profile" = "profile";
      let targetId = args.otherUserId;
      if (args.conversationId) {
        const cs = await db.select().from(schema.conversations).where(eq(schema.conversations.id, args.conversationId));
        const conv = cs[0];
        if (conv && (conv.userAId === args.userId || conv.userBId === args.userId)) {
          targetType = "conversation";
          targetId = conv.id;
        }
      }
      const referenceId = await nextReportRef(db);
      await db.insert(schema.reports).values({
        referenceId,
        reporterUserId: args.userId,
        targetType,
        targetId,
        targetUserId: args.otherUserId,
        category: args.category,
        description: `Filed with the one-tap Block + Report button ${targetType === "conversation" ? "inside a chat" : "from a profile"}. The reporter has blocked this member; please review the ${targetType === "conversation" ? "conversation" : "profile"} and decide (Uphold adds a strike, Dismiss adds none).`,
      });
      await notify(db, args.userId, `Blocked — and Trust Shield report ${referenceId} was filed for review. The member cannot message you now.`);
      ctx.invalidateQueries();
      return { ok: true, referenceId };
    },
  }),

  /**
   * MY STANDING (safety edit): everything a member needs to know about
   * their own safety status — strikes, restriction/suspension/hold times,
   * pledge state, their tier's daily limits, and who they have blocked.
   * Rendered in the dashboard "My standing" box and used by the chat and
   * community forms to show the pledge and read-only states.
   */
  getMySafety: defineAction({
    description: "Returns the signed-in member's safety standing: strikes, restriction/suspension/spam-hold status, pledge state, daily limits for their tier, and their blocked list.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({
      strikes: z.number(),
      isSuspended: z.boolean(),
      restrictedUntil: z.string().nullable(),
      spamHoldUntil: z.string().nullable(),
      pledgeMessages: z.boolean(),
      pledgePosts: z.boolean(),
      isVerified: z.boolean(),
      maxRequestsPerDay: z.number(),
      maxMessagesPerDay: z.number(),
      blocked: z.array(z.object({ userId: z.number(), name: z.string(), vpid: z.string() })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const s = await getSafety(db, args.userId);
      const verified = await isVerifiedMember(db, args.userId);
      const blockedRows = await db.select().from(schema.blocks).where(eq(schema.blocks.blockerUserId, args.userId));
      const people = await authorMap(db, blockedRows.map((b) => b.blockedUserId));
      const active = (d: Date | null) => (d && d.getTime() > Date.now() ? d.toISOString() : null);
      return {
        strikes: s.strikes,
        isSuspended: s.isSuspended === 1,
        restrictedUntil: active(s.restrictedUntil),
        spamHoldUntil: active(s.spamHoldUntil),
        pledgeMessages: s.pledgeMessages === 1,
        pledgePosts: s.pledgePosts === 1,
        isVerified: verified,
        maxRequestsPerDay: verified ? SAFETY_LIMITS.VERIFIED_MAX_REQUESTS_PER_DAY : SAFETY_LIMITS.UNDER_REVIEW_MAX_REQUESTS_PER_DAY,
        maxMessagesPerDay: verified ? SAFETY_LIMITS.VERIFIED_MAX_MESSAGES_PER_DAY : SAFETY_LIMITS.UNDER_REVIEW_MAX_MESSAGES_PER_DAY,
        blocked: blockedRows.flatMap((b) => {
          const p = people.get(b.blockedUserId);
          return p ? [{ userId: b.blockedUserId, name: p.name, vpid: p.vpid }] : [];
        }),
      };
    },
  }),

  /**
   * FIRST-USE PLEDGE (safety edit): the member ticks "I will keep this
   * professional. No spam, no abuse, no scams." once before their first
   * message and once before their first community post. Recorded on the
   * safety row; sendMessage / postCommunityPost refuse without it.
   */
  acceptPledge: defineAction({
    description: "Records the member's first-use professional pledge for messages or community posts.",
    request: z.object({
      userId: z.number().int().positive(),
      kind: z.enum(["messages", "posts"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await getSafety(db, args.userId);
      await db
        .update(schema.userSafety)
        .set(args.kind === "messages" ? { pledgeMessages: 1 } : { pledgePosts: 1 })
        .where(eq(schema.userSafety.userId, args.userId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * COMMUNITY MODERATION (safety edit) — host powers for specialised
   * communities: remove a post, remove a member, toggle Slow Mode. Every
   * action is written to community_moderation_logs and shown in the
   * community footer ("Moderated by [host]"). Official communities have
   * no member host and stay broadcast-only, so they are excluded.
   */
  moderateCommunity: defineAction({
    description: "Community moderation: remove_post, remove_member, or set_slow_mode. The Director (host) can do all three; Moderators can remove posts and set Slow Mode; a Chapter Lead can remove posts in their own chapter only. Member removal stays Director-only. Every action is logged and shown in the community footer.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      action: z.enum(["remove_post", "remove_member", "set_slow_mode"]),
      postId: z.number().int().positive().optional(),
      memberUserId: z.number().int().positive().optional(),
      slowMode: z.boolean().optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community) throw new Error("Community not found.");
      if (community.kind === "official") throw new Error("Official communities are run by the VeriPeers team.");
      // Magnet edit (§18): the three-role ladder, enforced per action.
      // Director = creator (all actions). Moderator = posts + slow mode
      // (their chapter only, when chapter-scoped). Chapter Lead = posts
      // in their chapter only. remove_member is Director-only, always.
      const roleInfo = await communityRoleOf(db, community, args.userId);
      const isDirector = roleInfo.role === "Director";
      if (!isDirector) {
        if (args.action === "remove_member") {
          throw new Error("Only the community Director can remove a member. Moderators and Chapter Leads can flag a member to the Director instead.");
        }
        if (args.action === "set_slow_mode" && roleInfo.role !== "Moderator") {
          throw new Error("Only the Director or a Moderator can change Slow Mode.");
        }
        if (args.action === "set_slow_mode" && roleInfo.role === "Moderator" && roleInfo.chapterId != null) {
          throw new Error("A chapter Moderator cannot change Slow Mode for the whole community — ask the Director.");
        }
        if (roleInfo.role == null) throw new Error("Only the community host can moderate this community.");
      }
      const hostRows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const hostName = hostRows[0]?.name ?? "Host";
      if (args.action === "remove_post") {
        if (!args.postId) throw new Error("Choose a post to remove.");
        const ps = await db.select().from(schema.communityPosts).where(eq(schema.communityPosts.id, args.postId));
        const post = ps[0];
        if (!post || post.communityId !== community.id) throw new Error("That post is not in this community.");
        // Chapter-scoped roles stop at their chapter's edge.
        if (!isDirector && roleInfo.chapterId != null && post.chapterId !== roleInfo.chapterId) {
          throw new Error("You can moderate posts in your own chapter only.");
        }
        if (!isDirector && roleInfo.role === "ChapterLead" && roleInfo.chapterId == null) {
          throw new Error("Chapter Leads moderate their own chapter's posts.");
        }
        await db.update(schema.communityPosts).set({ isRemoved: 1 }).where(eq(schema.communityPosts.id, post.id));
        await db.insert(schema.communityModerationLogs).values({
          communityId: community.id,
          actorUserId: args.userId,
          action: "remove_post",
          targetUserId: post.authorUserId,
          targetPostId: post.id,
          detail: `${hostName} removed a post from the discussion.`,
        });
        await notify(db, post.authorUserId, `The host removed your post in "${community.name}". Please keep posts professional and on-topic.`);
      } else if (args.action === "remove_member") {
        if (!args.memberUserId) throw new Error("Choose a member to remove.");
        if (args.memberUserId === args.userId) throw new Error("The host cannot remove themselves.");
        await db
          .delete(schema.communityMembers)
          .where(
            and(
              eq(schema.communityMembers.communityId, community.id),
              eq(schema.communityMembers.userId, args.memberUserId),
            ),
          );
        const target = (await authorMap(db, [args.memberUserId])).get(args.memberUserId);
        await db.insert(schema.communityModerationLogs).values({
          communityId: community.id,
          actorUserId: args.userId,
          action: "remove_member",
          targetUserId: args.memberUserId,
          detail: `${hostName} removed ${target?.name ?? "a member"} from the community.`,
        });
        await notify(db, args.memberUserId, `The host removed you from the community "${community.name}".`);
      } else {
        const on = args.slowMode === true;
        await db
          .update(schema.communities)
          .set({ slowMode: on ? 1 : 0 })
          .where(eq(schema.communities.id, community.id));
        await db.insert(schema.communityModerationLogs).values({
          communityId: community.id,
          actorUserId: args.userId,
          action: on ? "slow_mode_on" : "slow_mode_off",
          detail: on
            ? `${hostName} turned Slow Mode ON — one post per member every ${SAFETY_LIMITS.SLOW_MODE_MINUTES} minutes.`
            : `${hostName} turned Slow Mode OFF.`,
        });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** "My Problem Rooms" for the dashboard and the Rooms list. */
  listMyRooms: defineAction({
    description: "Lists the signed-in user's Problem Rooms (as founder, responder or observer) with checklist and confirmation state.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({ rooms: z.array(roomSummaryShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      return { rooms: await roomSummariesFor(db, args.userId) };
    },
  }),

  /** One Problem Room in full: the problem, the three people, the
   *  checklist + two-sided outcome state, and the room timeline.
   *  Participants only — a room is private by design. */
  getRoom: defineAction({
    description: "Returns a Problem Room's full detail (problem, members, checklist, outcome confirmations, timeline) for a participant.",
    request: z.object({
      userId: z.number().int().positive(),
      roomId: z.number().int().positive(),
    }),
    response: z.object({
      room: z
        .object({
          id: z.number(),
          problemId: z.number(),
          problemTitle: z.string(),
          problemStatus: z.string(),
          isDemo: z.boolean(),
          status: z.string(),
          stepNextDone: z.boolean(),
          stepCallDone: z.boolean(),
          founderOutcome: z.string(),
          responderOutcome: z.string(),
          outcomeNote: z.string(),
          myRole: z.string(),
          founder: memberShape.nullable(),
          responder: memberShape.nullable(),
          observer: memberShape.nullable(),
        })
        .nullable(),
      messages: z.array(
        z.object({
          id: z.number(),
          senderUserId: z.number(),
          senderName: z.string(),
          body: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.problemRooms).where(eq(schema.problemRooms.id, args.roomId));
      const room = rows[0];
      if (!room) return { room: null, messages: [] };
      const isParticipant =
        room.founderUserId === args.userId || room.responderUserId === args.userId || room.observerUserId === args.userId;
      if (!isParticipant) throw new Error("This Problem Room is private to its members.");
      const problemRows = await db.select().from(schema.problems).where(eq(schema.problems.id, room.problemId));
      const problem = problemRows[0];
      const people = await membersByIds(
        db,
        [room.founderUserId, room.responderUserId, ...(room.observerUserId ? [room.observerUserId] : [])],
      );
      const msgs = await db
        .select()
        .from(schema.roomMessages)
        .where(eq(schema.roomMessages.roomId, room.id))
        .orderBy(schema.roomMessages.createdAt);
      const names = await authorMap(db, msgs.map((m) => m.senderUserId));
      return {
        room: {
          id: room.id,
          problemId: room.problemId,
          problemTitle: problem?.title ?? "Problem",
          problemStatus: problem?.status ?? "open",
          isDemo: room.isDemo === 1,
          status: room.status,
          stepNextDone: room.stepNextDone === 1,
          stepCallDone: room.stepCallDone === 1,
          founderOutcome: room.founderOutcome,
          responderOutcome: room.responderOutcome,
          outcomeNote: room.outcomeNote,
          myRole:
            room.founderUserId === args.userId ? "founder" : room.responderUserId === args.userId ? "responder" : "observer",
          founder: people.get(room.founderUserId) ?? null,
          responder: people.get(room.responderUserId) ?? null,
          observer: room.observerUserId ? (people.get(room.observerUserId) ?? null) : null,
        },
        messages: msgs.map((m) => ({
          id: m.id,
          senderUserId: m.senderUserId,
          senderName: names.get(m.senderUserId)?.name ?? "Member",
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
      };
    },
  }),

  /** Room timeline message. Any participant may write (the observer is
   *  there to learn, and may ask questions). */
  roomPostMessage: defineAction({
    description: "Posts a message to a Problem Room's timeline (participants only).",
    request: z.object({
      userId: z.number().int().positive(),
      roomId: z.number().int().positive(),
      body: z.string().trim().min(1).max(1000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.problemRooms).where(eq(schema.problemRooms.id, args.roomId));
      const room = rows[0];
      if (!room) throw new Error("Room not found.");
      if (room.founderUserId !== args.userId && room.responderUserId !== args.userId && room.observerUserId !== args.userId) {
        throw new Error("This Problem Room is private to its members.");
      }
      // SAFETY (§13): rooms are accepted conversations between connected
      // people, so links are allowed — but the abuse/illegal filter and
      // the read-only gate still apply.
      await assertCanSend(db, args.userId);
      await enforceContent(db, { userId: args.userId, text: args.body, context: "accepted" });
      const inserted = await db
        .insert(schema.roomMessages)
        .values({ roomId: room.id, senderUserId: args.userId, body: args.body })
        .returning({ id: schema.roomMessages.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not post the message.");
      await db
        .update(schema.problemRooms)
        .set({ updatedAt: new Date(), lastActorUserId: args.userId })
        .where(eq(schema.problemRooms.id, room.id));
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /** Ticks one of the two simple checklist steps ("Agreed next step" /
   *  "Call done"). Either main party can tick; the observer watches. */
  roomSetStep: defineAction({
    description: "Marks a Problem Room checklist step (agreed next step, or call done) as done or not done.",
    request: z.object({
      userId: z.number().int().positive(),
      roomId: z.number().int().positive(),
      step: z.enum(["next", "call"]),
      done: z.boolean(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.problemRooms).where(eq(schema.problemRooms.id, args.roomId));
      const room = rows[0];
      if (!room) throw new Error("Room not found.");
      if (room.status === "closed") throw new Error("This room is closed — its outcome is already recorded.");
      if (room.founderUserId !== args.userId && room.responderUserId !== args.userId) {
        throw new Error("Only the founder and the responder can tick the checklist.");
      }
      await db
        .update(schema.problemRooms)
        .set({
          ...(args.step === "next" ? { stepNextDone: args.done ? 1 : 0 } : { stepCallDone: args.done ? 1 : 0 }),
          updatedAt: new Date(),
          lastActorUserId: args.userId,
        })
        .where(eq(schema.problemRooms.id, room.id));
      const otherId = room.founderUserId === args.userId ? room.responderUserId : room.founderUserId;
      await notify(db, otherId, `Problem Room update: "${args.step === "next" ? "Agreed next step" : "Call done"}" was ${args.done ? "ticked" : "unticked"} on a problem you are working on.`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** THE core action (brief §E): one side confirms the outcome. When BOTH
   *  sides have confirmed the SAME outcome, the room closes and the
   *  outcome is written onto the problem — a Verified Outcome on both
   *  VPIDs, earned from the chain, never typed in by one side alone. If
   *  the two sides disagree, the room stays open and says so: they talk
   *  in the room and re-confirm. */
  roomConfirmOutcome: defineAction({
    description: "Confirms the outcome from one side of a Problem Room; when both sides confirm the same outcome the room closes and the outcome is recorded on the problem and both VPIDs.",
    request: z.object({
      userId: z.number().int().positive(),
      roomId: z.number().int().positive(),
      outcome: z.enum(["resolved", "not_resolved"]),
      note: z.string().trim().max(500).default(""),
    }),
    response: z.object({ ok: z.literal(true), closed: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; closed: boolean }> {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.problemRooms).where(eq(schema.problemRooms.id, args.roomId));
      const room = rows[0];
      if (!room) throw new Error("Room not found.");
      if (room.status === "closed") throw new Error("This room is already closed.");
      const isFounder = room.founderUserId === args.userId;
      const isResponder = room.responderUserId === args.userId;
      if (!isFounder && !isResponder) throw new Error("Only the founder and the responder confirm the outcome.");
      const founderOutcome = isFounder ? args.outcome : room.founderOutcome;
      const responderOutcome = isResponder ? args.outcome : room.responderOutcome;
      const bothIn = founderOutcome !== "" && responderOutcome !== "";
      if (bothIn && founderOutcome !== responderOutcome) {
        // Disagreement is data, not an error state to hide: keep the room
        // open, keep both positions visible, and let them talk it out.
        await db
          .update(schema.problemRooms)
          .set({
            ...(isFounder ? { founderOutcome: args.outcome } : { responderOutcome: args.outcome }),
            updatedAt: new Date(),
            lastActorUserId: args.userId,
          })
          .where(eq(schema.problemRooms.id, room.id));
        const otherId = isFounder ? room.responderUserId : room.founderUserId;
        await notify(db, otherId, "Problem Room: the two sides picked different outcomes. Talk in the room and confirm again when you agree.");
        ctx.invalidateQueries();
        return { ok: true, closed: false };
      }
      const closed = bothIn;
      await db
        .update(schema.problemRooms)
        .set({
          ...(isFounder ? { founderOutcome: args.outcome } : { responderOutcome: args.outcome }),
          ...(args.note ? { outcomeNote: args.note } : {}),
          ...(closed ? { status: "closed" as const } : {}),
          updatedAt: new Date(),
          lastActorUserId: args.userId,
        })
        .where(eq(schema.problemRooms.id, room.id));
      if (closed) {
        // Both sides agreed: write the outcome onto the problem. From
        // here the existing outcome graph, Help Score, reviews and
        // Knowledge Library all pick it up automatically — the room is
        // the signature, the problem is the public record.
        const finalNote = args.note || room.outcomeNote;
        await db
          .update(schema.problems)
          .set({
            status: args.outcome,
            outcomeNote: finalNote
              ? `${finalNote} (Outcome confirmed by both sides in the Problem Room.)`
              : "Outcome confirmed by both sides in the Problem Room.",
          })
          .where(eq(schema.problems.id, room.problemId));
        const pRows = await db.select().from(schema.problems).where(eq(schema.problems.id, room.problemId));
        const title = pRows[0]?.title ?? "your problem";
        for (const uid of [room.founderUserId, room.responderUserId]) {
          await notify(db, uid, `Verified Outcome recorded on "${title}": ${args.outcome === "resolved" ? "Resolved" : "Not resolved"} — confirmed by both sides in the Problem Room. It now shows on both VPIDs.`);
        }
      } else {
        const otherId = isFounder ? room.responderUserId : room.founderUserId;
        await notify(db, otherId, `Problem Room: the other side confirmed the outcome as ${args.outcome === "resolved" ? "Resolved" : "Not resolved"}. Confirm from your side to close the room.`);
      }
      ctx.invalidateQueries();
      return { ok: true, closed };
    },
  }),

  /** Founder adds an observer Mentee to the room (brief §E: "optional
   *  observer Mentee") — they can watch and learn, and post in the room,
   *  but never tick steps or confirm outcomes. */
  roomAddObserver: defineAction({
    description: "Adds a Mentee as an observer to a Problem Room (founder only).",
    request: z.object({
      userId: z.number().int().positive(),
      roomId: z.number().int().positive(),
      observerUserId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.problemRooms).where(eq(schema.problemRooms.id, args.roomId));
      const room = rows[0];
      if (!room) throw new Error("Room not found.");
      if (room.founderUserId !== args.userId) throw new Error("Only the founder can add an observer.");
      if (room.observerUserId) throw new Error("This room already has an observer.");
      const obs = await db.select().from(schema.users).where(eq(schema.users.id, args.observerUserId));
      if (!obs[0] || obs[0].role !== "Mentee") throw new Error("The observer must be a Mentee member.");
      await db
        .update(schema.problemRooms)
        .set({ observerUserId: args.observerUserId, updatedAt: new Date(), lastActorUserId: args.userId })
        .where(eq(schema.problemRooms.id, room.id));
      await notify(db, args.observerUserId, "You were added as an observer to a Problem Room — watch how a real problem gets solved, step by step.");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** THE TODAY BOX (brief §E): the three numbers that bring a member back
   *  daily, in one call — unread personal messages, Problem Rooms with an
   *  update or waiting on my confirmation, and new problems in my sector
   *  since yesterday. Plain counts over real rows; nothing invented. */
  getTodayBox: defineAction({
    description: "Returns the Today box counts for a signed-in user: unread messages, Problem Room updates awaiting them, and new problems in their sector in the last 24 hours.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({
      unreadMessages: z.number(),
      roomUpdates: z.number(),
      newInSector: z.number(),
      mySector: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, args.userId));
      const mySector = profs[0]?.sector ?? "";
      const convs = await db
        .select()
        .from(schema.conversations)
        .where(or(eq(schema.conversations.userAId, args.userId), eq(schema.conversations.userBId, args.userId)));
      let unreadMessages = 0;
      if (convs.length > 0) {
        const msgs = await db
          .select()
          .from(schema.directMessages)
          .where(inArray(schema.directMessages.conversationId, convs.map((c) => c.id)));
        unreadMessages = msgs.filter((m) => m.isRead === 0 && m.senderUserId !== args.userId).length;
      }
      const rooms = await roomSummariesFor(db, args.userId);
      const roomUpdates = rooms.filter((r) => r.status === "open" && (r.needsMyConfirm || r.hasUpdate)).length;
      const since = Date.now() - 24 * HOUR_MS;
      const allProblems = await db.select().from(schema.problems);
      const newInSector = allProblems.filter(
        (p) => p.createdAt.getTime() >= since && (mySector ? p.sector === mySector : true) && p.authorUserId !== args.userId,
      ).length;
      return { unreadMessages, roomUpdates, newInSector, mySector };
    },
  }),

  // -------------------------------------------------------------------------
  // 15. ACCOUNT DELETION (§15, production-hardening edit) — "Delete my
  //     account" in the dashboard. This is a real deletion, not a
  //     deactivate flag:
  //
  //     DELETED outright (personal content):
  //       notifications, direct messages I sent, my conversations,
  //       community posts I wrote, room messages I sent, community
  //       memberships, clinic registrations/panel seats, vouches (given
  //       and received), reviews OF me, reports I filed, my mentor
  //       offer, my safety row, my blocks, my login-throttle row.
  //     ANONYMISED in place (the record stays, the person goes):
  //       users row → name "Verified member (deleted)", email replaced
  //       with a non-routable deleted-<id> address, password hash
  //       replaced with a hash of a random value, is_deleted = 1,
  //       session version bumped (every session ends).
  //       profiles row → every personal text field cleared, VPID kept,
  //       verificationStatus "Deleted", deleted_at stamped.
  //     KEPT, anonymised by the name change above:
  //       problems I posted and responses I wrote (they are the other
  //       side's outcome history too — author names resolve through the
  //       users table, so they now read "Verified member (deleted)"),
  //       sessions, Problem Rooms and their confirmed outcomes, reviews
  //       I wrote of others. Both-confirmed outcomes therefore survive
  //       ONLY as anonymised counts in platform totals — never with a
  //       name — exactly as the Ethics page promises.
  //
  //     After deletion: the member vanishes from directory, matching,
  //     leaderboard and mentor offers (is_deleted filters in those
  //     actions), cannot be messaged (startConversation refuses), cannot
  //     sign in (email/hash replaced + signIn guard), and their VPID
  //     resolves on the public Verify page as "Deleted" with the
  //     deletion date on the receipt and nothing else.
  // -------------------------------------------------------------------------
  deleteAccount: defineAction({
    description: "Permanently deletes the signed-in member's account: personal content is deleted, the identity row is anonymised, the VPID is marked Deleted on the public Verify page, and confirmed outcomes remain only as anonymised counts.",
    request: z.object({
      userId: z.number().int().positive(),
      // The dashboard shows a two-step confirm (what will happen → "Yes,
      // delete my account"); the server requires this explicit true so a
      // stray call can never delete an account.
      confirm: z.literal(true),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) throw new Error("We could not find this account. Please sign in again.");
      if (user.isDeleted === 1) throw new Error("This account has already been deleted.");
      const uid = user.id;
      const oldEmail = user.email;

      // --- Delete personal content outright ------------------------------
      await db.delete(schema.notifications).where(eq(schema.notifications.userId, uid));
      await db.delete(schema.directMessages).where(eq(schema.directMessages.senderUserId, uid));
      await db.delete(schema.conversations).where(or(eq(schema.conversations.userAId, uid), eq(schema.conversations.userBId, uid)));
      await db.delete(schema.communityPosts).where(eq(schema.communityPosts.authorUserId, uid));
      await db.delete(schema.roomMessages).where(eq(schema.roomMessages.senderUserId, uid));
      await db.delete(schema.communityMembers).where(eq(schema.communityMembers.userId, uid));
      await db.delete(schema.communityJoinRequests).where(eq(schema.communityJoinRequests.userId, uid));
      await db.delete(schema.clinicRegistrations).where(eq(schema.clinicRegistrations.userId, uid));
      await db.delete(schema.clinicPanelists).where(eq(schema.clinicPanelists.userId, uid));
      await db.delete(schema.vouches).where(or(eq(schema.vouches.voucherUserId, uid), eq(schema.vouches.voucheeUserId, uid)));
      await db.delete(schema.reviews).where(eq(schema.reviews.revieweeUserId, uid));
      await db.delete(schema.reports).where(eq(schema.reports.reporterUserId, uid));
      await db.delete(schema.mentorOffers).where(eq(schema.mentorOffers.mentorUserId, uid));
      await db.delete(schema.userSafety).where(eq(schema.userSafety.userId, uid));
      await db.delete(schema.blocks).where(or(eq(schema.blocks.blockerUserId, uid), eq(schema.blocks.blockedUserId, uid)));
      await db.delete(schema.loginAttempts).where(eq(schema.loginAttempts.email, oldEmail));

      // --- Anonymise the identity rows in place ---------------------------
      // A random password hash: nobody (including us) can ever sign in as
      // this account again. crypto.randomUUID is the entropy source.
      const deadHash = await hashPassword(`deleted:${crypto.randomUUID()}:${uid}`);
      await db
        .update(schema.users)
        .set({
          name: "Verified member (deleted)",
          email: `deleted-${uid}@deleted.veripeers.invalid`,
          passwordHash: deadHash,
          isDeleted: 1,
          // Ends every stored session: other devices fail checkSession.
          sessionVersion: user.sessionVersion + 1,
        })
        .where(eq(schema.users.id, uid));
      await db
        .update(schema.profiles)
        .set({
          headline: "",
          sector: "",
          city: "",
          bio: "",
          skills: "",
          affiliation: "",
          needText: "",
          docRef: "",
          underReview: 0,
          verificationStatus: "Deleted",
          deletedAt: new Date(),
        })
        .where(eq(schema.profiles.userId, uid));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 17. ADMIN PANEL (admin edit) — staff-only tooling. EVERY action in
  //     this section calls requireAdmin() first: the caller's role is
  //     checked against the users table on the server, so a non-admin
  //     who calls these actions directly is refused, whatever the client
  //     shows. What an admin can do here — and only this:
  //       · approve / reject verification reviews (the manual review the
  //         sign-up wizard has always promised: "recorded, manual
  //         review" — this section is where that review happens),
  //       · decide Trust Shield reports (resolveReport / updateReportStatus
  //         above are gated the same way),
  //       · suspend / reinstate a member (same switch as Strike 3),
  //       · remove a Partner Community's badge for abuse (badge only —
  //         the community, its members and its posts stay).
  //     What an admin can NEVER do here: change an outcome, a Help Score
  //     or any verified history. Those are computed from the problem →
  //     response → intro → outcome chain on every read, and no action in
  //     this section writes to those tables. The panel says so in its UI.
  // -------------------------------------------------------------------------

  /**
   * THE ADMIN PANEL PAYLOAD: everything the panel renders, in one call —
   * the overview counts, the verification approvals queue (each member
   * with their FULL Verification Receipt: what they provided, what was
   * checked, what was NOT checked), the pending Trust Shield reports
   * (both parties' VPIDs + conversation-pause state), every member's
   * standing (read-only), and the Partner Communities with real counts.
   */
  getAdminPanel: defineAction({
    description: "Admin only: returns the Admin Panel — overview counts, the verification approvals queue with full receipts, pending Trust Shield reports, every member's standing, and Partner Communities with real counts.",
    request: z.object({ adminUserId: z.number().int().positive() }),
    response: z.object({
      counts: z.object({
        underReview: z.number(),
        pendingReports: z.number(),
        partnerCommunities: z.number(),
        suspendedAccounts: z.number(),
        totalMembers: z.number(),
      }),
      verificationQueue: z.array(
        z.object({
          member: memberShape,
          // What the member PROVIDED at sign-up (their own words, recorded
          // for this review — never auto-verified against any registry).
          docRef: z.string(),
          affiliation: z.string(),
          needText: z.string(),
          checked: z.array(z.string()),
          notChecked: z.array(z.string()),
          receipt: z.array(receiptEntryShape),
          signedUpAt: z.string(),
        }),
      ),
      pendingReports: z.array(adminReportShape),
      members: z.array(adminStandingShape),
      partnerCommunities: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          sector: z.string(),
          memberCount: z.number(),
          isFoundingPartner: z.boolean(),
          adminName: z.string(),
          adminVpid: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireAdmin(db, args.adminUserId);
      const allUsers = await db.select().from(schema.users);
      const allProfiles = await db.select().from(schema.profiles);
      const profByUser = new Map(allProfiles.map((p) => [p.userId, p]));
      const statsMap = await computeStatsMap(db);
      const memberOf = (u: UserRow) => {
        const p = profByUser.get(u.id);
        return u && p ? publicMember(u, p, statsMap.get(u.id)) : null;
      };

      // (a) VERIFICATION APPROVALS QUEUE — exactly the members whose
      // status is the one the sign-up wizard leaves them with.
      const queueProfiles = allProfiles
        .filter((p) => p.verificationStatus === "Verification recorded — under review")
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const verificationQueue = [];
      for (const p of queueProfiles) {
        const u = allUsers.find((x) => x.id === p.userId);
        const m = u ? memberOf(u) : null;
        if (!u || !m || u.isDeleted === 1) continue;
        verificationQueue.push({
          member: m,
          docRef: p.docRef,
          affiliation: p.affiliation,
          needText: p.needText,
          checked: parseJsonList(p.checkedJson),
          notChecked: parseJsonList(p.notCheckedJson),
          receipt: verificationReceipt(p),
          signedUpAt: u.createdAt.toISOString(),
        });
      }

      // (b) TRUST SHIELD QUEUE — pending = not yet resolved.
      const reportRows = await db
        .select()
        .from(schema.reports)
        .orderBy(desc(schema.reports.createdAt));
      const pendingReports = [];
      for (const r of reportRows) {
        if (r.status !== "resolved") pendingReports.push(await adminReportOut(db, r));
      }

      // (c) ACCOUNT ACTIONS — every member's standing, read-only. The
      // safety row may not exist yet (it is created lazily); a missing
      // row means a clean record: 0 strikes, nothing active.
      const safetyRows = await db.select().from(schema.userSafety);
      const safetyByUser = new Map(safetyRows.map((s) => [s.userId, s]));
      const members = [];
      for (const u of allUsers) {
        if (u.role === "Admin" || u.isDeleted === 1) continue;
        const m = memberOf(u);
        if (!m) continue;
        const s = safetyByUser.get(u.id);
        members.push({
          member: m,
          strikes: s?.strikes ?? 0,
          isSuspended: s?.isSuspended === 1,
          restrictedUntil: s?.restrictedUntil ? s.restrictedUntil.toISOString() : null,
          spamHoldUntil: s?.spamHoldUntil ? s.spamHoldUntil.toISOString() : null,
        });
      }
      members.sort((a, b) => a.member.name.localeCompare(b.member.name));

      // (d) PARTNER COMMUNITIES — real member counts from the join table.
      const partnerRows = (await db.select().from(schema.communities))
        .filter((c) => c.isPartner === 1)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const memberships = await db.select().from(schema.communityMembers);
      const partnerCommunities = partnerRows.map((c) => {
        const adminUser = c.creatorUserId ? allUsers.find((x) => x.id === c.creatorUserId) : undefined;
        return {
          id: c.id,
          name: c.name,
          sector: c.sector,
          memberCount: memberships.filter((mm) => mm.communityId === c.id).length,
          isFoundingPartner: c.isFoundingPartner === 1,
          adminName: adminUser?.name ?? "Community Partner Admin",
          adminVpid: c.creatorUserId ? (profByUser.get(c.creatorUserId)?.vpid ?? "") : "",
          createdAt: c.createdAt.toISOString(),
        };
      });

      // (e) OVERVIEW STRIP — every number a COUNT over real rows.
      const suspendedAccounts = members.filter((m) => m.isSuspended).length;
      return {
        counts: {
          underReview: verificationQueue.length,
          pendingReports: pendingReports.length,
          partnerCommunities: partnerCommunities.length,
          suspendedAccounts,
          totalMembers: members.length,
        },
        verificationQueue,
        pendingReports,
        members,
        partnerCommunities,
      };
    },
  }),

  /**
   * APPROVE a verification review: the member's status becomes
   * "Verified" — on their VPID card, their profile and the public Verify
   * page at once (all three read the same profile row) — the receipt's
   * "manual review pending" line becomes "manual review completed", the
   * verification date becomes today (so the 12-month re-check clock on
   * the receipt starts from the real approval), and the member is
   * notified. Only a member currently under review can be approved.
   */
  approveVerification: defineAction({
    description: "Admin only: approves a member's verification review — status becomes Verified everywhere and the member is notified.",
    request: z.object({
      adminUserId: z.number().int().positive(),
      userId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireAdmin(db, args.adminUserId);
      const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, args.userId));
      const profile = profs[0];
      if (!profile) throw new Error("That member could not be found.");
      if (profile.verificationStatus !== "Verification recorded — under review") {
        throw new Error(`This member is not waiting for review — their status is “${profile.verificationStatus}”.`);
      }
      const checked = parseJsonList(profile.checkedJson).map((c) =>
        c.replace("manual review pending", "manual review completed — approved by a VeriPeers admin"),
      );
      await db
        .update(schema.profiles)
        .set({ verificationStatus: "Verified", checkedJson: JSON.stringify(checked), verifiedAt: new Date() })
        .where(eq(schema.profiles.userId, args.userId));
      await notify(db, args.userId, "Your verification was approved. Your VPID now shows “Verified” — on your card, your profile and the public Verify page.");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * REJECT a verification review, with the admin's short reason. The
   * member's status becomes "Verification not approved — [reason]" and
   * the notification tells them what to fix and how to re-submit (fix
   * the profile / document reference, then "Re-submit for review" on
   * their dashboard — see resubmitVerification). A rejection is not a
   * strike and does not restrict the account in any way.
   */
  rejectVerification: defineAction({
    description: "Admin only: rejects a member's verification review with a short reason — the status shows the reason and the member is notified with what to fix and how to re-submit.",
    request: z.object({
      adminUserId: z.number().int().positive(),
      userId: z.number().int().positive(),
      reason: z.string().trim().min(3, "Give a short reason — the member sees it and needs it to fix their submission.").max(90),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireAdmin(db, args.adminUserId);
      const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, args.userId));
      const profile = profs[0];
      if (!profile) throw new Error("That member could not be found.");
      if (profile.verificationStatus !== "Verification recorded — under review") {
        throw new Error(`This member is not waiting for review — their status is “${profile.verificationStatus}”.`);
      }
      await db
        .update(schema.profiles)
        .set({ verificationStatus: `Verification not approved — ${args.reason}` })
        .where(eq(schema.profiles.userId, args.userId));
      await notify(
        db,
        args.userId,
        `Your verification was not approved — ${args.reason}. What to do: check the details and the document / registry reference you submitted, fix them from your dashboard (Edit profile), then tap “Re-submit for review” on your dashboard. Nothing else about your account changes.`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * RE-SUBMIT for review (member action, the other half of a rejection):
   * only a member whose status is "Verification not approved — …" can
   * call this; it puts them back in the admin's approvals queue with the
   * original under-review status.
   */
  resubmitVerification: defineAction({
    description: "Re-submits a not-approved member's verification for a fresh admin review (status returns to 'Verification recorded — under review').",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, args.userId));
      const profile = profs[0];
      if (!profile) throw new Error("Your profile could not be found. Please sign in again.");
      if (!profile.verificationStatus.startsWith("Verification not approved")) {
        throw new Error("Only a not-approved verification can be re-submitted for review.");
      }
      await db
        .update(schema.profiles)
        .set({ verificationStatus: "Verification recorded — under review" })
        .where(eq(schema.profiles.userId, args.userId));
      await notify(db, args.userId, "Your verification was re-submitted. It is back in the review queue — you will be notified when an admin decides.");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * ADMIN SUSPEND: the same switch Strike 3 flips (suspendAccount in
   * §17 helpers), so the public Verify page shows "Suspended" at once
   * and sending/posting stops, while reading still works. The member is
   * notified. Admins and deleted accounts cannot be suspended.
   */
  adminSuspendMember: defineAction({
    description: "Admin only: suspends a member immediately — their VPID shows Suspended and sending is blocked, exactly like a Strike-3 suspension.",
    request: z.object({
      adminUserId: z.number().int().positive(),
      userId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireAdmin(db, args.adminUserId);
      const rows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const target = rows[0];
      if (!target || target.isDeleted === 1) throw new Error("That member could not be found.");
      if (target.role === "Admin") throw new Error("Admin accounts cannot be suspended from the panel.");
      const s = await getSafety(db, target.id);
      if (s.isSuspended === 1) throw new Error("This member is already suspended.");
      await suspendAccount(db, target.id);
      await notify(db, target.id, "Your account has been suspended by the VeriPeers admin team. Your VPID now shows “Suspended” and you cannot send or post. You can still sign in and read. If you believe this is a mistake, write to the Grievance Officer (see the Grievance page in the footer).");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * ADMIN REINSTATE: undoes a suspension (admin or Strike-3) — the
   * suspension switch is cleared and the verification status recorded
   * at suspension time is restored (reinstateAccount in §17 helpers).
   * Strikes and restriction history are NOT touched: they are the
   * member's record, and admins cannot edit it. The member is notified.
   */
  adminReinstateMember: defineAction({
    description: "Admin only: reinstates a suspended member — sending works again and the verification status they held before suspension is restored. Their strike record is preserved.",
    request: z.object({
      adminUserId: z.number().int().positive(),
      userId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireAdmin(db, args.adminUserId);
      const rows = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const target = rows[0];
      if (!target || target.isDeleted === 1) throw new Error("That member could not be found.");
      const s = await getSafety(db, target.id);
      if (s.isSuspended !== 1) throw new Error("This member is not suspended.");
      await reinstateAccount(db, target.id);
      await notify(db, target.id, "Your account has been reinstated by the VeriPeers admin team. Your VPID status is restored and you can send and post again. Your strike record stays as it was — please keep to the Professional Rules.");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * REMOVE A PARTNER BADGE (abuse): badge removal ONLY. The community
   * keeps existing as a normal community — same members, same posts,
   * same host tools; it loses the gold Partner badge, the Founding tag
   * and its invite code (a normal community has no code). The Partner
   * Admin is notified with the admin's reason.
   */
  adminRemovePartnerBadge: defineAction({
    description: "Admin only: removes a community's Partner Community badge for abuse (with a reason and a notification to its Partner Admin). The community, its members and its posts stay.",
    request: z.object({
      adminUserId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      reason: z.string().trim().min(3, "Give a short reason — the Partner Admin sees it.").max(200),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireAdmin(db, args.adminUserId);
      const rows = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = rows[0];
      if (!community) throw new Error("That community could not be found.");
      if (community.isPartner !== 1) throw new Error("This community does not hold a Partner badge.");
      await db
        .update(schema.communities)
        .set({ isPartner: 0, isFoundingPartner: 0, inviteCode: null })
        .where(eq(schema.communities.id, community.id));
      if (community.creatorUserId) {
        await notify(
          db,
          community.creatorUserId,
          `The Partner Community badge was removed from “${community.name}” by the VeriPeers admin team. Reason: ${args.reason}. Your community itself is unchanged — it stays live as a normal community with the same members and posts; only the partner badge, the Founding tag and the invite code were removed.`,
        );
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // -------------------------------------------------------------------------
  // 18. COMMUNITY MAGNET — the federation layer (magnet edit)
  // -------------------------------------------------------------------------
  // Everything in this section is ADDITIVE on top of §16. The Director is
  // the community's creator; appointed Chapter Leads and Moderators are
  // rows in community_roles; every power boundary the founder decided
  // (chapter scope, no export for Leads, Director-only sponsorship and
  // fund decisions, consent-per-request talent access) is checked in
  // these handlers on every call.

  /**
   * VERIFIED COMMUNITY SEAL — the public seal page for a Partner
   * Community (the /verify page, but for a community). Founder decision:
   * the member count is ALWAYS the exact real count — counted live from
   * community_members on every read, never stored, never a range.
   */
  getCommunitySeal: defineAction({
    description: "Returns the public Verified Community Seal for a Partner Community: its Director's verified identity, founding year, the EXACT live member count, verified-member count, chapters and real activity counts.",
    request: z.object({ communityId: z.number().int().positive() }),
    response: z.object({
      found: z.boolean(),
      community: z
        .object({
          id: z.number(),
          name: z.string(),
          description: z.string(),
          sector: z.string(),
          track: z.string(),
          partnerCity: z.string(),
          aboutText: z.string(),
          isDemo: z.boolean(),
          isFoundingPartner: z.boolean(),
          sponsorOptIn: z.boolean(),
          foundedYear: z.number().nullable(),
          joinedVeriPeersAt: z.string(),
        })
        .nullable(),
      director: memberShape.nullable(),
      memberCount: z.number(),
      verifiedMemberCount: z.number(),
      pctVerified: z.number(),
      chapterCount: z.number(),
      chapters: z.array(z.object({ name: z.string(), city: z.string(), memberCount: z.number() })),
      activity: z.object({
        problemsAnswered: z.number(),
        outcomesConfirmed: z.number(),
        clinicsHeld: z.number(),
      }),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const empty = {
        found: false, community: null, director: null, memberCount: 0, verifiedMemberCount: 0,
        pctVerified: 0, chapterCount: 0, chapters: [],
        activity: { problemsAnswered: 0, outcomesConfirmed: 0, clinicsHeld: 0 },
      };
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) return empty;
      const activity = await communityActivity(db, community.id);
      const chapters = await chaptersOut(db, community.id);
      const directorMap = community.creatorUserId ? await membersByIds(db, [community.creatorUserId]) : new Map();
      return {
        found: true,
        community: {
          id: community.id,
          name: community.name,
          description: community.description,
          sector: community.sector,
          track: community.track,
          partnerCity: community.partnerCity,
          aboutText: community.aboutText,
          isDemo: community.isDemo === 1,
          isFoundingPartner: community.isFoundingPartner === 1,
          sponsorOptIn: community.sponsorOptIn === 1,
          foundedYear: community.foundedYear ?? null,
          joinedVeriPeersAt: community.createdAt.toISOString(),
        },
        director: community.creatorUserId ? (directorMap.get(community.creatorUserId) ?? null) : null,
        // THE SEAL RULE: exact real count, counted just now.
        memberCount: activity.memberCount,
        verifiedMemberCount: activity.verifiedMembers,
        pctVerified: activity.pctVerified,
        chapterCount: chapters.length,
        chapters: chapters.map((c) => ({ name: c.name, city: c.city, memberCount: c.memberCount })),
        activity: {
          problemsAnswered: activity.problemsAnswered,
          outcomesConfirmed: activity.outcomesConfirmed,
          clinicsHeld: activity.clinicsHeld,
        },
      };
    },
  }),

  /** Create a city chapter inside a Partner Community. Director only.
   *  Chapters are in the FIRST version by the founder's decision —
   *  multi-city networks are the prize this layer exists to win. */
  createChapter: defineAction({
    description: "Creates a city chapter inside a Partner Community. Director only. The chapter starts without a Lead; appoint one with setChapterLead.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      name: z.string().trim().min(3).max(60),
      city: z.string().trim().min(2).max(60),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const community = await requireDirector(db, args.communityId, args.userId);
      const inserted = await db
        .insert(schema.communityChapters)
        .values({ communityId: community.id, name: args.name, city: args.city, isDemo: community.isDemo })
        .returning({ id: schema.communityChapters.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not create the chapter.");
      await db.insert(schema.communityModerationLogs).values({
        communityId: community.id,
        actorUserId: args.userId,
        action: "create_chapter",
        detail: `The Director created the chapter "${args.name}" (${args.city}).`,
      });
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /** Appoint (or clear) a chapter's Lead. Director only. The Lead must
   *  be a member of the community; appointing writes the ChapterLead
   *  role row that every chapter-scoped check reads. */
  setChapterLead: defineAction({
    description: "Appoints a community member as a chapter's Chapter Lead (or clears the Lead with leadUserId null). Director only.",
    request: z.object({
      userId: z.number().int().positive(),
      chapterId: z.number().int().positive(),
      leadUserId: z.number().int().positive().nullable(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const chs = await db.select().from(schema.communityChapters).where(eq(schema.communityChapters.id, args.chapterId));
      const chapter = chs[0];
      if (!chapter) throw new Error("We could not find this chapter.");
      const community = await requireDirector(db, chapter.communityId, args.userId);
      if (args.leadUserId != null) {
        const membership = await db
          .select()
          .from(schema.communityMembers)
          .where(
            and(
              eq(schema.communityMembers.communityId, community.id),
              eq(schema.communityMembers.userId, args.leadUserId),
            ),
          );
        if (!membership[0]) throw new Error("A Chapter Lead must first be a member of this community.");
        if (args.leadUserId === community.creatorUserId) throw new Error("You are the Director — a chapter needs its own Lead.");
      }
      // One Lead per chapter, one chapter per Lead row: clear the old
      // role rows for this chapter and for this member-as-lead-here.
      await db
        .delete(schema.communityRoles)
        .where(
          and(
            eq(schema.communityRoles.communityId, community.id),
            eq(schema.communityRoles.role, "ChapterLead"),
            eq(schema.communityRoles.chapterId, chapter.id),
          ),
        );
      await db
        .update(schema.communityChapters)
        .set({ leadUserId: args.leadUserId })
        .where(eq(schema.communityChapters.id, chapter.id));
      if (args.leadUserId != null) {
        await db.insert(schema.communityRoles).values({
          communityId: community.id,
          userId: args.leadUserId,
          role: "ChapterLead",
          chapterId: chapter.id,
        });
        await notify(db, args.leadUserId, `You are now the Chapter Lead of "${chapter.name}" in "${community.name}". You can approve join requests for your chapter and post chapter announcements — from the community page.`);
      }
      await db.insert(schema.communityModerationLogs).values({
        communityId: community.id,
        actorUserId: args.userId,
        action: "set_chapter_lead",
        targetUserId: args.leadUserId,
        detail: args.leadUserId
          ? `The Director appointed the Chapter Lead of "${chapter.name}".`
          : `The Director cleared the Chapter Lead of "${chapter.name}".`,
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** Appoint or remove a Moderator, or remove a Chapter Lead role.
   *  Director only. Moderators may be community-wide (chapterId null)
   *  or scoped to one chapter. Removing ("none") strips the appointed
   *  role; a removed Chapter Lead also loses the chapter's lead seat. */
  setCommunityRole: defineAction({
    description: "Appoints a member as Moderator (optionally for one chapter) or removes an appointed role (Chapter Lead / Moderator). Director only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      targetUserId: z.number().int().positive(),
      role: z.enum(["Moderator", "none"]),
      chapterId: z.number().int().positive().optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const community = await requireDirector(db, args.communityId, args.userId);
      if (args.targetUserId === community.creatorUserId) {
        throw new Error("The Director's own role cannot be changed here.");
      }
      if (args.role === "Moderator") {
        const membership = await db
          .select()
          .from(schema.communityMembers)
          .where(
            and(
              eq(schema.communityMembers.communityId, community.id),
              eq(schema.communityMembers.userId, args.targetUserId),
            ),
          );
        if (!membership[0]) throw new Error("Only a member of this community can be a Moderator.");
        let chapter: ChapterRow | null = null;
        if (args.chapterId) {
          const chs = await db.select().from(schema.communityChapters).where(eq(schema.communityChapters.id, args.chapterId));
          chapter = chs[0] ?? null;
          if (!chapter || chapter.communityId !== community.id) throw new Error("That chapter is not part of this community.");
        }
        // One Moderator row per member per scope: replace any existing.
        await db
          .delete(schema.communityRoles)
          .where(
            and(
              eq(schema.communityRoles.communityId, community.id),
              eq(schema.communityRoles.userId, args.targetUserId),
              eq(schema.communityRoles.role, "Moderator"),
            ),
          );
        await db.insert(schema.communityRoles).values({
          communityId: community.id,
          userId: args.targetUserId,
          role: "Moderator",
          chapterId: chapter?.id ?? null,
        });
        await notify(db, args.targetUserId, `You are now a Moderator of "${community.name}"${chapter ? ` (${chapter.name})` : ""}. You can remove posts and help keep the discussion professional. Member approvals stay with the Director${chapter ? " and your Chapter Lead" : ""}.`);
      } else {
        // Remove every appointed role this member holds here.
        const held = await db
          .select()
          .from(schema.communityRoles)
          .where(
            and(
              eq(schema.communityRoles.communityId, community.id),
              eq(schema.communityRoles.userId, args.targetUserId),
            ),
          );
        await db
          .delete(schema.communityRoles)
          .where(
            and(
              eq(schema.communityRoles.communityId, community.id),
              eq(schema.communityRoles.userId, args.targetUserId),
            ),
          );
        // If they led a chapter, the seat is cleared too.
        for (const h of held) {
          if (h.role === "ChapterLead" && h.chapterId) {
            await db
              .update(schema.communityChapters)
              .set({ leadUserId: null })
              .where(eq(schema.communityChapters.id, h.chapterId));
          }
        }
        await notify(db, args.targetUserId, `Your appointed role in "${community.name}" was removed by the Director. You are still a member of the community.`);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** Join (or leave) a chapter. The caller must already be a member of
   *  the parent community — chapters organise members, they don't admit
   *  them (admission is the join-request flow). */
  joinChapter: defineAction({
    description: "Moves the signed-in member into a chapter of a Partner Community they belong to (chapterId null leaves the chapter).",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      chapterId: z.number().int().positive().nullable(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const membership = await db
        .select()
        .from(schema.communityMembers)
        .where(
          and(
            eq(schema.communityMembers.communityId, args.communityId),
            eq(schema.communityMembers.userId, args.userId),
          ),
        );
      if (!membership[0]) throw new Error("Join the community first — chapters are for its members.");
      if (args.chapterId != null) {
        const chs = await db.select().from(schema.communityChapters).where(eq(schema.communityChapters.id, args.chapterId));
        const chapter = chs[0];
        if (!chapter || chapter.communityId !== args.communityId) throw new Error("That chapter is not part of this community.");
      }
      await db
        .update(schema.communityMembers)
        .set({ chapterId: args.chapterId })
        .where(
          and(
            eq(schema.communityMembers.communityId, args.communityId),
            eq(schema.communityMembers.userId, args.userId),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** Director switch: list this community in the Sponsorship
   *  Marketplace (sponsor-ready profile) or take it out. Off by default —
   *  a community is never shown to sponsors without its Director's
   *  explicit opt-in. */
  setSponsorOptIn: defineAction({
    description: "Opts a Partner Community in or out of the Sponsorship Marketplace. Director only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      optIn: z.boolean(),
    }),
    response: z.object({ ok: z.literal(true), sponsorOptIn: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; sponsorOptIn: boolean }> {
      const db = ctx.db<typeof schema>();
      await requireDirector(db, args.communityId, args.userId);
      await db
        .update(schema.communities)
        .set({ sponsorOptIn: args.optIn ? 1 : 0 })
        .where(eq(schema.communities.id, args.communityId));
      ctx.invalidateQueries();
      return { ok: true, sponsorOptIn: args.optIn };
    },
  }),

  /**
   * SPONSORSHIP MARKETPLACE — the browse list for sponsors. ONLY
   * opted-in Partner Communities appear, and sponsors see aggregate
   * verified numbers only (exact member count, verified count, activity)
   * — never a member list, never an email or phone number.
   */
  listSponsorMarketplace: defineAction({
    description: "Lists the Partner Communities whose Directors opted into the Sponsorship Marketplace, with exact verified audience numbers for sponsors to browse.",
    request: z.object({}),
    response: z.object({
      communities: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          track: z.string(),
          sector: z.string(),
          partnerCity: z.string(),
          isDemo: z.boolean(),
          isFoundingPartner: z.boolean(),
          memberCount: z.number(),
          verifiedMemberCount: z.number(),
          pctVerified: z.number(),
          problemsAnswered: z.number(),
          outcomesConfirmed: z.number(),
          clinicsHeld: z.number(),
          chapterCount: z.number(),
          directorName: z.string(),
          directorVpid: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.communities)
        .where(and(eq(schema.communities.isPartner, 1), eq(schema.communities.sponsorOptIn, 1)))
        .orderBy(desc(schema.communities.createdAt));
      const out = [];
      for (const c of rows) {
        const activity = await communityActivity(db, c.id);
        const chapters = await db
          .select()
          .from(schema.communityChapters)
          .where(eq(schema.communityChapters.communityId, c.id));
        const director = c.creatorUserId ? (await authorMap(db, [c.creatorUserId])).get(c.creatorUserId) : undefined;
        out.push({
          id: c.id,
          name: c.name,
          track: c.track,
          sector: c.sector,
          partnerCity: c.partnerCity,
          isDemo: c.isDemo === 1,
          isFoundingPartner: c.isFoundingPartner === 1,
          memberCount: activity.memberCount,
          verifiedMemberCount: activity.verifiedMembers,
          pctVerified: activity.pctVerified,
          problemsAnswered: activity.problemsAnswered,
          outcomesConfirmed: activity.outcomesConfirmed,
          clinicsHeld: activity.clinicsHeld,
          chapterCount: chapters.length,
          directorName: director?.name ?? "",
          directorVpid: director?.vpid ?? "",
        });
      }
      return { communities: out };
    },
  }),

  /**
   * SPONSOR DIRECTORY — the Premium Badge holder's sponsor details view
   * (milestone tier 1: a directed community with 50+ real members).
   * Lists ONLY companies that are real in this platform's own data —
   * the sponsors who have actually proposed or paid sponsorships here —
   * with their contact on VeriPeers (the sponsor member's name + VPID;
   * contact runs through the platform's message rules, never an email
   * or phone list). Nothing is invented and no outside company is named.
   */
  listSponsorDirectory: defineAction({
    description: "Returns the sponsor directory for a Director whose community has unlocked the 50-member milestone: real sponsor companies from this platform's sponsorship records (with their VeriPeers contact identity), plus VeriPeers' own partner companies and what each offers — the sponsor/partner details VeriPeers provides to Premium Badge holders.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({
      unlocked: z.boolean(),
      memberCount: z.number(),
      nextAt: z.number().nullable(),
      sponsors: z.array(
        z.object({
          companyName: z.string(),
          contact: memberShape.nullable(),
          dealsProposed: z.number(),
          dealsPaidOrDelivered: z.number(),
          totalAgreedInr: z.number(),
          communities: z.array(z.string()),
          isDemo: z.boolean(),
        }),
      ),
      // VeriPeers' partner companies (the SAME list the public Partners
      // page shows — one list, one wording, everywhere): name, what
      // they do, and the exact benefits line. These are platform
      // partners a Director can approach for their community; benefits
      // are always "as per partner terms", never promised amounts.
      partners: z.array(
        z.object({ name: z.string(), category: z.string(), line: z.string(), status: z.string() }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const PARTNER_DIRECTORY = [
        { name: "GoDaddy", category: "Domains & Digital Presence", line: "Domain names and digital-presence tools for members building their venture online.", status: "Member benefits are available as per partner terms." },
        { name: "Razorpay", category: "Payments", line: "Payment tools for startups and businesses that collect payments online.", status: "Member benefits are available as per partner terms." },
        { name: "HubSpot for Startups", category: "Startup Growth Programs", line: "Growth programs and tools for startups building their first sales and marketing engine.", status: "Partnership benefits for members are announced as they are activated, as per partner terms." },
        { name: "E-Cell MESWCOE", category: "Campus Entrepreneurship Community", line: "A campus entrepreneurship community connecting students with founders and mentors.", status: "Partnership benefits for members are announced as they are activated, as per partner terms." },
      ];
      const mine = await directorCommunitiesOf(db, args.userId);
      if (mine.length === 0) {
        return { unlocked: false, memberCount: 0, nextAt: 50, sponsors: [], partners: [] };
      }
      // The unlock reads the Director's largest community's live count.
      let best = 0;
      for (const c of mine) {
        const ms = await db
          .select()
          .from(schema.communityMembers)
          .where(eq(schema.communityMembers.communityId, c.id));
        best = Math.max(best, ms.length);
      }
      const state = milestoneState(best);
      if (!state.sponsorDetailsUnlocked) {
        return { unlocked: false, memberCount: best, nextAt: state.nextAt, sponsors: [], partners: [] };
      }
      const deals = await db.select().from(schema.sponsorshipProposals);
      const comms = await db.select().from(schema.communities);
      const commName = new Map(comms.map((c) => [c.id, c.name]));
      const contacts = await membersByIds(db, deals.map((d) => d.sponsorUserId));
      const byCompany = new Map<string, {
        companyName: string; sponsorUserId: number; dealsProposed: number;
        dealsPaidOrDelivered: number; totalAgreedInr: number; communities: Set<string>; isDemo: boolean;
      }>();
      for (const d of deals) {
        const key = `${d.companyName.toLowerCase()}|${d.sponsorUserId}`;
        const entry = byCompany.get(key) ?? {
          companyName: d.companyName, sponsorUserId: d.sponsorUserId, dealsProposed: 0,
          dealsPaidOrDelivered: 0, totalAgreedInr: 0, communities: new Set<string>(), isDemo: d.isDemo === 1,
        };
        entry.dealsProposed += 1;
        if (d.status === "paid" || d.status === "delivered") {
          entry.dealsPaidOrDelivered += 1;
          entry.totalAgreedInr += d.agreedAmountInr ?? 0;
        }
        const cn = commName.get(d.communityId);
        if (cn) entry.communities.add(cn);
        byCompany.set(key, entry);
      }
      return {
        unlocked: true,
        memberCount: best,
        nextAt: state.nextAt,
        sponsors: [...byCompany.values()].map((e) => ({
          companyName: e.companyName,
          contact: contacts.get(e.sponsorUserId) ?? null,
          dealsProposed: e.dealsProposed,
          dealsPaidOrDelivered: e.dealsPaidOrDelivered,
          totalAgreedInr: e.totalAgreedInr,
          communities: [...e.communities],
          isDemo: e.isDemo,
        })),
        partners: PARTNER_DIRECTORY,
      };
    },
  }),

  /** A sponsor proposes a sponsorship to an opted-in community. The
   *  Director decides — nothing appears anywhere without their approval.
   *  Sponsors are Founder accounts (the sponsor's company evidence is
   *  their founder profile + the company name they state here). */
  createSponsorshipProposal: defineAction({
    description: "Sends a sponsorship proposal to an opted-in Partner Community. Founder accounts only; the community's Director decides.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      companyName: z.string().trim().min(2).max(80),
      amountInr: z.number().int().min(500).max(10000000),
      deliverables: z.string().trim().min(10).max(600),
      datesText: z.string().trim().min(3).max(200),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) throw new Error("Sign in to send a sponsorship proposal.");
      if (user.isDeleted === 1) throw new Error("This account has been deleted.");
      if (user.role !== "Founder") {
        throw new Error("Sponsorship proposals come from Founder accounts — a sponsor is a company, verified like a founder. Sign in with a Founder account to propose.");
      }
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1) throw new Error("We could not find this community.");
      if (community.sponsorOptIn !== 1) throw new Error("This community is not open to sponsorship proposals right now.");
      if (community.creatorUserId === user.id) throw new Error("You direct this community — a sponsorship comes from an outside sponsor.");
      await assertCanSend(db, user.id);
      const inserted = await db
        .insert(schema.sponsorshipProposals)
        .values({
          communityId: community.id,
          sponsorUserId: user.id,
          companyName: args.companyName,
          amountInr: args.amountInr,
          deliverables: args.deliverables,
          datesText: args.datesText,
          isDemo: user.isDemo,
        })
        .returning({ id: schema.sponsorshipProposals.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not send the proposal. Please try again.");
      if (community.creatorUserId) {
        await notify(db, community.creatorUserId, `New sponsorship proposal for "${community.name}": ${args.companyName} proposes ${inrShort(args.amountInr)}. You decide — accept, reject, or counter — in your Director tools. VeriPeers' share is fixed at 10% of whatever you agree; the community keeps 90%.`);
      }
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /** Both sides of the sponsorship inbox: proposals I sent (as sponsor)
   *  and proposals to communities I direct. */
  listSponsorships: defineAction({
    description: "Lists sponsorship proposals for the signed-in user: incoming (to communities they direct) and outgoing (they sent as a sponsor), each with its live 90/10 split.",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({
      incoming: z.array(sponsorshipShape),
      outgoing: z.array(sponsorshipShape),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const all = await db
        .select()
        .from(schema.sponsorshipProposals)
        .orderBy(desc(schema.sponsorshipProposals.createdAt));
      const myCommunities = await db
        .select()
        .from(schema.communities)
        .where(eq(schema.communities.creatorUserId, args.userId));
      const myIds = new Set(myCommunities.map((c) => c.id));
      const incoming = all.filter((p) => myIds.has(p.communityId));
      const outgoing = all.filter((p) => p.sponsorUserId === args.userId);
      return {
        incoming: await Promise.all(incoming.map((p) => sponsorshipOut(db, p))),
        outgoing: await Promise.all(outgoing.map((p) => sponsorshipOut(db, p))),
      };
    },
  }),

  /** The Director decides a proposal: accept (at the proposed amount),
   *  reject, or COUNTER with a different amount — the Director
   *  negotiates the deal; VeriPeers never sets the price and always
   *  keeps exactly 10% of the agreed amount. */
  decideSponsorship: defineAction({
    description: "Director decision on a sponsorship proposal: accept, reject, or counter with a different amount. Director of that community only.",
    request: z.object({
      userId: z.number().int().positive(),
      proposalId: z.number().int().positive(),
      decision: z.enum(["accepted", "rejected", "counter"]),
      counterAmountInr: z.number().int().min(500).max(10000000).optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const ps = await db.select().from(schema.sponsorshipProposals).where(eq(schema.sponsorshipProposals.id, args.proposalId));
      const proposal = ps[0];
      if (!proposal) throw new Error("That proposal could not be found.");
      const community = await requireDirector(db, proposal.communityId, args.userId);
      if (proposal.status !== "proposed" && proposal.status !== "countered") {
        throw new Error("This proposal was already decided.");
      }
      if (args.decision === "counter") {
        if (!args.counterAmountInr) throw new Error("Enter the amount you are countering with.");
        if (args.counterAmountInr === proposal.amountInr) throw new Error("That is the proposed amount — accept it, or counter with a different amount.");
        await db
          .update(schema.sponsorshipProposals)
          .set({ status: "countered", counterAmountInr: args.counterAmountInr, updatedAt: new Date() })
          .where(eq(schema.sponsorshipProposals.id, proposal.id));
        await notify(db, proposal.sponsorUserId, `${community.name}'s Director countered your sponsorship proposal: ${inrShort(args.counterAmountInr)} instead of ${inrShort(proposal.amountInr)}. Accept the counter or let it go — the split stays community 90% / VeriPeers 10%.`);
      } else if (args.decision === "accepted") {
        const agreed = proposal.status === "countered" && proposal.counterAmountInr ? proposal.counterAmountInr : proposal.amountInr;
        await db
          .update(schema.sponsorshipProposals)
          .set({ status: "accepted", agreedAmountInr: agreed, updatedAt: new Date() })
          .where(eq(schema.sponsorshipProposals.id, proposal.id));
        const split = sponsorshipSplit(agreed);
        await notify(db, proposal.sponsorUserId, `Your sponsorship of "${community.name}" was accepted at ${inrShort(agreed)} — the community receives ${inrShort(split.communityGetsInr)}, VeriPeers keeps ${inrShort(split.veripeersKeepsInr)} (10%). Pay inside VeriPeers from the Sponsorships page to complete it.`);
      } else {
        await db
          .update(schema.sponsorshipProposals)
          .set({ status: "rejected", updatedAt: new Date() })
          .where(eq(schema.sponsorshipProposals.id, proposal.id));
        await notify(db, proposal.sponsorUserId, `Your sponsorship proposal to "${community.name}" was not accepted this time. The Director decides for their community — you can propose to other communities from the Sponsorship Marketplace.`);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** The sponsor answers a Director's counter: accept it (the deal is
   *  agreed at the counter amount) or decline it (deal closed). */
  respondToSponsorshipCounter: defineAction({
    description: "Sponsor accepts or declines a Director's counter-offer on their sponsorship proposal.",
    request: z.object({
      userId: z.number().int().positive(),
      proposalId: z.number().int().positive(),
      decision: z.enum(["accepted", "declined"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const ps = await db.select().from(schema.sponsorshipProposals).where(eq(schema.sponsorshipProposals.id, args.proposalId));
      const proposal = ps[0];
      if (!proposal) throw new Error("That proposal could not be found.");
      if (proposal.sponsorUserId !== args.userId) throw new Error("Only the sponsor who sent this proposal can answer its counter.");
      if (proposal.status !== "countered" || !proposal.counterAmountInr) throw new Error("There is no open counter on this proposal.");
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, proposal.communityId));
      const community = cs[0];
      if (args.decision === "accepted") {
        await db
          .update(schema.sponsorshipProposals)
          .set({ status: "accepted", agreedAmountInr: proposal.counterAmountInr, updatedAt: new Date() })
          .where(eq(schema.sponsorshipProposals.id, proposal.id));
        if (community?.creatorUserId) {
          await notify(db, community.creatorUserId, `${proposal.companyName} accepted your counter of ${inrShort(proposal.counterAmountInr)} for sponsoring "${community.name}". They pay inside VeriPeers next; delivery is confirmed by both sides afterwards.`);
        }
      } else {
        await db
          .update(schema.sponsorshipProposals)
          .set({ status: "rejected", updatedAt: new Date() })
          .where(eq(schema.sponsorshipProposals.id, proposal.id));
        if (community?.creatorUserId) {
          await notify(db, community.creatorUserId, `${proposal.companyName} declined your counter on their sponsorship proposal for "${community.name}". The proposal is closed.`);
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** The sponsor pays an accepted deal INSIDE VeriPeers. The split was
   *  printed before this step and does not change: community 90% /
   *  VeriPeers 10% of the agreed amount. (MVP records the payment in-app
   *  like session bookings; production wires the payment gateway — see
   *  the For Developers page.) */
  paySponsorship: defineAction({
    description: "Records the sponsor's in-platform payment for an accepted sponsorship. The community's 90% is credited to its fund on delivery confirmation.",
    request: z.object({
      userId: z.number().int().positive(),
      proposalId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const ps = await db.select().from(schema.sponsorshipProposals).where(eq(schema.sponsorshipProposals.id, args.proposalId));
      const proposal = ps[0];
      if (!proposal) throw new Error("That proposal could not be found.");
      if (proposal.sponsorUserId !== args.userId) throw new Error("Only the sponsor can pay for this sponsorship.");
      if (proposal.status !== "accepted" || !proposal.agreedAmountInr) throw new Error("This sponsorship is not waiting for payment.");
      await db
        .update(schema.sponsorshipProposals)
        .set({ status: "paid", paidAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.sponsorshipProposals.id, proposal.id));
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, proposal.communityId));
      const split = sponsorshipSplit(proposal.agreedAmountInr);
      if (cs[0]?.creatorUserId) {
        await notify(db, cs[0].creatorUserId, `${proposal.companyName} paid ${inrShort(proposal.agreedAmountInr)} for sponsoring "${cs[0].name}" — inside VeriPeers. Your community's share is ${inrShort(split.communityGetsInr)}; it lands in your community fund when delivery is confirmed by both sides.`);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** Delivery confirmation — BOTH sides, like a Problem Room outcome.
   *  The Director confirms the community delivered; the sponsor confirms
   *  they received it. Only when both have confirmed does the deal close
   *  as "delivered" (and the fund credit, already counted from paid, is
   *  final). One side cannot close it alone. */
  confirmSponsorshipDelivery: defineAction({
    description: "Confirms sponsorship delivery from one side (Director or sponsor). The deal closes as delivered only when BOTH sides have confirmed.",
    request: z.object({
      userId: z.number().int().positive(),
      proposalId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true), delivered: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; delivered: boolean }> {
      const db = ctx.db<typeof schema>();
      const ps = await db.select().from(schema.sponsorshipProposals).where(eq(schema.sponsorshipProposals.id, args.proposalId));
      const proposal = ps[0];
      if (!proposal) throw new Error("That proposal could not be found.");
      if (proposal.status !== "paid") throw new Error("Delivery can be confirmed only after the sponsorship is paid.");
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, proposal.communityId));
      const community = cs[0];
      const isDirector = community?.creatorUserId === args.userId;
      const isSponsor = proposal.sponsorUserId === args.userId;
      if (!isDirector && !isSponsor) throw new Error("Only this deal's Director or sponsor can confirm delivery.");
      const patch: Partial<SponsorshipRow> = { updatedAt: new Date() };
      if (isDirector) patch.directorConfirmed = 1;
      if (isSponsor) patch.sponsorConfirmed = 1;
      const delivered =
        (patch.directorConfirmed === 1 || proposal.directorConfirmed === 1) &&
        (patch.sponsorConfirmed === 1 || proposal.sponsorConfirmed === 1);
      if (delivered) patch.status = "delivered";
      await db.update(schema.sponsorshipProposals).set(patch).where(eq(schema.sponsorshipProposals.id, proposal.id));
      const otherId = isDirector ? proposal.sponsorUserId : community?.creatorUserId;
      if (otherId && otherId !== args.userId) {
        await notify(db, otherId, delivered
          ? `Sponsorship delivered and confirmed by both sides: ${proposal.companyName} × "${community?.name ?? "community"}". The outcome is recorded for both of you.`
          : `${isDirector ? "The Director" : "The sponsor"} confirmed delivery of the "${community?.name ?? "community"}" sponsorship. It closes when you confirm too.`);
      }
      ctx.invalidateQueries();
      return { ok: true, delivered };
    },
  }),

  /** The Director's full community-fund view: live balance, where every
   *  rupee came from (clinic shares + sponsorship 90%s), and the
   *  withdrawal history. Director only — the fund is the community's
   *  money and its Director is accountable for it. */
  getCommunityFund: defineAction({
    description: "Returns a Partner Community's fund: live-computed balance, credit lines (clinic shares, sponsorship shares) and withdrawal history. Director only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
    }),
    response: z.object({
      balanceInr: z.number(),
      clinicCreditsInr: z.number(),
      sponsorshipCreditsInr: z.number(),
      withdrawnInr: z.number(),
      lines: z.array(fundLineShape),
      withdrawals: z.array(
        z.object({ id: z.number(), amountInr: z.number(), note: z.string(), createdAt: z.string() }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireDirector(db, args.communityId, args.userId);
      return communityFund(db, args.communityId);
    },
  }),

  /** The Director withdraws community-fund money to the community's
   *  bank account — at any time, no lock-in (founder decision pattern:
   *  Director control + flexibility). The withdrawal is recorded and the
   *  computed balance drops by exactly that amount. */
  withdrawCommunityFund: defineAction({
    description: "Records a Director withdrawal from the community fund (to the community's bank account). Cannot exceed the live balance. Director only.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      amountInr: z.number().int().min(1).max(10000000),
      note: z.string().trim().max(200).default(""),
    }),
    response: z.object({ ok: z.literal(true), balanceInr: z.number() }),
    async handler(ctx, args): Promise<{ ok: true; balanceInr: number }> {
      const db = ctx.db<typeof schema>();
      const community = await requireDirector(db, args.communityId, args.userId);
      const fund = await communityFund(db, args.communityId);
      if (args.amountInr > fund.balanceInr) {
        throw new Error(`The fund balance is ${inrShort(fund.balanceInr)} — a withdrawal cannot be more than the fund holds.`);
      }
      await db.insert(schema.communityFundWithdrawals).values({
        communityId: community.id,
        directorUserId: args.userId,
        amountInr: args.amountInr,
        note: args.note,
      });
      ctx.invalidateQueries();
      return { ok: true, balanceInr: fund.balanceInr - args.amountInr };
    },
  }),

  /** CORPORATE CLIENT BOARD: a member of a corporate community posts a
   *  genuine business requirement. Passes the same safety gate as any
   *  public post (pledge + filter). */
  createClientRequest: defineAction({
    description: "Posts a client requirement on a corporate community's client board. Members of that corporate community only; passes the standard safety filter.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      title: z.string().trim().min(10).max(140),
      description: z.string().trim().min(20).max(1200),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1 || community.track !== "corporate") {
        throw new Error("The client board belongs to corporate communities.");
      }
      const membership = await db
        .select()
        .from(schema.communityMembers)
        .where(
          and(
            eq(schema.communityMembers.communityId, community.id),
            eq(schema.communityMembers.userId, args.userId),
          ),
        );
      if (!membership[0]) throw new Error("Only members of this corporate community can post on its client board.");
      const safety = await assertCanSend(db, args.userId);
      if (safety.pledgePosts === 0) {
        throw new Error("PLEDGE_REQUIRED: Tick the pledge first — “I will keep this professional. No spam, no abuse, no scams.”");
      }
      await enforceContent(db, { userId: args.userId, text: `${args.title} ${args.description}`, context: "public", isPost: true });
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const inserted = await db
        .insert(schema.corporateClientRequests)
        .values({
          communityId: community.id,
          authorUserId: args.userId,
          title: args.title,
          description: args.description,
          isDemo: us[0]?.isDemo ?? 0,
        })
        .returning({ id: schema.corporateClientRequests.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not post the requirement. Please try again.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /** The corporate client board: open + closed requirements with their
   *  authors, interest counts, and confirmed outcomes. */
  listClientRequests: defineAction({
    description: "Lists a corporate community's client-board requirements with authors, interest counts and confirmed-work outcomes.",
    request: z.object({
      communityId: z.number().int().positive(),
      userId: z.number().int().positive().optional(),
    }),
    response: z.object({
      requests: z.array(
        z.object({
          id: z.number(),
          title: z.string(),
          description: z.string(),
          status: z.string(),
          outcomeNote: z.string(),
          isDemo: z.boolean(),
          createdAt: z.string(),
          author: memberShape,
          interestCount: z.number(),
          myInterest: z.boolean(),
          confirmedWith: memberShape.nullable(),
          interestedMembers: z.array(memberShape),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.corporateClientRequests)
        .where(eq(schema.corporateClientRequests.communityId, args.communityId))
        .orderBy(desc(schema.corporateClientRequests.createdAt));
      const interests = await db.select().from(schema.corporateClientInterests);
      const authorIds = rows.flatMap((r) => [r.authorUserId, ...(r.confirmedWithUserId ? [r.confirmedWithUserId] : [])]);
      const members = await membersByIds(db, [...authorIds, ...interests.map((i) => i.userId)]);
      return {
        requests: rows.flatMap((r) => {
          const author = members.get(r.authorUserId);
          if (!author) return [];
          const rs = interests.filter((i) => i.requestId === r.id);
          return [{
            id: r.id,
            title: r.title,
            description: r.description,
            status: r.status,
            outcomeNote: r.outcomeNote,
            isDemo: r.isDemo === 1,
            createdAt: r.createdAt.toISOString(),
            author,
            interestCount: rs.length,
            myInterest: args.userId ? rs.some((i) => i.userId === args.userId) : false,
            confirmedWith: r.confirmedWithUserId ? (members.get(r.confirmedWithUserId) ?? null) : null,
            interestedMembers: rs.flatMap((i) => {
              const m = members.get(i.userId);
              return m ? [m] : [];
            }),
          }];
        }),
      };
    },
  }),

  /** A verified Founder/Mentor expresses interest in a client-board
   *  requirement. The poster and the community's Director are notified;
   *  the conversation itself runs through the normal message-request
   *  rules — interest is a knock, not an open door. */
  expressClientInterest: defineAction({
    description: "Records a Founder/Mentor's interest in a corporate client-board requirement and notifies the poster and the community Director. Idempotent.",
    request: z.object({
      userId: z.number().int().positive(),
      requestId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rs = await db.select().from(schema.corporateClientRequests).where(eq(schema.corporateClientRequests.id, args.requestId));
      const req = rs[0];
      if (!req) throw new Error("That requirement could not be found.");
      if (req.status !== "open") throw new Error("This requirement is already closed.");
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const user = us[0];
      if (!user) throw new Error("Sign in first.");
      if (user.role !== "Founder" && user.role !== "Mentor") {
        throw new Error("Client-board interest is for verified Founders and Mentors — the people who can do the work.");
      }
      if (req.authorUserId === user.id) throw new Error("This is your own requirement.");
      const existing = await db
        .select()
        .from(schema.corporateClientInterests)
        .where(
          and(
            eq(schema.corporateClientInterests.requestId, req.id),
            eq(schema.corporateClientInterests.userId, user.id),
          ),
        );
      if (existing[0]) return { ok: true };
      await db.insert(schema.corporateClientInterests).values({ requestId: req.id, userId: user.id });
      await notify(db, req.authorUserId, `${user.name} (${user.role}, ${await vpidOf(db, user.id)}) is interested in your client-board requirement "${req.title}". Message them from the community's client board if they fit.`);
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, req.communityId));
      if (cs[0]?.creatorUserId && cs[0].creatorUserId !== req.authorUserId) {
        await notify(db, cs[0].creatorUserId, `Client board: ${user.name} is interested in "${req.title}" in "${cs[0].name}".`);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** Close a client-board requirement. With partnerUserId + a note it
   *  becomes a CONFIRMED outcome — the record says who actually did the
   *  work (never a deal value; VeriPeers records outcomes, not claims). */
  closeClientRequest: defineAction({
    description: "Closes a client-board requirement — optionally as a confirmed outcome naming the member the work went to. Poster or the community's Director only.",
    request: z.object({
      userId: z.number().int().positive(),
      requestId: z.number().int().positive(),
      partnerUserId: z.number().int().positive().optional(),
      note: z.string().trim().max(500).default(""),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rs = await db.select().from(schema.corporateClientRequests).where(eq(schema.corporateClientRequests.id, args.requestId));
      const req = rs[0];
      if (!req) throw new Error("That requirement could not be found.");
      if (req.status !== "open") throw new Error("This requirement is already closed.");
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, req.communityId));
      const community = cs[0];
      if (req.authorUserId !== args.userId && community?.creatorUserId !== args.userId) {
        throw new Error("Only the person who posted this requirement, or the community's Director, can close it.");
      }
      if (args.partnerUserId) {
        const interests = await db
          .select()
          .from(schema.corporateClientInterests)
          .where(
            and(
              eq(schema.corporateClientInterests.requestId, req.id),
              eq(schema.corporateClientInterests.userId, args.partnerUserId),
            ),
          );
        if (!interests[0]) throw new Error("A confirmed outcome can only name a member who expressed interest in this requirement.");
        await db
          .update(schema.corporateClientRequests)
          .set({ status: "closed_confirmed", confirmedWithUserId: args.partnerUserId, outcomeNote: args.note })
          .where(eq(schema.corporateClientRequests.id, req.id));
        await notify(db, args.partnerUserId, `Confirmed: the client-board requirement "${req.title}" in "${community?.name ?? "the corporate community"}" was closed with you as the member who did the work. This outcome is recorded on the board.`);
      } else {
        await db
          .update(schema.corporateClientRequests)
          .set({ status: "closed", outcomeNote: args.note })
          .where(eq(schema.corporateClientRequests.id, req.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /** TALENT WINDOW: a member of a corporate community asks ONE member
   *  for access to their full profile, stating the purpose. Nothing is
   *  shared by this action — it only creates the consent request. */
  requestTalentAccess: defineAction({
    description: "Asks a member for consent to view their full profile, from a corporate community the requester belongs to. Creates a pending consent request only — no profile data is shared by asking.",
    request: z.object({
      userId: z.number().int().positive(),
      communityId: z.number().int().positive(),
      targetUserId: z.number().int().positive(),
      purpose: z.string().trim().min(10).max(400),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const cs = await db.select().from(schema.communities).where(eq(schema.communities.id, args.communityId));
      const community = cs[0];
      if (!community || community.isPartner !== 1 || community.track !== "corporate") {
        throw new Error("The talent window belongs to corporate communities.");
      }
      if (args.targetUserId === args.userId) throw new Error("Your own profile is already fully visible to you.");
      const membership = await db
        .select()
        .from(schema.communityMembers)
        .where(
          and(
            eq(schema.communityMembers.communityId, community.id),
            eq(schema.communityMembers.userId, args.userId),
          ),
        );
      if (!membership[0]) throw new Error("Only members of this corporate community can use its talent window.");
      const target = await db.select().from(schema.users).where(eq(schema.users.id, args.targetUserId));
      if (!target[0] || target[0].isDeleted === 1) throw new Error("We could not find that member.");
      const pending = await db
        .select()
        .from(schema.talentRequests)
        .where(
          and(
            eq(schema.talentRequests.requesterUserId, args.userId),
            eq(schema.talentRequests.targetUserId, args.targetUserId),
            eq(schema.talentRequests.status, "pending"),
          ),
        );
      if (pending[0]) throw new Error("You already have a request waiting with this member. They decide — asking again does not speed it up.");
      const us = await db.select().from(schema.users).where(eq(schema.users.id, args.userId));
      const inserted = await db
        .insert(schema.talentRequests)
        .values({
          communityId: community.id,
          requesterUserId: args.userId,
          targetUserId: args.targetUserId,
          purpose: args.purpose,
          isDemo: us[0]?.isDemo ?? 0,
        })
        .returning({ id: schema.talentRequests.id });
      const row = inserted[0];
      if (!row) throw new Error("Could not send the request. Please try again.");
      await notify(db, args.targetUserId, `${us[0]?.name ?? "A member"} from the corporate community "${community.name}" asks to see your full profile: “${args.purpose}” Nothing is shared unless you approve it — decide in your dashboard, under "Talent requests".`);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  /** The signed-in member's talent-window inbox: requests TO me (I
   *  decide) and requests BY me (I watch the state). */
  listMyTalentRequests: defineAction({
    description: "Lists talent-window consent requests for the signed-in user: incoming (to decide) and outgoing (their states).",
    request: z.object({ userId: z.number().int().positive() }),
    response: z.object({
      incoming: z.array(
        z.object({
          id: z.number(), status: z.string(), purpose: z.string(), createdAt: z.string(),
          communityName: z.string(), other: memberShape,
        }),
      ),
      outgoing: z.array(
        z.object({
          id: z.number(), status: z.string(), purpose: z.string(), createdAt: z.string(),
          communityName: z.string(), other: memberShape,
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.talentRequests)
        .where(
          or(
            eq(schema.talentRequests.targetUserId, args.userId),
            eq(schema.talentRequests.requesterUserId, args.userId),
          ),
        )
        .orderBy(desc(schema.talentRequests.createdAt));
      const comms = await db.select().from(schema.communities);
      const commName = new Map(comms.map((c) => [c.id, c.name]));
      const others = await membersByIds(db, rows.flatMap((r) => [r.requesterUserId, r.targetUserId]));
      const shape = (r: typeof schema.talentRequests.$inferSelect, otherId: number) => {
        const other = others.get(otherId);
        return other
          ? [{
              id: r.id, status: r.status, purpose: r.purpose,
              createdAt: r.createdAt.toISOString(),
              communityName: commName.get(r.communityId) ?? "",
              other,
            }]
          : [];
      };
      return {
        incoming: rows.filter((r) => r.targetUserId === args.userId).flatMap((r) => shape(r, r.requesterUserId)),
        outgoing: rows.filter((r) => r.requesterUserId === args.userId).flatMap((r) => shape(r, r.targetUserId)),
      };
    },
  }),

  /** The member decides a talent request: approve (the requester — and
   *  only the requester — can now see the full profile), decline
   *  (nothing shared), or revoke an earlier approval (the window closes
   *  again). The member's consent is the product; this is where it lives. */
  decideTalentRequest: defineAction({
    description: "Decides a talent-window consent request: approve, decline, or revoke an earlier approval. Only the member whose profile was asked for.",
    request: z.object({
      userId: z.number().int().positive(),
      requestId: z.number().int().positive(),
      decision: z.enum(["approved", "declined", "revoked"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rs = await db.select().from(schema.talentRequests).where(eq(schema.talentRequests.id, args.requestId));
      const req = rs[0];
      if (!req) throw new Error("That request could not be found.");
      if (req.targetUserId !== args.userId) throw new Error("Only the member whose profile was asked for can decide this.");
      if (args.decision === "revoked") {
        if (req.status !== "approved") throw new Error("Only an approved request can be revoked.");
      } else if (req.status !== "pending") {
        throw new Error("This request was already decided.");
      }
      await db
        .update(schema.talentRequests)
        .set({ status: args.decision, decidedAt: new Date() })
        .where(eq(schema.talentRequests.id, req.id));
      const msg =
        args.decision === "approved"
          ? "You approved a talent-window request — that one requester can now see your full profile. You can revoke this any time from your dashboard."
          : args.decision === "declined"
            ? "You declined a talent-window request. Nothing about your profile was shared."
            : "You revoked a talent-window approval. That requester sees your public (redacted) profile again.";
      await notify(db, args.userId, msg);
      if (args.decision === "approved") {
        await notify(db, req.requesterUserId, `Your talent-window request was approved — you can now open the member's full profile from the directory. The member can revoke this at any time.`);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /**
   * E-CELL PROBLEM LEAGUE — E-Cell communities ranked by CONFIRMED
   * OUTCOMES and problems answered (their members' real activity),
   * never by raw signups. A league table colleges understand, built only
   * from data the outcome graph already proves.
   */
  getEcellLeague: defineAction({
    description: "Returns the E-Cell Problem League: every E-Cell Partner Community ranked by its members' confirmed outcomes, then problems answered, with exact member counts.",
    request: z.object({}),
    response: z.object({
      entries: z.array(
        z.object({
          communityId: z.number(),
          name: z.string(),
          partnerCity: z.string(),
          isDemo: z.boolean(),
          memberCount: z.number(),
          verifiedMemberCount: z.number(),
          problemsAnswered: z.number(),
          outcomesConfirmed: z.number(),
          clinicsHeld: z.number(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.communities)
        .where(and(eq(schema.communities.isPartner, 1), eq(schema.communities.track, "ecell")));
      const entries = [];
      for (const c of rows) {
        const activity = await communityActivity(db, c.id);
        entries.push({
          communityId: c.id,
          name: c.name,
          partnerCity: c.partnerCity,
          isDemo: c.isDemo === 1,
          memberCount: activity.memberCount,
          verifiedMemberCount: activity.verifiedMembers,
          problemsAnswered: activity.problemsAnswered,
          outcomesConfirmed: activity.outcomesConfirmed,
          clinicsHeld: activity.clinicsHeld,
        });
      }
      entries.sort((a, b) => b.outcomesConfirmed - a.outcomesConfirmed || b.problemsAnswered - a.problemsAnswered || b.memberCount - a.memberCount);
      return { entries };
    },
  }),

  /**
   * DEMO ADMIN SEED (admin edit): creates the ONE demo admin login —
   * admin@demo.veripeers.in / demo1234 — guarded by meta.demo_seed_v7
   * and by the email itself, so it can never duplicate. The account is
   * is_demo = 1, role "Admin", and deliberately gets NO profiles row
   * (see the signIn admin branch for why). Demo-only: production creates
   * staff accounts directly, never through a public seed.
   */
  seedAdminDemo: defineAction({
    description: "Seeds the one-time demo admin login (admin@demo.veripeers.in) and password comes from the ADMIN_PASSWORD environment variable (locked if unset). The admin has no profile and no VPID. The password is never published in the client.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      // SECURITY: the admin password is NOT the shared member demo
      // password and is never printed in the client.
      // DEPLOY EDITION: the admin password comes ONLY from the ADMIN_PASSWORD
      // environment variable set on the hosting platform. No password is
      // hard-coded in this package. If ADMIN_PASSWORD is unset, the admin
      // account is seeded with a random unguessable password (locked)
      // until the variable is set and the app is loaded again (reseeding
      // syncs the hash). Set ADMIN_PASSWORD before first run.
      const adminPasswordEnv = (
        globalThis as { process?: { env?: Record<string, string | undefined> } }
      ).process?.env?.ADMIN_PASSWORD;
      const adminDemoPassword =
        adminPasswordEnv && adminPasswordEnv.length >= 8
          ? adminPasswordEnv
          : crypto.randomUUID() + crypto.randomUUID();
      const existing = await db.select().from(schema.users).where(eq(schema.users.email, "admin@demo.veripeers.in"));
      const hash = await hashPassword(adminDemoPassword);
      if (!existing[0]) {
        await db.insert(schema.users).values({
          email: "admin@demo.veripeers.in",
          passwordHash: hash,
          name: "VeriPeers Admin",
          role: "Admin",
          isDemo: 1,
        });
      } else if (existing[0].passwordHash !== hash) {
        await db.update(schema.users).set({ passwordHash: hash }).where(eq(schema.users.id, existing[0].id));
      }
      const flag = await db.select().from(schema.meta).where(eq(schema.meta.key, "demo_seed_v7"));
      if (!flag[0]) await db.insert(schema.meta).values({ key: "demo_seed_v7", value: "1" });
      ctx.invalidateQueries();
      return { seeded: !flag[0] };
    },
  }),

  /**
   * DEMO SIGN-IN (audit correction): one-tap sign-in for the seeded
   * DEMO MEMBER accounts, so no demo password is ever printed in the
   * client. Hard rules, enforced here server-side: the account must be
   * a seeded demo account (is_demo = 1) and must NOT be the Admin —
   * staff sign-in always requires the real password through signIn,
   * whose value is never published anywhere in the client.
   */
  demoSignIn: defineAction({
    description: "Signs in a seeded demo member account by email for product testing. Refuses non-demo accounts and the Admin account.",
    request: z.object({ email: z.string().trim().email().max(120) }),
    response: z.object({ user: memberShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const email = args.email.toLowerCase();
      const rows = await db.select().from(schema.users).where(eq(schema.users.email, email));
      const user = rows[0];
      if (!user || user.isDemo !== 1 || user.isDeleted === 1) {
        throw new Error("That is not a demo account. Use the normal sign-in with your password.");
      }
      if (user.role === "Admin") {
        throw new Error("Staff accounts always sign in with their password — demo sign-in never opens the Admin Panel.");
      }
      const profs = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id));
      const profile = profs[0];
      if (!profile) throw new Error("This account has no profile yet.");
      const signedInAt = new Date();
      await db.update(schema.users).set({ lastSignInAt: signedInAt }).where(eq(schema.users.id, user.id));
      return { user: publicMember({ ...user, lastSignInAt: signedInAt }, profile) };
    },
  }),

  // -------------------------------------------------------------------------
  // 10. Demo seed — runs ONCE (guarded by meta.demo_seeded). Creates a small,
  //    clearly-labelled demo network so a first visitor sees every feature
  //    working: demo members across Indian cities/sectors, demo problems
  //    (real Indian founder problems) with responses, one completed outcome,
  //    the 3 official communities + specialised ones, and mentor offers so
  //    booking is testable. Demo accounts use the password "demo1234" and
  //    @demo.veripeers.in emails; every demo row carries is_demo = 1 and the
  //    UI labels it "Demo". Developers: never seed into production data
  //    beyond this guard, and never let demo rows masquerade as real counts.
  // -------------------------------------------------------------------------
  seedDemo: defineAction({
    description: "Seeds the one-time, clearly-labelled demo dataset (members, problems with responses and an outcome, communities, mentor offers). No-op if already seeded.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const flag = await db.select().from(schema.meta).where(eq(schema.meta.key, "demo_seeded"));
      if (flag[0]) return { seeded: false };

      const passwordHash = await hashPassword("demo1234");

      // --- Demo members: (name, email, role, headline, sector, city, bio, skills)
      const demoMembers: Array<{
        name: string; email: string; role: "Founder" | "Mentor" | "Mentee";
        headline: string; sector: string; city: string; bio: string; skills: string;
      }> = [
        { name: "Aarav Mehta", email: "aarav@demo.veripeers.in", role: "Founder", headline: "Co-founder, kirana-store SaaS for Tier-2 retailers", sector: "SaaS", city: "Pune", bio: "Building billing and inventory software for kirana stores in Maharashtra. Previously sold to 40+ stores through field visits.", skills: "B2B sales, Marathi/Hindi customer discovery, pricing" },
        { name: "Priya Nair", email: "priya@demo.veripeers.in", role: "Mentor", headline: "Finance lead — GST, MCA compliance and early-stage fundraising", sector: "FinTech", city: "Bengaluru", bio: "Chartered-accountant-turned-operator. Has helped 30+ early startups with GST registration, first filings and MCA annual compliance.", skills: "GST filing, MCA compliance, DPIIT recognition, fundraising basics" },
        { name: "Rohan Sharma", email: "rohan@demo.veripeers.in", role: "Mentee", headline: "Final-year student exploring product and startups", sector: "EdTech", city: "Delhi", bio: "Final-year B.Tech student. Runs the E-Cell at my college and wants to learn how startups actually get their first customers.", skills: "Community building, content, campus outreach" },
        { name: "Sneha Kulkarni", email: "sneha@demo.veripeers.in", role: "Mentor", headline: "Growth mentor — first customers without ad budget", sector: "SaaS", city: "Pune", bio: "Grew a B2B SaaS from 0 to 500 paying customers using partnerships and WhatsApp-led sales. Mentors founders on practical, zero-budget growth.", skills: "First customers, WhatsApp sales, partnerships, onboarding" },
        { name: "Vikram Rao", email: "vikram@demo.veripeers.in", role: "Founder", headline: "Founder, home-healthcare services startup", sector: "HealthTech", city: "Hyderabad", bio: "Running a home nursing and diagnostics service in Hyderabad. Hiring and operations in Tier-2 expansion cities is my current challenge.", skills: "Operations, hiring, service delivery" },
        { name: "Ananya Iyer", email: "ananya@demo.veripeers.in", role: "Mentee", headline: "Working professional preparing to switch to startups", sector: "FinTech", city: "Chennai", bio: "Three years in banking operations. Looking for a mentor to plan a move into fintech product roles.", skills: "Operations, process design, Excel/SQL" },
        { name: "Karan Singh", email: "karan@demo.veripeers.in", role: "Founder", headline: "Founder, D2C snacks brand selling via marketplaces", sector: "D2C / Consumer", city: "Indore", bio: "Selling regional snack products on Amazon and through local distributors in MP. Figuring out unit economics and repeat orders.", skills: "Marketplaces, distribution, packaging" },
        { name: "Meera Joshi", email: "meera@demo.veripeers.in", role: "Mentor", headline: "People & hiring mentor for early teams", sector: "HRTech", city: "Mumbai", bio: "Built early teams at two startups. Helps founders hire their first 10 people, especially outside metros, without big salary budgets.", skills: "First hires, Tier-2/3 hiring, ESOP basics, interviews" },
      ];

      const created = new Map<string, { user: UserRow; profile: ProfileRow }>();
      for (const m of demoMembers) {
        const inserted = await db
          .insert(schema.users)
          .values({ email: m.email, passwordHash, name: m.name, role: m.role, isDemo: 1 })
          .returning();
        const user = inserted[0];
        if (!user) continue;
        const vpid = await nextVpid(db, m.role);
        const lists = checklistsFor(m.role);
        const profs = await db
          .insert(schema.profiles)
          .values({
            userId: user.id, vpid, headline: m.headline, sector: m.sector, city: m.city,
            bio: m.bio, skills: m.skills,
            // Safety v2 defaults, same as sign-up: Mentees start
            // Members-only, Founders/Mentors start Public.
            visibility: m.role === "Mentee" ? "members" : "public",
            checkedJson: JSON.stringify(lists.checked),
            notCheckedJson: JSON.stringify(lists.notChecked),
            verifiedAt: new Date(),
          })
          .returning();
        const profile = profs[0];
        if (profile) created.set(m.email, { user, profile });
      }

      const aarav = created.get("aarav@demo.veripeers.in");
      const priya = created.get("priya@demo.veripeers.in");
      const rohan = created.get("rohan@demo.veripeers.in");
      const sneha = created.get("sneha@demo.veripeers.in");
      const vikram = created.get("vikram@demo.veripeers.in");
      const meera = created.get("meera@demo.veripeers.in");

      // --- Demo problems: real Indian founder problems (Strategy §3.1 examples).
      const demoProblems: Array<{
        authorEmail: string; title: string; sector: string; stage: "Idea" | "Pre-revenue" | "Revenue" | "Growth";
        description: string; isAnonymous: boolean;
      }> = [
        { authorEmail: "aarav@demo.veripeers.in", title: "First GST filing is confusing — what do I actually file each month?", sector: "SaaS", stage: "Revenue", description: "We registered for GST when we crossed the threshold last month. I am confused between GSTR-1 and GSTR-3B, due dates, and whether I need to file nil returns for months with no sales. Our CA is busy and answers in one line. What does a small SaaS founder actually need to do every month, step by step?", isAnonymous: false },
        { authorEmail: "aarav@demo.veripeers.in", title: "Looking for a technical co-founder in Pune — where do I actually find one?", sector: "SaaS", stage: "Pre-revenue", description: "I have paying pilot customers but I am a non-technical founder. LinkedIn posts brought only agency pitches. Where in Pune do founders actually meet serious technical co-founders, and what should I offer/discuss in the first few meetings so it does not go wrong later?", isAnonymous: true },
        { authorEmail: "vikram@demo.veripeers.in", title: "DPIIT recognition application — what documents and steps are really needed?", sector: "HealthTech", stage: "Pre-revenue", description: "We want to apply for DPIIT / Startup India recognition. The portal lists many things and I cannot tell what is mandatory for a private limited company at our stage: incorporation certificate, PAN, a write-up — what else? Anyone who has done it recently, please share the exact steps and common rejection reasons.", isAnonymous: false },
        { authorEmail: "karan@demo.veripeers.in", title: "First 10 customers without any ad budget — what worked for you?", sector: "D2C / Consumer", stage: "Pre-revenue", description: "We have a finished snacks product and packaging but zero marketing budget. Distributors want margins we cannot afford yet. How did other D2C founders get their first 10–50 paying customers — local stores, WhatsApp, exhibitions, something else? Real numbers welcome.", isAnonymous: false },
        { authorEmail: "vikram@demo.veripeers.in", title: "Hiring nurses and field staff in Tier-2 cities on a startup budget", sector: "HealthTech", stage: "Growth", description: "We are expanding from Hyderabad to Warangal and Vijayawada. Job portals give almost no relevant applicants for field healthcare roles. How do other founders hire reliable field staff in Tier-2/3 cities — local networks, training institutes, referrals?", isAnonymous: false },
      ];

      const problemIds = new Map<string, number>();
      for (const p of demoProblems) {
        const author = created.get(p.authorEmail);
        if (!author) continue;
        const inserted = await db
          .insert(schema.problems)
          .values({
            authorUserId: author.user.id, title: p.title, sector: p.sector, stage: p.stage,
            description: p.description, isAnonymous: p.isAnonymous ? 1 : 0, isDemo: 1,
          })
          .returning({ id: schema.problems.id });
        const row = inserted[0];
        if (row) problemIds.set(p.title, row.id);
      }

      // --- Demo responses + the full loop on problem 1: response → intro
      //     accepted → outcome "resolved", so a first visitor sees the whole
      //     problem → outcome chain completed, not just started.
      const gstId = problemIds.get("First GST filing is confusing — what do I actually file each month?");
      if (gstId && priya && aarav) {
        const r = await db
          .insert(schema.responses)
          .values({
            problemId: gstId, responderUserId: priya.user.id,
            body: "File both, every month: GSTR-1 (your sales invoices) by the 11th, and GSTR-3B (summary + tax payment) by the 20th. Even with zero sales you must file nil GSTR-3B — missing it costs ₹50/day in late fees. Practical setup: keep one folder per month with sales invoices and purchase bills, reconcile before the 11th, and claim input tax credit only against invoices that appear in your GSTR-2B. I can walk you through your first month on a call.",
          })
          .returning({ id: schema.responses.id });
        const resp = r[0];
        if (resp) {
          await db.update(schema.responses).set({ isIntroAccepted: 1 }).where(eq(schema.responses.id, resp.id));
        }
        await db
          .update(schema.problems)
          .set({
            status: "resolved",
            outcomeNote: "Priya explained the GSTR-1 / GSTR-3B cycle and the nil-filing rule on a call. We filed our first month correctly and set up a monthly checklist. Problem resolved.",
          })
          .where(eq(schema.problems.id, gstId));
      }
      const cofounderId = problemIds.get("Looking for a technical co-founder in Pune — where do I actually find one?");
      if (cofounderId && sneha) {
        await db.insert(schema.responses).values({
          problemId: cofounderId, responderUserId: sneha.user.id,
          body: "In Pune, skip the big job fairs. Go where builders already meet: E-Cell events at COEP and PICT, weekend hackathons, and the Baner/Kothrud startup meetups. Better filter: offer a 4–6 week paid trial project before any co-founder conversation — you will learn more about working style in two weekends than in ten coffee chats. Also post in your existing customer WhatsApp groups; two of my mentees found co-founders through customers' referrals.",
        });
      }
      const dpiitId = problemIds.get("DPIIT recognition application — what documents and steps are really needed?");
      if (dpiitId && priya) {
        await db.insert(schema.responses).values({
          problemId: dpiitId, responderUserId: priya.user.id,
          body: "For a private limited company you mainly need: Certificate of Incorporation, company PAN, director details, and a short write-up on what is innovative/scalable about the business — that write-up is where most applications get stuck, so write it in plain words with your actual traction. Apply on the Startup India portal under 'Recognition'. Common rejection reasons: entity older than 10 years, formed by splitting an existing business, or a write-up that reads like a generic business plan. Note: recognition is a status you apply for — nobody can 'verify' you into it.",
        });
      }
      const customersId = problemIds.get("First 10 customers without any ad budget — what worked for you?");
      if (customersId && sneha) {
        await db.insert(schema.responses).values({
          problemId: customersId, responderUserId: sneha.user.id,
          body: "For regional snacks in Indore: start with 15–20 kirana and tea-stall owners near busy bus stands and college areas, leave stock on sale-or-return for the first cycle, and visit weekly yourself. Your first 10 'customers' are really these shopkeepers — if the product moves, reorders come without ads. Add a WhatsApp number on the pack for direct bulk orders from hostels and offices; that became 30% of early revenue for a brand I mentor.",
        });
      }
      const hiringId = problemIds.get("Hiring nurses and field staff in Tier-2 cities on a startup budget");
      if (hiringId && meera) {
        await db.insert(schema.responses).values({
          problemId: hiringId, responderUserId: meera.user.id,
          body: "Portals fail for these roles. What works: tie up with local nursing/paramedical training institutes (they need placements for their students), ask your existing field staff for referrals with a small joining bonus paid after 60 days, and put the vacancy in local WhatsApp job groups through your area supervisors. Screen for reliability with a paid 3-day trial shift, not long interviews.",
        });
      }

      // --- Communities: the 3 official broadcast communities (admin-posted
      //     by design) + specialised ones hosted by demo members.
      const official: Array<{ name: string; description: string; sector: string }> = [
        { name: "VeriPeers Founders Community", description: "Official VeriPeers community for verified Founders. Platform announcements, problem clinics and founder resources are posted by the VeriPeers team.", sector: "All sectors" },
        { name: "VeriPeers Mentors Community", description: "Official VeriPeers community for verified Mentors. Mentoring standards, clinic schedules and platform updates from the VeriPeers team.", sector: "All sectors" },
        { name: "VeriPeers Mentees Community", description: "Official VeriPeers community for Mentees. Learning resources, mentor session announcements and campus updates from the VeriPeers team.", sector: "All sectors" },
      ];
      const allMembers = [...created.values()];
      for (const c of official) {
        const inserted = await db
          .insert(schema.communities)
          .values({ name: c.name, description: c.description, sector: c.sector, kind: "official", isDemo: 1 })
          .returning({ id: schema.communities.id });
        const row = inserted[0];
        if (!row) continue;
        // Demo members join the official community matching their role.
        const roleName = c.name.includes("Founders") ? "Founder" : c.name.includes("Mentors") ? "Mentor" : "Mentee";
        for (const m of allMembers) {
          if (m.user.role === roleName) {
            await db.insert(schema.communityMembers).values({ communityId: row.id, userId: m.user.id });
          }
        }
      }
      const specialised: Array<{ name: string; description: string; sector: string; host?: { user: UserRow } }> = [
        { name: "Pune SaaS Founders", description: "Pune-based SaaS founders sharing what actually works: first customers, pricing in rupees, and hiring locally.", sector: "SaaS", host: aarav },
        { name: "Startup Compliance Help — GST, MCA, DPIIT", description: "Practical compliance help for Indian startups: GST filings, MCA annual work, DPIIT recognition steps. Run by a verified mentor.", sector: "FinTech", host: priya },
        { name: "College E-Cell & Campus Founders", description: "Students and E-Cell members learning startups by solving real problems and shadowing verified mentors.", sector: "EdTech", host: rohan },
      ];
      for (const c of specialised) {
        const inserted = await db
          .insert(schema.communities)
          .values({
            name: c.name, description: c.description, sector: c.sector, kind: "specialised",
            creatorUserId: c.host?.user.id ?? null, isDemo: 1,
          })
          .returning({ id: schema.communities.id });
        const row = inserted[0];
        if (!row) continue;
        for (const m of allMembers) {
          await db.insert(schema.communityMembers).values({ communityId: row.id, userId: m.user.id });
        }
      }

      // --- Mentor offers so session booking is testable on first visit.
      if (priya) {
        await db.insert(schema.mentorOffers).values({
          mentorUserId: priya.user.id,
          availability: "Mon–Sat, 5–8 PM IST (video call)",
          callPriceInr: 499,
          packagePriceInr: 1499,
          packageDescription: "4 sessions over one month: GST + MCA compliance setup for your startup, with a filing checklist.",
        });
      }
      if (sneha) {
        await db.insert(schema.mentorOffers).values({
          mentorUserId: sneha.user.id,
          availability: "Weekdays 6–9 PM IST, Sat 11 AM–2 PM",
          callPriceInr: 799,
          packagePriceInr: 2499,
          packageDescription: "4 sessions over one month: first-customers plan, weekly review of outreach, WhatsApp sales scripts.",
        });
      }
      if (meera) {
        await db.insert(schema.mentorOffers).values({
          mentorUserId: meera.user.id,
          availability: "Tue/Thu 7–9 PM IST",
          callPriceInr: 599,
          packagePriceInr: 1999,
          packageDescription: "3 sessions: hiring plan for your first 10 team members, interview scorecards, offer and ESOP basics.",
        });
      }

      // One demo session already requested, so dashboards show the flow.
      if (priya && vikram) {
        await db.insert(schema.sessions).values({
          mentorUserId: priya.user.id,
          requesterUserId: vikram.user.id,
          kind: "call",
          priceInr: 499,
          requestedSlot: "Saturday 11 AM IST",
          note: "Want to confirm the DPIIT recognition steps for our company before we apply.",
          status: "requested",
        });
        await notify(db, priya.user.id, "Vikram Rao requested a 1:1 call (₹499) — Saturday 11 AM IST. Accept or decline from your dashboard.");
      }

      await db.insert(schema.meta).values({ key: "demo_seeded", value: "1" });
      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),

  // -------------------------------------------------------------------------
  // Demo seed v2 — the DIFFERENTIATOR data (guarded separately by
  // meta.demo_seed_v2 because the v1 seed already ran on live data). Adds,
  // on top of the v1 demo network: staggered timestamps so response-time
  // stats are real, a second completed outcome chain, a completed and a
  // no-show session, two outcome-verified reviews, and one upcoming Problem
  // Clinic. Everything is on demo rows (is_demo = 1) and labelled in the UI.
  // The anonymous-ask demo already exists in v1 (the Pune co-founder
  // problem), and Help Scores need no seeding — they are computed live.
  // -------------------------------------------------------------------------
  seedDifferentiators: defineAction({
    description: "Seeds the one-time demo data for the differentiator features (clinic, outcome-verified reviews, completed/no-show sessions, staggered response times). No-op if already seeded or if the base demo seed has not run.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const flag = await db.select().from(schema.meta).where(eq(schema.meta.key, "demo_seed_v2"));
      if (flag[0]) return { seeded: false };

      const demoUsers = await db.select().from(schema.users).where(eq(schema.users.isDemo, 1));
      const byEmail = new Map(demoUsers.map((u) => [u.email, u]));
      const aarav = byEmail.get("aarav@demo.veripeers.in");
      const priya = byEmail.get("priya@demo.veripeers.in");
      const rohan = byEmail.get("rohan@demo.veripeers.in");
      const sneha = byEmail.get("sneha@demo.veripeers.in");
      const vikram = byEmail.get("vikram@demo.veripeers.in");
      const karan = byEmail.get("karan@demo.veripeers.in");
      const meera = byEmail.get("meera@demo.veripeers.in");
      if (!aarav || !priya || !rohan || !sneha || !vikram || !karan || !meera) {
        return { seeded: false }; // base demo seed has not run yet — try again later
      }

      const demoProblems = await db.select().from(schema.problems).where(eq(schema.problems.isDemo, 1));
      const problemByTitle = new Map(demoProblems.map((p) => [p.title, p]));
      const gst = problemByTitle.get("First GST filing is confusing — what do I actually file each month?");
      const cofounder = problemByTitle.get("Looking for a technical co-founder in Pune — where do I actually find one?");
      const dpiit = problemByTitle.get("DPIIT recognition application — what documents and steps are really needed?");
      const customers = problemByTitle.get("First 10 customers without any ad budget — what worked for you?");
      const hiring = problemByTitle.get("Hiring nurses and field staff in Tier-2 cities on a startup budget");
      const now = Date.now();
      const day = 24 * HOUR_MS;

      // Stagger problem/response timestamps (demo rows only) so the median
      // first-response time and the 48-hour answer rate are computed from a
      // realistic spread instead of everything landing in the same minute.
      const stagger = async (
        problem: typeof schema.problems.$inferSelect | undefined,
        responderId: number,
        problemAgeDays: number,
        responseAfterHours: number,
      ) => {
        if (!problem) return;
        const created = new Date(now - problemAgeDays * day);
        await db.update(schema.problems).set({ createdAt: created }).where(eq(schema.problems.id, problem.id));
        const rs = await db.select().from(schema.responses).where(
          and(eq(schema.responses.problemId, problem.id), eq(schema.responses.responderUserId, responderId)),
        );
        for (const r of rs) {
          await db.update(schema.responses)
            .set({ createdAt: new Date(created.getTime() + responseAfterHours * HOUR_MS) })
            .where(eq(schema.responses.id, r.id));
        }
      };
      await stagger(gst, priya.id, 6, 5);
      await stagger(cofounder, sneha.id, 4, 26);
      await stagger(dpiit, priya.id, 3, 9);
      await stagger(customers, sneha.id, 2, 3);
      await stagger(hiring, meera.id, 2.5, 30);

      // Second completed chain: Karan accepts Sneha's intro on the customers
      // problem and marks it resolved — this is what makes her review below
      // eligible, exactly the rule real users follow.
      if (customers) {
        const rs = await db.select().from(schema.responses).where(
          and(eq(schema.responses.problemId, customers.id), eq(schema.responses.responderUserId, sneha.id)),
        );
        if (rs[0]) {
          await db.update(schema.responses).set({ isIntroAccepted: 1 }).where(eq(schema.responses.id, rs[0].id));
        }
        await db.update(schema.problems).set({
          status: "resolved",
          outcomeNote: "Sneha's kirana/tea-stall plan worked: 14 shops took stock on sale-or-return in the first two weeks and 9 reordered. First paying customers without any ad spend — resolved.",
        }).where(eq(schema.problems.id, customers.id));
      }

      // Sessions for accountability stats: one completed, one no-show.
      await db.insert(schema.sessions).values({
        mentorUserId: priya.id, requesterUserId: vikram.id, kind: "call", priceInr: 499,
        requestedSlot: "Last Saturday 11 AM IST", note: "Walked through the DPIIT recognition steps.",
        status: "completed", createdAt: new Date(now - 5 * day),
      });
      await db.insert(schema.sessions).values({
        mentorUserId: meera.id, requesterUserId: rohan.id, kind: "call", priceInr: 599,
        requestedSlot: "Yesterday 7 PM IST", note: "Career switch discussion — requester did not join.",
        status: "no_show", createdAt: new Date(now - 1 * day),
      });

      // Outcome-verified reviews (demo): each links to a resolved chain.
      if (gst) {
        await db.insert(schema.reviews).values({
          reviewerUserId: aarav.id, revieweeUserId: priya.id, problemId: gst.id, sessionId: null,
          rating: 5,
          body: "Priya's month-by-month GSTR-1 / GSTR-3B checklist removed all the confusion. We filed correctly in the first month itself and the nil-filing rule alone saved us late fees.",
          outcomeLabel: `Helped resolve: ${gst.title}`, isDemo: 1,
        });
      }
      if (customers) {
        await db.insert(schema.reviews).values({
          reviewerUserId: karan.id, revieweeUserId: sneha.id, problemId: customers.id, sessionId: null,
          rating: 5,
          body: "No generic growth advice — a specific Indore plan with shop types, locations and a sale-or-return structure. 14 shops stocked us in two weeks.",
          outcomeLabel: `Helped resolve: ${customers.title}`, isDemo: 1,
        });
      }

      // One upcoming Problem Clinic on Vikram's DPIIT problem: Priya (who
      // responded to it) is the panel; Rohan the mentee observes.
      if (dpiit) {
        const inserted = await db.insert(schema.clinics).values({
          problemId: dpiit.id, hostUserId: vikram.id,
          scheduledAt: new Date(now + 3 * day), seatPriceInr: 499,
          status: "scheduled", isDemo: 1,
        }).returning({ id: schema.clinics.id });
        const clinic = inserted[0];
        if (clinic) {
          await db.insert(schema.clinicPanelists).values({ clinicId: clinic.id, userId: priya.id });
          await db.insert(schema.clinicRegistrations).values({ clinicId: clinic.id, userId: rohan.id });
        }
      }

      await db.insert(schema.meta).values({ key: "demo_seed_v2", value: "1" });
      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),

  // -------------------------------------------------------------------------
  // Demo seed v3 — the V2 DIFFERENTIATOR data (guarded separately by
  // meta.demo_seed_v3). Adds, on the existing demo network: skill vouches
  // between demo members (each for a skill the vouchee actually lists, with
  // a written reason — the same rules the vouch action enforces) and two
  // Trust Shield reports at different SLA stages, so the reporter's
  // dashboard timeline and the demo admin view are populated on first
  // visit. Knowledge Library articles and Smart Matches need no seeding —
  // they are derived live from the resolved demo problems and profiles.
  // -------------------------------------------------------------------------
  seedV2Features: defineAction({
    description: "Seeds the one-time demo data for the v2 differentiators (skill vouches, Trust Shield reports). No-op if already seeded or if the base demo seed has not run.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const flag = await db.select().from(schema.meta).where(eq(schema.meta.key, "demo_seed_v3"));
      if (flag[0]) return { seeded: false };

      const demoUsers = await db.select().from(schema.users).where(eq(schema.users.isDemo, 1));
      const byEmail = new Map(demoUsers.map((u) => [u.email, u]));
      const aarav = byEmail.get("aarav@demo.veripeers.in");
      const priya = byEmail.get("priya@demo.veripeers.in");
      const rohan = byEmail.get("rohan@demo.veripeers.in");
      const sneha = byEmail.get("sneha@demo.veripeers.in");
      const vikram = byEmail.get("vikram@demo.veripeers.in");
      const karan = byEmail.get("karan@demo.veripeers.in");
      const meera = byEmail.get("meera@demo.veripeers.in");
      if (!aarav || !priya || !rohan || !sneha || !vikram || !karan || !meera) {
        return { seeded: false }; // base demo seed has not run yet — try again later
      }
      const now = Date.now();
      const day = 24 * HOUR_MS;

      // --- Demo vouches: skill must come from the vouchee's own list.
      const demoVouches: Array<{ from: number; to: number; skill: string; reason: string; daysAgo: number }> = [
        { from: aarav.id, to: priya.id, skill: "GST filing", reason: "Priya walked me through our first GSTR-1 and GSTR-3B cycle step by step — we filed correctly in month one and avoided the nil-filing late fees.", daysAgo: 5 },
        { from: vikram.id, to: priya.id, skill: "DPIIT recognition", reason: "Her checklist of documents and the write-up advice matched exactly what the portal asked for. No guesswork.", daysAgo: 2 },
        { from: karan.id, to: sneha.id, skill: "First customers", reason: "Sneha's kirana and tea-stall plan got us stocked in 14 shops in two weeks with zero ad spend. Specific, local, and it worked.", daysAgo: 4 },
        { from: aarav.id, to: sneha.id, skill: "WhatsApp sales", reason: "She reviewed our WhatsApp outreach scripts and our reply rate from shopkeepers doubled within a week.", daysAgo: 1 },
        { from: vikram.id, to: meera.id, skill: "Tier-2/3 hiring", reason: "Meera's institute-tie-up approach filled field roles in Warangal that job portals never reached.", daysAgo: 3 },
      ];
      for (const v of demoVouches) {
        await db.insert(schema.vouches).values({
          voucherUserId: v.from,
          voucheeUserId: v.to,
          skill: v.skill,
          reason: v.reason,
          isDemo: 1,
          createdAt: new Date(now - v.daysAgo * day),
        });
      }

      // --- Demo Trust Shield reports: one under review, one received, so
      //     both SLA stages are visible. Reference IDs use the same
      //     meta-counter sequence as live reports.
      const demoSessions = await db.select().from(schema.sessions);
      const noShowSession = demoSessions.find((s) => s.status === "no_show");
      const seqKey = "report_seq";
      const nextRef = async (): Promise<string> => {
        const rows = await db.select().from(schema.meta).where(eq(schema.meta.key, seqKey));
        const next = (rows[0] ? Number.parseInt(rows[0].value, 10) || 0 : 0) + 1;
        if (rows[0]) {
          await db.update(schema.meta).set({ value: String(next) }).where(eq(schema.meta.key, seqKey));
        } else {
          await db.insert(schema.meta).values({ key: seqKey, value: String(next) });
        }
        return `TS-${new Date().getFullYear()}-${String(next).padStart(4, "0")}`;
      };
      if (noShowSession) {
        await db.insert(schema.reports).values({
          referenceId: await nextRef(),
          reporterUserId: rohan.id,
          targetType: "session",
          targetId: noShowSession.id,
          category: "No-show or session dispute",
          description: "Demo report: the session was marked no-show and I want the record reviewed — I had informed the mentor on chat that I would be late.",
          status: "under_review",
          isDemo: 1,
          createdAt: new Date(now - 1 * day),
        });
      }
      await db.insert(schema.reports).values({
        referenceId: await nextRef(),
        reporterUserId: karan.id,
        targetType: "profile",
        targetId: priya.id,
        category: "Something else",
        description: "Demo report: testing the Trust Shield flow — this profile's headline mentions a service I could not find in the mentor offers. Please check.",
        status: "received",
        isDemo: 1,
        createdAt: new Date(now - 2 * HOUR_MS),
      });

      await db.insert(schema.meta).values({ key: "demo_seed_v3", value: "1" });
      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),

  // -------------------------------------------------------------------------
  // Demo seed v4 — the SIMPLE-UX CORE data (edit v6, guarded by
  // meta.demo_seed_v4). Makes brief §B–§E testable on first login:
  //   * demo members' verification status becomes "Verified" (the only
  //     members who may carry that word — new sign-ups are "recorded —
  //     under review");
  //   * one demo DM conversation (Aarav ↔ Priya) with an unread message;
  //   * one demo Problem Room IN PROGRESS: Aarav's co-founder problem,
  //     Sneha's response accepted as an intro here, checklist step 1
  //     ticked, room messages exchanged, outcome not yet confirmed;
  //   * discussion posts in the host-created "Pune SaaS Founders"
  //     community, including one reply.
  // All rows are demo rows (is_demo where the table has the flag) and the
  // UI labels demo content "Demo" as before.
  // -------------------------------------------------------------------------
  seedSimpleUx: defineAction({
    description: "Seeds the one-time demo data for the simple-UX core (demo DMs, an in-progress Problem Room, community discussion posts, demo Verified status). No-op if already seeded or if the base demo seed has not run.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const flag = await db.select().from(schema.meta).where(eq(schema.meta.key, "demo_seed_v4"));
      if (flag[0]) return { seeded: false };

      const demoUsers = await db.select().from(schema.users).where(eq(schema.users.isDemo, 1));
      const byEmail = new Map(demoUsers.map((u) => [u.email, u]));
      const aarav = byEmail.get("aarav@demo.veripeers.in");
      const priya = byEmail.get("priya@demo.veripeers.in");
      const rohan = byEmail.get("rohan@demo.veripeers.in");
      const sneha = byEmail.get("sneha@demo.veripeers.in");
      if (!aarav || !priya || !rohan || !sneha) return { seeded: false };
      const now = Date.now();
      const hour = HOUR_MS;

      // Demo members are the verified examples (brief §B).
      await db
        .update(schema.profiles)
        .set({ verificationStatus: "Verified" })
        .where(inArray(schema.profiles.userId, demoUsers.map((u) => u.id)));

      // --- Demo DM conversation: Aarav (Founder) ↔ Priya (Mentor). The
      //     last message is Priya's and unread, so Aarav's Messages badge
      //     shows 1 the moment he signs in.
      const [ca, cb] = aarav.id < priya.id ? [aarav.id, priya.id] : [priya.id, aarav.id];
      const convRows = await db
        .insert(schema.conversations)
        .values({ userAId: ca, userBId: cb, createdAt: new Date(now - 26 * hour) })
        .returning({ id: schema.conversations.id });
      const conv = convRows[0];
      if (conv) {
        await db.insert(schema.directMessages).values({
          conversationId: conv.id, senderUserId: aarav.id, isRead: 1,
          body: "Hi Priya, thanks for the GST walkthrough last week. One follow-up: for our SaaS invoices to clients outside Maharashtra, do we charge IGST on every invoice?",
          createdAt: new Date(now - 26 * hour),
        });
        await db.insert(schema.directMessages).values({
          conversationId: conv.id, senderUserId: priya.id, isRead: 1,
          body: "Yes — inter-state supply means IGST, and the place of supply for services is the client's state. Keep the client's GSTIN state code on the invoice and GSTR-1 will place it correctly.",
          createdAt: new Date(now - 25 * hour),
        });
        await db.insert(schema.directMessages).values({
          conversationId: conv.id, senderUserId: priya.id, isRead: 0,
          body: "Also — I recorded a short checklist for your first GSTR-1 with out-of-state clients. Tell me in the Problem Room if you want a call this week and we will close the co-founder question too.",
          createdAt: new Date(now - 2 * hour),
        });
      }

      // --- Demo Problem Room (in progress): Aarav's co-founder problem +
      //     Sneha's response. The intro is accepted HERE (this seed), the
      //     problem moves to in_progress, and the room opens with step 1
      //     ticked and a short timeline — outcome deliberately unconfirmed
      //     so a demo user can complete the two-sided confirmation.
      const demoProblems = await db.select().from(schema.problems).where(eq(schema.problems.isDemo, 1));
      const cofounder = demoProblems.find((p) => p.title.startsWith("Looking for a technical co-founder"));
      if (cofounder) {
        const rs = await db
          .select()
          .from(schema.responses)
          .where(and(eq(schema.responses.problemId, cofounder.id), eq(schema.responses.responderUserId, sneha.id)));
        const resp = rs[0];
        if (resp) {
          await db.update(schema.responses).set({ isIntroAccepted: 1 }).where(eq(schema.responses.id, resp.id));
          if (cofounder.status === "open") {
            await db.update(schema.problems).set({ status: "in_progress" }).where(eq(schema.problems.id, cofounder.id));
          }
          const existingRoom = await db
            .select()
            .from(schema.problemRooms)
            .where(eq(schema.problemRooms.responseId, resp.id));
          if (!existingRoom[0]) {
            const roomRows = await db
              .insert(schema.problemRooms)
              .values({
                problemId: cofounder.id,
                responseId: resp.id,
                founderUserId: aarav.id,
                responderUserId: sneha.id,
                observerUserId: rohan.id,
                stepNextDone: 1,
                stepCallDone: 0,
                isDemo: 1,
                lastActorUserId: sneha.id,
                createdAt: new Date(now - 2 * 24 * hour),
                updatedAt: new Date(now - 3 * hour),
              })
              .returning({ id: schema.problemRooms.id });
            const room = roomRows[0];
            if (room) {
              await db.insert(schema.roomMessages).values({
                roomId: room.id, senderUserId: aarav.id,
                body: "Sneha, thanks for the detailed answer. The trial-project idea makes sense — I would rather test working style for a few weekends than do more coffee chats.",
                createdAt: new Date(now - 2 * 24 * hour + hour),
              });
              await db.insert(schema.roomMessages).values({
                roomId: room.id, senderUserId: sneha.id,
                body: "Exactly. Next step we agreed: you post the trial project at the COEP E-Cell meetup this Saturday, I will review the first replies with you on a call Sunday. Tick 'Call done' after that call, then we both confirm the outcome here.",
                createdAt: new Date(now - 3 * hour),
              });
            }
          }
        }
      }

      // --- Community discussion: posts in the host-created "Pune SaaS
      //     Founders" community (host Aarav). Authors are all members of
      //     it (the base seed joins every demo member), and one reply
      //     shows the reply thread working.
      const comms = await db.select().from(schema.communities).where(eq(schema.communities.isDemo, 1));
      const pune = comms.find((c) => c.name === "Pune SaaS Founders");
      if (pune) {
        const p1 = await db
          .insert(schema.communityPosts)
          .values({
            communityId: pune.id, authorUserId: aarav.id, isDemo: 1,
            body: "Welcome to Pune SaaS Founders. One rule here: share what actually worked for you, with numbers if you can. First question — how did you get your first 10 paying customers in Pune?",
            createdAt: new Date(now - 30 * hour),
          })
          .returning({ id: schema.communityPosts.id });
        if (p1[0]) {
          await db.insert(schema.communityPosts).values({
            communityId: pune.id, authorUserId: sneha.id, parentPostId: p1[0].id, isDemo: 1,
            body: "Shopkeeper visits in Kothrud and Baner, stock on sale-or-return. 14 shops in two weeks, 9 reordered. No ads at all.",
            createdAt: new Date(now - 28 * hour),
          });
        }
        await db.insert(schema.communityPosts).values({
          communityId: pune.id, authorUserId: rohan.id, isDemo: 1,
          body: "Student member here, observing and learning. The sale-or-return idea is new to me — is there a standard margin shops expect?",
          createdAt: new Date(now - 5 * hour),
        });
      }

      await db.insert(schema.meta).values({ key: "demo_seed_v4", value: "1" });
      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),

  // -------------------------------------------------------------------------
  // Demo seed v5 — SAFETY examples (guarded by meta.demo_seed_v5). Shows
  // the filter working WITHOUT putting real abusive content anywhere
  // public: two automatic Trust Shield records whose samples are mild
  // placeholders — a fake "earn money fast, pay joining fee" scam and a
  // first message carrying a (masked) phone number + link. These samples
  // appear ONLY in the Trust Shield demo view, exactly like real blocked
  // attempts. No strikes are applied by this seed — the records sit at
  // Received / Under review so the uphold/dismiss path can be tried.
  // -------------------------------------------------------------------------
  seedSafetyDemo: defineAction({
    description: "Seeds two demo Trust Shield records showing blocked attempts (a mild scam placeholder and a masked contact-detail first message). No-op if already seeded or the base demo seed has not run.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const flag = await db.select().from(schema.meta).where(eq(schema.meta.key, "demo_seed_v5"));
      if (flag[0]) return { seeded: false };
      const demoUsers = await db.select().from(schema.users).where(eq(schema.users.isDemo, 1));
      const byEmail = new Map(demoUsers.map((u) => [u.email, u]));
      const rohan = byEmail.get("rohan@demo.veripeers.in");
      const karan = byEmail.get("karan@demo.veripeers.in");
      if (!rohan || !karan) return { seeded: false };
      const now = Date.now();
      await db.insert(schema.reports).values({
        referenceId: await nextReportRef(db),
        reporterUserId: rohan.id,
        targetType: "filter",
        targetId: karan.id,
        targetUserId: karan.id,
        category: "Scam",
        description: "Demo (blocked attempt): a message matching the scam pattern was stopped by the safety filter and never delivered. Shown here only as a blocked example.",
        status: "under_review",
        isAuto: 1,
        isDemo: 1,
        sampleText: "Earn money fast! Work from home — pay a joining fee of ₹999 to start today, guaranteed daily income.",
        createdAt: new Date(now - 5 * HOUR_MS),
      });
      await db.insert(schema.moderationLogs).values({
        actorUserId: karan.id,
        targetUserId: rohan.id,
        kind: "filter_block",
        category: "Scam",
        sampleText: "Earn money fast! Work from home — pay a joining fee of ₹999 to start today, guaranteed daily income.",
        detail: "Demo blocked attempt (seeded example).",
        isDemo: 1,
        createdAt: new Date(now - 5 * HOUR_MS),
      });
      await db.insert(schema.reports).values({
        referenceId: await nextReportRef(db),
        reporterUserId: karan.id,
        targetType: "filter",
        targetId: rohan.id,
        targetUserId: rohan.id,
        category: "Contact details in first message",
        description: "Demo (blocked attempt): a first message containing a phone number and a link was stopped by the contact shield and never delivered. The sender was shown: “Contact details are not allowed in a first message. Build trust inside VeriPeers first.”",
        status: "received",
        isAuto: 1,
        isDemo: 1,
        sampleText: "Hi, call me on 98XXXXXX21 or see my site example-link.com — let us talk outside.",
        createdAt: new Date(now - 2 * HOUR_MS),
      });
      await db.insert(schema.moderationLogs).values({
        actorUserId: rohan.id,
        targetUserId: karan.id,
        kind: "contact_shield",
        category: "Contact details in first message",
        sampleText: "Hi, call me on 98XXXXXX21 or see my site example-link.com — let us talk outside.",
        detail: "Demo blocked attempt (seeded example). No strike — the shield is a warning rule.",
        isDemo: 1,
        createdAt: new Date(now - 2 * HOUR_MS),
      });
      await db.insert(schema.meta).values({ key: "demo_seed_v5", value: "1" });
      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),

  // -------------------------------------------------------------------------
  // Demo seed v6 — COMMUNITY PARTNER example (guarded by
  // meta.demo_seed_v6). Converts the existing demo community "Pune SaaS
  // Founders" (host: Aarav, demo Founder) into a clearly-labelled DEMO
  // Partner Community so the whole partner flow is testable with the demo
  // logins: a working invite code (VP-PUNESF-2026), the Founding tag, an
  // About block, one pinned post, one Announcement, and ONE pending join
  // request (from demo Mentee Ananya, who is taken OUT of the member list
  // for this) waiting in Aarav's "My Partner Community" dashboard queue —
  // sign in as Aarav to approve or reject it. This is a demo example
  // only; real communities become partners solely through the wizard.
  // -------------------------------------------------------------------------
  seedPartnerDemo: defineAction({
    description: "Seeds the one-time demo Partner Community example (converts the demo 'Pune SaaS Founders' community, with a working invite code and a pending join request). No-op if already seeded or the base demo seed has not run.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const flag = await db.select().from(schema.meta).where(eq(schema.meta.key, "demo_seed_v6"));
      if (flag[0]) return { seeded: false };
      const demoUsers = await db.select().from(schema.users).where(eq(schema.users.isDemo, 1));
      const byEmail = new Map(demoUsers.map((u) => [u.email, u]));
      const aarav = byEmail.get("aarav@demo.veripeers.in");
      const ananya = byEmail.get("ananya@demo.veripeers.in");
      if (!aarav || !ananya) return { seeded: false };
      const comms = await db.select().from(schema.communities).where(eq(schema.communities.isDemo, 1));
      const pune = comms.find((c) => c.name === "Pune SaaS Founders");
      if (!pune || pune.isPartner === 1) {
        await db.insert(schema.meta).values({ key: "demo_seed_v6", value: "1" });
        return { seeded: false };
      }
      const now = Date.now();
      const hour = HOUR_MS;
      // Founding tag: computed from the live partner count, same rule as
      // the wizard (under 50 partners at creation time).
      const founding = (await partnerCommunityCount(db)) < 50 ? 1 : 0;
      await db
        .update(schema.communities)
        .set({
          isPartner: 1,
          isFoundingPartner: founding,
          inviteCode: "VP-PUNESF-2026",
          intakeOpen: 0,
          partnerCity: "Pune",
          aboutText:
            "Demo example of a Partner Community. Pune SaaS Founders started as a monthly offline meetup of SaaS founders in Baner and Kothrud — candid conversations about first customers, pricing in rupees and hiring locally. We still meet in person on the first Saturday of every month; this VeriPeers community is where the same group talks between meetups, with verified members only and no spam.",
        })
        .where(eq(schema.communities.id, pune.id));
      // Ananya leaves the member list so her invite-code request can sit
      // in the admin's approval queue as a live, testable example.
      await db
        .delete(schema.communityMembers)
        .where(
          and(
            eq(schema.communityMembers.communityId, pune.id),
            eq(schema.communityMembers.userId, ananya.id),
          ),
        );
      await db.insert(schema.communityJoinRequests).values({
        communityId: pune.id,
        userId: ananya.id,
        viaInvite: 1,
        createdAt: new Date(now - 3 * hour),
      });
      // Pin the host's welcome post (seeded by seedSimpleUx) so the pin
      // is visible, and add one Announcement so members see the format.
      const posts = await db
        .select()
        .from(schema.communityPosts)
        .where(eq(schema.communityPosts.communityId, pune.id))
        .orderBy(schema.communityPosts.createdAt);
      const welcome = posts.find((p) => p.parentPostId == null && p.authorUserId === aarav.id);
      if (welcome) {
        await db.update(schema.communities).set({ pinnedPostId: welcome.id }).where(eq(schema.communities.id, pune.id));
      }
      await db.insert(schema.communityPosts).values({
        communityId: pune.id,
        authorUserId: aarav.id,
        isDemo: 1,
        isAnnouncement: 1,
        body: "Announcement: our next offline meetup is on the first Saturday of next month in Baner — demo day format, three founders show what they shipped. Members here get the details first. (Demo announcement — this community is a demo Partner Community example.)",
        createdAt: new Date(now - 2 * hour),
      });
      await notify(db, aarav.id, `Demo: "Pune SaaS Founders" is now a demo Partner Community and you are its Community Partner Admin. Ananya Iyer's invite-code join request is waiting in your dashboard under "My Partner Community" — approve or reject it to try the flow. Invite code: VP-PUNESF-2026.`);
      await db.insert(schema.meta).values({ key: "demo_seed_v6", value: "1" });
      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),

  /**
   * DEMO SEED v8 — COMMUNITY MAGNET examples (guarded by
   * meta.demo_seed_v8). Makes the federation layer testable with the
   * demo logins, all clearly labelled demo:
   *   · "Pune SaaS Founders" gains two chapters (Pune — Lead Sneha,
   *     Bengaluru — Lead Priya), a Moderator (Rohan), sponsor opt-in, a
   *     founding year, one proposed sponsorship (Vikram, as an outside
   *     founder-sponsor) waiting in Director Aarav's inbox, one PAID
   *     sponsorship (Karan) so the community fund shows a real balance,
   *     and a community-hosted clinic at a 10% community share with two
   *     seats sold — the fund's second credit line.
   *   · A demo E-Cell community ("Demo College E-Cell", Director Meera,
   *     Rohan + Ananya as members) so the Problem League has a row.
   *   · A demo corporate community ("DemoCorp Alumni & Builders",
   *     Director Vikram) with one open client-board requirement and one
   *     pending talent request (Vikram → Sneha) in Sneha's dashboard.
   * No real community (411 Founders Club, eChai, Rize, T-Hub…) is named
   * or pre-listed anywhere — the demo names are generic on purpose.
   */
  seedCommunityMagnet: defineAction({
    description: "Seeds the one-time demo Community Magnet examples (chapters, roles, sponsorships, community fund, demo E-Cell + corporate communities). No-op if already seeded or the base demo seed has not run.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const flag = await db.select().from(schema.meta).where(eq(schema.meta.key, "demo_seed_v8"));
      if (flag[0]) return { seeded: false };
      const demoUsers = await db.select().from(schema.users).where(eq(schema.users.isDemo, 1));
      const byEmail = new Map(demoUsers.map((u) => [u.email, u]));
      const aarav = byEmail.get("aarav@demo.veripeers.in");
      const sneha = byEmail.get("sneha@demo.veripeers.in");
      const priya = byEmail.get("priya@demo.veripeers.in");
      const rohan = byEmail.get("rohan@demo.veripeers.in");
      const ananya = byEmail.get("ananya@demo.veripeers.in");
      const vikram = byEmail.get("vikram@demo.veripeers.in");
      const karan = byEmail.get("karan@demo.veripeers.in");
      const meera = byEmail.get("meera@demo.veripeers.in");
      if (!aarav || !sneha || !priya || !rohan || !ananya || !vikram || !karan || !meera) return { seeded: false };
      const comms = await db.select().from(schema.communities).where(eq(schema.communities.isDemo, 1));
      const pune = comms.find((c) => c.name === "Pune SaaS Founders" && c.isPartner === 1);
      if (!pune) {
        // The partner seed has not converted it yet — try again next load.
        return { seeded: false };
      }
      const now = Date.now();
      const hour = HOUR_MS;
      const day = 24 * hour;

      // --- Pune SaaS Founders: chapters, team, sponsor opt-in ---------
      await db
        .update(schema.communities)
        .set({ sponsorOptIn: 1, foundedYear: 2023 })
        .where(eq(schema.communities.id, pune.id));
      const memberIds = async (userId: number) => {
        const rows = await db
          .select()
          .from(schema.communityMembers)
          .where(
            and(eq(schema.communityMembers.communityId, pune.id), eq(schema.communityMembers.userId, userId)),
          );
        return rows[0];
      };
      // Priya (Bengaluru) joins the community so she can lead its
      // Bengaluru chapter; membership is what a Lead is appointed from.
      if (!(await memberIds(priya.id))) {
        await db.insert(schema.communityMembers).values({ communityId: pune.id, userId: priya.id, viaInvite: 0 });
      }
      const mkChapter = async (name: string, city: string, lead: UserRow) => {
        const inserted = await db
          .insert(schema.communityChapters)
          .values({ communityId: pune.id, name, city, leadUserId: lead.id, isDemo: 1, createdAt: new Date(now - 20 * day) })
          .returning({ id: schema.communityChapters.id });
        const row = inserted[0];
        if (!row) return null;
        await db.insert(schema.communityRoles).values({
          communityId: pune.id, userId: lead.id, role: "ChapterLead", chapterId: row.id,
          createdAt: new Date(now - 20 * day),
        });
        return row.id;
      };
      const puneChapterId = await mkChapter("Pune Chapter", "Pune", sneha);
      const blrChapterId = await mkChapter("Bengaluru Chapter", "Bengaluru", priya);
      // Place members in chapters: Sneha + Rohan in Pune, Priya in Bengaluru.
      const place = async (userId: number, chapterId: number | null) => {
        if (!chapterId) return;
        await db
          .update(schema.communityMembers)
          .set({ chapterId })
          .where(
            and(eq(schema.communityMembers.communityId, pune.id), eq(schema.communityMembers.userId, userId)),
          );
      };
      await place(sneha.id, puneChapterId);
      await place(rohan.id, puneChapterId);
      await place(priya.id, blrChapterId);
      // Rohan is also a (community-wide) Moderator — the third role.
      await db.insert(schema.communityRoles).values({
        communityId: pune.id, userId: rohan.id, role: "Moderator", chapterId: null,
        createdAt: new Date(now - 19 * day),
      });

      // --- Sponsorships: one proposed (inbox), one paid (fund) --------
      await db.insert(schema.sponsorshipProposals).values({
        communityId: pune.id,
        sponsorUserId: vikram.id,
        companyName: "Rao HomeCare Services (demo sponsor)",
        amountInr: 25000,
        deliverables: "Logo on the next two monthly meetup banners and standees, plus a 10-minute demo slot for our home-diagnostics app at one meetup. (Demo proposal — shown so the Director's sponsorship inbox is testable.)",
        datesText: "The next two monthly meetups (first Saturdays)",
        status: "proposed",
        isDemo: 1,
        createdAt: new Date(now - 5 * hour),
        updatedAt: new Date(now - 5 * hour),
      });
      await db.insert(schema.sponsorshipProposals).values({
        communityId: pune.id,
        sponsorUserId: karan.id,
        companyName: "Singh Snacks (demo sponsor)",
        amountInr: 10000,
        deliverables: "Snack tasting table at the December meetup and our logo on the meetup recap post. (Demo deal — already paid, so the community fund shows a real sponsorship credit.)",
        datesText: "December monthly meetup",
        status: "paid",
        agreedAmountInr: 10000,
        paidAt: new Date(now - 2 * day),
        isDemo: 1,
        createdAt: new Date(now - 4 * day),
        updatedAt: new Date(now - 2 * day),
      });

      // --- A community-hosted clinic at a 10% community share ---------
      const clinicProblem = await db
        .insert(schema.problems)
        .values({
          authorUserId: aarav.id,
          title: "Annual vs monthly pricing for kirana SaaS — what actually converts?",
          sector: "SaaS",
          stage: "Revenue",
          description: "Our kirana-store billing SaaS charges monthly today. Retailers ask for a discount on annual plans, but I am not sure annual pricing helps cash flow enough to justify it at our size. Founders who have tried both: what converted, what churned, and what would you do at 40 paying stores? (Demo problem — it hosts the demo community clinic.)",
          isDemo: 1,
          createdAt: new Date(now - 3 * day),
        })
        .returning({ id: schema.problems.id });
      const clinicProblemRow = clinicProblem[0];
      if (clinicProblemRow) {
        const resp = await db
          .insert(schema.responses)
          .values({
            problemId: clinicProblemRow.id,
            responderUserId: sneha.id,
            body: "We moved to annual-with-a-discount only after 100 stores. Before that, monthly kept churn honest — you hear about problems in week 2, not month 11. Happy to walk through our numbers on a clinic panel. (Demo response.)",
            isIntroAccepted: 1,
            createdAt: new Date(now - 2 * day),
          })
          .returning({ id: schema.responses.id });
        void resp;
        const clinicIns = await db
          .insert(schema.clinics)
          .values({
            problemId: clinicProblemRow.id,
            hostUserId: aarav.id,
            scheduledAt: new Date(now + 6 * day),
            seatPriceInr: 499,
            communityId: pune.id,
            communitySharePct: 10,
            isDemo: 1,
            createdAt: new Date(now - 1 * day),
          })
          .returning({ id: schema.clinics.id });
        const clinicRow = clinicIns[0];
        if (clinicRow) {
          await db.insert(schema.clinicPanelists).values({ clinicId: clinicRow.id, userId: sneha.id });
          // Two seats sold: Rohan + Ananya observe. Fund credit:
          // 2 × round(₹499 × 10%) = 2 × ₹50 = ₹100.
          await db.insert(schema.clinicRegistrations).values({ clinicId: clinicRow.id, userId: rohan.id, registeredAt: new Date(now - 20 * hour) });
          await db.insert(schema.clinicRegistrations).values({ clinicId: clinicRow.id, userId: ananya.id, registeredAt: new Date(now - 18 * hour) });
        }
      }

      // --- Demo E-Cell community (Problem League) ----------------------
      const ecellIns = await db
        .insert(schema.communities)
        .values({
          name: "Demo College E-Cell",
          description: "Demo example of an E-Cell Partner Community: a college entrepreneurship cell whose student organisers run clinics and founder meetups on campus. Shown so the E-Cell Problem League and the Director tools are testable — a real E-Cell joins only when its own lead creates it here.",
          sector: "EdTech",
          kind: "specialised",
          allowedRolesJson: JSON.stringify(["Founder", "Mentor", "Mentee"]),
          creatorUserId: meera.id,
          isPartner: 1,
          isFoundingPartner: (await partnerCommunityCount(db)) < 50 ? 1 : 0,
          aboutText: "Demo E-Cell: a campus entrepreneurship cell (this is a demo example, not a real college). The cell runs monthly founder talks and a campus problem clinic each semester.",
          partnerCity: "Pune",
          inviteCode: "VP-ECELL-2026",
          intakeOpen: 0,
          track: "ecell",
          foundedYear: 2021,
          isDemo: 1,
          createdAt: new Date(now - 30 * day),
        })
        .returning({ id: schema.communities.id });
      const ecell = ecellIns[0];
      if (ecell) {
        await db.insert(schema.communityMembers).values({ communityId: ecell.id, userId: meera.id, viaInvite: 0, joinedAt: new Date(now - 30 * day) });
        await db.insert(schema.communityMembers).values({ communityId: ecell.id, userId: rohan.id, viaInvite: 1, joinedAt: new Date(now - 28 * day) });
        await db.insert(schema.communityMembers).values({ communityId: ecell.id, userId: ananya.id, viaInvite: 1, joinedAt: new Date(now - 27 * day) });
      }

      // --- Demo corporate community (client board + talent window) ----
      const corpIns = await db
        .insert(schema.communities)
        .values({
          name: "DemoCorp Alumni & Builders",
          description: "Demo example of a Corporate Community: a company's alumni and builder network. The company posts real requirements on the client board; employees and alumni explore the wider verified network and its mentors. Demo only — a real company community is created by its own admin.",
          sector: "SaaS",
          kind: "specialised",
          allowedRolesJson: JSON.stringify(["Founder", "Mentor", "Mentee"]),
          creatorUserId: vikram.id,
          isPartner: 1,
          isFoundingPartner: (await partnerCommunityCount(db)) < 50 ? 1 : 0,
          aboutText: "Demo corporate community (not a real company). Used to demonstrate the client board and the consent-based talent window.",
          partnerCity: "Hyderabad",
          inviteCode: "VP-CORP-2026",
          intakeOpen: 0,
          track: "corporate",
          foundedYear: 2019,
          isDemo: 1,
          createdAt: new Date(now - 25 * day),
        })
        .returning({ id: schema.communities.id });
      const corp = corpIns[0];
      if (corp) {
        await db.insert(schema.communityMembers).values({ communityId: corp.id, userId: vikram.id, viaInvite: 0, joinedAt: new Date(now - 25 * day) });
        await db.insert(schema.communityMembers).values({ communityId: corp.id, userId: karan.id, viaInvite: 1, joinedAt: new Date(now - 24 * day) });
        await db.insert(schema.communityMembers).values({ communityId: corp.id, userId: sneha.id, viaInvite: 1, joinedAt: new Date(now - 23 * day) });
        await db.insert(schema.corporateClientRequests).values({
          communityId: corp.id,
          authorUserId: vikram.id,
          title: "Need a WhatsApp ordering flow for our home-care bookings",
          description: "Our coordinators take bookings on phone calls today. We want a simple WhatsApp-based booking and reminder flow for patients' families in Hyderabad — no app download. Looking for a verified founder who has built WhatsApp commerce flows before. (Demo requirement — posted so the client board is testable.)",
          isDemo: 1,
          createdAt: new Date(now - 8 * hour),
        });
        await db.insert(schema.talentRequests).values({
          communityId: corp.id,
          requesterUserId: vikram.id,
          targetUserId: sneha.id,
          purpose: "We are exploring a growth-mentoring engagement for our field teams and would like to see your full profile before we talk. (Demo talent request — nothing is shared unless Sneha approves.)",
          isDemo: 1,
          createdAt: new Date(now - 6 * hour),
        });
      }

      await notify(db, aarav.id, `Demo: "Pune SaaS Founders" now shows the Community Magnet layer — you are its Community Director. It has two chapters (Pune led by Sneha, Bengaluru led by Priya), Rohan as Moderator, a sponsorship proposal waiting in your Director tools, and a community fund with a real balance from a paid demo sponsorship and your community-hosted clinic (10% share). Open your dashboard, under "My Partner Community".`);
      await notify(db, sneha.id, `Demo: you are the Chapter Lead of the Pune Chapter in "Pune SaaS Founders", and a talent-window request from a demo corporate community is waiting in your dashboard — nothing is shared unless you approve it.`);
      await db.insert(schema.meta).values({ key: "demo_seed_v8", value: "1" });
      ctx.invalidateQueries();
      return { seeded: true };
    },
  }),
} satisfies ActionsModule;
