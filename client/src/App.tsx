// ============================================================================
// VeriPeers — client application (single-page React app)
// ============================================================================
// MODULE MAP (for VeriPeers developers)
// --------------------------------------
// This file is the whole UI, organised in sections:
//   0. Constants & types — sectors, cities, stages used by every form.
//   1. Small components  — badges, the VPID card + QR-style code, member and
//                          problem cards (shared by several views).
//   2. Views             — Home (SIMPLE, edit v6: plain hero, the 3 big
//                          actions, Today box, the real pain in plain
//                          words, Trust & Outcomes, today's problems),
//                          Problems (3-step post wizard), Problem detail
//                          (progress tracker, Matched-for-you, intro →
//                          Problem Room, outcome, clinic conversion,
//                          reviews), Discover (directory; the "Mentors"
//                          nav item is this view preset to Mentors),
//                          Profile (Outcome Record, Accountability, Help
//                          Score, Verification Receipt, vouches, verified
//                          reviews, Message button), Communities (3-step
//                          create wizard), Community detail (host + VPID,
//                          discussion with posts/replies, members),
//                          Messages + Chat (1:1 DMs, unread badges, safety
//                          line + Report in-chat), Room (Problem Room:
//                          checklist, two-sided outcome confirmation,
//                          timeline, observer), More (everything secondary:
//                          Clinics, Leaderboard, Library, Sessions, Verify,
//                          Trust Shield, Dashboard), Clinics, Clinic
//                          detail, Leaderboard, Library + Article, Sessions
//                          (booking), Verify, Trust, Auth (3-step sign-up +
//                          verification wizard), Dashboard (Today box, My
//                          Problem Rooms, Help Streak, Share Kit, reports).
//
// SIMPLE-UX RULE (edit v6): the main nav is exactly 5 items — Home,
// Problems, Mentors, Communities, Messages — plus "More". Every main flow
// is a step wizard (StepBar) with one thing per step and plain labels
// ("Post problem", "Send message", "Join community"). If you add a view,
// it goes under More, not the main nav.
//
// DIFFERENTIATORS (see server/src/actions.ts §9 and §11 for the data
// rules): the Outcome Graph, Verification Receipt, anonymous ask / verified
// answer, Accountability metrics, Help Score, Problem Clinics,
// outcome-verified reviews, Knowledge Library, Smart Matching, skill
// Vouches, the Daily Return panel and Trust Shield are all rendered from
// computed server data — the client never invents a reputation number.
//
// VISUAL SYSTEM (theme.css): deep navy + white, gold (--accent-2) ONLY for
// verified ticks and Help Score, 16px card radii (--radius), soft shadows
// with hover lift (.vp-card), glassy sticky header, skeleton loading
// (.vp-skeleton), toast confirmations (.vp-toast) and a 3D-flipping VPID
// card (.vp-flip). Motion honours prefers-reduced-motion.
//   3. App shell         — navigation, session state, demo-seed trigger.
//
// SESSION STATE: sign-in returns the member object from the server; we keep
// it in localStorage ("vp_user") so a refresh stays signed in. All data
// itself always comes from server actions via react-query — localStorage
// only remembers WHO is signed in (MVP auth, see server/src/actions.ts).
//
// CLAIMS DISCIPLINE: copy here follows the strategy audit — no "DPIIT
// Verified", no cryptographic/unforgeable wording, no partner-acceptance
// claims (no partner is ever said to accept a VPID). Partners named in
// the UI are exactly the four in PARTNERS below (GoDaddy, Razorpay,
// HubSpot for Startups, E-Cell MESWCOE), always with benefits "as per
// partner terms" and never with invented credits or discount amounts.
// ============================================================================

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "./safe-area";
import { actionFields } from "./fields";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

// Form limits come from the server action schemas (single source of truth).
const FIELDS = actionFields<typeof Actions>();

// ---------------------------------------------------------------------------
// 0. Constants & types
// ---------------------------------------------------------------------------

// Sectors Indian founders on this platform actually work in.
const SECTORS = [
  "SaaS", "FinTech", "EdTech", "HealthTech", "D2C / Consumer", "AgriTech",
  "Logistics", "HRTech", "E-commerce", "AI / DeepTech", "Manufacturing", "Other",
];

// Indian cities for the directory filter — metros plus Tier-2 hubs.
const CITIES = [
  "Pune", "Mumbai", "Bengaluru", "Delhi", "Hyderabad", "Chennai", "Kolkata",
  "Ahmedabad", "Indore", "Jaipur", "Kochi", "Coimbatore", "Lucknow", "Nagpur", "Remote (India)",
];

const STAGES = ["Idea", "Pre-revenue", "Revenue", "Growth"] as const;
const ROLES = ["Founder", "Mentor", "Mentee"] as const;

type Member = ApiResponse<typeof api, "signIn">["user"];
type Problem = ApiResponse<typeof api, "listProblems">["problems"][number];
type MemberStats = NonNullable<ApiResponse<typeof api, "getProfile">["stats"]>;
type ReceiptEntry = ApiResponse<typeof api, "verifyVpid">["receipt"][number];
type Review = ApiResponse<typeof api, "getProfile">["reviews"][number];
type Clinic = ApiResponse<typeof api, "listClinics">["clinics"][number];
// V2 differentiator payload types (server/src/actions.ts §11).
type TodayData = ApiResponse<typeof api, "getToday">;
type MatchItem = ApiResponse<typeof api, "getMatches">["matches"][number];
type View =
  | "home" | "problems" | "problem" | "discover" | "profile" | "communities"
  | "community" | "clinics" | "clinic" | "leaderboard" | "sessions"
  | "library" | "article" | "trust"
  | "verify" | "dashboard" | "auth"
  // Professional Safety (safety edit): the plain-language rules page.
  | "rules"
  // Partners page (safety v2 edit): the four partners, text cards only.
  | "partners"
  // Production hardening + business ethics (this edit): the plain-language
  // legal/trust pages — Our Ethics, Privacy, Terms, Cookies, Grievance,
  // Verification standard (compliance) — and the For Developers handover
  // page. All are linked from the footer.
  | "ethics" | "privacy" | "terms" | "cookies" | "grievance" | "compliance" | "developers"
  // Simple-UX core (edit v6): Messages (main nav), one 1:1 chat, one
  // Problem Room, and the "More" page that holds everything secondary.
  | "messages" | "chat" | "room" | "more"
  // Admin Panel (admin edit): staff-only page — verification approvals,
  // Trust Shield decisions, suspend/reinstate, partner badge removal.
  // The view is only reachable when signed in with the Admin account,
  // and every action behind it re-checks the role on the server (§17).
  | "admin"
  // Community Magnet (magnet edit): the Verified Community Seal page,
  // the Sponsorship Marketplace, and the E-Cell Problem League — the
  // public faces of the federation layer (§18 in actions.ts).
  | "seal" | "sponsors" | "league";

const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  not_resolved: "Not resolved",
  requested: "Requested",
  accepted: "Accepted",
  declined: "Declined",
  completed: "Completed",
  no_show: "No-show",
  scheduled: "Scheduled",
  cancelled: "Cancelled",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
function inr(n: number | null): string {
  return n == null ? "—" : `₹${n.toLocaleString("en-IN")}`;
}
/** Hours → human label for response-time stats ("9h", "2.5 days"). */
function fmtHours(h: number | null): string {
  if (h == null) return "—";
  if (h < 24) return `${h}h`;
  return `${Math.round((h / 24) * 10) / 10} days`;
}
function pct(n: number | null): string {
  return n == null ? "—" : `${n}%`;
}

// ---------------------------------------------------------------------------
// 1. Small components
// ---------------------------------------------------------------------------

function DemoTag() {
  return (
    <span className="inline-block rounded bg-[var(--warn-bg)] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[var(--gold-deep)] uppercase">
      Demo
    </span>
  );
}

/** Verified tick — the gold badge is reserved for exactly this (and the
 *  Help Score). Shown beside a name wherever the member's VPID stands
 *  behind what they say. */
function VerifiedTick({ name }: { name: string }) {
  return (
    <span
      role="img"
      aria-label={`${name} holds a verified VPID`}
      title="Verified VPID"
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-2)] text-[10px] font-extrabold text-white"
    >
      ✓
    </span>
  );
}

/** Sector / city chip — the scannable metadata used on directory, problem,
 *  clinic and library cards. */
function MetaChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--navy)]">
      {children}
    </span>
  );
}

/**
 * Animated count-up for headline stats (Trust & Outcomes). Animates once
 * when the value first arrives; reduced-motion users get the final value
 * immediately. The formatter decides the display (%, hours, plain number).
 */
function CountUp({ value, format = (n) => String(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 900;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      // Clamp into [0, value]: if a browser's rAF clock ever disagrees
      // with performance.now() (seen in a headless test browser, where
      // the hero counters rendered as huge negative numbers), the eased
      // value can go far outside the range — the counter must still
      // only ever show a number between zero and the real count.
      setDisplay(Math.max(0, Math.min(value, value * eased)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(display)}</>;
}

/** Skeleton loading cards — shimmer placeholders shaped like the real
 *  cards, so loading never jumps the layout. */
function SkeletonCards({ count = 3, tall = false }: { count?: number; tall?: boolean }) {
  return (
    <div className="space-y-3" aria-label="Loading" role="status">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
          <div className="vp-skeleton h-4 w-2/5" />
          <div className={`vp-skeleton mt-3 ${tall ? "h-20" : "h-4"} w-full`} />
          <div className="vp-skeleton mt-3 h-4 w-3/5" />
        </div>
      ))}
    </div>
  );
}

function RoleBadge({ role }: { role: string }) {
  return (
    <span className="inline-block rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--navy)]">
      {role}
    </span>
  );
}

/** Partner Community badge (partner edit) — gold, because a Partner
 *  Community is a verified trust mark: an existing real-world community
 *  whose admin brought it onto VeriPeers through the partner flow. Shown
 *  everywhere the community appears (cards, page header, dashboard). */
function PartnerBadge() {
  return (
    <span className="inline-block rounded-full bg-[var(--accent-2)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white uppercase">
      Partner Community
    </span>
  );
}

/** Founding Community Partner tag (partner edit) — shown only on partner
 *  communities created while the total partner count was under 50. The
 *  flag is computed server-side from the real table at creation time. */
function FoundingTag() {
  return (
    <span className="inline-block rounded-full bg-[var(--warn-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--gold-deep)] ring-1 ring-[var(--accent-2)]/50">
      Founding Community Partner
    </span>
  );
}

/** PREMIUM BADGE (magnet edit) — the Director identity the founder
 *  decided: the real head of an onboarded community (an E-Cell
 *  President, a T-Hub-style Director, a club admin) becomes its Director
 *  on VeriPeers and carries this PREMIUM BADGE on the SAME VPID inside
 *  the app (no second identity), shown wherever they act for their
 *  community — profile, Verify page, community page, announcements.
 *  Gold, because the Director is the community's verified leader. */
function DirectorBadge({ communityName }: { communityName?: string }) {
  return (
    <span className="inline-block rounded-full bg-[var(--accent-2)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white uppercase">
      ★ Premium Badge{communityName ? ` · Director — ${communityName}` : " · Community Director"}
    </span>
  );
}

/** Chapter Lead / Moderator badges (magnet edit) — the appointed team
 *  roles, visibly below the Director in the ladder: navy for a Lead,
 *  quiet tint for a Moderator. */
function ChapterLeadBadge({ chapterName }: { chapterName?: string }) {
  return (
    <span className="inline-block rounded-full bg-[var(--navy)] px-2 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase">
      Chapter Lead{chapterName ? ` — ${chapterName}` : ""}
    </span>
  );
}
function ModeratorBadge() {
  return (
    <span className="inline-block rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-bold tracking-wide text-[var(--navy)] uppercase ring-1 ring-[var(--border)]">
      Moderator
    </span>
  );
}

/** Federation track tag (magnet edit) — E-Cell and Corporate Partner
 *  Communities carry their track openly; the general community track
 *  needs no tag (Partner Community already says it). */
function TrackTag({ track }: { track: string }) {
  if (track === "ecell") {
    return (
      <span className="inline-block rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-[var(--navy)] uppercase ring-1 ring-[var(--navy)]/25">
        E-Cell Community
      </span>
    );
  }
  if (track === "corporate") {
    return (
      <span className="inline-block rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-[var(--navy)] uppercase ring-1 ring-[var(--navy)]/25">
        Corporate Community
      </span>
    );
  }
  return null;
}

/** THE GOLD DIRECTOR CARD (magnet edit) — the shareable image of the
 *  Director identity: the SAME VPID as the member's normal card, on a
 *  gold-edged premium card that names the community they direct and
 *  carries the Premium Badge. This is what a Director posts on
 *  LinkedIn/WhatsApp; the in-app identity stays the one VPID with the
 *  Premium Badge. Includes a copyable share text (honest wording — no
 *  claims beyond the community and the VPID). */
function GoldDirectorCard({ member, communityName, toast }: { member: Member; communityName: string; toast: (msg: string) => void }) {
  const shareText = `I hold the Premium Badge as Community Director of ${communityName} on VeriPeers. My community keeps its own name and identity — VeriPeers gives us verified members, sponsors and mentors. Verify my VPID: ${member.vpid}`;
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-card)] ring-2 ring-[var(--accent-2)]">
      <div className="h-2 bg-gradient-to-r from-[var(--accent-2)] via-[#e6cf8f] to-[var(--accent-2)]" />
      <div className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.18em] text-[var(--gold-deep)] uppercase">VeriPeers · Premium Badge · Community Director</p>
          <p className="mt-1 flex items-center gap-1.5 truncate text-lg font-extrabold text-[var(--navy)]">
            {member.name} <VerifiedTick name={member.name} />
          </p>
          <p className="text-sm leading-snug font-semibold text-[var(--text)]">Community Director — {communityName}</p>
          <p className="mt-1 text-xs text-[var(--dim)]">Hosted on VeriPeers · the community's own identity leads</p>
          <p className="mt-3 font-mono text-sm font-bold tracking-wide text-[var(--navy)]">{member.vpid}</p>
          <p className="text-xs text-[var(--dim)]">{member.city} · {member.verificationStatus}</p>
        </div>
        <div className="shrink-0 text-center">
          <QrPattern value={member.vpid} />
          <p className="mt-1 text-[9px] font-semibold tracking-wide text-[var(--dim)] uppercase">Scan / enter VPID to verify</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-2">
        <p className="text-[11px] text-[var(--dim)]">One identity: this is the Director's shareable card — the same VPID as their member card.</p>
        <button
          type="button"
          className="btn btn-soft btn-sm"
          aria-label={`Copy the Director share text for ${communityName}`}
          onClick={() => {
            void copyText(shareText).then((ok) => toast(ok ? "Director share text copied — paste it into LinkedIn or WhatsApp." : "Copy did not work on this device — long-press the card text to copy it."));
          }}
        >
          Copy share text
        </button>
      </div>
    </div>
  );
}

/** Three-way clinic split line (magnet edit) — for a community-hosted
 *  clinic: seat price → host / community fund / VeriPeers, with the
 *  Director-set community share named. The classic two-way PriceSplit
 *  stays for everything else. */
function ClinicSplitLine({ clinic }: { clinic: Clinic }) {
  if (!clinic.communityId || clinic.communitySharePct <= 0) {
    return <PriceSplit price={clinic.seatPriceInr} pct={clinic.commissionPct} receiver="the host" className="mt-1.5" />;
  }
  return (
    <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
      Seat {inr(clinic.seatPriceInr)} → host {inr(clinic.hostGetsInr)} · {clinic.communityName} fund {inr(clinic.communityGetsInr)} ({clinic.communitySharePct}%, set by the Director) · VeriPeers {inr(clinic.veripeersKeepsInr)} (10%). No hidden charges — the split is locked when the clinic is created.
    </p>
  );
}

/** Status pill — ONE disciplined palette for every lifecycle state in the
 *  product: navy tint = active/neutral, gold tint = waiting/in progress,
 *  muted sage = resolved/completed, muted clay = declined/failed, grey =
 *  cancelled. No raw Tailwind palette colours anywhere else either. */
function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    open: "bg-[var(--navy-soft)] text-[var(--navy)] ring-[var(--border)]",
    in_progress: "bg-[var(--warn-bg)] text-[var(--gold-deep)] ring-[var(--accent-2)]/40",
    resolved: "bg-[var(--ok-bg)] text-[var(--ok)] ring-[var(--ok-ring)]",
    not_resolved: "bg-[var(--bad-bg)] text-[var(--bad)] ring-[var(--bad-ring)]",
    requested: "bg-[var(--warn-bg)] text-[var(--gold-deep)] ring-[var(--accent-2)]/40",
    accepted: "bg-[var(--navy-soft)] text-[var(--navy)] ring-[var(--border)]",
    declined: "bg-[var(--bad-bg)] text-[var(--bad)] ring-[var(--bad-ring)]",
    completed: "bg-[var(--ok-bg)] text-[var(--ok)] ring-[var(--ok-ring)]",
    no_show: "bg-[var(--bad-bg)] text-[var(--bad)] ring-[var(--bad-ring)]",
    scheduled: "bg-[var(--navy-soft)] text-[var(--navy)] ring-[var(--border)]",
    cancelled: "bg-[var(--surface-2)] text-[var(--dim)] ring-[var(--border)]",
  };
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${styles[status] ?? "bg-[var(--surface-2)] text-[var(--dim)] ring-[var(--border)]"}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

function Initials({ name, size = 40 }: { name: string; size?: number }) {
  const parts = name.trim().split(/\s+/);
  const text = ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full bg-[var(--navy)] font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {text}
    </span>
  );
}

/**
 * QR-style code: a deterministic finder-pattern grid derived from the VPID
 * string. It visually encodes the VPID on the card; the public verification
 * URL is printed under the card. (A production build can swap this for a
 * real QR encoder pointing at the same URL — the layout does not change.)
 */
function QrPattern({ value, size = 84 }: { value: string; size?: number }) {
  const cells = 21;
  let seed = 0;
  for (const ch of value) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return seed / 4294967296;
  };
  const grid: boolean[] = [];
  for (let i = 0; i < cells * cells; i++) grid.push(rand() > 0.52);
  const inFinder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x >= cells - 8 && y < 8) || (x < 8 && y >= cells - 8);
  const finderOn = (x: number, y: number) => {
    const lx = x >= cells - 8 ? x - (cells - 7) : x;
    const ly = y >= cells - 8 ? y - (cells - 7) : y;
    if (lx === 7 || ly === 7) return false;
    if (lx === 0 || lx === 6 || ly === 0 || ly === 6) return true;
    return lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
  };
  const cell = size / cells;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR-style code for ${value}`} className="rounded bg-white ring-1 ring-[var(--border)]">
      {grid.map((on, i) => {
        const x = i % cells;
        const y = Math.floor(i / cells);
        const fill = inFinder(x, y) ? finderOn(x, y) : on;
        return fill ? <rect key={i} x={x * cell} y={y * cell} width={cell} height={cell} fill="#0b2340" /> : null;
      })}
    </svg>
  );
}

/**
 * The VPID card — premium white card, deep navy ink, gold foil rule, and a
 * 3D FLIP: front = identity (name, VPID, role, QR-style code); back = the
 * verification receipt summary — what was checked AND, in full, what was
 * NOT checked. Flip by click or keyboard (Enter/Space). Pass `receipt`
 * where the full receipt is loaded (Verify page, Profile, Dashboard) for
 * the detailed back; without it the back shows the status summary and
 * points to the Verify page. The QR-style code encodes the VPID; the
 * public verification instruction sits under it.
 */
function VpidCard({ member, receipt }: { member: Member; receipt?: ReceiptEntry[] }) {
  const [flipped, setFlipped] = useState(false);
  const checked = (receipt ?? []).filter((r) => r.status === "Recorded");
  const notChecked = (receipt ?? []).filter((r) => r.status !== "Recorded");
  const toggle = () => setFlipped((f) => !f);
  return (
    <div className={`vp-flip w-full min-w-0 ${flipped ? "is-flipped" : ""}`}>
      <div
        className="vp-flip-inner w-full min-w-0 cursor-pointer"
        role="button"
        tabIndex={0}
        aria-label={`VPID card for ${member.name}. Activate to ${flipped ? "see the identity side" : "flip and see the verification receipt summary"}.`}
        aria-pressed={flipped}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
        }}
      >
        {/* FRONT — identity */}
        <div className="vp-flip-face overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]">
          <div className="h-1.5 bg-gradient-to-r from-[var(--navy)] via-[var(--accent-2)] to-[var(--navy)]" />
          <div className="flex items-start justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.18em] text-[var(--dim)] uppercase">VeriPeers · Professional Identity</p>
              <p className="mt-1 flex items-center gap-1.5 truncate text-lg font-extrabold text-[var(--navy)]">
                {member.name} <VerifiedTick name={member.name} />
              </p>
              <p className="text-sm leading-snug break-words text-[var(--dim)]">{member.headline || member.role}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <RoleBadge role={member.role} />
                {member.isDemo && <DemoTag />}
                <HelpScoreChip score={member.helpScore} />
              </div>
              <p className="mt-3 font-mono text-sm font-bold tracking-wide text-[var(--navy)]">{member.vpid}</p>
              <p className="text-xs text-[var(--dim)]">
                {member.city}{member.sector ? ` · ${member.sector}` : ""} · Verified {fmtDate(member.verifiedAt)}
              </p>
            </div>
            <div className="shrink-0 text-center">
              <QrPattern value={member.vpid} />
              <p className="mt-1 text-[9px] font-semibold tracking-wide text-[var(--dim)] uppercase">Scan / enter VPID to verify</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border)] px-4 py-2">
            <p className="min-w-0 text-[11px] text-[var(--dim)]">
              Status: <span className="font-semibold text-[var(--navy)]">{member.verificationStatus}</span>
            </p>
            <p className="text-[11px] font-bold whitespace-nowrap text-[var(--navy)]">Flip for receipt ↻</p>
          </div>
        </div>
        {/* BACK — verification receipt summary */}
        <div className="vp-flip-face vp-flip-back overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]">
          <div className="h-1.5 bg-gradient-to-r from-[var(--navy)] via-[var(--accent-2)] to-[var(--navy)]" />
          <div className="p-4">
            <p className="text-[10px] font-bold tracking-[0.18em] text-[var(--dim)] uppercase">Verification Receipt — summary</p>
            <p className="mt-1 font-mono text-xs font-bold text-[var(--navy)]">{member.vpid}</p>
            {receipt ? (
              <div className="mt-2 grid gap-2 text-[11px] leading-snug">
                <div>
                  <p className="font-bold text-[var(--navy)]">Checked ({checked.length})</p>
                  <ul className="mt-0.5 space-y-0.5 text-[var(--text)]">
                    {checked.map((r) => <li key={r.name}>✓ {r.name}</li>)}
                  </ul>
                </div>
                <div>
                  <p className="font-bold text-[var(--navy)]">NOT checked ({notChecked.length})</p>
                  <ul className="mt-0.5 space-y-0.5 text-[var(--dim)]">
                    {notChecked.map((r) => <li key={r.name}>— {r.name}</li>)}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-[11px] leading-snug text-[var(--text)]">
                Status: <strong>{member.verificationStatus}</strong> · Verified {fmtDate(member.verifiedAt)}.
                Open this VPID on the Verify page for the full receipt — every check, its method and
                date, and the explicit list of what was <strong>not</strong> checked.
              </p>
            )}
            <p className="mt-2 border-t border-dashed border-[var(--border)] pt-2 text-[11px] font-bold text-[var(--navy)]">
              ↻ Flip back
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Help Score chip — reputation earned only from verified outcomes. */
function HelpScoreChip({ score }: { score: number }) {
  return (
    <span className="inline-block rounded-full bg-[var(--accent-2)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--gold-deep)] ring-1 ring-[var(--accent-2)]/40">
      Help Score {score}
    </span>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[var(--navy-soft)]/60 px-3 py-2 text-center">
      <p className="tnum text-lg leading-tight font-extrabold text-[var(--navy)]">{value}</p>
      <p className="text-[11px] font-semibold tracking-wide text-[var(--dim)] uppercase">{label}</p>
    </div>
  );
}

/** OUTCOME RECORD (differentiator #1): what this member's help actually
 *  produced — problems helped, intros completed, outcomes resolved, and the
 *  resolution rate across helped problems that reached an outcome. */
function OutcomeRecord({ stats }: { stats: MemberStats }) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatBox label="Problems helped" value={String(stats.problemsHelped)} />
        <StatBox label="Intros completed" value={String(stats.introsCompleted)} />
        <StatBox label="Outcomes resolved" value={String(stats.outcomesResolved)} />
        <StatBox label="Resolution rate" value={pct(stats.resolutionRatePct)} />
      </div>
      <p className="mt-2 text-xs text-[var(--dim)]">
        Resolution rate counts only problems that reached a recorded outcome (resolved or not resolved).
      </p>
    </div>
  );
}

/** ACCOUNTABILITY (differentiator #4): behaviour metrics computed from real
 *  activity — deliberately labelled "Accountability, not sales". */
function Accountability({ stats }: { stats: MemberStats }) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatBox label="Response rate" value={pct(stats.responseRatePct)} />
        <StatBox label="Median response time" value={fmtHours(stats.medianResponseHours)} />
        <StatBox label="Session completion" value={pct(stats.sessionCompletionRatePct)} />
        <StatBox label="No-shows" value={String(stats.noShowCount)} />
      </div>
      <p className="mt-2 text-xs text-[var(--dim)]">
        Accountability, not sales: response rate = session requests answered; median response time is
        measured to a member's first answer on a problem; no-shows are recorded by either side.
      </p>
    </div>
  );
}

/** VERIFICATION RECEIPT (differentiator #2): the receipt-style per-check
 *  breakdown — check, source/method, date checked, re-check date, status —
 *  including the explicit NOT-checked rows. Used on the Verify page, on
 *  profiles and in the dashboard, so the receipt looks identical everywhere. */
function VerificationReceipt({ receipt, vpid }: { receipt: ReceiptEntry[]; vpid: string }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]" aria-label={`Verification Receipt for ${vpid}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-dashed border-[var(--border)] pb-2">
        <h3 className="font-extrabold tracking-tight text-[var(--navy)]">Verification Receipt</h3>
        <p className="font-mono text-xs text-[var(--dim)]">{vpid}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="vp-table tnum w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr className="text-[11px] tracking-wide text-[var(--dim)] uppercase">
              <th className="py-2 pr-2 font-bold">Check</th>
              <th className="py-2 pr-2 font-bold">Source / method</th>
              <th className="py-2 pr-2 font-bold">Checked</th>
              <th className="py-2 pr-2 font-bold">Re-check by</th>
              <th className="py-2 font-bold">Status</th>
            </tr>
          </thead>
          <tbody>
            {receipt.map((r) => (
              <tr key={r.name} className="border-t border-[var(--border)] align-top">
                <td className="py-2 pr-2 font-medium text-[var(--text)]">{r.name}</td>
                <td className="py-2 pr-2 text-[var(--dim)]">{r.method}</td>
                <td className="py-2 pr-2 whitespace-nowrap text-[var(--dim)]">{r.checkedAt ? fmtDate(r.checkedAt) : "—"}</td>
                <td className="py-2 pr-2 whitespace-nowrap text-[var(--dim)]">{r.recheckAt ? fmtDate(r.recheckAt) : "—"}</td>
                <td className="py-2">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${r.status === "Recorded" ? "bg-[var(--ok-bg)] text-[var(--ok)] ring-[var(--ok-ring)]" : "bg-[var(--surface-2)] text-[var(--dim)] ring-[var(--border)]"}`}>
                    {r.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-[var(--dim)]">
        Every check is dated and due for re-check 12 months later. Checks marked “Not checked” were not
        performed — they are printed here so nobody has to guess what a VPID does and does not cover.
      </p>
    </section>
  );
}

/** One outcome-verified review: stars, text, and the linked outcome it came
 *  from. A review without a completed chain behind it cannot exist. */
function ReviewCard({ review }: { review: Review }) {
  return (
    <article className="vp-card p-4 ring-1 ring-[var(--border)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span aria-label={`Rated ${review.rating} of 5`} className="text-sm font-bold text-[var(--accent-2)]">
          {"★".repeat(review.rating)}<span className="text-[var(--border-strong)]">{"★".repeat(5 - review.rating)}</span>
        </span>
        {review.isDemo && <DemoTag />}
        <span className="text-xs text-[var(--dim)]">{fmtDate(review.createdAt)}</span>
      </div>
      <p className="mt-1.5 text-sm text-[var(--text)]">{review.body}</p>
      <p className="mt-2 rounded-lg bg-[var(--ok-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--ok)]">
        ✓ {review.outcomeLabel}
      </p>
      <p className="mt-2 text-xs text-[var(--dim)]">
        — {review.reviewerName} ({review.reviewerRole}){review.reviewerVpid && <> · {review.reviewerVpid}</>}
      </p>
    </article>
  );
}

/**
 * PROGRESS TRACKER: the problem → response → intro → outcome chain as a
 * horizontal stepper on the problem page. Stage reached is derived from
 * real state: responses exist → stage 2; an intro was accepted → stage 3;
 * the problem has a recorded outcome (resolved / not resolved) → stage 4.
 */
function ProgressTracker({ problem, responseCount, hasAcceptedIntro }: { problem: Problem; responseCount: number; hasAcceptedIntro: boolean }) {
  const closed = problem.status === "resolved" || problem.status === "not_resolved";
  const reached = closed ? 4 : hasAcceptedIntro ? 3 : responseCount > 0 ? 2 : 1;
  const steps = [
    { n: 1, label: "Problem posted" },
    { n: 2, label: "Verified response" },
    { n: 3, label: "Intro accepted" },
    { n: 4, label: problem.status === "not_resolved" ? "Outcome: not resolved" : "Outcome recorded" },
  ];
  return (
    <ol className="flex items-start" aria-label={`Progress: step ${reached} of 4 — ${steps[reached - 1]?.label ?? ""}`}>
      {steps.map((s, i) => {
        const done = s.n <= reached;
        return (
          <li key={s.n} className={`flex items-start ${i < steps.length - 1 ? "flex-1" : ""}`}>
            <div className="flex flex-col items-center">
              <span className={`vp-step-dot flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold ${done ? "bg-[var(--navy)] text-white shadow-[0_0_0_4px_var(--navy-soft)]" : "bg-white text-[var(--dim)] ring-1 ring-[var(--border)]"}`}>
                {s.n < reached || (s.n === 4 && closed) ? "✓" : s.n}
              </span>
              <span className={`mt-1.5 w-16 text-center text-[10px] leading-tight font-bold ${done ? "text-[var(--navy)]" : "text-[var(--dim)]"}`}>
                {s.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <span aria-hidden className={`mx-1 mt-4 h-0.5 flex-1 rounded ${s.n < reached ? "bg-[var(--navy)]" : "bg-[var(--border)]"}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * MATCHED FOR YOU (differentiator #9): top helpers for one problem, scored
 * server-side from sector + city + skills + Help Score, each with its
 * reasons printed — an explainable match, not a black box.
 */
function MatchedPanel({ matches, onProfile }: { matches: MatchItem[]; onProfile: (userId: number) => void }) {
  if (matches.length === 0) return null;
  return (
    <section className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]" aria-label="Matched for you">
      <h2 className="font-extrabold text-[var(--navy)]">Matched for you</h2>
      <p className="mt-0.5 text-xs text-[var(--dim)]">
        Matched from real profiles — sector, city, listed skills and Help Score. No competitor matches a
        problem to accountable helpers; they make you search a directory.
      </p>
      <ul className="mt-3 space-y-2">
        {matches.map((m) => (
          <li key={m.member.userId} className="flex items-start gap-3 rounded-xl bg-[var(--navy-soft)]/50 p-3">
            <Initials name={m.member.name} size={36} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-[var(--navy)]">
                {m.member.name} <VerifiedTick name={m.member.name} /> <RoleBadge role={m.member.role} />
              </p>
              <p className="text-xs text-[var(--dim)]">{m.reasons.join(" · ")}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <HelpScoreChip score={m.member.helpScore} />
              <button type="button" onClick={() => onProfile(m.member.userId)} className="min-h-10 text-xs font-bold text-[var(--navy)] underline underline-offset-4" aria-label={`View matched member ${m.member.name}`}>
                Profile
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * TRUST SHIELD report form (differentiator #12): reports a profile, a
 * response or a session. On success the server returns a reference ID,
 * shown here and in a toast; the reporter tracks the SLA status from their
 * dashboard. The form is deliberately identical for every target type.
 */
const REPORT_CATEGORIES = [
  // Fast-track impersonation category first (safety v2) — the exact
  // words a member would use; the review team treats it first.
  "This person is pretending to be someone else",
  "Impersonation or fake identity",
  "Spam or self-promotion",
  "Abusive or misleading content",
  "No-show or session dispute",
  "Payment dispute",
  "Something else",
] as const;

/**
 * PARTNERS (safety v2 edit) — the single source for partner names in the
 * whole app. The Partners page and the home-page strip both render THIS
 * list, in THIS order, so the app can never show two different partner
 * lists. Text cards only — no logo images. No invented credits, amounts
 * or discounts; every benefit line ends "as per partner terms".
 */
const PARTNERS: Array<{ name: string; category: string; line: string; status: string }> = [
  {
    name: "GoDaddy",
    category: "Domains & Digital Presence",
    line: "Domain names and digital-presence tools for members building their venture online.",
    status: "Member benefits are available as per partner terms.",
  },
  {
    name: "Razorpay",
    category: "Payments",
    line: "Payment tools for startups and businesses that collect payments online.",
    status: "Member benefits are available as per partner terms.",
  },
  {
    name: "HubSpot for Startups",
    category: "Startup Growth Programs",
    line: "Growth programs and tools for startups building their first sales and marketing engine.",
    status: "Partnership benefits for members are announced as they are activated, as per partner terms.",
  },
  {
    name: "E-Cell MESWCOE",
    category: "Campus Entrepreneurship Community",
    line: "A campus entrepreneurship community connecting students with founders and mentors.",
    status: "Partnership benefits for members are announced as they are activated, as per partner terms.",
  },
];

/**
 * FAIR PRICING (production-hardening edit, §15 in actions.ts): wherever a
 * price is shown — mentor offers, booking forms and confirmations,
 * dashboard session rows, clinic seats — it carries this one split line:
 * the full price, what the mentor/host receives, and what VeriPeers
 * keeps. No hidden charges, ever. COMMISSION_PCT mirrors the server
 * constant of the same name in server/src/actions.ts — change both
 * together (the For Developers page lists it as a tuning constant).
 * Prices arrive with the API payloads (commissionPct); this constant is
 * only the fallback for payloads that predate the field.
 */
const COMMISSION_PCT = 10;

function PriceSplit({ price, pct = COMMISSION_PCT, className = "", receiver = "the mentor" }: { price: number; pct?: number; className?: string; receiver?: string }) {
  // Same rounding rule as the server's priceSplit: receiver share rounded
  // to whole rupees, VeriPeers keeps the remainder — the two always add
  // up to the full price exactly. `receiver` is "the mentor" for sessions
  // and "the host" for clinic seats.
  const mentorGets = Math.round((price * (100 - pct)) / 100);
  const veripeersKeeps = price - mentorGets;
  return (
    <p className={`text-xs leading-relaxed text-[var(--dim)] ${className}`}>
      Full price <strong className="tnum text-[var(--navy)]">{inr(price)}</strong> — {receiver} receives{" "}
      <span className="tnum font-semibold text-[var(--text)]">{inr(mentorGets)}</span> and VeriPeers keeps{" "}
      <span className="tnum font-semibold text-[var(--text)]">{inr(veripeersKeeps)}</span> ({pct}%). No hidden charges.
    </p>
  );
}

/**
 * PAYMENT WARNING (safety v2): shown to the RECEIVER of a message or
 * post that matched a borderline pay-outside-VeriPeers pattern. The
 * wording is fixed by the safety design — do not soften it.
 */
function PaymentWarning() {
  return (
    <p role="alert" className="mt-1.5 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-xs leading-relaxed font-semibold text-[var(--gold-deep)] ring-1 ring-[var(--accent-2)]/40">
      Payment safety: Never pay outside VeriPeers. Real sessions are paid only inside the app.
    </p>
  );
}

/**
 * SAFE MEETING RULES (safety v2): the short box shown on every session
 * booking and in every Problem Room. Dismissible for that booking/room
 * (the parent holds the state and re-opens it for the next booking), and
 * it is always shown on a member's first booking.
 */
function SafeMeetingBox({ onDismiss }: { onDismiss?: () => void }) {
  return (
    <div className="rounded-xl bg-[var(--navy-soft)] px-3.5 py-3 ring-1 ring-[var(--border)]" role="note" aria-label="Safe meeting rules">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-extrabold text-[var(--navy)]">Stay safe when you meet</p>
        {onDismiss && (
          <button type="button" onClick={onDismiss} className="min-h-9 shrink-0 rounded-md px-2 text-xs font-bold text-[var(--navy)] underline underline-offset-2" aria-label="Hide the safe meeting rules for this booking">
            Hide
          </button>
        )}
      </div>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-[var(--text)]">
        <li>Meet on a video call, or in a public place, first.</li>
        <li>Never share your home address.</li>
        <li>Keep payment inside VeriPeers — never pay outside the app.</li>
        <li>Report anything wrong — Report is on every profile, chat and session.</li>
      </ul>
    </div>
  );
}

function ReportForm({ user, targetType, targetId, targetLabel, toast, onClose, pauseOption = false }: {
  user: Member;
  targetType: "profile" | "response" | "session" | "conversation";
  targetId: number;
  targetLabel: string;
  toast: (msg: string) => void;
  onClose: () => void;
  /** Safety edit: inside a chat, the reporter can also pause the
   *  conversation — no new messages until the report is reviewed. */
  pauseOption?: boolean;
}) {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<(typeof REPORT_CATEGORIES)[number]>("Something else");
  const [description, setDescription] = useState("");
  const [pause, setPause] = useState(true);
  const [error, setError] = useState("");
  const submit = useMutation({
    mutationFn: async () => api.createReport({ userId: user.userId, targetType, targetId, category, description, pauseConversation: pauseOption && pause }),
    onSuccess: (res) => {
      toast(`Report filed — reference ${res.referenceId}. Track it in your dashboard under Trust Shield.`);
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
      // A conversation report can PAUSE the chat server-side: refetch the
      // open thread and the chat list right away so the paused notice
      // replaces the composer immediately, not on the next visit (found
      // by the gap-closing click-through test, 2026-11-29).
      void queryClient.invalidateQueries({ queryKey: ["conversation"] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not file the report."),
  });
  return (
    <form
      className="mt-3 space-y-2 rounded-xl bg-[var(--bad-bg)]/60 p-3 ring-1 ring-[var(--bad-ring)]"
      aria-label={`Report ${targetLabel}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (description.trim().length < 10) { setError("Describe what happened in at least 10 characters so the review team can act."); return; }
        submit.mutate();
      }}
    >
      <p className="text-xs font-bold text-[var(--navy)]">Trust Shield — report {targetLabel}</p>
      <div>
        <label className="sr-only" htmlFor={`rep-cat-${targetType}-${targetId}`}>Report category</label>
        <select id={`rep-cat-${targetType}-${targetId}`} className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
          {REPORT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <textarea
        {...FIELDS.createReport.description}
        className={inputCls}
        rows={3}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="What happened? Facts and dates help the review team."
        aria-label="Report description"
      />
      {pauseOption && (
        <label className="flex min-h-11 items-start gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-[var(--text)] ring-1 ring-[var(--border)]">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={pause} onChange={(e) => setPause(e.target.checked)} />
          Pause this conversation — no new messages from either side until this report is reviewed.
        </label>
      )}
      {error && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={submit.isPending} className="btn btn-primary btn-sm">
          {submit.isPending ? "Filing…" : "File report"}
        </button>
        <button type="button" onClick={onClose} className="btn btn-ghost btn-sm">Cancel</button>
      </div>
      <p className="text-[11px] text-[var(--dim)]">You get a reference ID and an SLA timeline: Received → Under review → Resolved.</p>
    </form>
  );
}

/** Report button + expanding form, used on profiles, responses, sessions. */
function ReportButton({ user, targetType, targetId, targetLabel, toast, pauseOption = false }: {
  user: Member | null;
  targetType: "profile" | "response" | "session" | "conversation";
  targetId: number;
  targetLabel: string;
  toast: (msg: string) => void;
  pauseOption?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return (
    <div className={open ? "w-full" : undefined}>
      {!open && (
        <button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-lg px-2 text-xs font-semibold text-[var(--dim)] underline-offset-4 hover:text-[var(--bad)] hover:underline" aria-label={`Report ${targetLabel} via Trust Shield`}>
          Report
        </button>
      )}
      {open && (
        <ReportForm user={user} targetType={targetType} targetId={targetId} targetLabel={targetLabel} toast={toast} onClose={() => setOpen(false)} pauseOption={pauseOption} />
      )}
    </div>
  );
}

/**
 * FIRST-USE PLEDGE (safety edit): shown once before a member's first
 * message and first community post. They cannot proceed without ticking;
 * the server records it (acceptPledge) and refuses sends without it.
 */
function PledgeBox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-2.5 rounded-xl bg-[var(--warn-bg)] px-3.5 py-3 text-sm font-semibold text-[var(--text)] ring-1 ring-[var(--accent-2)]/40">
      <input
        type="checkbox"
        className="mt-0.5 h-5 w-5 shrink-0"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label="Professional pledge: I will keep this professional. No spam, no abuse, no scams."
      />
      <span>
        One-time pledge: <span className="font-extrabold text-[var(--navy)]">I will keep this professional. No spam, no abuse, no scams.</span>
        <span className="mt-0.5 block text-xs font-medium text-[var(--dim)]">Tick the box to continue. This is recorded on your account — you will not be asked again.</span>
      </span>
    </label>
  );
}

type SafetyData = ApiResponse<typeof api, "getMySafety">;

/** Read-only / standing banner: shown above send boxes when the member
 *  is suspended, restricted (Strike 2) or on a spam hold — plain words,
 *  with the time it ends. Returns null when they can send freely. */
function StandingBanner({ safety }: { safety: SafetyData }) {
  if (safety.isSuspended) {
    return (
      <p role="alert" className="rounded-xl bg-[var(--bad-bg)] px-3.5 py-3 text-sm font-semibold text-[var(--bad)] ring-1 ring-[var(--bad-ring)]">
        Your account is suspended (3 strikes). Your VPID shows “Suspended”. You can read, but you cannot send or post.
      </p>
    );
  }
  if (safety.restrictedUntil) {
    return (
      <p role="alert" className="rounded-xl bg-[var(--bad-bg)] px-3.5 py-3 text-sm font-semibold text-[var(--bad)] ring-1 ring-[var(--bad-ring)]">
        You are in read-only mode until {fmtDateTime(safety.restrictedUntil)} (Strike 2). You can read everything, but sending and posting are paused until then.
      </p>
    );
  }
  if (safety.spamHoldUntil) {
    return (
      <p role="alert" className="rounded-xl bg-[var(--warn-bg)] px-3.5 py-3 text-sm font-semibold text-[var(--gold-deep)] ring-1 ring-[var(--accent-2)]/40">
        Sending is paused until {fmtDateTime(safety.spamHoldUntil)} — the same message was sent to many people. Please write to people one by one.
      </p>
    );
  }
  return null;
}

/**
 * BLOCK BUTTON (safety edit): used in chats, profiles, rooms and
 * community member lists. Blocking stops messages/requests both ways and
 * hides the person's content from the blocker. Unblocking lives in the
 * dashboard "My standing" box, so an accidental block is easy to undo.
 */
function BlockButton({ user, otherUserId, otherName, toast, onBlocked }: {
  user: Member;
  otherUserId: number;
  otherName: string;
  toast: (msg: string) => void;
  onBlocked?: () => void;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const block = useMutation({
    mutationFn: async () => api.blockUser({ userId: user.userId, otherUserId, block: true }),
    onSuccess: () => {
      setConfirming(false);
      toast(`${otherName} is blocked. They cannot message you, and their posts are hidden from you. Undo this in your dashboard, under “My standing”.`);
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["community-posts"] });
      void queryClient.invalidateQueries({ queryKey: ["directory"] });
      onBlocked?.();
    },
    onError: () => toast("Could not block. Please try again."),
  });
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="btn btn-danger btn-sm" aria-label={`Block ${otherName}`}>
        Block
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-[var(--bad-bg)] px-2 py-1 ring-1 ring-[var(--bad-ring)]">
      <span className="text-xs font-bold text-[var(--bad)]">Block {otherName.split(" ")[0]}? No messages either way.</span>
      <button type="button" disabled={block.isPending} onClick={() => block.mutate()} className="btn btn-danger btn-sm" aria-label={`Confirm blocking ${otherName}`}>
        Yes, block
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost btn-sm">Cancel</button>
    </span>
  );
}

/**
 * BLOCK + REPORT (safety v2): one tap does both — blocks the member AND
 * files a Trust Shield report (server action blockAndReport). Used in
 * every chat, next to the separate Block and Report controls, for the
 * moment something is clearly wrong and the member wants it handled in
 * one action, not two.
 */
function BlockReportButton({ user, otherUserId, otherName, conversationId, toast, onDone }: {
  user: Member;
  otherUserId: number;
  otherName: string;
  conversationId?: number;
  toast: (msg: string) => void;
  onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const act = useMutation({
    mutationFn: async () => api.blockAndReport({
      userId: user.userId,
      otherUserId,
      ...(conversationId ? { conversationId } : {}),
      category: "Something else",
    }),
    onSuccess: (res) => {
      setConfirming(false);
      toast(`${otherName} is blocked, and a Trust Shield report (${res.referenceId}) was filed for review.`);
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["my-safety"] });
      onDone?.();
    },
    onError: () => toast("Could not block and report. Please try again."),
  });
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="btn btn-danger btn-sm" aria-label={`Block and report ${otherName}`}>
        Block + Report
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-[var(--bad-bg)] px-2 py-1 ring-1 ring-[var(--bad-ring)]">
      <span className="text-xs font-bold text-[var(--bad)]">Block {otherName.split(" ")[0]} and file a Trust Shield report?</span>
      <button type="button" disabled={act.isPending} onClick={() => act.mutate()} className="btn btn-danger btn-sm" aria-label={`Confirm block and report ${otherName}`}>
        {act.isPending ? "Doing both…" : "Yes, do both"}
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost btn-sm">Cancel</button>
    </span>
  );
}

/** SLA timeline for a Trust Shield report: Received → Under review →
 *  Resolved, with the current step filled. */
function SlaTimeline({ status }: { status: string }) {
  const steps = [
    { key: "received", label: "Received" },
    { key: "under_review", label: "Under review" },
    { key: "resolved", label: "Resolved" },
  ];
  const idx = Math.max(0, steps.findIndex((s) => s.key === status));
  return (
    <ol className="flex items-center gap-1" aria-label={`Report status: ${steps[idx]?.label ?? status}`}>
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${i <= idx ? "bg-[var(--navy)] text-white" : "bg-white text-[var(--dim)] ring-1 ring-[var(--border)]"}`}>
            {s.label}
          </span>
          {i < steps.length - 1 && <span aria-hidden className={`h-0.5 w-3 rounded ${i < idx ? "bg-[var(--navy)]" : "bg-[var(--border)]"}`} />}
        </li>
      ))}
    </ol>
  );
}

/**
 * VPID SHARE KIT (differentiator #13): the self-marketing loop. Every text
 * here is honest by construction — it states the member's name, role, VPID
 * and what a VPID check shows (including that registry checks are listed as
 * not-yet-done). No partner claims, no DPIIT claims, no "crypto" wording.
 * Copy uses the clipboard with a textarea fallback for older webviews.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

function ShareKit({ member, toast }: { member: Member; toast: (msg: string) => void }) {
  const profileRef = `My VeriPeers profile — ${member.name} (${member.role}), VPID ${member.vpid}. Verify it on VeriPeers: open the Verify page and enter my VPID to see exactly what was checked — and what was not.`;
  const receiptRef = `My VeriPeers Verification Receipt — VPID ${member.vpid}. It lists every check recorded for my profile, with method and date, plus the checks that were NOT performed. Ask me for the receipt or look my VPID up on VeriPeers.`;
  // HONESTY (§15): share texts must be true for EVERY member — including
  // a new one whose status is still "under review" — so they say "my
  // VPID" and point at the receipt, never asserting a completed status.
  const whatsAppText = `Namaste, I'm ${member.name}, a ${member.role} on VeriPeers. My VPID is ${member.vpid} — you can look it up on VeriPeers and see exactly what was checked (and what wasn't). Happy to connect with founders, mentors and mentees working on real problems.`;
  const linkedInText = `I'm on VeriPeers as a ${member.role} — my VPID is ${member.vpid}.\n\nWhat I like about the VPID: anyone can look it up and see a Verification Receipt — what was checked, how, and when — including an explicit list of what was not checked. My Help Score there comes only from problems I helped resolve, not likes or followers.\n\nIf you're a founder with a real problem, or a mentor who answers from experience, it's worth a look. Look up my VPID on VeriPeers.`;
  const copy = async (label: string, text: string) => {
    const ok = await copyText(text);
    toast(ok ? `${label} copied — paste it anywhere.` : "Copy failed in this browser — long-press the text to copy it manually.");
  };
  const btn = "btn btn-soft btn-sm";
  return (
    <section className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]" aria-label="VPID Share Kit">
      <h3 className="font-extrabold text-[var(--navy)]">VPID Share Kit</h3>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Your VPID is your introduction. Every share below is pre-written in honest words — it says what a
        VPID check shows, nothing more. Each person who verifies you discovers VeriPeers.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => void copy("Profile reference", profileRef)}>Copy profile reference</button>
        <button type="button" className={btn} onClick={() => void copy("Receipt reference", receiptRef)}>Copy Verification Receipt reference</button>
        <a
          className={`${btn} inline-flex items-center`}
          href={`https://wa.me/?text=${encodeURIComponent(whatsAppText)}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Share your VPID on WhatsApp"
        >
          Share on WhatsApp
        </a>
        <button type="button" className={btn} onClick={() => void copy("LinkedIn post text", linkedInText)}>Copy LinkedIn post text</button>
        <button type="button" className={btn} onClick={() => void copy("VPID", member.vpid)}>Copy VPID only</button>
      </div>
      <p className="mt-2 text-[11px] text-[var(--dim)]">
        Tip: put your VPID in your LinkedIn headline and WhatsApp status — it is the one line that lets
        anyone check your record in under a minute.
      </p>
    </section>
  );
}

/**
 * TODAY ON VERIPEERS (differentiator #11): the daily-return panel — new
 * problems today in your sector, problems waiting &gt;24h unanswered
 * (highlighted, because one answer there earns the most trust), today's
 * clinics, and the 7-day leaderboard mover. Rendered on Home and in a
 * compact form on the Dashboard (with the Help Streak).
 */
function TodayPanel({ today, nav, compact = false }: { today: TodayData; nav: Nav; compact?: boolean }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]" aria-label="Today on VeriPeers">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold tracking-tight text-[var(--navy)]">Today on VeriPeers</h2>
        <span className="text-xs font-semibold text-[var(--dim)]">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</span>
      </div>

      {today.waiting.length > 0 && (
        <div className="mt-3 rounded-xl bg-[var(--warn-bg)] p-3 ring-1 ring-[var(--accent-2)]/40">
          <p className="text-xs font-extrabold tracking-wide text-[var(--gold-deep)] uppercase">Waiting for a first answer — help here counts most</p>
          <ul className="mt-2 space-y-2">
            {today.waiting.slice(0, compact ? 2 : 3).map(({ problem, waitingHours }) => (
              <li key={problem.id} className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={() => nav.openProblem(problem.id)} className="min-w-0 flex-1 text-left text-sm font-semibold text-[var(--navy)] underline-offset-4 hover:underline">
                  {problem.title}
                  <span className="block text-xs font-medium text-[var(--gold-deep)]">Waiting {waitingHours}h · {problem.sector} · by {problem.authorName}</span>
                </button>
                <button type="button" onClick={() => nav.openProblem(problem.id)} className="btn btn-primary btn-sm shrink-0">
                  Answer first
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">
            New today{today.mySector ? ` in ${today.mySector}` : ""}
          </p>
          {today.newToday.length === 0 && <p className="mt-1 text-sm text-[var(--dim)]">No new problems yet today — check back after chai.</p>}
          <ul className="mt-1 space-y-1.5">
            {today.newToday.slice(0, compact ? 2 : 3).map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => nav.openProblem(p.id)} className="text-left text-sm font-semibold text-[var(--navy)] underline-offset-4 hover:underline">
                  {p.title}
                </button>
                <span className="block text-xs text-[var(--dim)]">{p.sector} · {p.authorCity}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Today's clinics</p>
          {today.todaysClinics.length === 0 && <p className="mt-1 text-sm text-[var(--dim)]">No clinic scheduled today.</p>}
          <ul className="mt-1 space-y-1.5">
            {today.todaysClinics.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => nav.openClinic(c.id)} className="text-left text-sm font-semibold text-[var(--navy)] underline-offset-4 hover:underline">
                  {c.problemTitle}
                </button>
                <span className="block text-xs text-[var(--dim)]">{fmtDateTime(c.scheduledAt)} · seat {inr(c.seatPriceInr)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Leaderboard mover · 7 days</p>
          {today.mover ? (
            <button type="button" onClick={() => nav.openProfile(today.mover!.member.userId)} className="mt-1 flex items-center gap-2 text-left">
              <Initials name={today.mover.member.name} size={36} />
              <span>
                <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--navy)]">{today.mover.member.name} <VerifiedTick name={today.mover.member.name} /></span>
                <span className="block text-xs text-[var(--dim)]">{today.mover.events} help events this week · Help Score {today.mover.member.helpScore}</span>
              </span>
            </button>
          ) : (
            <p className="mt-1 text-sm text-[var(--dim)]">No help activity yet this week — the mover spot is open.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function MemberCard({ member, onVerify, onProfile, onMessage }: { member: Member; onVerify: (vpid: string) => void; onProfile?: (userId: number) => void; onMessage?: (userId: number) => void }) {
  return (
    <article className="vp-card p-4 ring-1 ring-[var(--border)]">
      <div className="flex items-start gap-3">
        <Initials name={member.name} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="font-bold text-[var(--navy)]">{member.name}</h3>
            <VerifiedTick name={member.name} />
            <RoleBadge role={member.role} />
            {member.isDemo && <DemoTag />}
          </div>
          <p className="mt-0.5 text-sm text-[var(--text)]">{member.headline}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {member.sector && <MetaChip>{member.sector}</MetaChip>}
            {member.city && <MetaChip>{member.city}</MetaChip>}
            <span className="font-mono text-[11px] text-[var(--dim)]">{member.vpid}</span>
          </div>
          {member.bio && <p className="mt-1.5 line-clamp-3 text-sm text-[var(--dim)]">{member.bio}</p>}
          {member.skills && <p className="mt-1 text-xs font-medium text-[var(--navy)]">{member.skills}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <HelpScoreChip score={member.helpScore} />
            <span className="text-xs text-[var(--dim)]">
              {member.outcomesResolved} outcome{member.outcomesResolved === 1 ? "" : "s"} resolved
            </span>
          </div>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => onVerify(member.vpid)}
          className="btn btn-soft btn-sm flex-1"
          aria-label={`Verify ${member.name}'s VPID`}
        >
          Verify this VPID
        </button>
        {onProfile && (
          <button
            type="button"
            onClick={() => onProfile(member.userId)}
            className="btn btn-primary btn-sm flex-1"
            aria-label={`View ${member.name}'s profile and outcome record`}
          >
            View profile
          </button>
        )}
        {/* Talk in personal (edit v6): every member card can open a 1:1
            chat — the caller passes onMessage only when the viewer is
            signed in and this is not their own card. */}
        {onMessage && (
          <button
            type="button"
            onClick={() => onMessage(member.userId)}
            className="btn btn-primary btn-sm flex-1"
            aria-label={`Message ${member.name}`}
          >
            Message
          </button>
        )}
      </div>
    </article>
  );
}

function ProblemCard({
  problem, onOpen,
}: {
  problem: Problem;
  onOpen: (id: number) => void;
}) {
  return (
    <article className="vp-card p-4 ring-1 ring-[var(--border)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill status={problem.status} />
        {problem.isDemo && <DemoTag />}
        {problem.isAnonymous && (
          <span className="rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--navy)]">
            Anonymous ask · verified answer
          </span>
        )}
        <MetaChip>{problem.sector}</MetaChip>
        <MetaChip>{problem.stage} stage</MetaChip>
        {problem.authorCity && <MetaChip>{problem.authorCity}</MetaChip>}
      </div>
      <h3 className="mt-2 leading-snug font-bold text-[var(--navy)]">{problem.title}</h3>
      <p className="mt-1 line-clamp-3 text-sm text-[var(--dim)]">{problem.description}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--dim)]">
          Asked by <span className="font-semibold text-[var(--text)]">{problem.authorName}</span>
          {problem.authorVpid && <> · {problem.authorVpid}</>}
          {problem.authorCity && <> · {problem.authorCity}</>}
          {" "}· {problem.responseCount} response{problem.responseCount === 1 ? "" : "s"}
        </p>
        <button
          type="button"
          onClick={() => onOpen(problem.id)}
          className="btn btn-primary btn-sm"
          aria-label={`Open problem: ${problem.title}`}
        >
          View &amp; respond
        </button>
      </div>
      {problem.status === "resolved" && problem.outcomeNote && (
        <p className="mt-3 rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-xs text-[var(--ok)]">
          <span className="font-bold">Outcome:</span> {problem.outcomeNote}
        </p>
      )}
    </article>
  );
}

/** PAGE HEADER — the one title pattern for every top-level view: gold
 *  kicker, navy H1, quiet subtitle, and (optionally) the view's single
 *  primary action on the right. In-page sections use SectionTitle. */
function PageHead({ kicker, title, sub, action }: { kicker: string; title: ReactNode; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0 max-w-2xl">
        <p className="kicker">{kicker}</p>
        <h1 className="mt-1.5 text-2xl leading-tight font-extrabold tracking-tight text-[var(--navy)] sm:text-[28px]">{title}</h1>
        {sub && <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--dim)]">{sub}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** In-page section header — smaller and quieter than PageHead, no kicker. */
function SectionTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl font-extrabold tracking-tight text-[var(--navy)]">{children}</h2>
      {sub && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--dim)]">{sub}</p>}
    </div>
  );
}

/** Designed empty state: dashed hairline panel, one clear line of text and
 *  at most one action. Used by the directory, problem board, communities,
 *  sessions, library, clinics and dashboard notifications. */
function EmptyState({ text, action }: { text: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-white/60 px-6 py-8 text-center">
      <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--dim)]">{text}</p>
      {action && (
        <button type="button" onClick={action.onClick} className="btn btn-soft btn-sm mt-4">
          {action.label}
        </button>
      )}
    </div>
  );
}

/* Form system — one input style everywhere: 44px tall, hairline ring,
   navy focus ring, quiet placeholder, sentence-case semibold labels. */
const inputCls =
  "min-h-11 w-full rounded-lg bg-white px-3 py-2 text-sm text-[var(--text)] shadow-[0_1px_2px_rgb(11_35_64/0.04)] ring-1 ring-[var(--border)] transition outline-none placeholder:text-[#8fa1b5] focus:ring-2 focus:ring-[var(--navy)]";
const labelCls = "mb-1.5 block text-[13px] font-semibold text-[var(--navy)]";

// ---------------------------------------------------------------------------
// 2. Views
// ---------------------------------------------------------------------------

type Nav = {
  go: (v: View) => void;
  openProblem: (id: number) => void;
  openCommunity: (id: number) => void;
  // Magnet edit: the public Verified Community Seal for one community.
  openSeal: (communityId: number) => void;
  openClinic: (id: number) => void;
  openProfile: (userId: number) => void;
  openArticle: (problemId: number) => void;
  verifyVpid: (vpid: string) => void;
  // Simple-UX core (edit v6): the Mentors nav item (directory preset to
  // Mentors), 1:1 chat entry points, and Problem Room entry.
  goMentors: () => void;
  goDiscover: () => void;
  openChatWith: (otherUserId: number) => void;
  openConversation: (conversationId: number) => void;
  openRoom: (roomId: number) => void;
  /** Toast-style confirmation for key actions (problem posted, response
   *  sent, intro accepted, vouch given, report filed…). */
  toast: (msg: string) => void;
};

/** Wizard progress header (edit v6): every main flow is a step wizard —
 *  one thing per step, "Step X of N" in plain words, big Back/Next
 *  buttons at the bottom of each step. */
function StepBar({ step, total, label }: { step: number; total: number; label: string }) {
  return (
    <div className="mb-4" aria-label={`Step ${step} of ${total}: ${label}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-extrabold text-[var(--navy)]">Step {step} of {total}</p>
        <p className="text-sm text-[var(--dim)]">{label}</p>
      </div>
      <div className="mt-2 flex gap-1.5" aria-hidden>
        {Array.from({ length: total }).map((_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i < step ? "bg-[var(--navy)]" : "bg-[var(--navy-soft)]"}`} />
        ))}
      </div>
    </div>
  );
}

/** THE TODAY BOX (edit v6, brief §E): the daily-return reason in one
 *  plain sentence — "You have: 2 new messages, 1 room update, 3 new
 *  problems in your sector." Each number is a button to the thing itself.
 *  Counts come from getTodayBox (real rows only). */
function TodayBox({ user, nav }: { user: Member; nav: Nav }) {
  const box = useQuery({
    queryKey: ["today-box", user.userId],
    queryFn: () => api.getTodayBox({ userId: user.userId }),
  });
  if (!box.data) return null;
  const b = box.data;
  const nothing = b.unreadMessages === 0 && b.roomUpdates === 0 && b.newInSector === 0;
  return (
    <section className="rounded-2xl bg-[var(--navy)] p-4 text-white sm:p-5" aria-label="Today for you">
      <p className="text-xs font-bold tracking-[0.16em] text-[var(--accent-2)] uppercase">Today</p>
      {nothing ? (
        <p className="mt-1.5 text-[15px] leading-relaxed">
          Nothing new right now. Post a problem, answer one, or say hello in a community — that is how help starts here.
        </p>
      ) : (
        <>
          <p className="mt-1.5 text-[15px] leading-relaxed">You have:</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" onClick={() => nav.go("messages")} className="min-h-11 rounded-xl bg-white/10 px-4 text-sm font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20">
              {b.unreadMessages} new message{b.unreadMessages === 1 ? "" : "s"}
            </button>
            <button type="button" onClick={() => nav.go("dashboard")} className="min-h-11 rounded-xl bg-white/10 px-4 text-sm font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20">
              {b.roomUpdates} room update{b.roomUpdates === 1 ? "" : "s"}
            </button>
            <button type="button" onClick={() => nav.go("problems")} className="min-h-11 rounded-xl bg-white/10 px-4 text-sm font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20">
              {b.newInSector} new problem{b.newInSector === 1 ? "" : "s"}{b.mySector ? ` in ${b.mySector}` : ""}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Home (edit v6 — SIMPLE UX): plain words, short sentences, three big
 *  actions a first-time user understands in 10 seconds:
 *    1) Post My Problem   2) Talk to a Verified Person
 *    3) Join / Create My Community
 *  Then the Today box (why you come back daily), the real pain stated
 *  simply with how this app answers it, Trust & Outcomes numbers, and
 *  today's problems. Everything secondary lives under "More". All counts
 *  are computed from real data — never typed in. */
function HomeView({ nav, user }: { nav: Nav; user: Member | null }) {
  const stats = useQuery({ queryKey: ["stats"], queryFn: () => api.getStats({}) });
  const trust = useQuery({ queryKey: ["trust-stats"], queryFn: () => api.getTrustStats({}) });
  const problems = useQuery({
    queryKey: ["problems", "home"],
    queryFn: () => api.listProblems({ status: "all", sector: "", ...(user ? { viewerUserId: user.userId } : {}) }),
  });
  const directory = useQuery({
    queryKey: ["directory", "home"],
    queryFn: () => api.listDirectory({ role: "All", sector: "", city: "", query: "" }),
  });
  const open = (problems.data?.problems ?? []).filter((p) => p.status === "open" || p.status === "in_progress").slice(0, 3);
  const s = stats.data;
  const t = trust.data;
  // Floating hero card: your own VPID when signed in; otherwise a real
  // mentor's card from the directory (labelled Demo when it is one).
  const heroMember = user ?? (directory.data?.members ?? []).find((m) => m.role === "Mentor") ?? null;

  // The three actions. Each one says plainly what happens when you tap.
  const actions: Array<{ title: string; line: string; cta: string; onClick: () => void }> = [
    {
      title: "Post My Problem",
      line: "Stuck with GST, hiring, first customers? Write it. Verified people answer.",
      cta: "Post a problem",
      onClick: () => nav.go(user ? "problems" : "auth"),
    },
    {
      title: "Talk to a Verified Person",
      line: "Every person here has a VPID you can check. Message them directly.",
      cta: "Find a person",
      onClick: () => nav.goMentors(),
    },
    {
      title: "Join / Create My Community",
      line: "Join people like you. Founders and Mentors can also start their own community.",
      cta: "See communities",
      onClick: () => nav.go("communities"),
    },
  ];

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* HERO — one plain promise, nothing else competing with it. */}
      <section className="vp-hero rounded-3xl p-6 text-white sm:p-10" aria-label="Introduction">
        <div className="relative grid grid-cols-[minmax(0,1fr)] items-center gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <h1 className="text-[32px] leading-[1.12] font-extrabold tracking-tight sm:text-[40px]">
              Have a problem?<br />Ask verified people.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85">
              Real founders, mentors and students in India. Everyone has an ID card (a VPID)
              you can check before you trust their answer.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => nav.go(user ? "problems" : "auth")} className="min-h-11 rounded-xl bg-white px-5 text-sm font-extrabold text-[var(--navy)] shadow-lg transition hover:bg-[var(--navy-soft)]">
                Post my problem
              </button>
              <button type="button" onClick={() => nav.go("verify")} className="min-h-11 rounded-xl bg-white/10 px-5 text-sm font-bold text-white ring-1 ring-white/40 backdrop-blur">
                Check a VPID
              </button>
            </div>
            {s && (
              <dl className="tnum mt-6 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3" aria-label="VeriPeers live counts">
                {[
                  ["Members", s.members], ["Founders", s.founders], ["Mentors", s.mentors],
                  ["Problems", s.problems], ["Resolved", s.problemsResolved], ["Communities", s.communities],
                ].map(([label, n]) => (
                  <div key={label as string} className="min-w-0 rounded-xl bg-white/10 px-2 py-2.5 text-center ring-1 ring-white/15 backdrop-blur">
                    <dd className="text-lg leading-tight font-extrabold"><CountUp value={n as number} /></dd>
                    <dt className="text-[10px] leading-tight font-bold tracking-wide break-words text-white/65 uppercase">{label}</dt>
                  </div>
                ))}
              </dl>
            )}
            <p className="mt-2 text-[11px] text-white/55">These numbers are counted live from this app. Demo members are marked “Demo”.</p>
          </div>
          {heroMember && (
            <div className="vp-float mx-auto w-full min-w-0 max-w-sm lg:mx-0 lg:justify-self-end">
              <VpidCard member={heroMember} />
              <p className="mt-2 text-center text-[11px] font-semibold text-white/60">
                {user ? "Your VPID card — tap it to see what was checked." : "A member's VPID card — tap it to see what was checked."}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* TODAY BOX — why a signed-in member comes back today. */}
      {user && <TodayBox user={user} nav={nav} />}

      {/* THE 3 ACTIONS — the whole product, on three big cards. */}
      <section aria-label="The three things you can do">
        <div className="grid gap-3 sm:grid-cols-3">
          {actions.map((a, i) => (
            <article key={a.title} className="vp-card flex flex-col p-5 ring-1 ring-[var(--border)]">
              <p className="text-xs font-extrabold tracking-[0.14em] text-[var(--gold-deep)] uppercase">Step {i + 1}</p>
              <h2 className="mt-1.5 text-lg font-extrabold text-[var(--navy)]">{a.title}</h2>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-[var(--dim)]">{a.line}</p>
              <button type="button" onClick={a.onClick} className="btn btn-primary mt-4 w-full">
                {a.cta}
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* THE REAL PAIN, IN PLAIN WORDS (brief §F) — no marketing claims:
          the pain people already know, then what this app does about it. */}
      <section aria-label="The problem we solve">
        <SectionTitle>Why people come here</SectionTitle>
        <div className="space-y-3">
          {[
            [
              "Strangers on the internet give advice. You cannot check who they are.",
              "Here, every person has a VPID and a receipt that shows what was checked — and what was not.",
            ],
            [
              "Students pay for courses and mentors who disappear.",
              "Here, sessions and Problem Rooms are tracked. No-shows are recorded. Outcomes are confirmed by both sides.",
            ],
            [
              "Founders ask in WhatsApp groups and get spam and sales pitches.",
              "Here, your problem goes to verified people who fit it — and the talk continues in a private room, not a noisy group.",
            ],
          ].map(([pain, answer]) => (
            <article key={pain} className="vp-card p-4 ring-1 ring-[var(--border)] sm:p-5">
              <p className="text-[15px] font-bold text-[var(--navy)]">{pain}</p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{answer}</p>
            </article>
          ))}
        </div>
      </section>

      {/* PROBLEM ROOMS — the part that cannot be copied (brief §E), said
          in one simple line. */}
      <section className="rounded-3xl bg-[var(--navy)] p-6 text-white sm:p-8" aria-label="Problem Rooms">
        <p className="text-xs font-bold tracking-[0.16em] text-[var(--accent-2)] uppercase">Problem Rooms</p>
        <h2 className="mt-1.5 text-[22px] font-extrabold tracking-tight">When a founder accepts your answer, a private room opens</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/80">
          You agree the next step, do the call, and both sides confirm the outcome in the room.
          That confirmed outcome is saved on both VPIDs.
        </p>
        <p className="mt-3 max-w-2xl text-[15px] font-bold text-white">
          Buttons can be copied. A history of confirmed outcomes between real verified people cannot.
        </p>
        {user && (
          <button type="button" onClick={() => nav.go("dashboard")} className="mt-4 min-h-11 rounded-xl bg-white px-5 text-sm font-extrabold text-[var(--navy)]">
            See my Problem Rooms
          </button>
        )}
      </section>

      {/* TRUST & OUTCOMES — real numbers from the outcome graph. */}
      <section aria-label="Trust and outcomes" className="rounded-3xl bg-white p-6 ring-1 ring-[var(--border)] sm:p-8">
        <p className="text-xs font-bold tracking-[0.16em] text-[var(--gold-deep)] uppercase">Trust &amp; Outcomes</p>
        <h2 className="mt-1.5 text-[22px] font-extrabold tracking-tight text-[var(--navy)]">We count outcomes, not sessions sold</h2>
        {t ? (
          <dl className="tnum mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ["Problems posted", String(t.problemsPosted)],
              ["Answered in 48h", t.pctAnsweredIn48h == null ? "—" : `${t.pctAnsweredIn48h}%`],
              ["Intros done", String(t.introsCompleted)],
              ["Outcomes resolved", String(t.outcomesResolved)],
              ["First answer (typical)", t.medianFirstResponseHours == null ? "—" : fmtHours(t.medianFirstResponseHours)],
            ].map(([label, v]) => (
              <div key={label} className="rounded-2xl bg-[var(--surface-2)] p-3 text-center ring-1 ring-[var(--border)]">
                <dd className="text-2xl font-extrabold text-[var(--navy)]">{v}</dd>
                <dt className="mt-0.5 text-[11px] font-semibold tracking-wide text-[var(--dim)] uppercase">{label}</dt>
              </div>
            ))}
          </dl>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Loading outcome numbers">
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className="vp-skeleton h-16" />)}
          </div>
        )}
        <p className="mt-3 text-xs text-[var(--dim)]">
          Every problem → answer → intro → outcome is recorded here, so these numbers are this app's real record.
        </p>
      </section>

      {/* TODAY'S PROBLEMS — the board, on the home page. */}
      <section aria-label="Problems needing answers">
        <SectionTitle sub="Posted by verified founders. Answer one — if the founder accepts, a Problem Room opens for you both.">
          Today's problems
        </SectionTitle>
        {problems.isPending && <SkeletonCards count={2} />}
        {problems.isError && <EmptyState text="Problems could not be loaded. Please reload." />}
        <div className="space-y-3">
          {open.map((p) => <ProblemCard key={p.id} problem={p} onOpen={nav.openProblem} />)}
          {problems.data && open.length === 0 && <EmptyState text="No open problems right now. Founders — post the first one." />}
        </div>
        <button type="button" onClick={() => nav.go("problems")} className="mt-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">
          See all problems →
        </button>
      </section>

      {/* PARTNERS STRIP — renders the same PARTNERS list, in the same
          order, as the Partners page, so the two never disagree. */}
      <section aria-label="Our partners" className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold tracking-[0.14em] text-[var(--dim)] uppercase">Our partners</p>
          <button type="button" onClick={() => nav.go("partners")} className="min-h-9 text-[13px] font-bold text-[var(--navy)] underline underline-offset-4">
            See the Partners page →
          </button>
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {PARTNERS.map((p) => (
            <li key={p.name} className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3 ring-1 ring-[var(--border)]">
              <p className="text-sm font-extrabold text-[var(--navy)]">{p.name}</p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--dim)]">{p.category}</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] text-[var(--dim)]">
          Member benefits are as per partner terms. Payments on VeriPeers are in ₹ (INR) only.
        </p>
      </section>
    </div>
  );
}

/** Problems board: filter by status/sector, founders get the post form. */
function ProblemsView({ nav, user }: { nav: Nav; user: Member | null }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<"all" | "open" | "in_progress" | "resolved" | "not_resolved">("all");
  const [sector, setSector] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [pSector, setPSector] = useState(SECTORS[0] ?? "SaaS");
  const [stage, setStage] = useState<(typeof STAGES)[number]>("Pre-revenue");
  const [description, setDescription] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [formError, setFormError] = useState("");
  // Post-a-problem WIZARD (edit v6): 3 steps — 1) the problem in one line,
  // 2) the details, 3) check and post. One thing per step, big buttons.
  const [step, setStep] = useState(1);

  const problems = useQuery({
    queryKey: ["problems", status, sector, user?.userId ?? 0],
    queryFn: () => api.listProblems({ status, sector, ...(user ? { viewerUserId: user.userId } : {}) }),
  });

  const post = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.postProblem({
        userId: user.userId, title, sector: pSector, stage, description, isAnonymous: anonymous,
      });
    },
    onSuccess: (res) => {
      setTitle(""); setDescription(""); setAnonymous(false); setShowForm(false); setFormError(""); setStep(1);
      void queryClient.invalidateQueries({ queryKey: ["problems"] });
      nav.toast("Problem posted — your matched helpers are on its page.");
      nav.openProblem(res.id);
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not post. Try again."),
  });

  // Wizard step checks — plain corrections next to the step, same limits
  // the server enforces (title 8+, description 20+).
  const checkStep = (s: number): boolean => {
    if (s === 1 && title.trim().length < 8) { setFormError("Give the problem a clear title (at least 8 characters)."); return false; }
    if (s === 2 && description.trim().length < 20) { setFormError("Describe the problem in a little more detail (at least 20 characters) so mentors can actually help."); return false; }
    setFormError("");
    return true;
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step < 3) { if (checkStep(step)) setStep(step + 1); return; }
    if (!checkStep(1) || !checkStep(2)) return;
    post.mutate();
  };

  return (
    <div>
      <PageHead
        kicker="Problems"
        title="Problems"
        sub="Real problems from verified founders. Answer one — if the founder accepts your answer, a private Problem Room opens for you both."
        action={user?.role === "Founder" && !showForm ? (
          <button type="button" onClick={() => setShowForm(true)} className="btn btn-primary">
            Post my problem
          </button>
        ) : undefined}
      />
      {user && user.role !== "Founder" && (
        <p className="mb-4 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
          You are signed in as a {user.role}. Founders post problems — you can respond to any problem below.
        </p>
      )}
      {!user && (
        <p className="mb-4 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
          Browsing is public. <button type="button" className="font-bold underline" onClick={() => nav.go("auth")}>Sign in</button> to post or respond.
        </p>
      )}

      {showForm && user?.role === "Founder" && (
        <form onSubmit={submit} className="mb-5 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)] sm:p-5" aria-label="Post a problem">
          <StepBar step={step} total={3} label={step === 1 ? "Your problem in one line" : step === 2 ? "The details" : "Check and post"} />
          {step === 1 && (
            <div className="space-y-3">
              <div>
                <label className={labelCls} htmlFor="p-title">What is the problem?</label>
                <input id="p-title" {...FIELDS.postProblem.title} className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. First GST filing is confusing — what do I file each month?" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="p-sector">Sector</label>
                  <select id="p-sector" className={inputCls} value={pSector} onChange={(e) => setPSector(e.target.value)}>
                    {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="p-stage">Stage</label>
                  <select id="p-stage" className={inputCls} value={stage} onChange={(e) => setStage(e.target.value as (typeof STAGES)[number])}>
                    {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-3">
              <div>
                <label className={labelCls} htmlFor="p-desc">Describe the problem</label>
                <textarea id="p-desc" {...FIELDS.postProblem.description} className={inputCls} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What exactly is stuck? What have you tried? The more specific, the better the answers." />
              </div>
              <label className="flex min-h-11 items-start gap-2 text-sm text-[var(--text)]">
                <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="mt-0.5 h-4 w-4" />
                Ask without my name — you appear as “Verified Founder, identity hidden” (sector &amp; city only). People who answer are named and verified. Your name is shown only to a person you accept.
              </label>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-2 rounded-xl bg-[var(--surface-2)] p-4 ring-1 ring-[var(--border)]">
              <p className="font-bold text-[var(--navy)]">{title || "—"}</p>
              <p className="text-xs font-semibold text-[var(--dim)]">{pSector} · {stage} stage{anonymous ? " · Posted without your name" : ""}</p>
              <p className="text-sm whitespace-pre-wrap text-[var(--text)]">{description}</p>
              <p className="pt-1 text-xs text-[var(--dim)]">Verified members will answer under their own name and VPID. When you accept an answer, a private Problem Room opens for you both.</p>
            </div>
          )}
          {formError && <p role="alert" className="mt-3 text-sm font-medium text-[var(--bad)]">{formError}</p>}
          <div className="mt-4 flex gap-2">
            {step > 1 && (
              <button type="button" onClick={() => { setStep(step - 1); setFormError(""); }} className="btn btn-soft flex-1">Back</button>
            )}
            {step < 3 ? (
              <button type="submit" className="btn btn-primary flex-1">Next</button>
            ) : (
              <button type="submit" disabled={post.isPending} className="btn btn-primary flex-1">
                {post.isPending ? "Posting…" : "Post problem"}
              </button>
            )}
            <button type="button" onClick={() => { setShowForm(false); setStep(1); }} className="btn btn-ghost">Cancel</button>
          </div>
        </form>
      )}

      <div className="mb-4 grid gap-2 sm:max-w-md sm:grid-cols-2" role="group" aria-label="Filter problems">
        <select aria-label="Filter by status" className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="resolved">Resolved</option>
          <option value="not_resolved">Not resolved</option>
        </select>
        <select aria-label="Filter by sector" className={inputCls} value={sector} onChange={(e) => setSector(e.target.value)}>
          <option value="">All sectors</option>
          {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {problems.isPending && <SkeletonCards count={3} />}
      {problems.isError && <EmptyState text="Problems could not be loaded. Please reload." />}
      <div className="space-y-3">
        {(problems.data?.problems ?? []).map((p) => <ProblemCard key={p.id} problem={p} onOpen={nav.openProblem} />)}
        {problems.data && problems.data.problems.length === 0 && (
          <EmptyState
            text="No problems match these filters yet."
            action={{ label: "Clear filters", onClick: () => { setStatus("all"); setSector(""); } }}
          />
        )}
      </div>
    </div>
  );
}

/** Problem detail: full description, responses, respond form, and — for the
 *  owner — accept-as-intro buttons and the outcome marker. This view is the
 *  problem → response → intro → outcome chain made visible. */
function ProblemDetailView({ nav, user, problemId }: { nav: Nav; user: Member | null; problemId: number }) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [respondError, setRespondError] = useState("");
  const [outcome, setOutcome] = useState<"resolved" | "in_progress" | "not_resolved">("resolved");
  const [outcomeNote, setOutcomeNote] = useState("");
  const [actionError, setActionError] = useState("");

  const detail = useQuery({
    queryKey: ["problem", problemId, user?.userId ?? 0],
    queryFn: () => api.getProblem({ problemId, ...(user ? { viewerUserId: user.userId } : {}) }),
  });
  // Smart Matching (differentiator #9): top helpers for THIS problem.
  const matches = useQuery({
    queryKey: ["matches", problemId],
    queryFn: () => api.getMatches({ problemId }),
  });
  const problem = detail.data?.problem ?? null;
  const isOwner = !!user && !!problem && user.userId === problem.authorUserId;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["problem", problemId] });
    void queryClient.invalidateQueries({ queryKey: ["problems"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const respond = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in to respond.");
      return api.respondToProblem({ userId: user.userId, problemId, body });
    },
    onSuccess: () => {
      setBody(""); setRespondError(""); invalidate();
      nav.toast("Response sent — it is now public under your name and VPID.");
    },
    onError: (e) => setRespondError(e instanceof Error ? e.message : "Could not save your response."),
  });
  const accept = useMutation({
    mutationFn: async (responseId: number) => {
      if (!user) throw new Error("Sign in first.");
      return api.acceptIntro({ userId: user.userId, responseId });
    },
    onSuccess: (res) => {
      invalidate();
      // Accepting an intro opens the Problem Room (brief §E) — take the
      // founder straight into it; that is where the work now happens.
      if (res.roomId != null) {
        nav.toast("Intro accepted — your Problem Room is open.");
        nav.openRoom(res.roomId);
      } else {
        nav.toast("Intro accepted — you can now connect with the responder.");
      }
    },
    onError: (e) => setActionError(e instanceof Error ? e.message : "Could not accept this intro."),
  });
  const mark = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.markOutcome({ userId: user.userId, problemId, outcome, note: outcomeNote });
    },
    onSuccess: () => {
      invalidate();
      nav.toast("Outcome recorded — it now counts in the outcome graph and the Knowledge Library.");
    },
    onError: (e) => setActionError(e instanceof Error ? e.message : "Could not save the outcome."),
  });

  // Problem Clinic conversion (owner only): schedule + seat price + panel
  // picked from this problem's responders (server enforces the same rule).
  const [showClinicForm, setShowClinicForm] = useState(false);
  const [clinicWhen, setClinicWhen] = useState("");
  const [clinicPrice, setClinicPrice] = useState(499);
  const [clinicPanel, setClinicPanel] = useState<number[]>([]);
  const [clinicError, setClinicError] = useState("");
  // COMMUNITY HOSTING (magnet edit): a Director can host this clinic
  // under one of THEIR Partner Communities and set its share (0–20%).
  const [clinicCommunity, setClinicCommunity] = useState<number | "">("");
  const [clinicShare, setClinicShare] = useState(10);
  const myCommunities = useQuery({
    queryKey: ["communities"],
    queryFn: () => api.listCommunities({}),
    enabled: showClinicForm,
  });
  const hostableCommunities = (myCommunities.data?.communities ?? []).filter((c) => c.isPartner && user && c.hostVpid === user.vpid);
  const createClinic = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.createClinic({
        userId: user.userId, problemId,
        scheduledAt: new Date(clinicWhen).toISOString(),
        seatPriceInr: clinicPrice, panelistUserIds: clinicPanel,
        ...(clinicCommunity ? { communityId: Number(clinicCommunity), communitySharePct: clinicShare } : {}),
      });
    },
    onSuccess: (res) => {
      setShowClinicForm(false); setClinicError("");
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["clinics"] });
      nav.toast("Problem Clinic scheduled — panelists have been notified.");
      nav.openClinic(res.clinic.id);
    },
    onError: (e) => setClinicError(e instanceof Error ? e.message : "Could not create the clinic."),
  });

  // Outcome-verified review (owner, per accepted response): the server
  // re-checks the completed intro before storing anything.
  const [reviewFor, setReviewFor] = useState<number | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [reviewError, setReviewError] = useState("");
  const createReview = useMutation({
    mutationFn: async (revieweeUserId: number) => {
      if (!user) throw new Error("Sign in first.");
      return api.createReview({ userId: user.userId, revieweeUserId, problemId, rating: reviewRating, body: reviewBody });
    },
    onSuccess: () => {
      setReviewFor(null); setReviewBody(""); setReviewError("");
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      nav.toast("Review published — it carries the outcome it came from.");
    },
    onError: (e) => setReviewError(e instanceof Error ? e.message : "Could not save the review."),
  });

  if (detail.isPending) return <SkeletonCards count={2} tall />;
  if (!problem) return <EmptyState text="We could not find this problem. It may have been removed." />;
  const hasAcceptedIntro = (detail.data?.responses ?? []).some((r) => r.isIntroAccepted);

  return (
    <div>
      <button type="button" onClick={() => nav.go("problems")} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← Back to the problem board</button>
      <article className="rounded-2xl bg-white p-5 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]">
        <p className="kicker mb-2.5">Founder problem</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill status={problem.status} />
          {problem.isDemo && <DemoTag />}
          <MetaChip>{problem.sector}</MetaChip>
          <MetaChip>{problem.stage} stage</MetaChip>
          {problem.authorCity && <MetaChip>{problem.authorCity}</MetaChip>}
          <span className="text-xs text-[var(--dim)]">{fmtDate(problem.createdAt)}</span>
        </div>
        {/* The chain, made visible: problem → response → intro → outcome. */}
        <div className="mt-4 border-y border-dashed border-[var(--border)] py-3">
          <ProgressTracker problem={problem} responseCount={detail.data?.responses.length ?? 0} hasAcceptedIntro={hasAcceptedIntro} />
        </div>
        <h1 className="mt-2 text-2xl leading-snug font-extrabold text-[var(--navy)]">{problem.title}</h1>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Asked by <span className="font-semibold text-[var(--text)]">{problem.authorName}</span>
          {problem.authorVpid && <> · {problem.authorVpid}</>}
          {problem.authorCity && <> · {problem.authorCity}</>}
        </p>
        {problem.isAnonymous && !problem.authorVpid && !isOwner && (
          <p className="mt-2 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-xs text-[var(--navy)]">
            Anonymous ask, verified answer: this founder's identity is hidden — you see their sector and
            city only. Your answer is public under your own name and VPID. If the founder accepts your
            response as an intro, their identity is revealed to you.
          </p>
        )}
        {problem.isAnonymous && problem.authorVpid && !isOwner && (
          <p className="mt-2 rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-xs text-[var(--ok)]">
            This was an anonymous ask — the founder's identity is visible to you because your response
            was accepted as an intro.
          </p>
        )}
        {problem.isAnonymous && isOwner && (
          <p className="mt-2 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-xs text-[var(--navy)]">
            You asked this anonymously. Responders see “Verified Founder — identity hidden” with your
            sector and city. Your identity is revealed only to a responder whose intro you accept.
          </p>
        )}
        <p className="mt-3 text-[15px] whitespace-pre-wrap text-[var(--text)]">{problem.description}</p>
        {problem.outcomeNote && (
          <p className="mt-4 rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-sm text-[var(--ok)]">
            <span className="font-bold">Outcome note:</span> {problem.outcomeNote}
          </p>
        )}
      </article>

      {/* PROBLEM ROOM banner (edit v6): if the viewer is in a room for
          this problem, it is one tap away — the room is where the intro
          becomes an outcome. */}
      {detail.data?.roomId != null && (
        <section className="mt-4 rounded-2xl bg-[var(--navy)] p-4 text-white" aria-label="Your Problem Room">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold">Your Problem Room for this problem is open</h2>
              <p className="text-sm text-white/75">Agree the next step, do the call, and both of you confirm the outcome there.</p>
            </div>
            <button type="button" onClick={() => nav.openRoom(detail.data!.roomId!)} className="min-h-11 rounded-xl bg-white px-5 text-sm font-extrabold text-[var(--navy)]">
              Open Problem Room
            </button>
          </div>
        </section>
      )}

      {/* MATCHED FOR YOU — smart matching on the problem page (#9). */}
      <div className="mt-4">
        <MatchedPanel matches={matches.data?.matches ?? []} onProfile={nav.openProfile} />
      </div>

      {isOwner && (
        <section className="mt-4 rounded-xl bg-[var(--navy-soft)] p-4" aria-label="Mark the outcome">
          <h2 className="font-bold text-[var(--navy)]">Your problem — record the outcome</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">Accept a helpful response as an intro below, then mark how it ended. Outcomes are what make the next founder trust the board.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <select aria-label="Outcome" className={inputCls} value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
              <option value="resolved">Resolved</option>
              <option value="in_progress">Still in progress</option>
              <option value="not_resolved">Not resolved</option>
            </select>
            <input aria-label="Outcome note" {...FIELDS.markOutcome.note} className={`${inputCls} min-w-52 flex-1`} value={outcomeNote} onChange={(e) => setOutcomeNote(e.target.value)} placeholder="Outcome note (optional) — what happened?" />
            <button type="button" disabled={mark.isPending} onClick={() => mark.mutate()} className="btn btn-primary">
              Save outcome
            </button>
          </div>
          {actionError && <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">{actionError}</p>}
        </section>
      )}

      {/* PROBLEM CLINIC conversion: one clinic per problem; panel is picked
          from this problem's responders; observers register on the clinic. */}
      {detail.data?.clinicId != null && (
        <section className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]" aria-label="Problem Clinic">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-[var(--navy)]">This problem has a Problem Clinic</h2>
              <p className="text-sm text-[var(--dim)]">A scheduled group session with verified responders on the panel — mentees can register to observe.</p>
            </div>
            <button type="button" onClick={() => nav.openClinic(detail.data!.clinicId!)} className="btn btn-primary">
              View clinic →
            </button>
          </div>
        </section>
      )}
      {isOwner && detail.data?.clinicId == null && (
        <section className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]" aria-label="Convert to a Problem Clinic">
          <h2 className="font-bold text-[var(--navy)]">Turn this into a Problem Clinic</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            A scheduled group session for this one problem: up to 3 of its responders sit on the panel,
            mentees register to observe, and the clinic's outcome is recorded back onto this problem.
          </p>
          {!showClinicForm && (
            <button type="button" onClick={() => setShowClinicForm(true)} className="mt-3 btn btn-primary">
              Schedule a clinic
            </button>
          )}
          {showClinicForm && (
            <form
              className="mt-3 space-y-3"
              aria-label="Schedule a Problem Clinic"
              onSubmit={(e) => {
                e.preventDefault();
                if (!clinicWhen) { setClinicError("Pick a date and time for the clinic."); return; }
                if (clinicPanel.length === 0) { setClinicError("Pick at least one responder for the panel."); return; }
                createClinic.mutate();
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="clinic-when">Date &amp; time (IST)</label>
                  <input id="clinic-when" className={inputCls} type="datetime-local" value={clinicWhen} onChange={(e) => setClinicWhen(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="clinic-price">Observer seat price (₹299–₹1,199)</label>
                  <input id="clinic-price" {...FIELDS.createClinic.seatPriceInr} className={inputCls} type="number" value={clinicPrice} onChange={(e) => setClinicPrice(Number(e.target.value))} />
                </div>
              </div>
              {/* COMMUNITY HOSTING (magnet edit): only shown to members
                  who direct a Partner Community. The Director sets the
                  community's share per event (0–20%); VeriPeers stays
                  10%; the split is printed on the clinic and locked. */}
              {hostableCommunities.length > 0 && (
                <div className="rounded-xl bg-[var(--surface-2)] p-3 ring-1 ring-[var(--border)]">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelCls} htmlFor="clinic-community">Host it under your community? (optional)</label>
                      <select id="clinic-community" className={inputCls} value={clinicCommunity} onChange={(e) => setClinicCommunity(e.target.value === "" ? "" : Number(e.target.value))}>
                        <option value="">No — just my clinic</option>
                        {hostableCommunities.map((c) => (
                          <option key={c.id} value={c.id}>{c.name} (you direct it)</option>
                        ))}
                      </select>
                    </div>
                    {clinicCommunity !== "" && (
                      <div>
                        <label className={labelCls} htmlFor="clinic-share">Community's share of each seat (0–20%)</label>
                        <input id="clinic-share" {...FIELDS.createClinic.communitySharePct} className={inputCls} type="number" value={clinicShare} onChange={(e) => setClinicShare(Number(e.target.value))} />
                      </div>
                    )}
                  </div>
                  {clinicCommunity !== "" && (
                    <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                      Each {inr(clinicPrice)} seat then splits three ways: you (the host) {inr(clinicPrice - Math.round((clinicPrice * clinicShare) / 100) - (clinicPrice - Math.round(clinicPrice * 0.9)))},
                      your community {inr(Math.round((clinicPrice * clinicShare) / 100))} ({clinicShare}%), VeriPeers {inr(clinicPrice - Math.round(clinicPrice * 0.9))} (10%).
                      The split is printed on the clinic page and locked once the clinic is created — it can never change after seats sell.
                      The community's share lands in its earnings, in your Director tools.
                    </p>
                  )}
                </div>
              )}
              <fieldset>
                <legend className={labelCls}>Panel — up to 3 responders on this problem</legend>
                <div className="space-y-1.5">
                  {[...new Map((detail.data?.responses ?? []).map((r) => [r.responder.userId, r.responder])).values()].map((m) => (
                    <label key={m.userId} className="flex min-h-9 items-center gap-2 text-sm text-[var(--text)]">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={clinicPanel.includes(m.userId)}
                        onChange={(e) => setClinicPanel((prev) => e.target.checked ? [...prev, m.userId].slice(0, 3) : prev.filter((id) => id !== m.userId))}
                      />
                      {m.name} ({m.role}) · Help Score {m.helpScore}
                    </label>
                  ))}
                  {(detail.data?.responses.length ?? 0) === 0 && (
                    <p className="text-sm text-[var(--dim)]">No responses yet — a clinic panel is picked from responders, so wait for answers first.</p>
                  )}
                </div>
              </fieldset>
              {clinicError && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{clinicError}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={createClinic.isPending} className="btn btn-primary">
                  {createClinic.isPending ? "Scheduling…" : "Create clinic"}
                </button>
                <button type="button" onClick={() => setShowClinicForm(false)} className="btn btn-ghost">Cancel</button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="mt-6" aria-label="Responses">
        <SectionTitle>Responses ({detail.data?.responses.length ?? 0})</SectionTitle>
        <div className="space-y-3">
          {(detail.data?.responses ?? []).map((r) => (
            <article key={r.id} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
              <div className="flex items-start gap-3">
                <Initials name={r.responder.name} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-bold text-[var(--navy)]">{r.responder.name}</p>
                    <RoleBadge role={r.responder.role} />
                    {r.responder.isDemo && <DemoTag />}
                    {r.isIntroAccepted && <span className="rounded-full bg-[var(--ok-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ok)]">Intro accepted</span>}
                  </div>
                  <p className="text-xs text-[var(--dim)]">{r.responder.vpid} · {fmtDateTime(r.createdAt)}</p>
                  <p className="mt-2 text-sm whitespace-pre-wrap text-[var(--text)]">{r.body}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => nav.verifyVpid(r.responder.vpid)} className="btn btn-soft btn-sm">
                      Verify responder
                    </button>
                    <button type="button" onClick={() => nav.openProfile(r.responder.userId)} className="btn btn-soft btn-sm" aria-label={`View ${r.responder.name}'s profile`}>
                      Profile · Help Score {r.responder.helpScore}
                    </button>
                    {/* Talk in personal (edit v6): message the responder
                        directly from their answer. */}
                    {user && user.userId !== r.responder.userId && (
                      <button type="button" onClick={() => nav.openChatWith(r.responder.userId)} className="btn btn-primary btn-sm" aria-label={`Message ${r.responder.name}`}>
                        Message
                      </button>
                    )}
                    {/* Trust Shield entry point on every response (#12). */}
                    {user && user.userId !== r.responder.userId && (
                      <ReportButton user={user} targetType="response" targetId={r.id} targetLabel={`this response by ${r.responder.name}`} toast={nav.toast} />
                    )}
                    {isOwner && !r.isIntroAccepted && (
                      <button type="button" disabled={accept.isPending} onClick={() => accept.mutate(r.id)} className="btn btn-primary btn-sm" aria-label={`Accept response by ${r.responder.name} as an intro`}>
                        Accept as intro
                      </button>
                    )}
                    {/* Outcome-verified review entry: only the owner, only
                        after this intro was accepted, only once. */}
                    {isOwner && r.isIntroAccepted && !(detail.data?.reviewedResponderIds ?? []).includes(r.responder.userId) && reviewFor !== r.responder.userId && (
                      <button type="button" onClick={() => { setReviewFor(r.responder.userId); setReviewError(""); }} className="btn btn-primary btn-sm" aria-label={`Review ${r.responder.name}`}>
                        Review this help
                      </button>
                    )}
                    {isOwner && r.isIntroAccepted && (detail.data?.reviewedResponderIds ?? []).includes(r.responder.userId) && (
                      <span className="text-xs font-semibold text-[var(--ok)]">✓ Reviewed — see their profile</span>
                    )}
                  </div>
                  {isOwner && reviewFor === r.responder.userId && (
                    <form
                      className="mt-3 space-y-2 rounded-lg bg-[var(--navy-soft)]/60 p-3"
                      aria-label={`Review ${r.responder.name}`}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (reviewBody.trim().length < 10) { setReviewError("Write at least a line or two about how they helped (10+ characters)."); return; }
                        createReview.mutate(r.responder.userId);
                      }}
                    >
                      <p className="text-xs font-semibold text-[var(--navy)]">
                        Outcome-verified review — it will display the linked outcome from this problem. Reviews are only possible because this intro was completed.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs font-bold text-[var(--navy)]" htmlFor={`rating-${r.id}`}>Rating</label>
                        <select id={`rating-${r.id}`} className={inputCls} value={reviewRating} onChange={(e) => setReviewRating(Number(e.target.value))} aria-label="Star rating">
                          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n === 1 ? "" : "s"}</option>)}
                        </select>
                      </div>
                      <textarea {...FIELDS.createReview.body} className={inputCls} rows={3} value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} placeholder="What did they help you do, and what was the result?" aria-label="Review text" />
                      {reviewError && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{reviewError}</p>}
                      <div className="flex gap-2">
                        <button type="submit" disabled={createReview.isPending} className="btn btn-primary btn-sm">
                          {createReview.isPending ? "Saving…" : "Publish review"}
                        </button>
                        <button type="button" onClick={() => setReviewFor(null)} className="btn btn-ghost btn-sm">Cancel</button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </article>
          ))}
          {(detail.data?.responses.length ?? 0) === 0 && <EmptyState text="No responses yet. Pehla jawab aapka ho sakta hai — be the first verified voice on this problem." />}
        </div>
      </section>

      {user && !isOwner && (
        <form
          className="mt-5 space-y-2 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]"
          aria-label="Respond to this problem"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim().length < 10) { setRespondError("Write at least a few lines (10+ characters) — specific experience helps most."); return; }
            respond.mutate();
          }}
        >
          <label className={labelCls} htmlFor="resp-body">Your response</label>
          <textarea id="resp-body" {...FIELDS.respondToProblem.body} className={inputCls} rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Share what actually worked for you — steps, numbers, mistakes to avoid." />
          {respondError && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{respondError}</p>}
          <button type="submit" disabled={respond.isPending} className="btn btn-primary">
            {respond.isPending ? "Posting…" : "Post response"}
          </button>
        </form>
      )}
      {!user && (
        <p className="mt-5 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
          <button type="button" className="font-bold underline" onClick={() => nav.go("auth")}>Sign in</button> to respond to this problem.
        </p>
      )}
    </div>
  );
}

/** Discover: the public directory the live site was missing — search plus
 *  role / sector / city filters over real member rows. */
function DiscoverView({ nav, user, initialRole = "All" }: { nav: Nav; user: Member | null; initialRole?: "All" | (typeof ROLES)[number] }) {
  // The main-nav "Mentors" item lands here with initialRole "Mentor"
  // (edit v6) — same directory, preset filter, remounted by key in App.
  const [role, setRole] = useState<"All" | (typeof ROLES)[number]>(initialRole);
  const [sector, setSector] = useState("");
  const [city, setCity] = useState("");
  const [query, setQuery] = useState("");
  const directory = useQuery({
    queryKey: ["directory", role, sector, city, query, user?.userId ?? 0],
    // Safety edit: members the viewer blocked are hidden from them.
    queryFn: () => api.listDirectory({ role, sector, city, query, ...(user ? { viewerUserId: user.userId } : {}) }),
  });
  return (
    <div>
      <PageHead
        kicker="People"
        title={initialRole === "Mentor" ? "Mentors" : "Find people"}
        sub="Every person here has a VPID you can check. Tap Message to talk to them directly."
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-4">
        <input aria-label="Search by name, skill or keyword" {...FIELDS.listDirectory.query} className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, skill, keyword…" />
        <select aria-label="Filter by role" className={inputCls} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
          <option value="All">All roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{r}s</option>)}
        </select>
        <select aria-label="Filter by sector" className={inputCls} value={sector} onChange={(e) => setSector(e.target.value)}>
          <option value="">All sectors</option>
          {(directory.data?.sectors ?? SECTORS).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Filter by city" className={inputCls} value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">All cities</option>
          {(directory.data?.cities ?? CITIES).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {directory.isPending && <SkeletonCards count={4} />}
      {directory.isError && <EmptyState text="The directory could not be loaded. Please reload." />}
      <div className="grid gap-3 sm:grid-cols-2">
        {(directory.data?.members ?? []).map((m) => (
          <MemberCard
            key={m.userId} member={m} onVerify={nav.verifyVpid} onProfile={nav.openProfile}
            onMessage={user && user.userId !== m.userId ? nav.openChatWith : undefined}
          />
        ))}
      </div>
      {directory.data && directory.data.members.length === 0 && (
        <EmptyState
          text="No members match these filters yet. Try a wider search."
          action={{ label: "Clear filters", onClick: () => { setRole("All"); setSector(""); setCity(""); setQuery(""); } }}
        />
      )}
    </div>
  );
}

/** Communities: official broadcast communities + specialised ones.
 *  Founders/Mentors can create; everyone signed in can join. */
function CommunitiesView({ nav, user }: { nav: Nav; user: Member | null }) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sector, setSector] = useState(SECTORS[0] ?? "SaaS");
  const [formError, setFormError] = useState("");
  // Create-community WIZARD (edit v6): 3 steps — 1) name + topic,
  // 2) who can join, 3) what it is for + create. You become the host.
  const [step, setStep] = useState(1);
  const [allowedRoles, setAllowedRoles] = useState<Array<"Founder" | "Mentor" | "Mentee">>(["Founder", "Mentor", "Mentee"]);
  // Partner edit: step 1 also chooses the community TYPE — "normal" or
  // "partner" (I run an existing community outside VeriPeers). Partner
  // adds the identity fields at step 3 (story + city) and, server-side,
  // the invite code, approval-based joining and Partner Admin tools.
  // Magnet edit: two more federation tracks — "ecell" (college E-Cell,
  // joins the Problem League) and "corporate" (company community, gets
  // the client board + talent window). All partner-ish types share the
  // Director tools; the track decides the extras.
  const [communityType, setCommunityType] = useState<"normal" | "partner" | "ecell" | "corporate">("normal");
  const [aboutText, setAboutText] = useState("");
  const [partnerCity, setPartnerCity] = useState(CITIES[0] ?? "Pune");
  const [foundedYear, setFoundedYear] = useState("");
  const list = useQuery({ queryKey: ["communities"], queryFn: () => api.listCommunities({}) });
  const canCreate = !!user && user.role !== "Mentee";

  const create = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.createCommunity({
        userId: user.userId, name, description, sector, allowedRoles,
        communityType, aboutText: communityType !== "normal" ? aboutText : "",
        partnerCity: communityType !== "normal" ? partnerCity : "",
        ...(communityType !== "normal" && foundedYear.trim() ? { foundedYear: Number(foundedYear) } : {}),
      });
    },
    onSuccess: (res) => {
      setName(""); setDescription(""); setAboutText(""); setFoundedYear(""); setShowForm(false); setFormError(""); setStep(1);
      void queryClient.invalidateQueries({ queryKey: ["communities"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      nav.toast(
        res.inviteCode
          ? `Your Partner Community is live — you are its Community Director. Your invite code is ${res.inviteCode} — share it with your members.`
          : "Your community is live — you are its host.",
      );
      nav.openCommunity(res.id);
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not create the community."),
  });
  const join = useMutation({
    mutationFn: async (communityId: number) => {
      if (!user) throw new Error("Sign in to join.");
      return api.joinCommunity({ userId: user.userId, communityId });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["communities"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not join."),
  });

  // JOIN WITH AN INVITE CODE (partner edit): a member whose community
  // moved to VeriPeers types the code their admin shared → sees the
  // community and its Partner Admin → requests to join (or joins
  // instantly when the admin opened intake).
  const [inviteInput, setInviteInput] = useState("");
  const [inviteError, setInviteError] = useState("");
  const lookup = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first — then enter your community's code.");
      return api.lookupInviteCode({ code: inviteInput, userId: user.userId });
    },
    onError: (e) => setInviteError(e instanceof Error ? e.message : "Could not check that code."),
  });
  const requestJoin = useMutation({
    mutationFn: async (args: { communityId: number; viaInvite: boolean }) => {
      if (!user) throw new Error("Sign in first.");
      return api.requestToJoinCommunity({ userId: user.userId, communityId: args.communityId, viaInvite: args.viaInvite });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["communities"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      if (lookup.data?.community) lookup.mutate();
      nav.toast(
        res.status === "joined" ? "You joined the community — welcome!"
          : res.status === "already_member" ? "You are already a member of this community."
            : "Request sent. The Community Partner Admin will approve it — you will get a notification.",
      );
    },
    onError: (e) => setInviteError(e instanceof Error ? e.message : "Could not send the request."),
  });

  return (
    <div>
      <PageHead
        kicker="Communities"
        title="Communities"
        sub="Join a community and talk there. Founders and Mentors can also create their own community and host it."
        action={canCreate && !showForm ? (
          <button type="button" onClick={() => setShowForm(true)} className="btn btn-primary">
            Create my community
          </button>
        ) : undefined}
      />
      {user?.role === "Mentee" && (
        <p className="mb-4 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
          You can join communities and post in them. Creating a community is for Founders and Mentors — you become its host, so it needs a verified host VPID.
        </p>
      )}
      {/* FEDERATION STRIP (magnet edit): the two public faces of the
          Community Magnet layer — sponsors find opted-in communities in
          the Marketplace; E-Cells compete in the Problem League. */}
      <section className="mb-5 grid gap-3 sm:grid-cols-2" aria-label="Community federation">
        <div className="rounded-2xl bg-[var(--navy)] p-4 text-white ring-1 ring-[var(--accent-2)]">
          <h2 className="font-extrabold">Sponsorship Marketplace</h2>
          <p className="mt-1 text-sm text-white/75">
            Partner Communities can opt in and be found by sponsors — with verified member numbers a WhatsApp group cannot show.
            The Director approves every deal and negotiates it; VeriPeers keeps a fixed 10%.
          </p>
          <button type="button" onClick={() => nav.go("sponsors")} className="mt-3 min-h-10 rounded-lg bg-white px-4 text-sm font-extrabold text-[var(--navy)]" aria-label="Open the Sponsorship Marketplace">
            Browse the Marketplace →
          </button>
        </div>
        <div className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
          <h2 className="font-extrabold text-[var(--navy)]">E-Cell Problem League</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">
            College E-Cells on VeriPeers, ranked by confirmed outcomes and problems their members answered — never by raw signups.
          </p>
          <button type="button" onClick={() => nav.go("league")} className="btn btn-soft mt-3" aria-label="Open the E-Cell Problem League">
            See the League →
          </button>
        </div>
      </section>
      {/* JOIN WITH AN INVITE CODE (partner edit): the member-onboarding
          entry point. A community admin shares one code; their members
          land here, see the community + its admin, and request to join. */}
      <section className="mb-5 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)] sm:p-5" aria-label="Join with an invite code">
        <h2 className="font-extrabold text-[var(--navy)]">Join with an invite code</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Has your existing community — a founders club, meetup group, E-Cell or alumni group — moved here?
          Your admin has a code like <span className="font-mono font-bold text-[var(--navy)]">VP-XXXXXX-XXXX</span>. Enter it to find your community.
        </p>
        {user ? (
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (inviteInput.trim().length < 4) { setInviteError("Enter the full code your admin shared with you."); return; }
              setInviteError("");
              lookup.mutate();
            }}
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <label className={labelCls} htmlFor="invite-code">Community invite code</label>
                <input
                  id="invite-code" {...FIELDS.lookupInviteCode.code} className={inputCls} value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                  placeholder="VP-XXXXXX-XXXX" autoComplete="off"
                  aria-describedby="invite-code-note"
                />
              </div>
              <button type="submit" disabled={lookup.isPending} className="btn btn-primary self-end">
                {lookup.isPending ? "Checking…" : "Find my community"}
              </button>
            </div>
            <p id="invite-code-note" className="mt-1 text-xs text-[var(--dim)]">Try the demo Partner Community's code: <span className="font-mono font-bold text-[var(--navy)]">VP-PUNESF-2026</span></p>
          </form>
        ) : (
          <p className="mt-3 text-sm text-[var(--dim)]">
            <button type="button" className="font-bold text-[var(--navy)] underline" onClick={() => nav.go("auth")}>Sign in or sign up</button>{" "}
            — you can also type the code during sign-up, and your join request is sent automatically.
          </p>
        )}
        {inviteError && <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">{inviteError}</p>}
        {lookup.data && !lookup.data.found && (
          <p role="alert" className="mt-3 rounded-lg bg-[var(--bad-bg)] px-3 py-2 text-sm font-semibold text-[var(--bad)]">
            That code does not match any Partner Community. Check the code with your admin — codes change when an admin regenerates them.
          </p>
        )}
        {lookup.data?.found && lookup.data.community && (
          <div className="mt-3 rounded-xl bg-[var(--surface-2)] p-4 ring-1 ring-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <PartnerBadge />
              {lookup.data.community.isFoundingPartner && <FoundingTag />}
              <MetaChip>{lookup.data.community.sector}</MetaChip>
              {lookup.data.community.partnerCity && <MetaChip>{lookup.data.community.partnerCity}</MetaChip>}
            </div>
            <h3 className="mt-2 text-lg font-extrabold text-[var(--navy)]">{lookup.data.community.name}</h3>
            <p className="text-xs font-semibold text-[var(--dim)]">Hosted on VeriPeers</p>
            <p className="mt-1 text-sm text-[var(--dim)]">{lookup.data.community.description}</p>
            {lookup.data.community.admin && (
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
                Run by <span className="font-bold text-[var(--navy)]">{lookup.data.community.admin.name}</span>
                <DirectorBadge />
                <span className="text-[var(--dim)]">{lookup.data.community.admin.vpid}</span>
              </p>
            )}
            <p className="mt-1 text-xs text-[var(--dim)]">{lookup.data.community.memberCount} member{lookup.data.community.memberCount === 1 ? "" : "s"} already here</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => nav.openCommunity(lookup.data!.community!.id)} className="btn btn-soft">
                View community page
              </button>
              {lookup.data.joined ? (
                <p className="self-center text-sm font-bold text-[var(--navy)]">You are a member of this community.</p>
              ) : lookup.data.requestStatus === "pending" ? (
                <p className="self-center text-sm font-bold text-[var(--gold-deep)]">Request sent — waiting for the admin to approve.</p>
              ) : (
                <button
                  type="button" disabled={requestJoin.isPending}
                  onClick={() => requestJoin.mutate({ communityId: lookup.data!.community!.id, viaInvite: true })}
                  className="btn btn-primary"
                  aria-label={lookup.data.community.intakeOpen ? `Join ${lookup.data.community.name} now` : `Request to join ${lookup.data.community.name}`}
                >
                  {requestJoin.isPending ? "Sending…" : lookup.data.community.intakeOpen ? "Join now" : "Request to join"}
                </button>
              )}
            </div>
            {lookup.data.requestStatus === "rejected" && !lookup.data.joined && (
              <p className="mt-2 text-xs text-[var(--dim)]">An earlier request was not approved. You can request again — the button above sends a fresh request.</p>
            )}
          </div>
        )}
      </section>
      {showForm && canCreate && (
        <form
          className="mb-5 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)] sm:p-5"
          aria-label="Create a community"
          onSubmit={(e) => {
            e.preventDefault();
            if (step === 1) {
              if (name.trim().length < 4) { setFormError("Community name needs at least 4 characters."); return; }
              setFormError(""); setStep(2); return;
            }
            if (step === 2) {
              if (allowedRoles.length === 0) { setFormError("Choose at least one — who can join?"); return; }
              setFormError(""); setStep(3); return;
            }
            if (description.trim().length < 10) { setFormError("Describe the community in at least 10 characters."); return; }
            create.mutate();
          }}
        >
          <StepBar step={step} total={3} label={step === 1 ? "Type, name and topic" : step === 2 ? "Who can join" : "What it is for"} />
          {step === 1 && (
            <div className="space-y-3">
              {/* Partner edit: the TYPE choice is what makes a community
                  special. Normal = a new community born on VeriPeers.
                  Partner = an existing real-world community moving here
                  with its own identity, invite code and admin tools. */}
              <fieldset>
                <legend className={labelCls}>What kind of community is this?</legend>
                <div className="space-y-2" role="radiogroup" aria-label="Community type">
                  <button
                    type="button" role="radio" aria-checked={communityType === "normal"}
                    onClick={() => setCommunityType("normal")}
                    className={`block w-full rounded-xl px-4 py-3 text-left ring-1 ${communityType === "normal" ? "bg-[var(--navy-soft)] ring-[var(--navy)]" : "bg-white ring-[var(--border)]"}`}
                  >
                    <span className="text-sm font-extrabold text-[var(--navy)]">Normal community</span>
                    <span className="mt-0.5 block text-xs text-[var(--dim)]">A new community starting on VeriPeers. Anyone in the roles you choose can join right away.</span>
                  </button>
                  <button
                    type="button" role="radio" aria-checked={communityType === "partner"}
                    onClick={() => setCommunityType("partner")}
                    className={`block w-full rounded-xl px-4 py-3 text-left ring-1 ${communityType === "partner" ? "bg-[var(--warn-bg)] ring-[var(--accent-2)]" : "bg-white ring-[var(--border)]"}`}
                  >
                    <span className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[var(--navy)]">Partner Community <PartnerBadge /></span>
                    <span className="mt-0.5 block text-xs text-[var(--dim)]">
                      I run an existing community outside VeriPeers — a founders club, meetup group or alumni group.
                      Your community keeps its own name and identity first, you become its Community Director, members join
                      through your invite code with your approval, and you get chapters, announcements, a member list you can export,
                      a Verified Community Seal, sponsorship proposals and a community fund in your Director tools.
                    </span>
                  </button>
                  <button
                    type="button" role="radio" aria-checked={communityType === "ecell"}
                    onClick={() => setCommunityType("ecell")}
                    className={`block w-full rounded-xl px-4 py-3 text-left ring-1 ${communityType === "ecell" ? "bg-[var(--warn-bg)] ring-[var(--accent-2)]" : "bg-white ring-[var(--border)]"}`}
                  >
                    <span className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[var(--navy)]">E-Cell Community <TrackTag track="ecell" /></span>
                    <span className="mt-0.5 block text-xs text-[var(--dim)]">
                      I lead a college Entrepreneurship Cell. Everything a Partner Community gets, plus your E-Cell competes in the
                      E-Cell Problem League — ranked by confirmed outcomes and problems answered, never by raw signups — and your
                      student organisers earn checkable VPID records.
                    </span>
                  </button>
                  <button
                    type="button" role="radio" aria-checked={communityType === "corporate"}
                    onClick={() => setCommunityType("corporate")}
                    className={`block w-full rounded-xl px-4 py-3 text-left ring-1 ${communityType === "corporate" ? "bg-[var(--warn-bg)] ring-[var(--accent-2)]" : "bg-white ring-[var(--border)]"}`}
                  >
                    <span className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[var(--navy)]">Corporate Community <TrackTag track="corporate" /></span>
                    <span className="mt-0.5 block text-xs text-[var(--dim)]">
                      I run a company community — customers, alumni or an internal builder network. Everything a Partner Community gets,
                      plus a client board (post real requirements, verified founders respond) and a talent window that works only with
                      each member's consent, per request. Employees get the full mentor network as a member benefit.
                    </span>
                  </button>
                </div>
              </fieldset>
              <div>
                <label className={labelCls} htmlFor="c-name">Community name</label>
                <input id="c-name" {...FIELDS.createCommunity.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Indore D2C Founders" />
              </div>
              <div>
                <label className={labelCls} htmlFor="c-sector">Topic (sector)</label>
                <select id="c-sector" className={inputCls} value={sector} onChange={(e) => setSector(e.target.value)}>
                  {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          )}
          {step === 2 && (
            <fieldset>
              <legend className={labelCls}>Who can join?</legend>
              <div className="space-y-2">
                {ROLES.map((r) => (
                  <label key={r} className="flex min-h-11 items-center gap-2 rounded-lg bg-[var(--surface-2)] px-3 text-sm font-semibold text-[var(--text)] ring-1 ring-[var(--border)]">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={allowedRoles.includes(r)}
                      onChange={(e) => setAllowedRoles((prev) => e.target.checked ? [...prev, r] : prev.filter((x) => x !== r))}
                      aria-label={`${r}s can join`}
                    />
                    {r}s can join
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-[var(--dim)]">Only the roles you tick can join. You, the host, are always a member.</p>
              {communityType !== "normal" && (
                <p className="mt-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-xs font-semibold text-[var(--gold-deep)]">
                  Partner Communities join by approval: members request to join (or use your invite code) and you approve each one.
                  You can open instant joining later from your Director tools.
                </p>
              )}
            </fieldset>
          )}
          {step === 3 && (
            <div className="space-y-3">
              <div>
                <label className={labelCls} htmlFor="c-desc">What is this community for?</label>
                <textarea id="c-desc" {...FIELDS.createCommunity.description} className={inputCls} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Say it in simple words — who should join and what will you talk about?" />
              </div>
              {communityType !== "normal" && (
                <>
                  <div>
                    <label className={labelCls} htmlFor="c-city">Your community's home city</label>
                    <select id="c-city" className={inputCls} value={partnerCity} onChange={(e) => setPartnerCity(e.target.value)}>
                      {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="c-founded">Year your community was founded (optional)</label>
                    <input id="c-founded" className={inputCls} type="number" min={1950} max={2026} value={foundedYear} onChange={(e) => setFoundedYear(e.target.value)} placeholder="e.g. 2023 — shown on your Verified Community Seal" />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="c-about">About your community — its own story</label>
                    <textarea id="c-about" {...FIELDS.createCommunity.aboutText} className={inputCls} rows={4} value={aboutText} onChange={(e) => setAboutText(e.target.value)} placeholder="Where did this community start? What do you do offline — monthly meetups, demo days, dinners? This appears on your community page, in your words, under your community's name." />
                    <p className="mt-1 text-xs text-[var(--dim)]">Your identity leads: the page shows your community's name first and biggest, with “Hosted on VeriPeers” small under it.</p>
                  </div>
                </>
              )}
              <p className="rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-xs text-[var(--navy)]">
                {communityType !== "normal"
                  ? "You will be shown as the Community Director, with your name, VPID and Director badge. After creating, your invite code, gold Director card and Director tools wait in your dashboard under “My Partner Community”."
                  : "You will be shown as the host, with your name and VPID. Members can post and reply in the community discussion."}
              </p>
            </div>
          )}
          {formError && <p role="alert" className="mt-3 text-sm font-medium text-[var(--bad)]">{formError}</p>}
          <div className="mt-4 flex gap-2">
            {step > 1 && (
              <button type="button" onClick={() => { setStep(step - 1); setFormError(""); }} className="btn btn-soft flex-1">Back</button>
            )}
            {step < 3 ? (
              <button type="submit" className="btn btn-primary flex-1">Next</button>
            ) : (
              <button type="submit" disabled={create.isPending} className="btn btn-primary flex-1">
                {create.isPending ? "Creating…" : "Create community"}
              </button>
            )}
            <button type="button" onClick={() => { setShowForm(false); setStep(1); }} className="btn btn-ghost">Cancel</button>
          </div>
        </form>
      )}
      {formError && !showForm && <p role="alert" className="mb-3 text-sm font-medium text-[var(--bad)]">{formError}</p>}
      {list.isPending && <SkeletonCards count={4} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {(list.data?.communities ?? []).map((c) => (
          <article key={c.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.kind === "official" ? "bg-[var(--navy)] text-white" : "bg-[var(--navy-soft)] text-[var(--navy)]"}`}>
                {c.kind === "official" ? "Official" : "Specialised"}
              </span>
              {c.isPartner && <PartnerBadge />}
              {c.isPartner && c.isFoundingPartner && <FoundingTag />}
              {c.isPartner && <TrackTag track={c.track} />}
              {/* FEATURED (magnet edit): the 250-member milestone —
                  earned by real member count only, never bought. */}
              {c.isPartner && c.memberCount >= 250 && (
                <span className="inline-block rounded-full bg-[var(--accent-2)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white uppercase">★ Featured</span>
              )}
              {c.isPartner && c.sponsorOptIn && (
                <span className="inline-block rounded-full bg-[var(--ok-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ok)] ring-1 ring-[var(--ok-ring)]">Open to sponsors</span>
              )}
              {c.isDemo && <DemoTag />}
              <MetaChip>{c.sector}</MetaChip>
            </div>
            <h3 className="mt-2 font-bold text-[var(--navy)]">{c.name}</h3>
            {c.isPartner && <p className="text-xs font-semibold text-[var(--dim)]">Hosted on VeriPeers</p>}
            <p className="mt-1 line-clamp-3 text-sm text-[var(--dim)]">{c.description}</p>
            <p className="mt-2 text-xs text-[var(--dim)]">
              {c.memberCount} member{c.memberCount === 1 ? "" : "s"} · {c.isPartner ? "Run by" : "Host"}: {c.hostName}{c.hostVpid && <> · {c.hostVpid}</>}
              {c.kind !== "official" && c.allowedRoles.length > 0 && c.allowedRoles.length < 3 && <> · For {c.allowedRoles.join(" & ")}s</>}
              {c.isPartner && (c.intakeOpen ? <> · Joining is open</> : <> · Joining by admin approval</>)}
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => nav.openCommunity(c.id)} className="btn btn-soft btn-sm flex-1" aria-label={`Open community ${c.name}`}>
                Open community
              </button>
              {user && c.isPartner && !c.intakeOpen ? (
                <button
                  type="button" disabled={requestJoin.isPending}
                  onClick={() => requestJoin.mutate({ communityId: c.id, viaInvite: false })}
                  className="min-h-9 flex-1 rounded-lg bg-[var(--navy)] px-3 text-sm font-semibold text-white disabled:opacity-60"
                  aria-label={`Request to join community ${c.name}`}
                >
                  Request to join
                </button>
              ) : user ? (
                <button type="button" disabled={join.isPending} onClick={() => join.mutate(c.id)} className="min-h-9 flex-1 rounded-lg bg-[var(--navy)] px-3 text-sm font-semibold text-white disabled:opacity-60" aria-label={`Join community ${c.name}`}>
                  Join community
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      {list.data && list.data.communities.length === 0 && <EmptyState text="No communities yet." />}
    </div>
  );
}

/** CORPORATE CLIENT BOARD + TALENT WINDOW (magnet edit) — rendered on a
 *  corporate community's page. The board: the company posts genuine
 *  requirements; verified Founders/Mentors express interest; the poster
 *  closes a requirement by naming who actually did the work (a recorded
 *  outcome — never a claimed deal value). The talent window: a member of
 *  this community asks ONE member for full-profile access with a stated
 *  purpose; nothing is shared unless that member approves (they decide
 *  in their dashboard). */
function ClientBoard({ nav, user, communityId, joined, isDirector }: { nav: Nav; user: Member | null; communityId: number; joined: boolean; isDirector: boolean }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const board = useQuery({
    queryKey: ["client-board", communityId, user?.userId ?? 0],
    queryFn: () => api.listClientRequests({ communityId, ...(user ? { userId: user.userId } : {}) }),
  });
  const safety = useQuery({
    queryKey: ["my-safety", user?.userId ?? 0],
    queryFn: () => api.getMySafety({ userId: user!.userId }),
    enabled: !!user,
  });
  const [pledgeTicked, setPledgeTicked] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["client-board", communityId] });
  };
  const post = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      if (safety.data && !safety.data.pledgePosts) {
        if (!pledgeTicked) throw new Error("Tick the pledge box first: “I will keep this professional. No spam, no abuse, no scams.”");
        await api.acceptPledge({ userId: user.userId, kind: "posts" });
      }
      return api.createClientRequest({ userId: user.userId, communityId, title, description });
    },
    onSuccess: () => {
      setTitle(""); setDescription(""); setError("");
      invalidate();
      nav.toast("Requirement posted on the client board — verified founders and mentors can now express interest.");
    },
    onError: (e) => setError(e instanceof Error ? e.message.replace(/^PLEDGE_REQUIRED: /, "") : "Could not post the requirement."),
  });
  const interest = useMutation({
    mutationFn: async (requestId: number) => {
      if (!user) throw new Error("Sign in first.");
      return api.expressClientInterest({ userId: user.userId, requestId });
    },
    onSuccess: () => {
      invalidate();
      nav.toast("Interest recorded — the poster has been notified. If you fit, message them from here.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not record your interest."),
  });
  const [closePartner, setClosePartner] = useState<Record<number, number | "">>({});
  const [closeNote, setCloseNote] = useState<Record<number, string>>({});
  const close = useMutation({
    mutationFn: async (args: { requestId: number; partnerUserId?: number }) => {
      if (!user) throw new Error("Sign in first.");
      return api.closeClientRequest({
        userId: user.userId, requestId: args.requestId,
        ...(args.partnerUserId ? { partnerUserId: args.partnerUserId } : {}),
        note: closeNote[args.requestId] ?? "",
      });
    },
    onSuccess: () => {
      invalidate();
      nav.toast("Requirement closed — the outcome is recorded on the board.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not close the requirement."),
  });

  // TALENT WINDOW: search the directory, ask one member, state why.
  const [talentQuery, setTalentQuery] = useState("");
  const [talentPurpose, setTalentPurpose] = useState("");
  const directory = useQuery({
    queryKey: ["talent-directory", talentQuery],
    queryFn: () => api.listDirectory({ query: talentQuery, ...(user ? { viewerUserId: user.userId } : {}) }),
    enabled: joined && talentQuery.trim().length >= 2,
  });
  const talent = useMutation({
    mutationFn: async (targetUserId: number) => {
      if (!user) throw new Error("Sign in first.");
      return api.requestTalentAccess({ userId: user.userId, communityId, targetUserId, purpose: talentPurpose });
    },
    onSuccess: () => {
      setTalentPurpose(""); setTalentQuery("");
      nav.toast("Request sent. Nothing about their profile is shared unless they approve it — that consent rule is the point of the talent window.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not send the request."),
  });

  const requests = board.data?.requests ?? [];
  return (
    <section className="mt-5" aria-label="Client board">
      <SectionTitle sub="This company posts real requirements here. Verified Founders and Mentors express interest; when work happens, the poster closes the requirement naming who did it — that confirmed pairing is the outcome record. No deal values are ever claimed.">
        Client board
      </SectionTitle>
      {board.isPending && <SkeletonCards count={1} />}
      <div className="space-y-3">
        {requests.map((r) => (
          <article key={r.id} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill status={r.status === "closed_confirmed" ? "completed" : r.status} />
              {r.isDemo && <DemoTag />}
              <span className="text-xs text-[var(--dim)]">{fmtDateTime(r.createdAt)} · {r.interestCount} interested</span>
            </div>
            <h3 className="mt-1.5 font-extrabold text-[var(--navy)]">{r.title}</h3>
            <p className="mt-1 text-sm whitespace-pre-wrap text-[var(--text)]">{r.description}</p>
            <p className="mt-2 text-sm text-[var(--dim)]">
              Posted by <span className="font-bold text-[var(--navy)]">{r.author.name}</span> · {r.author.vpid}
              {user && user.userId !== r.author.userId && (
                <button type="button" onClick={() => nav.openChatWith(r.author.userId)} className="ml-2 font-bold text-[var(--navy)] underline underline-offset-2">Message</button>
              )}
            </p>
            {r.status === "closed_confirmed" && r.confirmedWith && (
              <p className="mt-2 rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-sm text-[var(--ok)]">
                <span className="font-bold">Work confirmed with {r.confirmedWith.name}</span> ({r.confirmedWith.vpid})
                {r.outcomeNote && <> — {r.outcomeNote}</>}
              </p>
            )}
            {r.status === "closed" && (
              <p className="mt-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--dim)]">Closed{r.outcomeNote ? ` — ${r.outcomeNote}` : ""}.</p>
            )}
            {r.status === "open" && user && (user.role === "Founder" || user.role === "Mentor") && user.userId !== r.author.userId && (
              r.myInterest ? (
                <p className="mt-2 text-sm font-semibold text-[var(--navy)]">You expressed interest in this requirement.</p>
              ) : (
                <button type="button" disabled={interest.isPending} onClick={() => interest.mutate(r.id)} className="btn btn-primary btn-sm mt-2" aria-label={`Express interest in: ${r.title}`}>
                  I can do this work — express interest
                </button>
              )
            )}
            {r.status === "open" && user && (user.userId === r.author.userId || isDirector) && (
              <div className="mt-3 space-y-2 border-t border-dashed border-[var(--border)] pt-3">
                <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Close this requirement</p>
                {r.interestedMembers.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`close-partner-${r.id}`}>Member who did the work</label>
                    <select
                      id={`close-partner-${r.id}`} className={`${inputCls} max-w-60`}
                      value={closePartner[r.id] ?? ""}
                      onChange={(e) => setClosePartner((prev) => ({ ...prev, [r.id]: e.target.value === "" ? "" : Number(e.target.value) }))}
                    >
                      <option value="">— pick who did the work —</option>
                      {r.interestedMembers.map((m) => <option key={m.userId} value={m.userId}>{m.name} ({m.vpid})</option>)}
                    </select>
                    <input
                      aria-label="Outcome note" {...FIELDS.closeClientRequest.note} className={`${inputCls} min-w-44 flex-1`} placeholder="Outcome note (optional)"
                      value={closeNote[r.id] ?? ""} onChange={(e) => setCloseNote((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    />
                    <button
                      type="button" disabled={close.isPending || !closePartner[r.id]}
                      onClick={() => close.mutate({ requestId: r.id, partnerUserId: Number(closePartner[r.id]) })}
                      className="btn btn-primary btn-sm"
                      aria-label={`Close and confirm the work on: ${r.title}`}
                    >
                      Confirm work done
                    </button>
                    <button type="button" disabled={close.isPending} onClick={() => close.mutate({ requestId: r.id })} className="btn btn-ghost btn-sm">
                      Close without an outcome
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-[var(--dim)]">No interest yet — you can still close it.</span>
                    <button type="button" disabled={close.isPending} onClick={() => close.mutate({ requestId: r.id })} className="btn btn-ghost btn-sm">
                      Close requirement
                    </button>
                  </div>
                )}
              </div>
            )}
          </article>
        ))}
        {board.data && requests.length === 0 && (
          <EmptyState text="No requirements posted yet. Members of this corporate community can post the first one below." />
        )}
      </div>

      {joined ? (
        <form
          className="mt-4 space-y-2 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]"
          aria-label="Post a requirement on the client board"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim().length < 10) { setError("Give the requirement a clear title (at least 10 characters)."); return; }
            if (description.trim().length < 20) { setError("Describe the requirement in a little more detail (at least 20 characters)."); return; }
            setError("");
            post.mutate();
          }}
        >
          <p className="text-sm font-extrabold text-[var(--navy)]">Post a requirement</p>
          {safety.data && !safety.data.pledgePosts && <PledgeBox checked={pledgeTicked} onChange={setPledgeTicked} />}
          <div>
            <label className={labelCls} htmlFor="cb-title">What do you need?</label>
            <input id="cb-title" {...FIELDS.createClientRequest.title} className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Need a WhatsApp ordering flow for our bookings" />
          </div>
          <div>
            <label className={labelCls} htmlFor="cb-desc">Details</label>
            <textarea id="cb-desc" {...FIELDS.createClientRequest.description} className={inputCls} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What exactly is needed, by when, and who should respond?" />
          </div>
          <button type="submit" disabled={post.isPending} className="btn btn-primary btn-sm">
            {post.isPending ? "Posting…" : "Post requirement"}
          </button>
        </form>
      ) : (
        user && <p className="mt-4 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">Join this corporate community to post on its client board.</p>
      )}

      {/* TALENT WINDOW — consent per request, the anti-LinkedIn promise. */}
      {joined && user && (
        <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
          <p className="text-sm font-extrabold text-[var(--navy)]">Talent window — ask to see a full profile</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Members here can explore the wider verified network. A profile marked Members-only or Private opens to you
            only if that member approves your request — for you alone, and they can revoke it any time. Asking shares nothing by itself.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="tw-search">Find a member (name or skill)</label>
              <input id="tw-search" {...FIELDS.listDirectory.query} className={inputCls} value={talentQuery} onChange={(e) => setTalentQuery(e.target.value)} placeholder="Type at least 2 characters…" />
            </div>
            <div>
              <label className={labelCls} htmlFor="tw-purpose">Why are you asking? (they see this)</label>
              <input id="tw-purpose" {...FIELDS.requestTalentAccess.purpose} className={inputCls} value={talentPurpose} onChange={(e) => setTalentPurpose(e.target.value)} placeholder="e.g. Exploring a collaboration on growth mentoring" />
            </div>
          </div>
          {directory.data && talentQuery.trim().length >= 2 && (
            <ul className="mt-2 space-y-1.5">
              {directory.data.members.filter((m) => m.userId !== user.userId).slice(0, 6).map((m) => (
                <li key={m.userId} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 ring-1 ring-[var(--border)]">
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-bold text-[var(--navy)]">{m.name}</span>{" "}
                    <span className="text-[var(--dim)]">{m.role} · {m.vpid} · {m.city}</span>
                  </span>
                  <button
                    type="button" disabled={talent.isPending}
                    onClick={() => {
                      if (talentPurpose.trim().length < 10) { setError("Write why you are asking first (at least a short sentence) — the member decides from it."); return; }
                      setError("");
                      talent.mutate(m.userId);
                    }}
                    className="btn btn-soft btn-sm"
                    aria-label={`Request full-profile access to ${m.name}`}
                  >
                    Request access
                  </button>
                </li>
              ))}
              {directory.data.members.filter((m) => m.userId !== user.userId).length === 0 && (
                <li className="text-sm text-[var(--dim)]">No members match that search.</li>
              )}
            </ul>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--bad)]">{error}</p>}
    </section>
  );
}

function CommunityDetailView({ nav, user, communityId }: { nav: Nav; user: Member | null; communityId: number }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const detail = useQuery({
    queryKey: ["community", communityId, user?.userId ?? 0],
    queryFn: () => api.getCommunity({ communityId, ...(user ? { userId: user.userId } : {}) }),
  });
  const join = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in to join.");
      return api.joinCommunity({ userId: user.userId, communityId });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["community", communityId] });
      void queryClient.invalidateQueries({ queryKey: ["communities"] });
      nav.toast("You joined this community — you can post in the discussion now.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not join."),
  });

  // Discussion (edit v6): posts + replies for specialised communities.
  // Members post; everyone can read. Official communities stay
  // broadcast-only, so the discussion block is not rendered for them.
  const posts = useQuery({
    queryKey: ["community-posts", communityId, user?.userId ?? 0],
    queryFn: () => api.listCommunityPosts({ communityId, ...(user ? { viewerUserId: user.userId } : {}) }),
    enabled: detail.data?.community?.kind === "specialised",
  });
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [postError, setPostError] = useState("");
  // Safety edit: first-post pledge + my standing for the post form.
  const [pledgeTicked, setPledgeTicked] = useState(false);
  const safety = useQuery({
    queryKey: ["my-safety", user?.userId ?? 0],
    queryFn: () => api.getMySafety({ userId: user!.userId }),
    enabled: !!user,
  });
  const postMsg = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in to post.");
      if (safety.data && !safety.data.pledgePosts) {
        if (!pledgeTicked) throw new Error("Tick the pledge box first: “I will keep this professional. No spam, no abuse, no scams.”");
        await api.acceptPledge({ userId: user.userId, kind: "posts" });
      }
      return api.postCommunityPost({
        userId: user.userId, communityId, body: draft, ...(replyTo ? { parentPostId: replyTo } : {}),
      });
    },
    onSuccess: () => {
      setDraft(""); setReplyTo(null); setPostError("");
      void queryClient.invalidateQueries({ queryKey: ["community-posts", communityId] });
      void queryClient.invalidateQueries({ queryKey: ["my-safety"] });
    },
    onError: (e) => setPostError(e instanceof Error ? e.message.replace(/^PLEDGE_REQUIRED: /, "") : "Could not post."),
  });
  // Host moderation (safety edit): remove post/member, Slow Mode toggle.
  const moderate = useMutation({
    mutationFn: async (args: { action: "remove_post" | "remove_member" | "set_slow_mode"; postId?: number; memberUserId?: number; slowMode?: boolean }) => {
      if (!user) throw new Error("Sign in first.");
      return api.moderateCommunity({ userId: user.userId, communityId, ...args });
    },
    onSuccess: (_res, args) => {
      void queryClient.invalidateQueries({ queryKey: ["community-posts", communityId] });
      void queryClient.invalidateQueries({ queryKey: ["community", communityId] });
      void queryClient.invalidateQueries({ queryKey: ["communities"] });
      nav.toast(
        args.action === "remove_post" ? "Post removed. This is recorded in the moderation log below."
          : args.action === "remove_member" ? "Member removed from this community."
            : args.slowMode ? "Slow Mode is ON — one post per member every 10 minutes." : "Slow Mode is OFF.",
      );
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Moderation failed."),
  });

  // Partner edit: request-to-join (approval-based partner communities),
  // announcements (admin broadcast) and pinning (one pinned post).
  const requestJoin = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in to join.");
      return api.requestToJoinCommunity({
        userId: user.userId, communityId, viaInvite: false,
        ...(joinChapterId !== "" ? { chapterId: joinChapterId } : {}),
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["community", communityId] });
      void queryClient.invalidateQueries({ queryKey: ["communities"] });
      nav.toast(
        res.status === "joined" ? "You joined this community — welcome!"
          : res.status === "already_member" ? "You are already a member of this community."
            : "Request sent. The Director (or your chapter's Lead) will approve it — watch your notifications.",
      );
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not send the request."),
  });
  const [announcementDraft, setAnnouncementDraft] = useState("");
  const [announcementError, setAnnouncementError] = useState("");
  const postAnnouncement = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      if (safety.data && !safety.data.pledgePosts) {
        if (!pledgeTicked) throw new Error("Tick the pledge box first: “I will keep this professional. No spam, no abuse, no scams.”");
        await api.acceptPledge({ userId: user.userId, kind: "posts" });
      }
      // Magnet edit: a Chapter Lead's announcement always targets their
      // own chapter; the Director picks "all members" or one chapter.
      const myRoleNow = detail.data?.myRole ?? "";
      const chapterId = myRoleNow === "ChapterLead"
        ? (detail.data?.roles.find((r) => r.member.userId === user.userId && r.role === "ChapterLead")?.chapterId ?? undefined)
        : announceChapterId !== "" ? announceChapterId : undefined;
      return api.postAnnouncement({
        userId: user.userId, communityId, body: announcementDraft,
        ...(chapterId ? { chapterId } : {}),
      });
    },
    onSuccess: () => {
      setAnnouncementDraft(""); setAnnouncementError("");
      void queryClient.invalidateQueries({ queryKey: ["community-posts", communityId] });
      nav.toast("Announcement posted — every member has been notified.");
    },
    onError: (e) => setAnnouncementError(e instanceof Error ? e.message.replace(/^PLEDGE_REQUIRED: /, "") : "Could not post the announcement."),
  });
  const pinPost = useMutation({
    mutationFn: async (postId: number | null) => {
      if (!user) throw new Error("Sign in first.");
      return api.pinCommunityPost({ userId: user.userId, communityId, postId });
    },
    onSuccess: (_res, postId) => {
      void queryClient.invalidateQueries({ queryKey: ["community-posts", communityId] });
      void queryClient.invalidateQueries({ queryKey: ["community", communityId] });
      nav.toast(postId === null ? "Pinned post removed." : "Post pinned to the top of the discussion.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not pin that post."),
  });

  // Magnet edit (§18): chapters — the chapter a join request names, the
  // chapter a member moves into, and the chapter an announcement targets.
  const [joinChapterId, setJoinChapterId] = useState<number | "">("");
  const [announceChapterId, setAnnounceChapterId] = useState<number | "">("");
  const joinChapter = useMutation({
    mutationFn: async (chapterId: number | null) => {
      if (!user) throw new Error("Sign in first.");
      return api.joinChapter({ userId: user.userId, communityId, chapterId });
    },
    onSuccess: (_res, chapterId) => {
      void queryClient.invalidateQueries({ queryKey: ["community", communityId] });
      void queryClient.invalidateQueries({ queryKey: ["communities"] });
      nav.toast(chapterId === null ? "You left your chapter — you are in the parent community only." : "You are in this chapter now. Its Lead can approve members and post chapter announcements.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not change your chapter."),
  });

  if (detail.isPending) return <EmptyState text="Loading community…" />;
  const c = detail.data?.community;
  if (!c) return <EmptyState text="We could not find this community. It may have been removed." />;
  const host = detail.data?.host ?? null;
  const joined = !!detail.data?.joined;
  const isSpecialised = c.kind === "specialised";
  const isHost = !!user && !!host && user.userId === host.userId;
  // Partner edit: this community is a Partner Community and I am its
  // Community Partner Admin — unlocks announcements + pinning here (the
  // full toolset lives in the dashboard's "My Partner Community").
  const isPartnerAdmin = c.isPartner && isHost;
  const myRequestStatus = detail.data?.myRequestStatus ?? "none";
  // Magnet edit (§18): my role in the three-role ladder, from the
  // server payload (the server re-checks it on every action anyway).
  const myRole = detail.data?.myRole ?? "";
  const chapters = detail.data?.chapters ?? [];
  const teamRoles = detail.data?.roles ?? [];
  const isChapterLead = myRole === "ChapterLead";
  const isModerator = myRole === "Moderator";
  const canAnnounce = isPartnerAdmin || isChapterLead;
  const canRemovePosts = isHost || isChapterLead || isModerator;
  const roleOfAuthor = (authorUserId: number) => teamRoles.find((r) => r.member.userId === authorUserId);

  return (
    <div>
      <button type="button" onClick={() => nav.go("communities")} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← All communities</button>
      <div className="rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]">
        <p className="kicker mb-2.5">Community</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${c.kind === "official" ? "bg-[var(--navy)] text-white" : "bg-[var(--navy-soft)] text-[var(--navy)]"}`}>
            {c.kind === "official" ? "Official community" : "Member community"}
          </span>
          {c.isPartner && <PartnerBadge />}
          {c.isPartner && c.isFoundingPartner && <FoundingTag />}
          {c.isPartner && <TrackTag track={c.track} />}
          {c.isPartner && c.sponsorOptIn && (
            <span className="inline-block rounded-full bg-[var(--ok-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ok)] ring-1 ring-[var(--ok-ring)]">Open to sponsors</span>
          )}
          {c.isDemo && <DemoTag />}
          <MetaChip>{c.sector}</MetaChip>
          {isSpecialised && c.allowedRoles.length > 0 && c.allowedRoles.length < 3 && (
            <MetaChip>For {c.allowedRoles.join(" & ")}s</MetaChip>
          )}
        </div>
        {/* Partner branding (partner edit): the community's OWN name is
            first and biggest; "Hosted on VeriPeers" sits small under it.
            Their identity leads — VeriPeers is the floor, not the brand. */}
        <h1 className={`mt-2 font-extrabold text-[var(--navy)] ${c.isPartner ? "text-3xl" : "text-2xl"}`}>{c.name}</h1>
        {c.isPartner && <p className="mt-0.5 text-xs font-semibold tracking-wide text-[var(--dim)] uppercase">Hosted on VeriPeers</p>}
        <p className="mt-1 text-sm text-[var(--dim)]">{c.description}</p>
        {/* ABOUT / IDENTITY block (partner edit): the admin's own words —
            the community's story, city and what it does offline. */}
        {c.isPartner && (c.aboutText || c.partnerCity) && (
          <div className="mt-3 rounded-xl bg-[var(--surface-2)] px-4 py-3 ring-1 ring-[var(--border)]">
            <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">
              About this community{c.partnerCity ? ` · ${c.partnerCity}` : ""}
            </p>
            {c.aboutText && <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-[var(--text)]">{c.aboutText}</p>}
            {c.isDemo && (
              <p className="mt-2 text-xs font-semibold text-[var(--gold-deep)]">
                This is a demo Partner Community, shown so you can see how a real community looks on VeriPeers. Real communities become partners only when their own admin creates them here.
              </p>
            )}
          </div>
        )}
        {/* Host line (brief §C): the host is a real verified person, shown
            with their VPID — not an anonymous page admin. For a Partner
            Community the line reads "Run by [name], Community Partner
            Admin, VPID …" with the admin badge. */}
        {host && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2.5 ring-1 ring-[var(--border)]">
            <Initials name={host.name} size={32} />
            <p className="min-w-0 flex-1 text-sm">
              {c.isPartner ? "Run by " : "Host: "}
              <span className="font-bold text-[var(--navy)]">{host.name}</span> <VerifiedTick name={host.name} />{" "}
              {c.isPartner && <DirectorBadge communityName={c.name} />}{" "}
              <span className="text-[var(--dim)]">{host.role} · {host.vpid}</span>
              {host.isDemo && <> <DemoTag /></>}
            </p>
            {user && user.userId !== host.userId && (
              <button type="button" onClick={() => nav.openChatWith(host.userId)} className="btn btn-primary btn-sm" aria-label={`Message host ${host.name}`}>
                Message host
              </button>
            )}
          </div>
        )}
        {c.kind === "official" && (
          <p className="mt-2 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-xs text-[var(--navy)]">
            Official communities are broadcast-only by design: the VeriPeers team posts announcements; members read and join events from the problem board and sessions.
          </p>
        )}
        {/* Joining (partner edit): Partner Communities are approval-based
            unless the admin opened intake — the button and the states
            say exactly which one applies. Normal communities keep the
            plain one-tap Join. */}
        {user && !joined && c.isPartner && !c.intakeOpen && myRequestStatus === "pending" && (
          <p className="mt-3 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-sm font-semibold text-[var(--gold-deep)]">
            Your request to join is with the Community Partner Admin. You will get a notification when they decide.
          </p>
        )}
        {user && !joined && c.isPartner && !c.intakeOpen && myRequestStatus !== "pending" && (
          <div className="mt-3">
            {chapters.length > 0 && (
              <div className="mb-2 max-w-xs">
                <label className={labelCls} htmlFor="join-chapter">Chapter you want to join (optional)</label>
                <select
                  id="join-chapter" className={inputCls} value={joinChapterId}
                  onChange={(e) => setJoinChapterId(e.target.value === "" ? "" : Number(e.target.value))}
                >
                  <option value="">No chapter — the whole community</option>
                  {chapters.map((ch) => <option key={ch.id} value={ch.id}>{ch.name} ({ch.city})</option>)}
                </select>
                <p className="mt-1 text-xs text-[var(--dim)]">A chapter request can be approved by that chapter's Lead as well as the Director.</p>
              </div>
            )}
            <button type="button" disabled={requestJoin.isPending} onClick={() => requestJoin.mutate()} className="btn btn-primary">
              {requestJoin.isPending ? "Sending…" : "Request to join"}
            </button>
            <p className="mt-1.5 text-xs text-[var(--dim)]">
              This Partner Community joins by approval — the Director checks every request, which keeps spam and fake profiles out.
              {myRequestStatus === "rejected" && " An earlier request was not approved; you can request again."}
            </p>
          </div>
        )}
        {user && !joined && (!c.isPartner || c.intakeOpen) && (
          <button type="button" disabled={join.isPending} onClick={() => join.mutate()} className="mt-3 btn btn-primary">
            Join community
          </button>
        )}
        {user && joined && <p className="mt-3 text-sm font-semibold text-[var(--navy)]">You are a member of this community.</p>}
        {isPartnerAdmin && (
          <p className="mt-3 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
            You are this community's Director. Your invite code, approval queue, chapters, team roles, sponsorship inbox,
            community fund, member export and intake switch are in your{" "}
            <button type="button" onClick={() => nav.go("dashboard")} className="font-bold underline underline-offset-2">dashboard, under “My Partner Community”</button>.
            You can also post an announcement and pin a post right here in the discussion.
          </p>
        )}
        {/* SEAL + SPONSOR actions (magnet edit): the Seal is the
            community's public credibility page — exact member count,
            Director's verified identity — made to be linked from the
            community's own website and WhatsApp description. */}
        {c.isPartner && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => nav.openSeal(c.id)} className="btn btn-outline btn-sm" aria-label={`View the Verified Community Seal for ${c.name}`}>
              Verified Community Seal
            </button>
            {c.sponsorOptIn && (
              <button type="button" onClick={() => nav.go("sponsors")} className="btn btn-soft btn-sm" aria-label={`Sponsor ${c.name} through the Sponsorship Marketplace`}>
                Sponsor this community
              </button>
            )}
            {c.foundedYear && <MetaChip>Founded {c.foundedYear}</MetaChip>}
          </div>
        )}
        {!user && (
          <p className="mt-3 text-sm text-[var(--dim)]">
            <button type="button" className="font-bold text-[var(--navy)] underline" onClick={() => nav.go("auth")}>Sign in</button> to join and post.
          </p>
        )}
        {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">{error}</p>}
        {/* SLOW MODE (safety edit): plainly shown to everyone; the host
            can switch it on/off. One post per member per 10 minutes. */}
        {isSpecialised && c.slowMode && (
          <p className="mt-3 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-xs font-semibold text-[var(--gold-deep)]">
            Slow Mode is ON in this community — one post per member every 10 minutes. This keeps the discussion readable and stops spam floods.
          </p>
        )}
        {isHost && isSpecialised && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2.5 ring-1 ring-[var(--border)]">
            <p className="min-w-0 flex-1 text-sm font-semibold text-[var(--navy)]">Host tools</p>
            <button
              type="button" disabled={moderate.isPending}
              onClick={() => moderate.mutate({ action: "set_slow_mode", slowMode: !c.slowMode })}
              className="btn btn-soft btn-sm"
              aria-label={c.slowMode ? "Turn Slow Mode off" : "Turn Slow Mode on — one post per member every 10 minutes"}
            >
              {c.slowMode ? "Turn Slow Mode off" : "Turn Slow Mode on"}
            </button>
            <span className="text-xs text-[var(--dim)]">You can also remove any post or member below. Every action is logged in the footer.</span>
          </div>
        )}
      </div>

      {/* CHAPTERS (magnet edit): a multi-city Partner Community is one
          parent community + city chapters, each with its own Lead.
          Members place themselves in a chapter; counts are exact. */}
      {c.isPartner && chapters.length > 0 && (
        <section className="mt-5" aria-label="Chapters">
          <SectionTitle sub="One community, many cities. Each chapter has its own Lead who can approve that chapter's members and post chapter announcements.">
            Chapters ({chapters.length})
          </SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            {chapters.map((ch) => (
              <article key={ch.id} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
                <h3 className="font-extrabold text-[var(--navy)]">{ch.name}</h3>
                <p className="text-xs font-semibold text-[var(--dim)]">{ch.city} · {ch.memberCount} member{ch.memberCount === 1 ? "" : "s"}</p>
                {ch.lead ? (
                  <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
                    <span className="font-bold text-[var(--navy)]">{ch.lead.name}</span>
                    <ChapterLeadBadge />
                    <span className="text-[var(--dim)]">{ch.lead.vpid}</span>
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-[var(--dim)]">No Chapter Lead appointed yet — the Director appoints one from the members.</p>
                )}
                {joined && !ch.isMyChapter && (
                  <button
                    type="button" disabled={joinChapter.isPending}
                    onClick={() => joinChapter.mutate(ch.id)}
                    className="btn btn-soft btn-sm mt-3"
                    aria-label={`Join the ${ch.name}`}
                  >
                    Join this chapter
                  </button>
                )}
                {joined && ch.isMyChapter && (
                  <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--navy)]">
                    This is your chapter.
                    <button
                      type="button" disabled={joinChapter.isPending}
                      onClick={() => joinChapter.mutate(null)}
                      className="btn btn-ghost btn-sm"
                      aria-label={`Leave the ${ch.name}`}
                    >
                      Leave chapter
                    </button>
                  </p>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {/* THE TEAM (magnet edit): Director → Chapter Leads → Moderators,
          named with their VPIDs. Power is visible, so it is accountable. */}
      {c.isPartner && (host || teamRoles.length > 0) && (
        <section className="mt-5" aria-label="Community team">
          <SectionTitle sub="The Director runs the community. Chapter Leads run their own chapter only. Moderators look after posts. Nobody else can approve members or touch the member list.">
            Who runs this community
          </SectionTitle>
          <ul className="space-y-2">
            {host && (
              <li className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2.5 ring-1 ring-[var(--border)]">
                <Initials name={host.name} size={32} />
                <span className="font-bold text-[var(--navy)]">{host.name}</span>
                <DirectorBadge />
                <span className="text-sm text-[var(--dim)]">{host.vpid}</span>
              </li>
            )}
            {teamRoles.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2.5 ring-1 ring-[var(--border)]">
                <Initials name={r.member.name} size={32} />
                <span className="font-bold text-[var(--navy)]">{r.member.name}</span>
                {r.role === "ChapterLead" ? <ChapterLeadBadge chapterName={r.chapterName} /> : <ModeratorBadge />}
                {r.role === "Moderator" && r.chapterName && <span className="text-xs text-[var(--dim)]">for {r.chapterName}</span>}
                <span className="text-sm text-[var(--dim)]">{r.member.vpid}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* DISCUSSION — members post short messages and reply (brief §C). */}
      {isSpecialised && (
        <section className="mt-5" aria-label="Community discussion">
          <SectionTitle sub="Members talk here. Keep it useful — share what actually worked. Posts are text only: images and files are off for safety.">Discussion</SectionTitle>
          {/* ANNOUNCEMENT composer (partner edit): Director, or a
              Chapter Lead for their own chapter (magnet edit). An
              announcement is a broadcast — it renders as a navy
              Announcement post AND notifies the members it targets. It
              passes the same safety filter as any other post. */}
          {canAnnounce && (
            <form
              className="mb-4 space-y-2 rounded-2xl bg-[var(--navy)] p-4 ring-1 ring-[var(--accent-2)]"
              aria-label="Post an announcement"
              onSubmit={(e) => {
                e.preventDefault();
                if (!announcementDraft.trim()) { setAnnouncementError("Write the announcement first."); return; }
                postAnnouncement.mutate();
              }}
            >
              <p className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-white">
                <span className="rounded-full bg-[var(--accent-2)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide uppercase">Announcement</span>
                {isChapterLead ? "Post an announcement to your chapter" : "Post an announcement"}
              </p>
              {isPartnerAdmin && chapters.length > 0 && (
                <div>
                  <label className={labelCls} htmlFor="ann-chapter"><span className="text-white">Send to</span></label>
                  <select
                    id="ann-chapter" className={inputCls} value={announceChapterId}
                    onChange={(e) => setAnnounceChapterId(e.target.value === "" ? "" : Number(e.target.value))}
                  >
                    <option value="">All members of the community</option>
                    {chapters.map((ch) => <option key={ch.id} value={ch.id}>{ch.name} only ({ch.memberCount} members)</option>)}
                  </select>
                </div>
              )}
              {isChapterLead && (
                <p className="text-xs text-white/75">As Chapter Lead, your announcements go to your own chapter's members only.</p>
              )}
              {safety.data && !safety.data.pledgePosts && <PledgeBox checked={pledgeTicked} onChange={setPledgeTicked} />}
              <label className={labelCls} htmlFor="ann-body"><span className="text-white">Announcement text</span></label>
              <textarea id="ann-body" {...FIELDS.postAnnouncement.body} className={inputCls} rows={3} value={announcementDraft} onChange={(e) => setAnnouncementDraft(e.target.value)} placeholder="Meetup date, demo day, a change members must know — announcements also reach every member as a notification." />
              {announcementError && <p role="alert" className="text-sm font-semibold text-[#f3c1bb]">{announcementError}</p>}
              <button type="submit" disabled={postAnnouncement.isPending} className="btn btn-primary ring-1 ring-[var(--accent-2)]">
                {postAnnouncement.isPending ? "Posting…" : "Post announcement"}
              </button>
            </form>
          )}
          {posts.isPending && <SkeletonCards count={2} />}
          <div className="space-y-3">
            {(posts.data?.posts ?? []).map((p) => (
              <article
                key={p.id}
                className={`rounded-2xl p-4 ring-1 ${p.isAnnouncement
                  ? "bg-[var(--navy)] text-white ring-[var(--accent-2)]"
                  : "bg-white ring-[var(--border)]"}`}
              >
                {/* Partner edit: an Announcement is a broadcast from the
                    Partner Admin — navy panel, gold label, unmistakably
                    different from a normal discussion post. A pinned
                    post carries the Pinned tag at the top. */}
                {(p.isAnnouncement || p.isPinned || p.chapterName) && (
                  <p className="mb-2 flex flex-wrap items-center gap-1.5">
                    {p.isAnnouncement && (
                      <span className="rounded-full bg-[var(--accent-2)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white uppercase">Announcement</span>
                    )}
                    {p.chapterName && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${p.isAnnouncement ? "bg-white/15 text-white" : "bg-[var(--navy-soft)] text-[var(--navy)]"}`}>{p.chapterName}</span>
                    )}
                    {p.isPinned && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${p.isAnnouncement ? "bg-white/15 text-white" : "bg-[var(--warn-bg)] text-[var(--gold-deep)] ring-1 ring-[var(--accent-2)]/50"}`}>📌 Pinned by the admin</span>
                    )}
                  </p>
                )}
                <div className="flex items-start gap-3">
                  <Initials name={p.author.name} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm">
                      <span className={`font-bold ${p.isAnnouncement ? "text-white" : "text-[var(--navy)]"}`}>{p.author.name}</span>
                      <VerifiedTick name={p.author.name} />
                      <RoleBadge role={p.author.role} />
                      {c.isPartner && host && p.author.userId === host.userId && <DirectorBadge />}
                      {c.isPartner && roleOfAuthor(p.author.userId)?.role === "ChapterLead" && <ChapterLeadBadge chapterName={roleOfAuthor(p.author.userId)?.chapterName} />}
                      {c.isPartner && roleOfAuthor(p.author.userId)?.role === "Moderator" && <ModeratorBadge />}
                      {p.isDemo && <DemoTag />}
                      <span className={`text-xs ${p.isAnnouncement ? "text-white/70" : "text-[var(--dim)]"}`}>{p.author.vpid} · {fmtDateTime(p.createdAt)}</span>
                    </p>
                    <p className={`mt-1 text-sm whitespace-pre-wrap ${p.isAnnouncement ? "text-white" : "text-[var(--text)]"}`}>{p.body}</p>
                    {/* Payment safety (safety v2): readers see this
                        warning when a post mentions paying outside
                        VeriPeers in a borderline way. */}
                    {p.paymentWarning && <PaymentWarning />}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {joined && (
                        <button type="button" onClick={() => { setReplyTo(p.id); setDraft(""); }} className="btn btn-soft btn-sm" aria-label={`Reply to ${p.author.name}'s post`}>
                          Reply
                        </button>
                      )}
                      {user && user.userId !== p.author.userId && (
                        <button type="button" onClick={() => nav.openChatWith(p.author.userId)} className="btn btn-soft btn-sm" aria-label={`Message ${p.author.name}`}>
                          Message
                        </button>
                      )}
                      {/* Block everywhere (safety edit). */}
                      {user && user.userId !== p.author.userId && (
                        <BlockButton user={user} otherUserId={p.author.userId} otherName={p.author.name} toast={nav.toast} />
                      )}
                      {/* Moderation (safety edit + magnet edit): the
                          Director can remove any post; a Chapter Lead
                          or Moderator can remove posts in their scope —
                          the server enforces the exact boundary. */}
                      {canRemovePosts && user && user.userId !== p.author.userId && (
                        <button
                          type="button" disabled={moderate.isPending}
                          onClick={() => moderate.mutate({ action: "remove_post", postId: p.id })}
                          className="btn btn-danger btn-sm"
                          aria-label={`Remove post by ${p.author.name} (moderation action)`}
                        >
                          Remove post
                        </button>
                      )}
                      {/* Pin (partner edit): the Partner Admin pins ONE
                          post to the top — pinning another replaces it. */}
                      {isPartnerAdmin && (
                        <button
                          type="button" disabled={pinPost.isPending}
                          onClick={() => pinPost.mutate(p.isPinned ? null : p.id)}
                          className="btn btn-soft btn-sm"
                          aria-label={p.isPinned ? "Unpin this post" : `Pin ${p.author.name}'s post to the top`}
                        >
                          {p.isPinned ? "Unpin" : "Pin post"}
                        </button>
                      )}
                    </div>
                    {p.replies.length > 0 && (
                      <div className={`mt-3 space-y-2 border-l-2 pl-3 ${p.isAnnouncement ? "border-white/30" : "border-[var(--navy-soft)]"}`}>
                        {p.replies.map((r) => (
                          <div key={r.id} className="text-sm">
                            <p className="flex flex-wrap items-center gap-1.5">
                              <span className={`font-bold ${p.isAnnouncement ? "text-white" : "text-[var(--navy)]"}`}>{r.author.name}</span>
                              <RoleBadge role={r.author.role} />
                              {c.isPartner && host && r.author.userId === host.userId && <DirectorBadge />}
                              {r.isDemo && <DemoTag />}
                              <span className={`text-xs ${p.isAnnouncement ? "text-white/70" : "text-[var(--dim)]"}`}>{fmtDateTime(r.createdAt)}</span>
                            </p>
                            <p className={`mt-0.5 whitespace-pre-wrap ${p.isAnnouncement ? "text-white" : "text-[var(--text)]"}`}>{r.body}</p>
                            {r.paymentWarning && <PaymentWarning />}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            ))}
            {posts.data && posts.data.posts.length === 0 && (
              <EmptyState text="No posts yet. The first member post starts the discussion." />
            )}
          </div>
          {joined ? (
            <form
              className="mt-4 space-y-2 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]"
              aria-label={replyTo ? "Reply in the discussion" : "Post in the discussion"}
              onSubmit={(e) => {
                e.preventDefault();
                if (!draft.trim()) { setPostError("Write something first."); return; }
                postMsg.mutate();
              }}
            >
              {safety.data && !safety.data.pledgePosts && <PledgeBox checked={pledgeTicked} onChange={setPledgeTicked} />}
              {safety.data && <StandingBanner safety={safety.data} />}
              <label className={labelCls} htmlFor="cp-body">{replyTo ? "Your reply" : "Write a post"}</label>
              <textarea id="cp-body" {...FIELDS.postCommunityPost.body} className={inputCls} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Share what worked, ask the group, keep it short and real." />
              {postError && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{postError}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={postMsg.isPending} className="btn btn-primary">
                  {postMsg.isPending ? "Posting…" : replyTo ? "Post reply" : "Post message"}
                </button>
                {replyTo && (
                  <button type="button" onClick={() => setReplyTo(null)} className="btn btn-ghost">Cancel reply</button>
                )}
              </div>
            </form>
          ) : (
            user && (
              <p className="mt-4 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
                Join this community to post in the discussion.
              </p>
            )
          )}
        </section>
      )}

      {/* CORPORATE TRACK (magnet edit): the client board + talent window
          exist only on corporate communities. */}
      {c.isPartner && c.track === "corporate" && (
        <ClientBoard nav={nav} user={user} communityId={communityId} joined={joined} isDirector={isPartnerAdmin} />
      )}

      <div className="mt-5">
        <SectionTitle>Members ({detail.data?.members.length ?? 0})</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          {(detail.data?.members ?? []).map((m) => (
            <div key={m.userId}>
              {/* Partner edit: the Community Partner Admin is marked in
                  the member list too, next to their name and VPID. */}
              {c.isPartner && host && m.userId === host.userId && (
                <div className="mb-1.5 px-1"><DirectorBadge /></div>
              )}
              <MemberCard
                member={m} onVerify={nav.verifyVpid} onProfile={nav.openProfile}
                onMessage={user && user.userId !== m.userId ? nav.openChatWith : undefined}
              />
              {(isHost && user && m.userId !== user.userId) || (user && user.userId !== m.userId) ? (
                <div className="mt-1.5 flex flex-wrap gap-2 px-1">
                  {user && user.userId !== m.userId && (
                    <BlockButton user={user} otherUserId={m.userId} otherName={m.name} toast={nav.toast} />
                  )}
                  {isHost && user && m.userId !== user.userId && (
                    <button
                      type="button" disabled={moderate.isPending}
                      onClick={() => moderate.mutate({ action: "remove_member", memberUserId: m.userId })}
                      className="btn btn-danger btn-sm"
                      aria-label={`Remove ${m.name} from this community (host action)`}
                    >
                      Remove member
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        {(detail.data?.members.length ?? 0) === 0 && <EmptyState text="No members yet — be the first to join." />}
      </div>

      {/* MODERATION FOOTER (safety edit): who moderates this community,
          with their VPID, and what host actions were taken — in the open. */}
      {isSpecialised && host && (
        <footer className="mt-6 rounded-2xl bg-[var(--surface-2)] p-4 ring-1 ring-[var(--border)]" aria-label="Community moderation">
          <p className="text-sm font-bold text-[var(--navy)]">
            Moderated by {host.name} · {host.vpid}
          </p>
          <p className="mt-0.5 text-xs text-[var(--dim)]">
            The host can remove posts and members and turn on Slow Mode. Every host action is recorded here.
          </p>
          {(detail.data?.moderationLog ?? []).length > 0 ? (
            <ul className="mt-2 space-y-1 text-xs text-[var(--dim)]">
              {(detail.data?.moderationLog ?? []).map((l) => (
                <li key={l.id}>• {l.detail} <span className="whitespace-nowrap">({fmtDateTime(l.createdAt)})</span></li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-[var(--dim)]">No moderation actions yet in this community.</p>
          )}
        </footer>
      )}
    </div>
  );
}

/** Sessions: mentor offer cards with both INR price bands, and booking as
 *  a 3-step wizard — the same pattern as sign-up, post-a-problem and
 *  create-community (StepBar + Back/Continue, one thing per step):
 *    Step 1 — choose the mentor's session type (call or package), with the
 *             full price-split line on each option.
 *    Step 2 — preferred time + what you want help with.
 *    Step 3 — review (mentor name + VPID, time, full price split, safe
 *             meeting rules) and Confirm booking.
 *  The wizard only changes the flow: it calls the same requestSession
 *  action with the same fields, and the confirmation repeats the split.
 *  Mentors manage their own offer from the Dashboard. */
function SessionsView({ nav, user }: { nav: Nav; user: Member | null }) {
  const queryClient = useQueryClient();
  const offers = useQuery({ queryKey: ["offers"], queryFn: () => api.listMentorOffers({}) });
  // Booking wizard state: which mentor (null = wizard closed) + the step.
  const [wizardMentorId, setWizardMentorId] = useState<number | null>(null);
  const [step, setStep] = useState(1);
  // Safe meeting rules (safety v2): shown on every booking form; the
  // member can hide it for THAT booking only — opening a new booking
  // shows it again. It is always shown on the first booking.
  const [rulesDismissed, setRulesDismissed] = useState(false);
  const [kind, setKind] = useState<"call" | "package">("call");
  const [slot, setSlot] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // FAIR PRICING (§15): the price of the booking just sent, so the
  // confirmation can repeat its full split line.
  const [bookedPrice, setBookedPrice] = useState<number | null>(null);

  const book = useMutation({
    mutationFn: async (mentorUserId: number) => {
      if (!user) throw new Error("Sign in to book a session.");
      return api.requestSession({ userId: user.userId, mentorUserId, kind, requestedSlot: slot, note });
    },
    onSuccess: () => {
      setDone("Request sent. The mentor can accept or decline from their dashboard — you will see the status in yours.");
      setWizardMentorId(null); setStep(1); setSlot(""); setNote(""); setError("");
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      nav.toast("Session request sent — the mentor has been notified.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not send the request."),
  });

  // The offer the booking wizard is open for, and the price of the session
  // type chosen inside it (null-safe: an offer may carry only one band).
  const wizardOffer = (offers.data?.offers ?? []).find((o) => o.mentor.userId === wizardMentorId) ?? null;
  const wizardPrice = wizardOffer ? (kind === "call" ? wizardOffer.callPriceInr : wizardOffer.packagePriceInr) : null;

  return (
    <div>
      <PageHead
        kicker="Mentorship"
        title="Mentorship sessions"
        sub="Book a verified mentor. 1:1 calls are priced ₹299–₹1,199; mentorship packages ₹499–₹2,999. Prices are set by each mentor inside those bands. Payment is arranged in ₹ when the mentor accepts — no payment is taken on this page."
      />
      {done && (
        <div className="mb-4 space-y-2">
          <p className="rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-sm font-medium text-[var(--ok)]">{done}</p>
          {/* Booking confirmation repeats the price split (§15) — the
              member confirms knowing the full price and who gets what. */}
          {bookedPrice != null && (
            <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-[var(--border)]">
              <PriceSplit price={bookedPrice} pct={offers.data?.commissionPct ?? COMMISSION_PCT} />
            </div>
          )}
          {/* Safe meeting rules on the booking confirmation (safety v2). */}
          <SafeMeetingBox />
        </div>
      )}
      {/* BOOKING WIZARD (this edit): shown instead of the offers grid while
          a booking is in progress, so the flow has the member's full
          attention — one step, one decision, big buttons. */}
      {wizardOffer && user && (
        <section className="mb-5 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)] sm:p-5" aria-label={`Book a session with ${wizardOffer.mentor.name}`}>
          <StepBar step={step} total={3} label={step === 1 ? "Choose your session" : step === 2 ? "Time and what you need" : "Check and confirm"} />
          {step === 1 && (
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <Initials name={wizardOffer.mentor.name} size={44} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-bold text-[var(--navy)]">{wizardOffer.mentor.name}</p>
                    <VerifiedTick name={wizardOffer.mentor.name} />
                  </div>
                  <p className="font-mono text-[11px] text-[var(--dim)]">{wizardOffer.mentor.vpid}</p>
                  <p className="text-sm text-[var(--dim)]">Available: {wizardOffer.availability}</p>
                </div>
              </div>
              <div role="radiogroup" aria-label="Session type" className="space-y-2">
                {wizardOffer.callPriceInr != null && (
                  <button
                    type="button" role="radio" aria-checked={kind === "call"}
                    onClick={() => { setKind("call"); setError(""); }}
                    className={`block w-full rounded-xl p-3.5 text-left ring-1 transition ${kind === "call" ? "bg-[var(--navy-soft)] ring-2 ring-[var(--navy)]" : "bg-white ring-[var(--border)] hover:bg-[var(--surface-2)]"}`}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--navy)]">1:1 call</span>
                      <span className="tnum text-base font-extrabold text-[var(--navy)]">{inr(wizardOffer.callPriceInr)}</span>
                    </span>
                    <PriceSplit price={wizardOffer.callPriceInr} pct={offers.data?.commissionPct ?? COMMISSION_PCT} className="mt-1" />
                  </button>
                )}
                {wizardOffer.packagePriceInr != null && (
                  <button
                    type="button" role="radio" aria-checked={kind === "package"}
                    onClick={() => { setKind("package"); setError(""); }}
                    className={`block w-full rounded-xl p-3.5 text-left ring-1 transition ${kind === "package" ? "bg-[var(--navy-soft)] ring-2 ring-[var(--navy)]" : "bg-white ring-[var(--border)] hover:bg-[var(--surface-2)]"}`}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--navy)]">Mentorship package</span>
                      <span className="tnum text-base font-extrabold text-[var(--navy)]">{inr(wizardOffer.packagePriceInr)}</span>
                    </span>
                    {wizardOffer.packageDescription && <span className="mt-0.5 block text-xs text-[var(--dim)]">{wizardOffer.packageDescription}</span>}
                    <PriceSplit price={wizardOffer.packagePriceInr} pct={offers.data?.commissionPct ?? COMMISSION_PCT} className="mt-1" />
                  </button>
                )}
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-3">
              <div>
                <label className={labelCls} htmlFor="wizard-slot">Preferred day &amp; time (IST)</label>
                <input id="wizard-slot" {...FIELDS.requestSession.requestedSlot} className={inputCls} value={slot} onChange={(e) => setSlot(e.target.value)} placeholder="e.g. Saturday 11 AM IST" />
              </div>
              <div>
                <label className={labelCls} htmlFor="wizard-note">What do you want help with?</label>
                <textarea id="wizard-note" {...FIELDS.requestSession.note} className={inputCls} rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="One or two lines is enough — the mentor reads this before they accept." />
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-3">
              <div className="space-y-2 rounded-xl bg-[var(--surface-2)] p-4 ring-1 ring-[var(--border)]">
                <div>
                  <p className="font-bold text-[var(--navy)]">{wizardOffer.mentor.name}</p>
                  <p className="font-mono text-[11px] text-[var(--dim)]">{wizardOffer.mentor.vpid}</p>
                </div>
                <dl className="space-y-1 text-sm">
                  <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Session</dt><dd className="text-right font-medium">{kind === "call" ? "1:1 call" : "Mentorship package"}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Time you asked for</dt><dd className="text-right font-medium">{slot}</dd></div>
                </dl>
                {note.trim() && (
                  <div>
                    <p className="text-xs font-semibold text-[var(--dim)]">What you want help with</p>
                    <p className="text-sm whitespace-pre-wrap text-[var(--text)]">{note}</p>
                  </div>
                )}
                {wizardPrice != null && <PriceSplit price={wizardPrice} pct={offers.data?.commissionPct ?? COMMISSION_PCT} />}
                <p className="text-xs text-[var(--dim)]">Payment is arranged in ₹ when the mentor accepts — no payment is taken on this page.</p>
              </div>
              {/* Safe meeting rules (safety v2) — on the review step of
                  every booking, dismissible for this booking only. Young
                  Mentees see the extra line: sessions are their safe 1:1
                  route. */}
              {!rulesDismissed && <SafeMeetingBox onDismiss={() => setRulesDismissed(true)} />}
              {user.isYoung && (
                <p className="rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-[13px] leading-relaxed font-semibold text-[var(--gold-deep)]">
                  Young Mentee safety: this session is booked through VeriPeers, so it is recorded.
                  Your chat with this mentor stays inside VeriPeers.
                </p>
              )}
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--bad)]">{error}</p>}
          <div className="mt-4 flex gap-2">
            {step > 1 && (
              <button type="button" onClick={() => { setStep(step - 1); setError(""); }} className="btn btn-soft flex-1">Back</button>
            )}
            {step < 3 ? (
              <button
                type="button"
                className="btn btn-primary flex-1"
                onClick={() => {
                  if (step === 2 && slot.trim().length < 3) { setError("Tell the mentor a day/time that suits you, e.g. “Saturday 11 AM IST”."); return; }
                  setError("");
                  setStep(step + 1);
                }}
              >
                Continue
              </button>
            ) : (
              <button
                type="button"
                disabled={book.isPending}
                className="btn btn-primary flex-1"
                onClick={() => {
                  // Remember the price so the confirmation shows its split.
                  setBookedPrice(wizardPrice);
                  book.mutate(wizardOffer.mentor.userId);
                }}
              >
                {book.isPending ? "Booking…" : "Confirm booking"}
              </button>
            )}
            <button type="button" onClick={() => { setWizardMentorId(null); setStep(1); setError(""); }} className="btn btn-ghost">Cancel</button>
          </div>
        </section>
      )}
      {offers.isPending && wizardMentorId === null && <EmptyState text="Loading mentor offers…" />}
      {wizardMentorId === null && (
      <div className="grid gap-3 sm:grid-cols-2">
        {(offers.data?.offers ?? []).map((o) => (
          <article key={o.mentor.userId} className="vp-card p-4 ring-1 ring-[var(--border)]">
            <div className="flex items-start gap-3">
              <Initials name={o.mentor.name} size={44} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="font-bold text-[var(--navy)]">{o.mentor.name}</h3>
                  <VerifiedTick name={o.mentor.name} />
                  {o.mentor.isDemo && <DemoTag />}
                </div>
                <p className="text-sm">{o.mentor.headline}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {o.mentor.sector && <MetaChip>{o.mentor.sector}</MetaChip>}
                  {o.mentor.city && <MetaChip>{o.mentor.city}</MetaChip>}
                  <span className="font-mono text-[11px] text-[var(--dim)]">{o.mentor.vpid}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <HelpScoreChip score={o.mentor.helpScore} />
                  <span className="text-xs text-[var(--dim)]">{o.mentor.outcomesResolved} outcomes resolved</span>
                  <button type="button" onClick={() => nav.openProfile(o.mentor.userId)} className="min-h-10 text-xs font-bold text-[var(--navy)] underline underline-offset-4" aria-label={`View ${o.mentor.name}'s profile and accountability record`}>
                    Accountability record
                  </button>
                </div>
              </div>
            </div>
            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Availability</dt><dd className="text-right font-medium">{o.availability}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">1:1 call</dt><dd className="tnum font-bold text-[var(--navy)]">{inr(o.callPriceInr)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Package</dt><dd className="tnum font-bold text-[var(--navy)]">{inr(o.packagePriceInr)}</dd></div>
            </dl>
            {/* FAIR PRICING (§15): the split line under every price. */}
            <div className="mt-1.5 space-y-1">
              {o.callPriceInr != null && <PriceSplit price={o.callPriceInr} pct={offers.data?.commissionPct ?? COMMISSION_PCT} />}
              {o.packagePriceInr != null && <PriceSplit price={o.packagePriceInr} pct={offers.data?.commissionPct ?? COMMISSION_PCT} />}
            </div>
            {o.packageDescription && <p className="mt-1 text-xs text-[var(--dim)]">{o.packageDescription}</p>}
            {user && user.userId !== o.mentor.userId && (
              <button type="button" onClick={() => { setWizardMentorId(o.mentor.userId); setKind(o.callPriceInr != null ? "call" : "package"); setStep(1); setSlot(""); setNote(""); setError(""); setDone(""); setRulesDismissed(false); }} className="mt-3 btn btn-primary w-full" aria-label={`Book a session with ${o.mentor.name}`}>
                Request a session
              </button>
            )}
            {user && user.userId === o.mentor.userId && (
              <p className="mt-3 text-xs font-semibold text-[var(--dim)]">This is your offer — edit it from your dashboard.</p>
            )}
            {!user && (
              <button type="button" onClick={() => nav.go("auth")} className="mt-3 btn btn-soft w-full">
                Sign in to book
              </button>
            )}
          </article>
        ))}
      </div>
      )}
      {wizardMentorId === null && offers.data && offers.data.offers.length === 0 && (
        <EmptyState
          text="No mentor offers yet. Mentors publish offers from their dashboard."
          action={{ label: "Browse mentors in the directory", onClick: () => nav.go("discover") }}
        />
      )}
      {error && wizardMentorId === null && <p role="alert" className="mt-3 text-sm font-medium text-[var(--bad)]">{error}</p>}
    </div>
  );
}

/** Verify: the public transparency page. Anyone can enter a VPID and see
 *  the member, the verification status/date, and the checked / NOT-checked
 *  lists. This page is the product's trust claim — worded exactly. */
function VerifyView({ nav, initialVpid }: { nav: Nav; initialVpid: string }) {
  const [input, setInput] = useState(initialVpid);
  const [submitted, setSubmitted] = useState(initialVpid);
  useEffect(() => {
    if (initialVpid) { setInput(initialVpid); setSubmitted(initialVpid); }
  }, [initialVpid]);
  const result = useQuery({
    queryKey: ["verify", submitted],
    queryFn: () => api.verifyVpid({ vpid: submitted }),
    enabled: submitted.trim().length >= 4,
  });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead
        kicker="Trust, in the open"
        title="Verify a VPID"
        sub="Enter any VeriPeers Professional Identity (VPID) to see who it belongs to, when it was verified, and exactly what was — and was not — checked."
      />
      <form
        className="flex gap-2"
        aria-label="VPID lookup"
        onSubmit={(e) => { e.preventDefault(); setSubmitted(input.trim().toUpperCase()); }}
      >
        <input
          aria-label="VPID to verify"
          {...FIELDS.verifyVpid.vpid}
          className={`${inputCls} font-mono uppercase`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. CN-MTR-2026-000001"
        />
        <button type="submit" className="btn btn-primary shrink-0">Verify</button>
      </form>
      <p className="mt-2 text-xs text-[var(--dim)]">
        Role codes: FND = Founder, MTR = Mentor, MTE = Mentee. Try a VPID from any member card in the directory.
      </p>

      {submitted.trim().length >= 4 && result.isPending && <div className="mt-5"><EmptyState text="Checking this VPID…" /></div>}
      {result.data && !result.data.found && (
        <div className="mt-5"><EmptyState text={`We could not find this VPID — “${submitted.toUpperCase()}” does not match any VeriPeers member. Check the code and try again.`} /></div>
      )}
      {/* DELETED account (§15): the VPID still resolves, honestly — it
          shows "Deleted", the deletion receipt (date only), and no
          personal details, no outcome record, no profile link. */}
      {result.data?.found && result.data.member && result.data.isDeleted && (
        <div className="mt-5 space-y-4">
          <section className="rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]" aria-label="Deleted account">
            <p className="text-xs font-extrabold tracking-wide text-[var(--dim)] uppercase">VPID status</p>
            <h2 className="mt-1 text-xl font-extrabold text-[var(--navy)]">Deleted</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
              This VPID (<span className="font-mono font-semibold">{result.data.member.vpid}</span>, {result.data.member.role})
              belonged to a member who deleted their VeriPeers account. Their personal details have been
              removed, and they no longer appear in the directory, matching or messaging. The receipt below
              is the whole public record that remains: the deletion, and its date.
            </p>
          </section>
          <VerificationReceipt receipt={result.data.receipt} vpid={result.data.member.vpid} />
        </div>
      )}
      {result.data?.found && result.data.member && !result.data.isDeleted && (
        <div className="mt-5 space-y-4">
          {/* The card flips: identity in front, receipt summary (incl. the
              NOT-checked list) on the back. */}
          <VpidCard member={result.data.member} receipt={result.data.receipt} />
          {/* Profile visibility (safety v2): a Members-only or Private
              profile shows only initials, role, city, VPID status and
              the receipt summary on this public page. */}
          {result.data.isRedacted && (
            <p className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--dim)] ring-1 ring-[var(--border)]">
              This member's profile is not public, so only basic details are shown here: name initials,
              role, city, VPID status and the verification receipt summary below.
            </p>
          )}
          {result.data.underReview && (
            <p className="rounded-xl bg-[var(--warn-bg)] px-4 py-3 text-sm font-semibold text-[var(--gold-deep)]">
              This profile is under review — a name check is in progress. The verification receipt below
              shows what has been recorded so far.
            </p>
          )}
          <p className="text-[11px] text-[var(--dim)]">Tip: this page prints cleanly — use your browser's Print for a paper Verification Receipt.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <section className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]" aria-label="What was checked">
              <h3 className="font-bold text-[var(--navy)]">What was checked</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {result.data.checked.map((c) => (
                  <li key={c} className="flex gap-2"><span aria-hidden className="font-bold text-[var(--accent-2)]">✓</span><span>{c}</span></li>
                ))}
              </ul>
            </section>
            <section className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]" aria-label="What was not checked">
              <h3 className="font-bold text-[var(--navy)]">What was NOT checked</h3>
              <ul className="mt-2 space-y-1.5 text-sm text-[var(--dim)]">
                {result.data.notChecked.map((c) => (
                  <li key={c} className="flex gap-2"><span aria-hidden className="font-bold">—</span><span>{c}</span></li>
                ))}
              </ul>
            </section>
          </div>
          {/* The Verification Receipt: the shareable, per-check record —
              method, date, re-check date, status, NOT-checked included. */}
          <VerificationReceipt receipt={result.data.receipt} vpid={result.data.member.vpid} />
          {!result.data.isRedacted && (
            <div className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
              <h3 className="font-bold text-[var(--navy)]">Outcome record</h3>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Help Score <strong className="text-[var(--navy)]">{result.data.member.helpScore}</strong> ·{" "}
                {result.data.member.outcomesResolved} outcome{result.data.member.outcomesResolved === 1 ? "" : "s"} resolved.
              </p>
              <button type="button" onClick={() => nav.openProfile(result.data!.member!.userId)} className="mt-2 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">
                See the full profile &amp; outcome record →
              </button>
            </div>
          )}
          {/* MAGNET: a Director's Premium Badge is part of what a public
              VPID check proves — the communities they direct are named
              on the Verify page too. */}
          {result.data.directorOf.length > 0 && (
            <div className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
              <h3 className="font-bold text-[var(--navy)]">Community Director — Premium Badge</h3>
              <p className="mt-1 text-sm text-[var(--dim)]">
                This member directs {result.data.directorOf.length === 1 ? "this Partner Community" : "these Partner Communities"} on VeriPeers:
              </p>
              <p className="mt-2 flex flex-wrap gap-1.5">
                {result.data.directorOf.map((name) => (
                  <span key={name} className="rounded-full bg-[var(--warn-bg)] px-2.5 py-0.5 text-xs font-bold text-[var(--gold-deep)] ring-1 ring-[var(--accent-2)]/50">{name}</span>
                ))}
              </p>
            </div>
          )}
          <p className="rounded-xl bg-[var(--navy-soft)] px-4 py-3 text-sm text-[var(--navy)]">
            Verification status: <strong>{result.data.member.verificationStatus}</strong> · Verified on{" "}
            <strong>{fmtDate(result.data.member.verifiedAt)}</strong>. A VPID confirms the checks listed
            above were recorded for this member — it does not guarantee their advice, outcomes, or any
            third-party acceptance.
          </p>
        </div>
      )}
    </div>
  );
}

/** PROFILE: a member's public track record — Outcome Record, Accountability
 *  ("not sales"), Help Score, Verification Receipt and outcome-verified
 *  reviews. If the signed-in viewer shares a completed intro/session with
 *  this member, the eligible review links appear here as review forms. */
function ProfileView({ nav, user, userId }: { nav: Nav; user: Member | null; userId: number }) {
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ["profile", userId, user?.userId ?? 0],
    queryFn: () => api.getProfile({ userId, ...(user ? { viewerUserId: user.userId } : {}) }),
  });
  const [openLink, setOpenLink] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const createReview = useMutation({
    mutationFn: async (link: { kind: "problem" | "session"; problemId: number | null; sessionId: number | null }) => {
      if (!user) throw new Error("Sign in first.");
      return api.createReview({
        userId: user.userId, revieweeUserId: userId, rating, body,
        ...(link.problemId != null ? { problemId: link.problemId } : {}),
        ...(link.sessionId != null ? { sessionId: link.sessionId } : {}),
      });
    },
    onSuccess: () => {
      setOpenLink(null); setBody(""); setError("");
      void queryClient.invalidateQueries({ queryKey: ["profile", userId] });
      nav.toast("Review published — it carries the outcome it came from.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save the review."),
  });

  // Vouch form state (differentiator #10): one specific skill from the
  // member's own list + a written reason, under the viewer's own VPID.
  const [vouchSkill, setVouchSkill] = useState("");
  const [vouchReason, setVouchReason] = useState("");
  const [vouchError, setVouchError] = useState("");
  const [showVouchForm, setShowVouchForm] = useState(false);
  const vouch = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.vouch({ userId: user.userId, voucheeUserId: userId, skill: vouchSkill, reason: vouchReason });
    },
    onSuccess: () => {
      setShowVouchForm(false); setVouchReason(""); setVouchError("");
      void queryClient.invalidateQueries({ queryKey: ["profile", userId] });
      void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      nav.toast("Vouch recorded — it shows on their profile under your VPID.");
    },
    onError: (e) => setVouchError(e instanceof Error ? e.message : "Could not save the vouch."),
  });

  if (profile.isPending) return <SkeletonCards count={3} tall />;
  const d = profile.data;
  if (!d || !d.member) return <EmptyState text="We could not find this profile. It may have been removed, or the member may have deleted their account." />;
  // PROFILE VISIBILITY (safety v2): the server redacted this profile
  // for you — show only initials, role, city, VPID status and the
  // verification receipt summary, with a plain note why.
  if (d.isRedacted) {
    return (
      <div className="space-y-6">
        <button type="button" onClick={() => nav.go("discover")} className="min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← Back to Discover</button>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
          <VpidCard member={d.member} receipt={d.receipt} />
          <div className="rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]">
            <h2 className="font-extrabold text-[var(--navy)]">This profile is not public</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
              {d.member.name} ({d.member.role}{d.member.city ? `, ${d.member.city}` : ""}) has set their profile
              to {user ? " “Private” — only people connected with them see the full profile" : " “Members only” — sign in to see the full profile"}.
              What you can always check is the verification receipt: what was checked, and what was not.
            </p>
            <p className="mt-2 text-sm text-[var(--dim)]">
              VPID status: <strong className="text-[var(--navy)]">{d.member.verificationStatus}</strong>
            </p>
          </div>
        </div>
        <VerificationReceipt receipt={d.receipt} vpid={d.member.vpid} />
      </div>
    );
  }
  if (!d.stats) return <EmptyState text="We could not find this profile. It may have been removed, or the member may have deleted their account." />;
  const m = d.member;
  const linkKey = (l: { kind: string; problemId: number | null; sessionId: number | null }) =>
    `${l.kind}:${l.problemId ?? l.sessionId ?? 0}`;

  return (
    <div className="space-y-6">
      <button type="button" onClick={() => nav.go("discover")} className="min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← Back to Discover</button>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <div>
          <VpidCard member={m} receipt={d.receipt} />
          <div className="mt-3 rounded-2xl bg-white p-4 text-center shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]">
            <p className="tnum text-3xl font-extrabold text-[var(--navy)]">{d.stats.helpScore}</p>
            <p className="text-xs font-bold tracking-wide text-[var(--dim)] uppercase">Help Score — earned from verified outcomes only</p>
            <p className="mt-1 text-xs text-[var(--dim)]">+10 per resolved outcome helped · +3 per accepted intro · +2 per completed session as mentor · +1 per verified skill vouch · +1 per answer inside a community (capped)</p>
            {d.stats.communityHelpPoints > 0 && (
              <p className="mt-1 text-xs font-semibold text-[var(--navy)]">{d.stats.communityHelpPoints} of these points came from answering members inside communities.</p>
            )}
          </div>
          {/* Talk in personal (edit v6): message this person directly
              from their profile. */}
          {user && user.userId !== m.userId && (
            <button type="button" onClick={() => nav.openChatWith(m.userId)} className="btn btn-primary mt-3 w-full" aria-label={`Message ${m.name}`}>
              Message {m.name.split(" ")[0]}
            </button>
          )}
          {!user && (
            <button type="button" onClick={() => nav.go("auth")} className="btn btn-primary mt-3 w-full">
              Sign in to message
            </button>
          )}
          {/* Trust Shield entry point on the profile (#12) + Block
              (safety edit): block stops messages both ways and hides
              this member's content from you. */}
          {user && user.userId !== m.userId && (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              <ReportButton user={user} targetType="profile" targetId={m.userId} targetLabel={`${m.name}'s profile`} toast={nav.toast} />
              <BlockButton user={user} otherUserId={m.userId} otherName={m.name} toast={nav.toast} />
            </div>
          )}
          {/* Wizard step-2 words (edit v6): what they need / can help
              with, and where they study or work — in their own words. */}
          {(m.needText || m.affiliation) && (
            <div className="mt-3 rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]">
              {m.affiliation && <p className="text-sm text-[var(--text)]"><span className="font-bold text-[var(--navy)]">{m.role === "Mentee" ? "College" : "Company"}:</span> {m.affiliation}</p>}
              {m.needText && <p className="mt-1 text-sm text-[var(--text)]"><span className="font-bold text-[var(--navy)]">{m.role === "Mentor" ? "Can help with" : "Needs help with"}:</span> {m.needText}</p>}
            </div>
          )}
        </div>
        <div className="space-y-4">
          <section className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]" aria-label="Outcome record">
            <h2 className="mb-2 font-extrabold text-[var(--navy)]">Outcome Record</h2>
            <OutcomeRecord stats={d.stats} />
          </section>
          <section className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]" aria-label="Accountability">
            <h2 className="mb-2 font-extrabold text-[var(--navy)]">Accountability, not sales</h2>
            <Accountability stats={d.stats} />
          </section>
        </div>
      </div>

      {/* COMMUNITIES (magnet edit): the Premium Badge shows here — the
          communities this member DIRECTS — and the Partner Communities
          they belong to. One VPID, recognised across all of them. */}
      {(d.directorOf.length > 0 || d.memberOfCommunities.length > 0) && (
        <section aria-label="Communities">
          <SectionTitle sub="Communities keep their own names and identity on VeriPeers. Directing one is marked with the Premium Badge on this same VPID — there is no second identity.">
            Communities
          </SectionTitle>
          <div className="space-y-2">
            {d.directorOf.map((c) => (
              <div key={`dir-${c.id}`} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white px-4 py-3 ring-1 ring-[var(--border)]">
                <p className="min-w-0 flex-1 text-sm">
                  <span className="font-extrabold text-[var(--navy)]">{c.name}</span>{" "}
                  <DirectorBadge communityName={c.name} />
                  <span className="block text-xs text-[var(--dim)]">Directs this community on VeriPeers</span>
                </p>
                <button type="button" onClick={() => nav.openCommunity(c.id)} className="btn btn-soft btn-sm" aria-label={`Open ${c.name}`}>
                  Open
                </button>
                <button type="button" onClick={() => nav.openSeal(c.id)} className="btn btn-ghost btn-sm" aria-label={`View the Verified Community Seal for ${c.name}`}>
                  Seal
                </button>
              </div>
            ))}
            {d.memberOfCommunities.map((c) => (
              <div key={`mem-${c.id}`} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white px-4 py-3 ring-1 ring-[var(--border)]">
                <p className="min-w-0 flex-1 text-sm">
                  <span className="font-bold text-[var(--navy)]">{c.name}</span>{" "}
                  <PartnerBadge />
                  <span className="block text-xs text-[var(--dim)]">Member of this Partner Community</span>
                </p>
                <button type="button" onClick={() => nav.openCommunity(c.id)} className="btn btn-soft btn-sm" aria-label={`Open ${c.name}`}>
                  Open
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <VerificationReceipt receipt={d.receipt} vpid={m.vpid} />

      {/* VOUCHES (differentiator #10): skill-specific, reason attached,
          voucher's VPID printed. Each vouch also feeds the Help Score. */}
      <section aria-label="Skill vouches">
        <SectionTitle sub="A vouch names ONE skill, gives a written reason, and is signed with the voucher's own verified VPID. That is what makes it count — and why it adds to the Help Score.">
          Skill vouches ({d.vouches.length})
        </SectionTitle>
        <div className="space-y-3">
          {d.vouches.map((v) => (
            <article key={v.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[var(--navy)] px-2.5 py-0.5 text-[11px] font-bold text-white">{v.skill}</span>
                {v.isDemo && <DemoTag />}
                <span className="text-xs text-[var(--dim)]">{fmtDate(v.createdAt)}</span>
              </div>
              <p className="mt-1.5 text-sm text-[var(--text)]">“{v.reason}”</p>
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[var(--dim)]">
                Vouched by <span className="font-semibold text-[var(--text)]">{v.voucher.name}</span>
                <VerifiedTick name={v.voucher.name} /> ({v.voucher.role}) · {v.voucher.vpid}
              </p>
            </article>
          ))}
          {d.vouches.length === 0 && <EmptyState text="No vouches yet. A vouch appears here when a verified member stakes their VPID on one of this member's listed skills." />}
        </div>
        {user && user.userId !== m.userId && (
          <div className="mt-3">
            {!showVouchForm && (
              <button type="button" onClick={() => { setShowVouchForm(true); setVouchError(""); }} className="btn btn-primary">
                Vouch for a skill
              </button>
            )}
            {showVouchForm && (
              <form
                className="space-y-2 rounded-2xl bg-[var(--navy-soft)] p-4"
                aria-label={`Vouch for ${m.name}`}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!vouchSkill) { setVouchError("Pick the one skill you are vouching for."); return; }
                  if (vouchReason.trim().length < 10) { setVouchError("Write the reason (10+ characters) — a vouch without a reason is just a like."); return; }
                  vouch.mutate();
                }}
              >
                <p className="text-sm font-semibold text-[var(--navy)]">
                  You vouch as {user.name} · {user.vpid}. Your VPID is printed on the vouch — vouch only for work you have actually seen.
                </p>
                <div>
                  <label className={labelCls} htmlFor="vouch-skill">Skill (from {m.name.split(" ")[0]}'s profile)</label>
                  <select id="vouch-skill" className={inputCls} value={vouchSkill} onChange={(e) => setVouchSkill(e.target.value)}>
                    <option value="">Choose one skill…</option>
                    {m.skills.split(/[,/]/).map((s) => s.trim()).filter(Boolean).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="vouch-reason">Why — what did they actually do?</label>
                  <textarea id="vouch-reason" {...FIELDS.vouch.reason} className={inputCls} rows={3} value={vouchReason} onChange={(e) => setVouchReason(e.target.value)} placeholder="e.g. She reviewed our first GST filing and caught the nil-return rule we had missed." />
                </div>
                {vouchError && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{vouchError}</p>}
                <div className="flex gap-2">
                  <button type="submit" disabled={vouch.isPending} className="btn btn-primary">
                    {vouch.isPending ? "Recording…" : "Record vouch"}
                  </button>
                  <button type="button" onClick={() => setShowVouchForm(false)} className="btn btn-ghost">Cancel</button>
                </div>
              </form>
            )}
          </div>
        )}
        {!user && (
          <p className="mt-3 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
            <button type="button" className="font-bold underline" onClick={() => nav.go("auth")}>Sign in</button> with your VPID to vouch for a skill.
          </p>
        )}
      </section>

      <section aria-label="Outcome-verified reviews">
        <SectionTitle sub="Every review below exists only because a problem intro or a session between the two members was completed — and it names the outcome it came from.">
          Outcome-verified reviews ({d.reviews.length})
        </SectionTitle>
        <div className="space-y-3">
          {d.reviews.map((r) => <ReviewCard key={r.id} review={r} />)}
          {d.reviews.length === 0 && <EmptyState text="No outcome-verified reviews yet. Reviews appear here only after a completed intro or session." />}
        </div>
      </section>

      {user && d.reviewLinks.length > 0 && (
        <section className="rounded-xl bg-[var(--navy-soft)] p-4" aria-label="Review this member">
          <h2 className="font-bold text-[var(--navy)]">You can review {m.name.split(" ")[0]}</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">You share a completed chain with this member:</p>
          <div className="mt-3 space-y-3">
            {d.reviewLinks.map((link) => (
              <div key={linkKey(link)} className="rounded-lg bg-white p-3 ring-1 ring-[var(--border)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--navy)]">✓ {link.label}</p>
                  {openLink !== linkKey(link) && (
                    <button type="button" onClick={() => { setOpenLink(linkKey(link)); setError(""); }} className="btn btn-primary btn-sm">
                      Write review
                    </button>
                  )}
                </div>
                {openLink === linkKey(link) && (
                  <form
                    className="mt-2 space-y-2"
                    aria-label={`Review linked to ${link.label}`}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (body.trim().length < 10) { setError("Write at least a line or two (10+ characters)."); return; }
                      createReview.mutate(link);
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-bold text-[var(--navy)]" htmlFor={`p-rating-${linkKey(link)}`}>Rating</label>
                      <select id={`p-rating-${linkKey(link)}`} className={inputCls} value={rating} onChange={(e) => setRating(Number(e.target.value))}>
                        {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n === 1 ? "" : "s"}</option>)}
                      </select>
                    </div>
                    <textarea {...FIELDS.createReview.body} className={inputCls} rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="How did they help, and what was the result?" aria-label="Review text" />
                    {error && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{error}</p>}
                    <div className="flex gap-2">
                      <button type="submit" disabled={createReview.isPending} className="btn btn-primary btn-sm">
                        {createReview.isPending ? "Saving…" : "Publish review"}
                      </button>
                      <button type="button" onClick={() => setOpenLink(null)} className="btn btn-ghost btn-sm">Cancel</button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
      {user && m.role === "Mentor" && user.userId !== m.userId && (
        <button type="button" onClick={() => nav.go("sessions")} className="min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">
          Book a session with {m.name.split(" ")[0]} →
        </button>
      )}
    </div>
  );
}

/** HELP LEADERBOARD: ranked by Help Score — verified outcomes only. */
function LeaderboardView({ nav }: { nav: Nav }) {
  const board = useQuery({ queryKey: ["leaderboard"], queryFn: () => api.getLeaderboard({}) });
  return (
    <div>
      <PageHead
        kicker="Reputation"
        title="Help Leaderboard"
        sub="Ranked by Help Score: +10 for each outcome you helped resolve, +3 per accepted intro, +2 per completed session as mentor, +1 per verified skill vouch. Not followers. Not revenue. Not likes."
      />
      {board.isPending && <SkeletonCards count={4} />}
      <ol className="space-y-2">
        {(board.data?.entries ?? []).map((e, i) => (
          <li key={e.member.userId} className="vp-card flex items-center gap-3 p-4 ring-1 ring-[var(--border)]">
            <span className="w-8 shrink-0 text-center text-xl font-extrabold text-[var(--gold-deep)]" aria-label={`Rank ${i + 1}`}>{i + 1}</span>
            <Initials name={e.member.name} size={44} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="font-bold text-[var(--navy)]">{e.member.name}</p>
                <VerifiedTick name={e.member.name} />
                <RoleBadge role={e.member.role} />
                {e.member.isDemo && <DemoTag />}
              </div>
              <p className="truncate text-sm text-[var(--dim)]">{e.member.headline}</p>
              <p className="text-xs text-[var(--dim)]">
                {e.stats.outcomesResolved} resolved · {e.stats.introsCompleted} intros · {e.stats.problemsHelped} problems helped · {e.stats.vouchesReceived} vouches
                {e.stats.resolutionRatePct != null && <> · {e.stats.resolutionRatePct}% resolution rate</>}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="tnum text-2xl font-extrabold text-[var(--navy)]">{e.stats.helpScore}</p>
              <p className="text-[10px] font-bold tracking-wide text-[var(--dim)] uppercase">Help Score</p>
            </div>
            <button type="button" onClick={() => nav.openProfile(e.member.userId)} className="btn btn-soft btn-sm shrink-0" aria-label={`View ${e.member.name}'s profile`}>
              Profile
            </button>
          </li>
        ))}
      </ol>
      {board.data && board.data.entries.length === 0 && (
        <EmptyState text="No Help Scores yet. Scores appear when a helped problem is marked resolved, an intro is accepted, or a mentor completes a session." />
      )}
    </div>
  );
}

/**
 * KNOWLEDGE LIBRARY (differentiator #8): every resolved problem becomes a
 * public Q&A article automatically. This list is searchable and filtered
 * by sector; each card credits the answerer by name and VPID — the corpus
 * markets the people, and the people bring the next problem.
 */
function LibraryView({ nav }: { nav: Nav }) {
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("");
  const library = useQuery({
    queryKey: ["library", query, sector],
    queryFn: () => api.listLibrary({ query, sector }),
  });
  return (
    <div>
      <PageHead
        kicker="From resolved problems"
        title="Knowledge Library"
        sub="Resolved founder problems, published as Q&A: the question, the verified answer, and the recorded outcome. Written by doing, not by content marketing."
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_220px]">
        <input aria-label="Search the Knowledge Library" {...FIELDS.listLibrary.query} className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search answers — GST, DPIIT, first customers, hiring…" />
        <select aria-label="Filter library by sector" className={inputCls} value={sector} onChange={(e) => setSector(e.target.value)}>
          <option value="">All sectors</option>
          {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {library.isPending && <SkeletonCards count={3} />}
      {library.isError && <EmptyState text="The library could not be loaded. Please reload." />}
      <div className="space-y-3">
        {(library.data?.articles ?? []).map((a) => (
          <article key={a.problemId} className="vp-card p-4 ring-1 ring-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <MetaChip>{a.sector}</MetaChip>
              <MetaChip>{a.stage} stage</MetaChip>
              {a.isDemo && <DemoTag />}
              <span className="text-xs text-[var(--dim)]">Asked {fmtDate(a.postedAt)} · by {a.authorName}{a.authorCity ? ` · ${a.authorCity}` : ""}</span>
            </div>
            <h3 className="mt-2 leading-snug font-bold text-[var(--navy)]">{a.title}</h3>
            <p className="mt-1 line-clamp-3 text-sm text-[var(--dim)]">{a.answerExcerpt}</p>
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[var(--dim)]">
              Verified answer by <span className="font-semibold text-[var(--text)]">{a.answererName}</span> ({a.answererRole}) · {a.answererVpid}
            </p>
            {a.outcomeNote && (
              <p className="mt-2 line-clamp-2 rounded-lg bg-[var(--ok-bg)] px-3 py-1.5 text-xs text-[var(--ok)]">
                <span className="font-bold">Outcome:</span> {a.outcomeNote}
              </p>
            )}
            <button type="button" onClick={() => nav.openArticle(a.problemId)} className="mt-3 btn btn-primary btn-sm" aria-label={`Read the full answer: ${a.title}`}>
              Read the full Q&amp;A
            </button>
          </article>
        ))}
      </div>
      {library.data && library.data.articles.length === 0 && (
        <EmptyState
          text="No articles match yet. Articles appear automatically when a problem is marked resolved — the library writes itself from real outcomes."
          action={{ label: "Clear search", onClick: () => { setQuery(""); setSector(""); } }}
        />
      )}
    </div>
  );
}

/** One Knowledge Library article: question, the verified answer in full
 *  (answerer card with VPID + Help Score), the recorded outcome, and
 *  related articles. A reader can jump to the live problem or verify the
 *  answerer — every article is an inbound door to a verified person. */
function ArticleView({ nav, problemId }: { nav: Nav; problemId: number }) {
  const article = useQuery({
    queryKey: ["article", problemId],
    queryFn: () => api.getLibraryArticle({ problemId }),
  });
  if (article.isPending) return <SkeletonCards count={2} tall />;
  const a = article.data?.article;
  if (!a) return <EmptyState text="We could not find this article — the problem may not be resolved yet." />;
  return (
    <div className="mx-auto max-w-3xl">
      <button type="button" onClick={() => nav.go("library")} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← Knowledge Library</button>
      <article className="rounded-2xl bg-white p-5 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]">
        <p className="kicker mb-2.5">Knowledge Library</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <MetaChip>{a.sector}</MetaChip>
          <MetaChip>{a.stage} stage</MetaChip>
          {a.isDemo && <DemoTag />}
          <span className="text-xs text-[var(--dim)]">Asked {fmtDate(a.postedAt)}</span>
        </div>
        <h1 className="mt-2 text-2xl leading-snug font-extrabold text-[var(--navy)]">{a.title}</h1>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Asked by <span className="font-semibold text-[var(--text)]">{a.authorName}</span>{a.authorCity && <> · {a.authorCity}</>}
        </p>
        <p className="mt-3 text-[15px] whitespace-pre-wrap text-[var(--text)]">{a.description}</p>

        <h2 className="mt-6 border-t border-dashed border-[var(--border)] pt-4 font-extrabold text-[var(--navy)]">The verified answer</h2>
        <p className="mt-2 text-[15px] whitespace-pre-wrap text-[var(--text)]">{a.answerBody}</p>
        {a.answerer && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[var(--navy-soft)]/60 p-3">
            <Initials name={a.answerer.name} size={40} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-1.5 font-bold text-[var(--navy)]">
                {a.answerer.name} <VerifiedTick name={a.answerer.name} /> <RoleBadge role={a.answerer.role} />
              </p>
              <p className="font-mono text-xs text-[var(--dim)]">{a.answerer.vpid}</p>
            </div>
            <HelpScoreChip score={a.answerer.helpScore} />
            <button type="button" onClick={() => nav.verifyVpid(a.answerer!.vpid)} className="btn btn-outline btn-sm">
              Verify answerer
            </button>
            <button type="button" onClick={() => nav.openProfile(a.answerer!.userId)} className="btn btn-primary btn-sm">
              Answerer's profile
            </button>
          </div>
        )}

        <h2 className="mt-6 border-t border-dashed border-[var(--border)] pt-4 font-extrabold text-[var(--navy)]">Recorded outcome</h2>
        <p className="mt-2 rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          {a.outcomeNote || "The founder marked this problem resolved."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => nav.openProblem(a.problemId)} className="min-h-10 rounded-lg bg-[var(--navy-soft)] px-4 text-sm font-bold text-[var(--navy)]">
            Open the original problem &amp; all responses
          </button>
        </div>
        <p className="mt-3 text-[11px] text-[var(--dim)]">
          This article was generated automatically from a resolved VeriPeers problem. The answer is
          credited to a verified member whose VPID anyone can check.
        </p>
      </article>

      {(article.data?.related.length ?? 0) > 0 && (
        <section className="mt-5" aria-label="Related articles">
          <SectionTitle>Related in {a.sector}</SectionTitle>
          <ul className="space-y-2">
            {(article.data?.related ?? []).map((r) => (
              <li key={r.problemId} className="vp-card p-3 ring-1 ring-[var(--border)]">
                <button type="button" onClick={() => nav.openArticle(r.problemId)} className="text-left font-semibold text-[var(--navy)] underline-offset-4 hover:underline">
                  {r.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * TRUST SHIELD admin view (demo) (differentiator #12): every report in one
 * queue with reference ID, target, reporter and SLA status, and the
 * one-step-at-a-time status advance. Openly labelled a demo view — in
 * production this queue sits behind a trust-team role; the mechanism (IDs,
 * timeline, reporter notifications) is the real thing.
 */
/** ADMIN PANEL (admin edit, §17) — the staff page. It renders ONLY for
 *  the Admin account (the nav link is admin-only and signInAs routes the
 *  admin here), and that is just presentation: every action it calls
 *  re-checks the role on the server (requireAdmin) and refuses anyone
 *  else. Five parts, matching the server payload (getAdminPanel):
 *    (e) overview strip — real counts, computed server-side;
 *    (a) verification approvals — the manual review the sign-up wizard
 *        promises, with each member's full Verification Receipt;
 *    (b) Trust Shield decisions — Uphold (strike) / Dismiss (no strike);
 *    (c) account actions — standing is READ-ONLY, Suspend / Reinstate;
 *    (d) Partner Communities — badge removal only, with a reason.
 *  The panel also states its own limit in the UI: admins cannot change
 *  outcomes, Help Scores or verified history. */
type AdminPanelData = ApiResponse<typeof api, "getAdminPanel">;

function AdminView({ nav, user }: { nav: Nav; user: Member }) {
  const queryClient = useQueryClient();
  const panel = useQuery({
    queryKey: ["admin-panel", user.userId],
    queryFn: () => api.getAdminPanel({ adminUserId: user.userId }),
  });
  const [error, setError] = useState("");
  const [rejectReasons, setRejectReasons] = useState<Record<number, string>>({});
  const [badgeReasons, setBadgeReasons] = useState<Record<number, string>>({});
  const [memberQuery, setMemberQuery] = useState("");

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-panel", user.userId] });
    void queryClient.invalidateQueries({ queryKey: ["reports"] });
    void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
  };
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
  const done = (text: string) => { setError(""); invalidate(); nav.toast(text); };

  const approve = useMutation({
    mutationFn: async (userId: number) => api.approveVerification({ adminUserId: user.userId, userId }),
    onSuccess: () => done("Verification approved — the member's VPID now shows Verified and they have been notified."),
    onError: fail,
  });
  const reject = useMutation({
    mutationFn: async (args: { userId: number; reason: string }) =>
      api.rejectVerification({ adminUserId: user.userId, userId: args.userId, reason: args.reason }),
    onSuccess: () => done("Verification not approved — the member has been notified with the reason and how to re-submit."),
    onError: fail,
  });
  const advance = useMutation({
    mutationFn: async (reportId: number) => api.updateReportStatus({ adminUserId: user.userId, reportId, status: "under_review" }),
    onSuccess: () => done("Report is now under review."),
    onError: fail,
  });
  const decide = useMutation({
    mutationFn: async (args: { reportId: number; decision: "upheld" | "dismissed" }) =>
      api.resolveReport({ adminUserId: user.userId, reportId: args.reportId, decision: args.decision }),
    onSuccess: (_res, args) => {
      // Same unpause refetch as the Trust Shield page: resolving a
      // conversation report unpauses the chat server-side.
      void queryClient.invalidateQueries({ queryKey: ["conversation"] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      done(args.decision === "upheld" ? "Report upheld — one strike added to the reported member." : "Report dismissed — no strike added.");
    },
    onError: fail,
  });
  const suspend = useMutation({
    mutationFn: async (userId: number) => api.adminSuspendMember({ adminUserId: user.userId, userId }),
    onSuccess: () => done("Member suspended — their VPID now shows Suspended and sending is blocked."),
    onError: fail,
  });
  const reinstate = useMutation({
    mutationFn: async (userId: number) => api.adminReinstateMember({ adminUserId: user.userId, userId }),
    onSuccess: () => done("Member reinstated — their previous VPID status is restored and they have been notified."),
    onError: fail,
  });
  const removeBadge = useMutation({
    mutationFn: async (args: { communityId: number; reason: string }) =>
      api.adminRemovePartnerBadge({ adminUserId: user.userId, communityId: args.communityId, reason: args.reason }),
    onSuccess: () => done("Partner badge removed — the community and its members stay, and its Partner Admin has been notified."),
    onError: fail,
  });

  const d: AdminPanelData | undefined = panel.data;
  const q = memberQuery.trim().toLowerCase();
  const memberRows = (d?.members ?? []).filter((m) =>
    q ? [m.member.name, m.member.vpid, m.member.role, m.member.city].join(" ").toLowerCase().includes(q) : true,
  );

  return (
    <div className="space-y-8">
      <PageHead
        kicker="Admin Panel"
        title="Admin Panel"
        sub="Staff only. Verification approvals, Trust Shield decisions, account actions and Partner Community badges. Every action on this page is checked again on the server — only the Admin account can use them."
      />
      <p className="rounded-xl bg-[var(--navy-soft)] px-4 py-3 text-sm font-semibold text-[var(--navy)]">
        Admins cannot change outcomes, Help Scores or verified history. Those are computed from the
        recorded problem → response → intro → outcome chain — this panel can only review, decide,
        suspend, reinstate and remove partner badges.
      </p>
      {error && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{error}</p>}
      {panel.isPending && <SkeletonCards count={3} />}
      {panel.isError && (
        <EmptyState text="The Admin Panel could not be loaded. Admin actions are restricted to the VeriPeers admin account — if you are signed in as a member, sign out and use the admin login." />
      )}
      {d && (
        <>
          {/* (e) OVERVIEW STRIP — real counts from the server payload. */}
          <section aria-label="Admin overview">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { label: "Members under review", value: d.counts.underReview },
                { label: "Pending reports", value: d.counts.pendingReports },
                { label: "Partner Communities", value: d.counts.partnerCommunities },
                { label: "Suspended accounts", value: d.counts.suspendedAccounts },
              ].map((s) => (
                <div key={s.label} className="vp-panel px-4 py-3.5">
                  <p className="tnum text-[26px] leading-none font-extrabold tracking-tight text-[var(--navy)]">{s.value}</p>
                  <p className="mt-1.5 text-[11px] font-bold tracking-[0.08em] text-[var(--dim)] uppercase">{s.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">{d.counts.totalMembers} members in total. Counts are computed from the live tables — nothing here is typed in.</p>
          </section>

          {/* (a) VERIFICATION APPROVALS QUEUE */}
          <section aria-label="Verification approvals">
            <h2 className="text-lg font-extrabold text-[var(--navy)]">Verification approvals ({d.verificationQueue.length})</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--dim)]">
              Every member whose status is “Verification recorded — under review” — the manual review the
              sign-up wizard promises. You see exactly what they provided, what was recorded as checked,
              and what was NOT checked. Approving makes their VPID show “Verified” everywhere; rejecting
              asks them to fix and re-submit.
            </p>
            <div className="mt-3 space-y-3">
              {d.verificationQueue.map((item) => (
                <article key={item.member.userId} className="vp-card p-4 ring-1 ring-[var(--border)] sm:p-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[var(--navy)]">{item.member.name}</span>
                    <RoleBadge role={item.member.role} />
                    {item.member.isDemo && <DemoTag />}
                    <span className="font-mono text-xs font-bold text-[var(--navy)]">{item.member.vpid}</span>
                    <span className="text-xs text-[var(--dim)]">{item.member.city}{item.member.sector ? ` · ${item.member.sector}` : ""} · Signed up {fmtDate(item.signedUpAt)}</span>
                  </div>
                  <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    <div className="rounded-lg bg-[var(--surface-2)] px-3 py-2 ring-1 ring-[var(--border)]">
                      <dt className="text-[11px] font-bold tracking-wide text-[var(--dim)] uppercase">Document / registry reference provided</dt>
                      <dd className="mt-0.5 font-medium break-words text-[var(--text)]">{item.docRef || "None provided"}</dd>
                    </div>
                    <div className="rounded-lg bg-[var(--surface-2)] px-3 py-2 ring-1 ring-[var(--border)]">
                      <dt className="text-[11px] font-bold tracking-wide text-[var(--dim)] uppercase">College / company</dt>
                      <dd className="mt-0.5 font-medium break-words text-[var(--text)]">{item.affiliation || "Not given"}</dd>
                    </div>
                  </dl>
                  {item.member.headline && <p className="mt-2 text-sm text-[var(--text)]">{item.member.headline}</p>}
                  {item.needText && <p className="mt-1 text-sm text-[var(--dim)]">{item.needText}</p>}
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <h3 className="text-[13px] font-bold text-[var(--navy)]">Recorded as checked ({item.checked.length})</h3>
                      <ul className="mt-1 space-y-1 text-[13px]">
                        {item.checked.map((c) => (
                          <li key={c} className="flex gap-2"><span aria-hidden className="font-bold text-[var(--accent-2)]">✓</span><span>{c}</span></li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-[13px] font-bold text-[var(--navy)]">NOT checked ({item.notChecked.length})</h3>
                      <ul className="mt-1 space-y-1 text-[13px] text-[var(--dim)]">
                        {item.notChecked.map((c) => (
                          <li key={c} className="flex gap-2"><span aria-hidden className="font-bold">—</span><span>{c}</span></li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <details className="mt-3">
                    <summary className="min-h-10 cursor-pointer text-sm font-bold text-[var(--navy)]">Full Verification Receipt</summary>
                    <div className="mt-2">
                      <VerificationReceipt receipt={item.receipt} vpid={item.member.vpid} />
                    </div>
                  </details>
                  <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-dashed border-[var(--border)] pt-3">
                    <button
                      type="button"
                      disabled={approve.isPending || reject.isPending}
                      onClick={() => approve.mutate(item.member.userId)}
                      className="btn btn-primary btn-sm"
                      aria-label={`Approve verification for ${item.member.name}`}
                    >
                      Approve — mark Verified
                    </button>
                    <div className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
                      <div className="min-w-44 flex-1">
                        <label className={labelCls} htmlFor={`reject-reason-${item.member.userId}`}>If rejecting, the reason (the member sees this)</label>
                        <input
                          id={`reject-reason-${item.member.userId}`}
                          {...FIELDS.rejectVerification.reason}
                          className={inputCls}
                          value={rejectReasons[item.member.userId] ?? ""}
                          onChange={(e) => setRejectReasons((prev) => ({ ...prev, [item.member.userId]: e.target.value }))}
                          placeholder="e.g. Document reference unclear"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={approve.isPending || reject.isPending}
                        onClick={() => {
                          const reason = (rejectReasons[item.member.userId] ?? "").trim();
                          if (reason.length < 3) { setError("Type a short reason before rejecting — the member needs it to fix their submission."); return; }
                          reject.mutate({ userId: item.member.userId, reason });
                        }}
                        className="btn btn-danger btn-sm"
                        aria-label={`Reject verification for ${item.member.name}`}
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                </article>
              ))}
              {d.verificationQueue.length === 0 && <EmptyState text="No members are waiting for verification review right now." />}
            </div>
          </section>

          {/* (b) TRUST SHIELD QUEUE */}
          <section aria-label="Trust Shield decisions">
            <h2 className="text-lg font-extrabold text-[var(--navy)]">Trust Shield — pending reports ({d.pendingReports.length})</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--dim)]">
              Uphold adds one strike to the reported member; Dismiss adds none. Three strikes suspend an
              account. Resolving a report also unpauses a conversation it paused.
            </p>
            <div className="mt-3 space-y-3">
              {d.pendingReports.map((r) => (
                <article key={r.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-[var(--navy)]">{r.referenceId}</span>
                    {r.isDemo && <DemoTag />}
                    {r.isAuto && <span className="rounded-full bg-[var(--navy)] px-2 py-0.5 text-[11px] font-bold text-white">Blocked by filter</span>}
                    <span className="rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--navy)]">{r.category}</span>
                    <span className="text-xs text-[var(--dim)]">{fmtDateTime(r.createdAt)}</span>
                    {r.conversationPaused && (
                      <span className="rounded-full bg-[var(--warn-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--gold-deep)]">Conversation paused</span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[var(--text)]">{r.targetLabel}</p>
                  <p className="mt-0.5 text-sm text-[var(--dim)]">{r.description}</p>
                  {r.isAuto && r.sampleText && (
                    <p className="mt-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--dim)] ring-1 ring-[var(--border)]">
                      <span className="font-bold text-[var(--navy)]">Blocked attempt (never delivered, admin view only):</span> “{r.sampleText}”
                    </p>
                  )}
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    Reported by {r.reporterName}{r.reporterVpid && <> · {r.reporterVpid}</>}
                    {r.targetVpid && <> · Reported member: {r.targetVpid}</>}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <SlaTimeline status={r.status} />
                    {r.status === "received" && (
                      <button type="button" disabled={advance.isPending} onClick={() => advance.mutate(r.id)} className="btn btn-primary btn-sm">
                        Start review
                      </button>
                    )}
                    {r.status === "under_review" && (
                      <span className="flex flex-wrap gap-2">
                        <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ reportId: r.id, decision: "upheld" })} className="btn btn-danger btn-sm" aria-label={`Uphold report ${r.referenceId} — adds one strike`}>
                          Uphold — add strike
                        </button>
                        <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ reportId: r.id, decision: "dismissed" })} className="btn btn-soft btn-sm" aria-label={`Dismiss report ${r.referenceId} — no strike`}>
                          Dismiss — no strike
                        </button>
                      </span>
                    )}
                  </div>
                </article>
              ))}
              {d.pendingReports.length === 0 && <EmptyState text="No pending reports. Decided reports stay visible on the public Trust Shield page with their outcome." />}
            </div>
          </section>

          {/* (c) ACCOUNT ACTIONS — standing is read-only; suspend/reinstate. */}
          <section aria-label="Member accounts">
            <h2 className="text-lg font-extrabold text-[var(--navy)]">Member accounts ({d.members.length})</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--dim)]">
              Standing (strikes, restrictions) is shown read-only — it changes only through the safety
              filter and upheld reports. Suspend blocks sending at once and shows “Suspended” on the
              member's public Verify page; Reinstate restores the status they held before suspension.
            </p>
            <div className="mt-3 max-w-md">
              <label className={labelCls} htmlFor="admin-member-search">Search members</label>
              <input
                id="admin-member-search"
                className={inputCls}
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Name, VPID, role or city"
              />
            </div>
            <div className="mt-3 space-y-2">
              {memberRows.map((row) => (
                <article key={row.member.userId} className="vp-card flex flex-wrap items-center gap-x-3 gap-y-2 p-3.5 ring-1 ring-[var(--border)]">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[var(--navy)]">{row.member.name}</span>
                      <RoleBadge role={row.member.role} />
                      {row.member.isDemo && <DemoTag />}
                      {row.isSuspended && <span className="rounded-full bg-[var(--bad-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--bad)] ring-1 ring-[var(--bad-ring)]">Suspended</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--dim)]">
                      <span className="font-mono font-semibold">{row.member.vpid}</span> · {row.member.verificationStatus} ·
                      {" "}Strikes: <strong className="text-[var(--text)]">{row.strikes} of 3</strong>
                      {row.restrictedUntil && <> · Read-only until {fmtDateTime(row.restrictedUntil)}</>}
                      {row.spamHoldUntil && <> · Sending paused until {fmtDateTime(row.spamHoldUntil)}</>}
                    </p>
                  </div>
                  {row.isSuspended ? (
                    <button type="button" disabled={reinstate.isPending} onClick={() => reinstate.mutate(row.member.userId)} className="btn btn-primary btn-sm" aria-label={`Reinstate ${row.member.name}`}>
                      Reinstate
                    </button>
                  ) : (
                    <button type="button" disabled={suspend.isPending} onClick={() => suspend.mutate(row.member.userId)} className="btn btn-danger btn-sm" aria-label={`Suspend ${row.member.name}`}>
                      Suspend
                    </button>
                  )}
                </article>
              ))}
              {memberRows.length === 0 && <EmptyState text="No members match that search." />}
            </div>
          </section>

          {/* (d) PARTNER COMMUNITIES — badge removal only. */}
          <section aria-label="Partner Communities">
            <h2 className="text-lg font-extrabold text-[var(--navy)]">Partner Communities ({d.partnerCommunities.length})</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--dim)]">
              Removing a badge is for abuse of the partner programme. It removes ONLY the badge, the
              Founding tag and the invite code — the community, its members and its posts stay exactly
              as they are, and the Partner Admin is notified with your reason.
            </p>
            <div className="mt-3 space-y-3">
              {d.partnerCommunities.map((c) => (
                <article key={c.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PartnerBadge />
                    {c.isFoundingPartner && <FoundingTag />}
                    <span className="font-bold text-[var(--navy)]">{c.name}</span>
                    <span className="text-xs text-[var(--dim)]">{c.memberCount} member{c.memberCount === 1 ? "" : "s"} · since {fmtDate(c.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    Run by {c.adminName}{c.adminVpid && <> · <span className="font-mono font-semibold">{c.adminVpid}</span></>}
                  </p>
                  <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-dashed border-[var(--border)] pt-3">
                    <div className="min-w-44 flex-1">
                      <label className={labelCls} htmlFor={`badge-reason-${c.id}`}>Reason for removing the badge (the Partner Admin sees this)</label>
                      <input
                        id={`badge-reason-${c.id}`}
                        {...FIELDS.adminRemovePartnerBadge.reason}
                        className={inputCls}
                        value={badgeReasons[c.id] ?? ""}
                        onChange={(e) => setBadgeReasons((prev) => ({ ...prev, [c.id]: e.target.value }))}
                        placeholder="e.g. Spam sent to members using the community name"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={removeBadge.isPending}
                      onClick={() => {
                        const reason = (badgeReasons[c.id] ?? "").trim();
                        if (reason.length < 3) { setError("Type a short reason before removing a badge — the Partner Admin needs to know why."); return; }
                        removeBadge.mutate({ communityId: c.id, reason });
                      }}
                      className="btn btn-danger btn-sm"
                      aria-label={`Remove partner badge from ${c.name}`}
                    >
                      Remove partner badge
                    </button>
                  </div>
                </article>
              ))}
              {d.partnerCommunities.length === 0 && <EmptyState text="No Partner Communities yet. A community becomes a partner only when its own admin creates it as one — nothing is pre-listed." />}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function TrustView({ nav, user }: { nav: Nav; user: Member | null }) {
  const queryClient = useQueryClient();
  const reports = useQuery({ queryKey: ["reports"], queryFn: () => api.listReports({}) });
  const [error, setError] = useState("");
  // ADMIN GATE (admin edit): the queue itself stays public — anyone can
  // SEE report statuses, that transparency is the Trust Shield's point.
  // But the DECISIONS (Start review / Uphold / Dismiss) render only for
  // the Admin account, and the server refuses them for everyone else
  // (§17 requireAdmin) — hiding the buttons is presentation, not the
  // security. The full working queue also lives in the Admin Panel.
  const isAdmin = user?.role === "Admin";
  const advance = useMutation({
    mutationFn: async (args: { reportId: number; status: "under_review" | "resolved" }) =>
      api.updateReportStatus({ adminUserId: user!.userId, reportId: args.reportId, status: args.status }),
    onSuccess: () => {
      setError("");
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      nav.toast("Report status updated — the reporter has been notified.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update the report."),
  });
  // The fair decision (safety edit): Uphold adds ONE strike to the
  // reported member; Dismiss never does. Both close the report.
  const decide = useMutation({
    mutationFn: async (args: { reportId: number; decision: "upheld" | "dismissed" }) =>
      api.resolveReport({ adminUserId: user!.userId, reportId: args.reportId, decision: args.decision }),
    onSuccess: (_res, args) => {
      setError("");
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["my-safety"] });
      // Resolving a conversation report UNPAUSES the chat server-side:
      // refetch threads/lists so the composer comes back immediately
      // (same staleness fix as in ReportForm, 2026-11-29).
      void queryClient.invalidateQueries({ queryKey: ["conversation"] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      nav.toast(args.decision === "upheld" ? "Report upheld — one strike added to the reported member." : "Report dismissed — no strike added.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not decide the report."),
  });
  return (
    <div>
      <PageHead
        kicker="Trust Shield"
        title="Reports queue"
        sub="Reports filed by members — and automatic records from the safety filter (blocked spam/scam attempts, shown here only) — land here with a reference ID. Decisions are made only by the VeriPeers admin team in the Admin Panel: Uphold adds one strike to the reported member; Dismiss adds none. Three strikes suspend an account."
      />
      {error && <p role="alert" className="mb-3 text-sm font-medium text-[var(--bad)]">{error}</p>}
      {reports.isPending && <SkeletonCards count={3} />}
      <div className="space-y-3">
        {(reports.data?.reports ?? []).map((r) => (
          <article key={r.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-bold text-[var(--navy)]">{r.referenceId}</span>
              {r.isDemo && <DemoTag />}
              {r.isAuto && (
                <span className="rounded-full bg-[var(--navy)] px-2 py-0.5 text-[11px] font-bold text-white">Blocked by filter</span>
              )}
              <span className="rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--navy)]">{r.category}</span>
              <span className="text-xs text-[var(--dim)]">{fmtDateTime(r.createdAt)}</span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[var(--text)]">{r.targetLabel}</p>
            <p className="mt-0.5 text-sm text-[var(--dim)]">{r.description}</p>
            {r.isAuto && r.sampleText && (
              <p className="mt-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--dim)] ring-1 ring-[var(--border)]">
                <span className="font-bold text-[var(--navy)]">Blocked attempt (never delivered, shown in this demo view only):</span> “{r.sampleText}”
              </p>
            )}
            <p className="mt-1 text-xs text-[var(--dim)]">
              Reported by {r.reporterName}{r.reporterVpid && <> · {r.reporterVpid}</>}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <SlaTimeline status={r.status} />
              {r.status !== "resolved" && !isAdmin && (
                <span className="text-xs font-semibold text-[var(--dim)]">
                  Decision pending — made by the VeriPeers admin team in the Admin Panel.
                </span>
              )}
              {isAdmin && r.status === "received" && (
                <button type="button" disabled={advance.isPending} onClick={() => advance.mutate({ reportId: r.id, status: "under_review" })} className="btn btn-primary btn-sm">
                  Start review
                </button>
              )}
              {isAdmin && r.status === "under_review" && (
                <span className="flex flex-wrap gap-2">
                  <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ reportId: r.id, decision: "upheld" })} className="btn btn-danger btn-sm" aria-label={`Uphold report ${r.referenceId} — adds one strike`}>
                    Uphold — add strike
                  </button>
                  <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ reportId: r.id, decision: "dismissed" })} className="btn btn-soft btn-sm" aria-label={`Dismiss report ${r.referenceId} — no strike`}>
                    Dismiss — no strike
                  </button>
                </span>
              )}
              {r.status === "resolved" && (
                <span className="text-xs font-bold text-[var(--navy)]">
                  Closed{r.resolution ? ` · ${r.resolution === "upheld" ? "Upheld (strike added)" : "Dismissed (no strike)"}` : ""}
                </span>
              )}
            </div>
          </article>
        ))}
      </div>
      {reports.data && reports.data.reports.length === 0 && (
        <EmptyState text="No reports filed yet. Reports can be filed from any profile, response or session." />
      )}
    </div>
  );
}

function ClinicCard({ clinic, onOpen }: { clinic: Clinic; onOpen: (id: number) => void }) {
  return (
    <article className="vp-card p-4 ring-1 ring-[var(--border)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill status={clinic.status} />
        {clinic.isDemo && <DemoTag />}
        <MetaChip>{clinic.sector}</MetaChip>
        <span className="text-xs text-[var(--dim)]">Problem status: {STATUS_LABEL[clinic.problemStatus] ?? clinic.problemStatus}</span>
      </div>
      <h3 className="mt-2 leading-snug font-bold text-[var(--navy)]">{clinic.problemTitle}</h3>
      <dl className="mt-2 space-y-1 text-sm">
        <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">When</dt><dd className="font-medium">{fmtDateTime(clinic.scheduledAt)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Host</dt><dd className="font-medium">{clinic.host.name} ({clinic.host.role})</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Panel</dt><dd className="font-medium">{clinic.panelists.length} verified responder{clinic.panelists.length === 1 ? "" : "s"}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Observers</dt><dd className="font-medium">{clinic.observerCount} registered</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Observer seat</dt><dd className="font-bold text-[var(--navy)]">{inr(clinic.seatPriceInr)}</dd></div>
      </dl>
      {/* FAIR PRICING (§15 + magnet edit): the seat price carries its
          split — three ways when a Partner Community hosts. */}
      {clinic.communityId != null && clinic.communityName && (
        <p className="mt-1.5 text-xs font-semibold text-[var(--navy)]">Hosted by the {clinic.communityName} community — its share goes to the community's earnings.</p>
      )}
      <ClinicSplitLine clinic={clinic} />
      {clinic.status === "completed" && clinic.outcomeNote && (
        <p className="mt-2 rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-xs text-[var(--ok)]">
          <span className="font-bold">Clinic outcome:</span> {clinic.outcomeNote}
        </p>
      )}
      <button type="button" onClick={() => onOpen(clinic.id)} className="mt-3 min-h-10 w-full rounded-lg bg-[var(--navy)] px-3 text-sm font-bold text-white" aria-label={`Open clinic for: ${clinic.problemTitle}`}>
        {clinic.status === "scheduled" ? "View & register" : "View clinic"}
      </button>
    </article>
  );
}

/** CLINICS list: group problem-solving sessions built on real problems. */
function ClinicsView({ nav }: { nav: Nav }) {
  const list = useQuery({ queryKey: ["clinics"], queryFn: () => api.listClinics({}) });
  return (
    <div>
      <PageHead
        kicker="Scheduled group sessions"
        title="Problem Clinics"
        sub="A founder turns one problem into a scheduled group session: up to 3 verified responders on the panel, mentees observing, and the outcome recorded back onto the problem. Create one from any problem you own, on its detail page."
      />
      {list.isPending && <EmptyState text="Loading clinics…" />}
      <div className="grid gap-3 sm:grid-cols-2">
        {(list.data?.clinics ?? []).map((c) => <ClinicCard key={c.id} clinic={c} onOpen={nav.openClinic} />)}
      </div>
      {list.data && list.data.clinics.length === 0 && (
        <EmptyState
          text="No clinics scheduled yet. Founders can convert a problem into a clinic from the problem's page."
          action={{ label: "Browse the problem board", onClick: () => nav.go("problems") }}
        />
      )}
    </div>
  );
}

/** CLINIC detail: problem, panel, observers, registration, and — for the
 *  host — the outcome form that writes back onto the original problem. */
function ClinicDetailView({ nav, user, clinicId }: { nav: Nav; user: Member | null; clinicId: number }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<"resolved" | "in_progress" | "not_resolved">("resolved");
  const [note, setNote] = useState("");
  const detail = useQuery({
    queryKey: ["clinic", clinicId, user?.userId ?? 0],
    queryFn: () => api.getClinic({ clinicId, ...(user ? { viewerUserId: user.userId } : {}) }),
  });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["clinic", clinicId] });
    void queryClient.invalidateQueries({ queryKey: ["clinics"] });
    void queryClient.invalidateQueries({ queryKey: ["problems"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const register = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in to register.");
      return api.registerForClinic({ userId: user.userId, clinicId });
    },
    onSuccess: () => {
      invalidate();
      nav.toast("Observer seat registered — see you at the clinic.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not register."),
  });
  const complete = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.completeClinic({ userId: user.userId, clinicId, outcome, note });
    },
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : "Could not record the outcome."),
  });

  if (detail.isPending) return <EmptyState text="Loading clinic…" />;
  const c = detail.data?.clinic;
  if (!c) return <EmptyState text="We could not find this clinic. It may have been removed." />;
  const isHost = !!user && user.userId === c.host.userId;

  return (
    <div>
      <button type="button" onClick={() => nav.go("clinics")} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← All clinics</button>
      <div className="rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]">
        <p className="kicker mb-2.5">Problem Clinic</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill status={c.status} />
          {c.isDemo && <DemoTag />}
          <span className="text-xs text-[var(--dim)]">{c.sector} · {fmtDateTime(c.scheduledAt)} · Observer seat {inr(c.seatPriceInr)}</span>
        </div>
        <h1 className="mt-2 text-2xl leading-snug font-extrabold text-[var(--navy)]">{c.problemTitle}</h1>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Hosted by <span className="font-semibold text-[var(--text)]">{c.host.name}</span> ({c.host.role}) · {c.host.vpid}
        </p>
        {c.communityId != null && c.communityName && (
          <p className="mt-1 text-sm font-semibold text-[var(--navy)]">
            Hosted by the {c.communityName} community <PartnerBadge /> — the community's share of every seat goes to its earnings, set by its Director when this clinic was created.
            <button type="button" onClick={() => nav.openCommunity(c.communityId!)} className="ml-2 min-h-10 font-bold underline underline-offset-2">Visit the community</button>
          </p>
        )}
        {detail.data?.problemDescription && (
          <p className="mt-3 text-[15px] whitespace-pre-wrap text-[var(--text)]">{detail.data.problemDescription}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => nav.openProblem(c.problemId)} className="btn btn-soft btn-sm">
            Open the problem &amp; its responses
          </button>
          <button type="button" onClick={() => nav.openProfile(c.host.userId)} className="btn btn-soft btn-sm">
            Host profile
          </button>
        </div>
        {c.status === "completed" && (
          <p className="mt-3 rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-sm text-[var(--ok)]">
            <span className="font-bold">Clinic outcome</span> (recorded on the problem: {STATUS_LABEL[c.problemStatus] ?? c.problemStatus}): {c.outcomeNote}
          </p>
        )}
        {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">{error}</p>}
      </div>

      <section className="mt-5" aria-label="Clinic panel">
        <SectionTitle sub="Verified responders on this problem, chosen by the founder.">Panel ({c.panelists.length}/3)</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          {c.panelists.map((m) => <MemberCard key={m.userId} member={m} onVerify={nav.verifyVpid} onProfile={nav.openProfile} />)}
        </div>
        {c.panelists.length === 0 && <EmptyState text="No panelists yet." />}
      </section>

      <section className="mt-5" aria-label="Observers">
        <SectionTitle sub={`Observer seats are ${inr(c.seatPriceInr)} — payment is arranged in ₹ with the host; no payment is taken on this page.`}>
          Observers ({detail.data?.observers.length ?? 0})
        </SectionTitle>
        {/* FAIR PRICING (§15 + magnet edit): the seat split, next to the
            register action — three ways for a community-hosted clinic. */}
        <ClinicSplitLine clinic={c} />
        {user && c.status === "scheduled" && !isHost && !detail.data?.viewerIsPanelist && !detail.data?.viewerRegistered && (
          <button type="button" disabled={register.isPending} onClick={() => register.mutate()} className="mb-3 min-h-11 rounded-lg bg-[var(--navy)] px-5 text-sm font-bold text-white disabled:opacity-60">
            {register.isPending ? "Registering…" : `Register to observe — ${inr(c.seatPriceInr)} seat`}
          </button>
        )}
        {detail.data?.viewerRegistered && <p className="mb-3 rounded-lg bg-[var(--ok-bg)] px-3 py-2 text-sm font-medium text-[var(--ok)]">You are registered to observe this clinic.</p>}
        {detail.data?.viewerIsPanelist && <p className="mb-3 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm font-medium text-[var(--navy)]">You are on this clinic's panel.</p>}
        {isHost && <p className="mb-3 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm font-medium text-[var(--navy)]">You are hosting this clinic.</p>}
        {!user && c.status === "scheduled" && (
          <p className="mb-3 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
            <button type="button" className="font-bold underline" onClick={() => nav.go("auth")}>Sign in</button> to register as an observer.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {(detail.data?.observers ?? []).map((m) => <MemberCard key={m.userId} member={m} onVerify={nav.verifyVpid} onProfile={nav.openProfile} />)}
        </div>
        {(detail.data?.observers.length ?? 0) === 0 && <EmptyState text="No observers registered yet — mentees, this is a front-row seat to a real founder problem being solved." />}
      </section>

      {isHost && c.status === "scheduled" && (
        <section className="mt-5 rounded-xl bg-[var(--navy-soft)] p-4" aria-label="Record the clinic outcome">
          <h2 className="font-bold text-[var(--navy)]">After the clinic — record its outcome</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">This closes the clinic and writes the outcome back onto the original problem, where it counts in the outcome graph.</p>
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim().length < 3) { setError("Add a short outcome note — what did the clinic conclude?"); return; }
              complete.mutate();
            }}
          >
            <select aria-label="Clinic outcome" className="min-h-10 rounded-lg bg-white px-3 text-sm ring-1 ring-[var(--border)]" value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
              <option value="resolved">Resolved</option>
              <option value="in_progress">Still in progress</option>
              <option value="not_resolved">Not resolved</option>
            </select>
            <input aria-label="Clinic outcome note" {...FIELDS.completeClinic.note} className="min-h-10 min-w-52 flex-1 rounded-lg bg-white px-3 text-sm ring-1 ring-[var(--border)]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did the clinic conclude?" />
            <button type="submit" disabled={complete.isPending} className="btn btn-primary">
              {complete.isPending ? "Saving…" : "Record outcome"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

/** Messages (edit v6, brief §D + safety edit): two simple tabs.
 *  "Chats" — accepted conversations (people you are connected with, or
 *  whose request you accepted). "Requests" — first messages from people
 *  you have no connection with yet: you see who they are (name, VPID,
 *  role) and their first message, then Accept or Decline + Block. A
 *  stranger cannot chat freely with you — that is the anti-spam rule. */
function MessagesView({ nav, user }: { nav: Nav; user: Member | null }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"chats" | "requests">("chats");
  const list = useQuery({
    queryKey: ["conversations", user?.userId ?? 0],
    queryFn: () => api.listConversations({ userId: user!.userId }),
    enabled: !!user,
  });
  const decide = useMutation({
    mutationFn: async (args: { conversationId: number; decision: "accepted" | "declined"; blockSender: boolean }) => {
      if (!user) throw new Error("Sign in first.");
      return api.respondToMessageRequest({ userId: user.userId, conversationId: args.conversationId, decision: args.decision, blockSender: args.blockSender });
    },
    onSuccess: (_res, args) => {
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      nav.toast(args.decision === "accepted" ? "Request accepted — you can now chat freely." : "Request declined.");
      if (args.decision === "accepted") nav.openConversation(args.conversationId);
    },
    onError: () => nav.toast("Could not update the request. Please try again."),
  });
  if (!user) {
    return (
      <div>
        <PageHead kicker="Messages" title="Messages" sub="Talk to a verified person, one to one." />
        <EmptyState text="Sign in to see your messages." action={{ label: "Sign in", onClick: () => nav.go("auth") }} />
      </div>
    );
  }
  const requests = list.data?.requests ?? [];
  return (
    <div>
      <PageHead
        kicker="Messages"
        title="Messages"
        sub="One-to-one talks with verified people. New people send a request first — you decide."
        action={(
          <button type="button" onClick={() => nav.go("rules")} className="btn btn-soft btn-sm">
            Professional Rules
          </button>
        )}
      />
      <div className="mb-4 grid grid-cols-2 gap-2" role="tablist" aria-label="Messages tabs">
        <button
          type="button" role="tab" aria-selected={tab === "chats"}
          onClick={() => setTab("chats")}
          className={`min-h-11 rounded-xl text-sm font-extrabold ring-1 ${tab === "chats" ? "bg-[var(--navy)] text-white ring-[var(--navy)]" : "bg-white text-[var(--navy)] ring-[var(--border)]"}`}
        >
          Chats
        </button>
        <button
          type="button" role="tab" aria-selected={tab === "requests"}
          onClick={() => setTab("requests")}
          className={`min-h-11 rounded-xl text-sm font-extrabold ring-1 ${tab === "requests" ? "bg-[var(--navy)] text-white ring-[var(--navy)]" : "bg-white text-[var(--navy)] ring-[var(--border)]"}`}
          aria-label={`Requests${requests.length > 0 ? `, ${requests.length} waiting` : ""}`}
        >
          Requests{requests.length > 0 ? ` (${requests.length})` : ""}
        </button>
      </div>
      {list.isPending && <SkeletonCards count={2} />}
      {list.isError && <EmptyState text="Messages could not be loaded. Please reload." />}
      {tab === "chats" && (
        <div className="space-y-3">
          {(list.data?.conversations ?? []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => nav.openConversation(c.id)}
              className="vp-card flex w-full items-start gap-3 p-4 text-left ring-1 ring-[var(--border)]"
              aria-label={`Chat with ${c.other.name}${c.unread > 0 ? `, ${c.unread} unread` : ""}`}
            >
              <Initials name={c.other.name} size={44} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-[var(--navy)]">{c.other.name}</span>
                  <VerifiedTick name={c.other.name} />
                  <RoleBadge role={c.other.role} />
                  {c.other.isDemo && <DemoTag />}
                  {c.status === "requested" && (
                    <span className="rounded-full bg-[var(--warn-bg)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--gold-deep)]">Request sent</span>
                  )}
                  {c.isPaused && (
                    <span className="rounded-full bg-[var(--bad-bg)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--bad)]">Paused</span>
                  )}
                  {c.unread > 0 && (
                    <span className="rounded-full bg-[var(--navy)] px-2 py-0.5 text-[11px] font-extrabold text-white">
                      {c.unread} new
                    </span>
                  )}
                </span>
                <span className="block text-xs text-[var(--dim)]">{c.other.vpid}{c.lastAt ? ` · ${fmtDateTime(c.lastAt)}` : ""}</span>
                <span className="mt-0.5 line-clamp-2 block text-sm text-[var(--text)]">
                  {c.status === "requested" ? "Waiting for them to accept your request. " : ""}{c.lastBody || "No messages yet — say hello."}
                </span>
              </span>
            </button>
          ))}
          {list.data && list.data.conversations.length === 0 && (
            <EmptyState
              text="No chats yet. Find a verified person and tap Message on their card — if you are not connected yet, your first message goes as a request."
              action={{ label: "Find a person", onClick: () => nav.goMentors() }}
            />
          )}
        </div>
      )}
      {tab === "requests" && (
        <div className="space-y-3">
          <p className="rounded-xl bg-[var(--navy-soft)] px-3.5 py-3 text-sm leading-relaxed text-[var(--navy)]">
            These people have no connection with you yet, so their first message came as a request.
            You can see who they are and what they wrote. <strong>Accept</strong> to chat freely, or
            <strong> Decline + Block</strong> to never hear from them again.
          </p>
          {requests.map((r) => (
            <article key={r.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
              <div className="flex items-start gap-3">
                <Initials name={r.other.name} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[var(--navy)]">{r.other.name}</span>
                    <VerifiedTick name={r.other.name} />
                    <RoleBadge role={r.other.role} />
                    {r.other.isDemo && <DemoTag />}
                  </p>
                  <p className="text-xs text-[var(--dim)]">{r.other.vpid} · {r.other.city}{r.other.sector ? ` · ${r.other.sector}` : ""}{r.lastAt ? ` · ${fmtDateTime(r.lastAt)}` : ""}</p>
                  <p className="mt-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm whitespace-pre-wrap text-[var(--text)] ring-1 ring-[var(--border)]">{r.firstBody}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button" disabled={decide.isPending}
                  onClick={() => decide.mutate({ conversationId: r.id, decision: "accepted", blockSender: false })}
                  className="btn btn-primary flex-1"
                  aria-label={`Accept message request from ${r.other.name}`}
                >
                  Accept
                </button>
                <button
                  type="button" disabled={decide.isPending}
                  onClick={() => decide.mutate({ conversationId: r.id, decision: "declined", blockSender: true })}
                  className="btn btn-danger flex-1"
                  aria-label={`Decline and block ${r.other.name}`}
                >
                  Decline + Block
                </button>
                <button
                  type="button"
                  onClick={() => nav.openProfile(r.other.userId)}
                  className="btn btn-soft"
                  aria-label={`View ${r.other.name}'s profile before deciding`}
                >
                  Profile
                </button>
              </div>
            </article>
          ))}
          {list.data && requests.length === 0 && (
            <EmptyState text="No message requests waiting. When someone new writes to you, their request will appear here first." />
          )}
        </div>
      )}
    </div>
  );
}

/** One 1:1 chat (edit v6, brief §D): the other person's name, VPID and
 *  role at the top, a plain safety line, a Trust Shield report entry, the
 *  saved thread, and a big Send message box. Opening the chat marks their
 *  messages read (server-side, in getConversation). */
function ChatView({ nav, user, conversationId }: { nav: Nav; user: Member | null; conversationId: number }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [pledgeTicked, setPledgeTicked] = useState(false);
  const chat = useQuery({
    queryKey: ["conversation", conversationId, user?.userId ?? 0],
    queryFn: () => api.getConversation({ userId: user!.userId, conversationId }),
    enabled: !!user && conversationId > 0,
  });
  // My standing (safety edit): pledge state + read-only/hold banners.
  const safety = useQuery({
    queryKey: ["my-safety", user?.userId ?? 0],
    queryFn: () => api.getMySafety({ userId: user!.userId }),
    enabled: !!user,
  });
  const send = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      // First message ever: the pledge must be ticked — record it first,
      // then send (the server refuses sends without a recorded pledge).
      if (safety.data && !safety.data.pledgeMessages) {
        if (!pledgeTicked) throw new Error("Tick the pledge box first: “I will keep this professional. No spam, no abuse, no scams.”");
        await api.acceptPledge({ userId: user.userId, kind: "messages" });
      }
      return api.sendMessage({ userId: user.userId, conversationId, body: draft });
    },
    onSuccess: () => {
      setDraft(""); setError("");
      void queryClient.invalidateQueries({ queryKey: ["conversation", conversationId] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["today-box"] });
      void queryClient.invalidateQueries({ queryKey: ["my-safety"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message.replace(/^PLEDGE_REQUIRED: /, "") : "Could not send."),
  });
  const decide = useMutation({
    mutationFn: async (args: { decision: "accepted" | "declined"; blockSender: boolean }) => {
      if (!user) throw new Error("Sign in first.");
      return api.respondToMessageRequest({ userId: user.userId, conversationId, decision: args.decision, blockSender: args.blockSender });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["conversation", conversationId] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      nav.toast("Done — the request was updated.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update the request."),
  });
  if (!user) return <EmptyState text="Sign in to open this chat." action={{ label: "Sign in", onClick: () => nav.go("auth") }} />;
  if (chat.isPending) return <SkeletonCards count={2} tall />;
  if (chat.isError || !chat.data?.other) return <EmptyState text="This chat could not be opened." />;
  const other = chat.data.other;
  const d = chat.data;
  const s = safety.data;
  const iAmRequester = d.requestedByUserId === user.userId;
  const isRequest = d.status === "requested";
  const canSend =
    !d.isPaused && !d.isBlocked && d.status !== "declined" &&
    !(isRequest && !iAmRequester) &&
    !(isRequest && iAmRequester && d.messages.length > 0) &&
    !!s && !s.isSuspended && !s.restrictedUntil && !s.spamHoldUntil;
  return (
    <div className="mx-auto max-w-2xl">
      <button type="button" onClick={() => nav.go("messages")} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← All messages</button>
      <div className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
        <div className="flex flex-wrap items-center gap-3">
          <Initials name={other.name} size={44} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 font-bold text-[var(--navy)]">
              {other.name} <VerifiedTick name={other.name} /> <RoleBadge role={other.role} /> {other.isDemo && <DemoTag />}
            </p>
            <p className="text-xs text-[var(--dim)]">{other.vpid} · {other.city}{other.sector ? ` · ${other.sector}` : ""}</p>
          </div>
          <button type="button" onClick={() => nav.openProfile(other.userId)} className="btn btn-soft btn-sm">View profile</button>
          {/* Safety + Trust Shield (brief §D): report (with the pause
              option) and Block live in the chat itself, where a problem
              would actually happen. */}
          <ReportButton user={user} targetType="conversation" targetId={conversationId} targetLabel={`this conversation with ${other.name}`} toast={nav.toast} pauseOption />
          <BlockButton user={user} otherUserId={other.userId} otherName={other.name} toast={nav.toast} onBlocked={() => nav.go("messages")} />
          {/* One-tap Block + Report (safety v2): both actions in a
              single tap, for when something is clearly wrong. */}
          <BlockReportButton user={user} otherUserId={other.userId} otherName={other.name} conversationId={conversationId} toast={nav.toast} onDone={() => nav.go("messages")} />
        </div>
        <p className="mt-3 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--navy)]">
          Safety: talk here, on VeriPeers. Never share an OTP or password, and do not pay anyone outside
          VeriPeers. First messages cannot contain phone numbers, emails or links — build trust here first.
          If something feels wrong, use Report above — you can also pause this conversation.{" "}
          <button type="button" onClick={() => nav.go("rules")} className="font-bold underline underline-offset-2">Read the Professional Rules</button>
        </p>
        {/* Text-only by design (safety v2): no image or file sharing in
            chats at all — this is what stops abusive/illegal image
            sharing before it can happen. */}
        <p className="mt-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-xs font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]">
          Images and files are off for safety. Text only.
        </p>
        {chat.data.isYoungChat && (
          <p className="mt-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-xs leading-relaxed font-semibold text-[var(--gold-deep)]">
            Young Mentee safety: this chat exists because of a booked mentor session or an existing
            connection on VeriPeers. Keep all talk professional and all payment inside VeriPeers.
          </p>
        )}
      </div>
      {/* Request / pause / block / standing banners — plain words, shown
          before the thread so nobody wonders why they cannot type. */}
      <div className="mt-3 space-y-2">
        {isRequest && !iAmRequester && (
          <div className="rounded-xl bg-[var(--warn-bg)] px-3.5 py-3 ring-1 ring-[var(--accent-2)]/40">
            <p className="text-sm font-bold text-[var(--navy)]">Message request from {other.name}</p>
            <p className="mt-0.5 text-sm text-[var(--text)]">You are not connected yet. Read their message below, then decide:</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "accepted", blockSender: false })} className="btn btn-primary flex-1" aria-label={`Accept message request from ${other.name}`}>Accept — chat freely</button>
              <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "declined", blockSender: true })} className="btn btn-danger flex-1" aria-label={`Decline and block ${other.name}`}>Decline + Block</button>
            </div>
          </div>
        )}
        {isRequest && iAmRequester && (
          <p className="rounded-xl bg-[var(--navy-soft)] px-3.5 py-3 text-sm font-semibold text-[var(--navy)]">
            This was sent as a message request, because you are not connected yet. {d.messages.length === 0 ? "Write your first message below — keep it simple, with no phone number, email or link." : "Your request is with them now. You can chat freely once they accept it."}
          </p>
        )}
        {d.status === "declined" && (
          <p role="alert" className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-sm font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]">This request was declined. This chat is closed.</p>
        )}
        {d.isPaused && (
          <p role="alert" className="rounded-xl bg-[var(--bad-bg)] px-3.5 py-3 text-sm font-semibold text-[var(--bad)] ring-1 ring-[var(--bad-ring)]">This conversation is paused — a report about it is being reviewed. No new messages until the review is done.</p>
        )}
        {d.isBlocked && (
          <p role="alert" className="rounded-xl bg-[var(--bad-bg)] px-3.5 py-3 text-sm font-semibold text-[var(--bad)] ring-1 ring-[var(--bad-ring)]">This person is blocked. Messages are stopped both ways. You can unblock from your dashboard, under “My standing”.</p>
        )}
        {s && <StandingBanner safety={s} />}
      </div>
      <div className="mt-4 space-y-2" aria-label="Chat messages">
        {(chat.data.messages ?? []).map((m) => {
          const mine = m.senderUserId === user.userId;
          return (
            <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${mine ? "bg-[var(--navy)] text-white" : "bg-white text-[var(--text)] ring-1 ring-[var(--border)]"}`}>
                <p>{m.body}</p>
                <p className={`mt-1 text-[10px] ${mine ? "text-white/60" : "text-[var(--dim)]"}`}>{fmtDateTime(m.createdAt)}</p>
              </div>
              {/* Payment safety (safety v2): the warning is for the
                  RECEIVER — it shows only under messages sent TO me
                  that mentioned paying outside VeriPeers. */}
              {!mine && m.paymentWarning && (
                <div className="max-w-[85%]"><PaymentWarning /></div>
              )}
            </div>
          );
        })}
        {(chat.data.messages ?? []).length === 0 && (
          <EmptyState text="No messages yet. Say hello — say what you need, in simple words." />
        )}
      </div>
      {canSend ? (
        <form
          className="mt-4 space-y-2"
          aria-label="Send a message"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) { setError("Write a message first."); return; }
            send.mutate();
          }}
        >
          {s && !s.pledgeMessages && <PledgeBox checked={pledgeTicked} onChange={setPledgeTicked} />}
          <label className={labelCls} htmlFor="dm-body">Your message</label>
          <textarea id="dm-body" {...FIELDS.sendMessage.body} className={inputCls} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Message ${other.name.split(" ")[0]}…`} />
          {error && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{error}</p>}
          <button type="submit" disabled={send.isPending} className="btn btn-primary w-full">
            {send.isPending ? "Sending…" : isRequest && iAmRequester ? "Send request" : "Send message"}
          </button>
          <p className="text-[11px] leading-relaxed text-[var(--dim)]">
            Limits that keep this professional: {s ? `${s.maxRequestsPerDay} new requests and ${s.maxMessagesPerDay} messages a day for ${s.isVerified ? "verified" : "new / under-review"} accounts` : "daily limits apply"}.
            Spam, abuse and scams are blocked automatically and add a strike.
          </p>
        </form>
      ) : (
        <p className="mt-4 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-sm font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]">
          You cannot send messages in this chat right now — see the note above.
        </p>
      )}
    </div>
  );
}

/** PROBLEM ROOM (edit v6, brief §E) — the uncopyable core, kept simple:
 *  who is in the room, a 3-step checklist (next step → call → outcome),
 *  the timeline, and the outcome box where BOTH sides must confirm. When
 *  both confirm the same outcome, the room closes and the outcome becomes
 *  a Verified Outcome on both VPIDs. */
function RoomView({ nav, user, roomId }: { nav: Nav; user: Member | null; roomId: number }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<"resolved" | "not_resolved">("resolved");
  const [note, setNote] = useState("");
  // Safe meeting rules (safety v2): shown in every Problem Room;
  // dismissible for this visit to the room.
  const [rulesDismissed, setRulesDismissed] = useState(false);
  const room = useQuery({
    queryKey: ["room", roomId, user?.userId ?? 0],
    queryFn: () => api.getRoom({ userId: user!.userId, roomId }),
    enabled: !!user && roomId > 0,
  });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["room", roomId] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["today-box"] });
    void queryClient.invalidateQueries({ queryKey: ["problems"] });
  };
  const postMsg = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.roomPostMessage({ userId: user.userId, roomId, body: draft });
    },
    onSuccess: () => { setDraft(""); setError(""); invalidate(); },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not post."),
  });
  const setStep = useMutation({
    mutationFn: async (args: { step: "next" | "call"; done: boolean }) => {
      if (!user) throw new Error("Sign in first.");
      return api.roomSetStep({ userId: user.userId, roomId, step: args.step, done: args.done });
    },
    onSuccess: invalidate,
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update the checklist."),
  });
  const confirm = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.roomConfirmOutcome({ userId: user.userId, roomId, outcome, note });
    },
    onSuccess: (res) => {
      setError("");
      invalidate();
      nav.toast(res.closed
        ? "Outcome confirmed by both sides — it is now a Verified Outcome on both VPIDs."
        : "Your confirmation is saved. The room closes when the other side confirms the same outcome.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not confirm."),
  });
  // Founder-only: add an observer Mentee (picked from the directory).
  const mentees = useQuery({
    queryKey: ["directory", "mentees"],
    queryFn: () => api.listDirectory({ role: "Mentee", sector: "", city: "", query: "" }),
  });
  const [observerId, setObserverId] = useState(0);
  const addObserver = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in first.");
      return api.roomAddObserver({ userId: user.userId, roomId, observerUserId: observerId });
    },
    onSuccess: () => { setError(""); invalidate(); nav.toast("Observer added — they can watch and learn in this room."); },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not add the observer."),
  });

  if (!user) return <EmptyState text="Sign in to open this Problem Room." action={{ label: "Sign in", onClick: () => nav.go("auth") }} />;
  if (room.isPending) return <SkeletonCards count={2} tall />;
  if (room.isError) return <EmptyState text="This room could not be opened. Rooms are private to the people in them." />;
  const r = room.data?.room;
  if (!r) return <EmptyState text="We could not find this Problem Room. It may have been closed or removed." />;
  const closed = r.status === "closed";
  const myOutcome = r.myRole === "founder" ? r.founderOutcome : r.myRole === "responder" ? r.responderOutcome : "";
  const otherOutcome = r.myRole === "founder" ? r.responderOutcome : r.founderOutcome;
  const canAct = r.myRole === "founder" || r.myRole === "responder";
  const personLine = (m: Member | null, label: string) => m ? (
    <p className="flex flex-wrap items-center gap-1.5 text-sm">
      <span className="font-semibold text-[var(--dim)]">{label}:</span>
      <span className="font-bold text-[var(--navy)]">{m.name}</span> <VerifiedTick name={m.name} />
      <span className="text-xs text-[var(--dim)]">{m.vpid}</span>{m.isDemo && <DemoTag />}
    </p>
  ) : null;

  return (
    <div className="mx-auto max-w-2xl">
      <button type="button" onClick={() => nav.go("dashboard")} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← My dashboard</button>
      <div className="rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]">
        <p className="kicker mb-2">Problem Room</p>
        <h1 className="text-xl leading-snug font-extrabold text-[var(--navy)]">{r.problemTitle}</h1>
        <div className="mt-3 space-y-1">
          {personLine(r.founder, "Founder")}
          {personLine(r.responder, "Responder")}
          {r.observer ? personLine(r.observer, "Observer (Mentee)") : null}
        </div>
        <p className="mt-3 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--navy)]">
          This room is private — only the people above can see it. Buttons can be copied; a history of
          confirmed outcomes between real verified people cannot. That history is what this room creates.
        </p>
        {/* Block everywhere (safety edit): block the other main party
            from inside the room too. */}
        {user && canAct && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--dim)]">Safety:</span>
            <BlockButton
              user={user}
              otherUserId={r.myRole === "founder" ? (r.responder?.userId ?? 0) : (r.founder?.userId ?? 0)}
              otherName={r.myRole === "founder" ? (r.responder?.name ?? "the responder") : (r.founder?.name ?? "the founder")}
              toast={nav.toast}
            />
            <span className="text-xs text-[var(--dim)]">Blocking stops all messages between you, everywhere on VeriPeers.</span>
          </div>
        )}
        <button type="button" onClick={() => nav.openProblem(r.problemId)} className="mt-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">
          See the public problem page →
        </button>
        {/* Safe meeting rules (safety v2) — every Problem Room. */}
        {!rulesDismissed && (
          <div className="mt-3">
            <SafeMeetingBox onDismiss={() => setRulesDismissed(true)} />
          </div>
        )}
      </div>

      {/* CHECKLIST — three steps, in plain words. */}
      <section className="mt-4 rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]" aria-label="Room checklist">
        <h2 className="font-extrabold text-[var(--navy)]">Checklist</h2>
        <div className="mt-3 space-y-2">
          {([
            { key: "next" as const, label: "Agreed next step", done: r.stepNextDone },
            { key: "call" as const, label: "Call done", done: r.stepCallDone },
          ]).map((s) => (
            <label key={s.key} className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-semibold ring-1 ${s.done ? "bg-[var(--ok-bg)] text-[var(--ok)] ring-[var(--ok-ring)]" : "bg-[var(--surface-2)] text-[var(--text)] ring-[var(--border)]"}`}>
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={s.done}
                disabled={!canAct || closed || setStep.isPending}
                onChange={(e) => setStep.mutate({ step: s.key, done: e.target.checked })}
                aria-label={s.label}
              />
              {s.label}{s.done ? " ✓" : ""}
            </label>
          ))}
          <div className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-semibold ring-1 ${closed ? "bg-[var(--ok-bg)] text-[var(--ok)] ring-[var(--ok-ring)]" : "bg-[var(--surface-2)] text-[var(--text)] ring-[var(--border)]"}`}>
            <span aria-hidden>{closed ? "✓" : "•"}</span>
            Outcome — confirmed by both sides{closed ? " ✓" : ""}
          </div>
        </div>
        {r.myRole === "observer" && <p className="mt-2 text-xs text-[var(--dim)]">You are observing to learn. Only the founder and responder tick steps and confirm the outcome.</p>}
      </section>

      {/* OUTCOME — both sides must confirm the same result. */}
      <section className="mt-4 rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]" aria-label="Confirm the outcome">
        <h2 className="font-extrabold text-[var(--navy)]">Outcome</h2>
        {closed ? (
          <div className="mt-2 rounded-lg bg-[var(--ok-bg)] px-3 py-2.5 text-sm text-[var(--ok)]">
            <p className="font-bold">Verified Outcome: {r.founderOutcome === "resolved" ? "Resolved" : "Not resolved"} ✓</p>
            <p className="mt-0.5">Confirmed by both sides in this room. It is recorded on the problem and on both VPIDs.</p>
            {r.outcomeNote && <p className="mt-1">“{r.outcomeNote}”</p>}
          </div>
        ) : (
          <>
            <div className="mt-2 space-y-1 text-sm">
              <p>Founder confirmed: <strong>{r.founderOutcome ? (r.founderOutcome === "resolved" ? "Resolved" : "Not resolved") : "Not yet"}</strong></p>
              <p>Responder confirmed: <strong>{r.responderOutcome ? (r.responderOutcome === "resolved" ? "Resolved" : "Not resolved") : "Not yet"}</strong></p>
              {r.founderOutcome && r.responderOutcome && r.founderOutcome !== r.responderOutcome && (
                <p className="rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-[var(--gold-deep)]">You picked different outcomes. Talk in the room below, agree, and confirm again.</p>
              )}
            </div>
            {canAct && !myOutcome && (
              <div className="mt-3 space-y-2">
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Your outcome">
                  {(["resolved", "not_resolved"] as const).map((o) => (
                    <button
                      key={o} type="button" role="radio" aria-checked={outcome === o}
                      onClick={() => setOutcome(o)}
                      className={`min-h-11 rounded-lg text-sm font-bold ring-1 ${outcome === o ? "bg-[var(--navy)] text-white ring-[var(--navy)]" : "bg-white text-[var(--navy)] ring-[var(--border)]"}`}
                    >
                      {o === "resolved" ? "Resolved" : "Not resolved"}
                    </button>
                  ))}
                </div>
                <input {...FIELDS.roomConfirmOutcome.note} className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="One line on what happened (optional)" aria-label="Outcome note" />
                <button type="button" disabled={confirm.isPending} onClick={() => confirm.mutate()} className="btn btn-primary w-full">
                  {confirm.isPending ? "Saving…" : "Confirm outcome"}
                </button>
                <p className="text-xs text-[var(--dim)]">The room closes only when both sides confirm the same outcome.</p>
              </div>
            )}
            {canAct && myOutcome && (
              <p className="mt-2 text-sm text-[var(--dim)]">
                You confirmed <strong>{myOutcome === "resolved" ? "Resolved" : "Not resolved"}</strong>. Waiting for the other side{otherOutcome ? "" : " to confirm"}.
              </p>
            )}
          </>
        )}
        {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">{error}</p>}
      </section>

      {/* Add an observer (founder only, while the room is open). */}
      {r.myRole === "founder" && !r.observer && !closed && (
        <section className="mt-4 rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]" aria-label="Add an observer">
          <h2 className="font-extrabold text-[var(--navy)]">Let a Mentee watch &amp; learn</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">Add one Mentee as an observer. They can read and post in the room, but cannot tick steps or confirm the outcome.</p>
          <div className="mt-3 flex gap-2">
            <select className={inputCls} value={observerId} onChange={(e) => setObserverId(Number(e.target.value))} aria-label="Choose a Mentee observer">
              <option value={0}>Choose a Mentee…</option>
              {(mentees.data?.members ?? []).filter((m) => m.userId !== r.founder?.userId && m.userId !== r.responder?.userId).map((m) => (
                <option key={m.userId} value={m.userId}>{m.name} — {m.city}</option>
              ))}
            </select>
            <button type="button" disabled={!observerId || addObserver.isPending} onClick={() => addObserver.mutate()} className="btn btn-primary shrink-0">
              Add observer
            </button>
          </div>
        </section>
      )}

      {/* TIMELINE — the room's messages, oldest first. */}
      <section className="mt-4" aria-label="Room timeline">
        <SectionTitle>Room messages</SectionTitle>
        <div className="space-y-2">
          {(room.data?.messages ?? []).map((m) => {
            const mine = m.senderUserId === user.userId;
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${mine ? "bg-[var(--navy)] text-white" : "bg-white text-[var(--text)] ring-1 ring-[var(--border)]"}`}>
                  <p className={`text-[11px] font-bold ${mine ? "text-white/70" : "text-[var(--dim)]"}`}>{m.senderName} · {fmtDateTime(m.createdAt)}</p>
                  <p className="mt-0.5">{m.body}</p>
                </div>
              </div>
            );
          })}
          {(room.data?.messages ?? []).length === 0 && <EmptyState text="No messages yet. Agree your next step here." />}
        </div>
        {!closed && (
          <form
            className="mt-4 space-y-2"
            aria-label="Post in the room"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) { setError("Write a message first."); return; }
              postMsg.mutate();
            }}
          >
            <label className={labelCls} htmlFor="room-body">Message in this room</label>
            <textarea id="room-body" {...FIELDS.roomPostMessage.body} className={inputCls} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Update, question, or the plan for the call…" />
            <button type="submit" disabled={postMsg.isPending} className="btn btn-primary w-full">
              {postMsg.isPending ? "Posting…" : "Post message"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

/**
 * PROFESSIONAL RULES (safety edit): the whole safety system in plain
 * words, on one page — what is allowed, what is banned, how message
 * requests, limits and strikes work. Linked from the footer, from
 * Messages, and from the dashboard "My standing" box.
 */
function RulesView({ nav }: { nav: Nav }) {
  const card = "rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHead
        kicker="Stay professional"
        title="Professional Rules"
        sub="VeriPeers is a professional network for real work. These simple rules keep spam, abuse and scams out — for everyone."
      />
      <section className={card} aria-label="What is allowed">
        <h2 className="font-extrabold text-[var(--navy)]">What is allowed — please do this</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li>Ask real problems and answer from your own experience.</li>
          <li>Talk in personal messages and Problem Rooms, politely and on-topic.</li>
          <li>Post useful updates in your communities.</li>
          <li>Once you know and trust someone here, and your chat is accepted, you may share useful links.</li>
        </ul>
      </section>
      <section className={card} aria-label="How messaging works">
        <h2 className="font-extrabold text-[var(--navy)]">How messaging works</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Message requests, not open DMs.</strong> Your first message to someone you are not connected with goes as a request. They see your name, VPID, role and your message, and choose Accept or Decline + Block.</li>
          <li><strong>Connected people chat directly</strong> — an accepted intro, a Problem Room together, or the same community.</li>
          <li><strong>No contact details in a first message.</strong> Phone numbers, emails, links, WhatsApp/Telegram handles and UPI IDs are blocked in first messages: “Contact details are not allowed in a first message. Build trust inside VeriPeers first.”</li>
          <li><strong>Payment requests are always blocked.</strong> Money for sessions moves only through recorded bookings — never by asking someone to pay you personally in chat.</li>
          <li><strong>Limits:</strong> new / under-review accounts can send 3 new requests and 20 messages a day. Verified accounts get 20 requests and 200 messages a day. Sending the same message to 3 or more people pauses sending for 24 hours.</li>
        </ul>
      </section>
      <section className={card} aria-label="What is banned">
        <h2 className="font-extrabold text-[var(--navy)]">What is banned — messages like this are never delivered</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li>Abusive or bad language, in any language.</li>
          <li>Sexual content or solicitation.</li>
          <li>Threats or harassment.</li>
          <li>Scams: crypto doubling, MLM/pyramid schemes, “earn money fast”, work-from-home or job/internship joining fees, lottery and prize tricks, gift-card tricks.</li>
          <li>Drugs or any illegal trade, including fake certificates.</li>
          <li>Sales spam: bulk offers, bought followers, lead databases, instant-loan pitches.</li>
          <li>Posting the same problem or post again and again.</li>
        </ul>
        <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
          A banned message is stopped before it reaches anyone. You will see: “This message was not sent. It breaks VeriPeers' professional rules.” The attempt is recorded, and serious categories (scams, illegal content, payment requests) also create a Trust Shield record.
        </p>
      </section>
      <section className={card} aria-label="The three strikes">
        <h2 className="font-extrabold text-[var(--navy)]">Three strikes — visible and fair</h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Strike 1 — Warning.</strong> You are told, in a message and in your dashboard under “My standing”.</li>
          <li><strong>Strike 2 — 24 hours read-only.</strong> You can read everything, but you cannot send or post for 24 hours. The page shows why, and until when.</li>
          <li><strong>Strike 3 — Suspended.</strong> The account is suspended and your VPID shows “Suspended” on the public Verify page. No private details are shown to anyone.</li>
        </ol>
        <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
          Strikes come from confirmed filter violations and from reports that are reviewed and <strong>upheld</strong>. A report that is dismissed adds no strike. That fairness is the rule, not a favour.
        </p>
      </section>
      <section className={card} aria-label="Block, report, communities">
        <h2 className="font-extrabold text-[var(--navy)]">Block, report, and community rules</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Block</strong> is on every chat, profile, room and community. Blocking stops all messages and requests both ways, and hides that person's content from you. Unblock any time from your dashboard.</li>
          <li><strong>Report</strong> anything that breaks these rules. In a chat, you can also <strong>pause the conversation</strong> — no new messages until the report is reviewed.</li>
          <li><strong>Community hosts</strong> can remove a post, remove a member, and turn on Slow Mode (one post per member every 10 minutes). Host actions are shown openly in the community, under “Moderated by”.</li>
          <li><strong>Partner Communities follow the same rules.</strong> A Partner Community is an existing real-world community whose own admin brought it here. Joining is by the admin's approval, announcements are admin-only and pass the same safety filter, and the admin sees only members' names, roles, VPIDs and cities — never emails or phone numbers.</li>
          <li>Before your first message and your first community post, you tick a one-time pledge: <strong>“I will keep this professional. No spam, no abuse, no scams.”</strong></li>
        </ul>
        <button type="button" onClick={() => nav.go("messages")} className="btn btn-primary mt-4">Go to Messages</button>
      </section>
      <section className={card} aria-label="Your privacy controls">
        <h2 className="font-extrabold text-[var(--navy)]">Your privacy controls</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Who can message you:</strong> in your dashboard, under “Privacy &amp; security”, choose who may send you a Message Request — “Verified members only” (the default), “Founders &amp; Mentors only”, “My communities only”, or “Nobody”. People you are already connected with can always keep talking.</li>
          <li><strong>Block + Report:</strong> every chat has a one-tap “Block + Report” button — it blocks the person and files a Trust Shield report in a single action.</li>
          <li><strong>Who can see your profile:</strong> also in “Privacy &amp; security” — Public, Members only, or Private (only people connected with you). When your profile is not public, the public page shows only your name initials, role, city, VPID status and your verification receipt summary. Mentees start as “Members only”; Founders and Mentors start as “Public”.</li>
        </ul>
      </section>
      <section className={card} aria-label="Text only and payment safety">
        <h2 className="font-extrabold text-[var(--navy)]">Text only, and payment safety</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Chats and community posts are text only.</strong> Images and files are off for safety — this stops abusive or illegal image sharing by design.</li>
          <li><strong>Never pay outside VeriPeers.</strong> If a message or post suggests paying outside the app — direct UPI, bank transfer, cash, “pay me personally” — the receiver sees a warning: “Never pay outside VeriPeers. Real sessions are paid only inside the app.” Direct payment requests are blocked outright.</li>
        </ul>
      </section>
      <section className={card} aria-label="Impersonation and young member safety">
        <h2 className="font-extrabold text-[var(--navy)]">Impersonation, and safety for young members</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Pretending to be someone else is banned.</strong> If a new profile's name is very similar to a verified member's name, it is flagged in Trust Shield as “Possible impersonation — review” and marked “Under review” until a person decides. To report it fast, use the report category “This person is pretending to be someone else”.</li>
          <li><strong>Members under 18 are Young Mentees.</strong> Strangers cannot send them message requests at all. A Young Mentee can join community discussions, post problems, and book mentor sessions through VeriPeers — and can chat 1:1 only with a mentor they have a booked session with, inside VeriPeers.</li>
        </ul>
      </section>
      <section className={card} aria-label="Account security and safe meetings">
        <h2 className="font-extrabold text-[var(--navy)]">Account security, and meeting safely</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Passwords</strong> need at least 8 characters and at least one number.</li>
          <li><strong>Sign-in lock:</strong> 5 wrong sign-in attempts lock sign-in for that email for 15 minutes.</li>
          <li><strong>“Sign out everywhere”</strong> in your dashboard ends every other session on your account. Your dashboard also shows your last sign-in time.</li>
          <li><strong>Meeting safely:</strong> meet on a video call or in a public place first, never share your home address, keep payment inside VeriPeers, and report anything wrong. These rules are shown on every session booking and in every Problem Room.</li>
        </ul>
      </section>
    </div>
  );
}

/**
 * PARTNERS PAGE (safety v2 edit): the four partners, in the fixed order
 * from the PARTNERS list — the same list the home-page strip renders, so
 * the two can never disagree. Clean text cards (name in navy, category,
 * one honest line, terms line). No logo images, no invented credits or
 * discount amounts, and no claim that any partner accepts a VPID.
 */
function PartnersView({ nav }: { nav: Nav }) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead
        kicker="Company"
        title="Our partners"
        sub="Companies and communities VeriPeers works with for its members. Benefits for members are always as per the partner's own terms."
      />
      <div className="space-y-3">
        {PARTNERS.map((p) => (
          <article key={p.name} className="vp-card p-5 ring-1 ring-[var(--border)]">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold text-[var(--navy)]">{p.name}</h2>
              <span className="rounded-full bg-[var(--navy-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--navy)]">{p.category}</span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--text)]">{p.line}</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--dim)]">{p.status}</p>
          </article>
        ))}
      </div>
      <p className="mt-4 rounded-xl bg-[var(--surface-2)] px-4 py-3 text-[13px] leading-relaxed text-[var(--dim)] ring-1 ring-[var(--border)]">
        VeriPeers members join and use VeriPeers with their VPID. Partner services are provided by the
        partners themselves, under their own terms — a VPID is a VeriPeers identity, not a partner credential.
      </p>
      <button type="button" onClick={() => nav.go("auth")} className="btn btn-primary mt-4">
        Join VeriPeers
      </button>
    </div>
  );
}

/* ============================================================================
 * LEGAL & TRUST PAGES (production-hardening edit): Our Ethics, Privacy,
 * Terms, Cookies, Grievance, and the Verification standard. All are
 * written in plain language, all are reachable from the footer, and they
 * are kept consistent with each other and with what the code actually
 * does (§15 in server/src/actions.ts). Two consistency rules for anyone
 * editing these pages:
 *   1. The Terms must NEVER promise introductions, funding, jobs,
 *      placements, customers or outcomes — VeriPeers records verified
 *      people and their outcomes; it does not guarantee results.
 *   2. Verification wording must match checklistsFor() in actions.ts:
 *      we record declarations and references for manual review; we do
 *      NOT auto-check MCA, DPIIT, degrees or employers, and no page may
 *      say or imply that we do.
 * ========================================================================== */

const legalCard = "rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]";
const legalList = "mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]";
const legalH = "font-extrabold text-[var(--navy)]";

function LegalShell({ kicker, title, sub, children }: { kicker: string; title: string; sub: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHead kicker={kicker} title={title} sub={sub} />
      {children}
    </div>
  );
}

/** OUR ETHICS: the commitments, in plain words. Every line here is also
 *  enforced somewhere in code — the §15 claims-check comment in
 *  server/src/actions.ts maps each promise to its mechanism. */
function EthicsView({ nav }: { nav: Nav }) {
  return (
    <LegalShell
      kicker="Trust"
      title="Our Ethics"
      sub="How VeriPeers treats people and their data — in plain words. These are not slogans: each promise below is built into how this app works."
    >
      <section className={legalCard} aria-label="We never sell your data">
        <h2 className={legalH}>We never sell your data</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          Your personal data is not a product. We do not sell it, rent it, or share it with advertisers.
          Partners named on this site do not receive your data from us. What people can see about you is
          your public VPID page — and you control how much it shows, from your dashboard.
        </p>
      </section>
      <section className={legalCard} aria-label="We never show fake numbers">
        <h2 className={legalH}>We never show fake numbers</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          Every count on this site — members, problems, outcomes, scores — is a real count from our own
          data, worked out at the moment you see it. If a number is small, we show the small number.
          Demo accounts used for testing are labelled “Demo” wherever they appear.
        </p>
      </section>
      <section className={legalCard} aria-label="We say what we checked and what we did not check">
        <h2 className={legalH}>We say what we checked — and what we did not check</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          Every VPID page shows two lists: what was checked, and what was NOT checked. Today we record
          what a member declares and any document reference they give us, for manual review. We do not
          auto-check government ID, MCA or DPIIT records, degrees, or employers — and the receipt says
          so, in writing, on every profile. A VPID is a VeriPeers record, not a government credential.
        </p>
        <button type="button" onClick={() => nav.go("compliance")} className="btn btn-soft btn-sm mt-3">Read the verification standard</button>
      </section>
      <section className={legalCard} aria-label="Partners named only with terms">
        <h2 className={legalH}>Partners are named only with their terms</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          When we name a partner, member benefits are always “as per partner terms” — we never invent
          discounts, credits or amounts. A partner provides its own services under its own terms, and
          we do not claim that any partner accepts your VPID.
        </p>
        <button type="button" onClick={() => nav.go("partners")} className="btn btn-soft btn-sm mt-3">See our partners</button>
      </section>
      <section className={legalCard} aria-label="No paid ranking">
        <h2 className={legalH}>No paid ranking — ever</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          Nobody can pay to appear higher on VeriPeers. Directory order and problem matching are based
          on fit — sector, city, skills — and on Help Score, which is earned only from confirmed
          outcomes. There is no “boost”, no sponsored listing, and no way to buy a better position.
        </p>
      </section>
      <section className={legalCard} aria-label="Fair pricing">
        <h2 className={legalH}>Fair pricing, shown in full</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          Wherever a price appears — a session, a clinic seat — you see one line with the full price,
          what the mentor receives, and what VeriPeers keeps. No hidden charges, and prices are only
          ever in ₹.
        </p>
      </section>
      <section className={legalCard} aria-label="You can delete your account and your data">
        <h2 className={legalH}>You can delete your account and your data</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          From your dashboard, “Delete my account” removes your personal data and takes you out of the
          directory, matching and messaging. Your VPID then shows “Deleted” on the public Verify page,
          with only the deletion date — no personal details. Outcomes that were confirmed by both sides
          stay in the platform's totals as anonymised counts only, never with your name.
        </p>
      </section>
      <section className={legalCard} aria-label="No dark patterns">
        <h2 className={legalH}>No dark patterns</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          No fake urgency, no countdown timers, no pre-ticked boxes — every tick box on VeriPeers starts
          unticked, including consent. Decline buttons are as big and as visible as accept buttons, in
          message requests and in bookings.
        </p>
      </section>
    </LegalShell>
  );
}

/** PRIVACY POLICY — plain language, matching the actual data model:
 *  what is stored is exactly what server/src/schema.ts holds. */
function PrivacyView({ nav }: { nav: Nav }) {
  return (
    <LegalShell
      kicker="Legal"
      title="Privacy Policy"
      sub="What VeriPeers collects, why, who can see it, and the control you have. Plain words, no legal fog."
    >
      <section className={legalCard} aria-label="What we collect">
        <h2 className={legalH}>What we collect</h2>
        <ul className={legalList}>
          <li><strong>Account details you type:</strong> your name, email, role, city, and the profile details you write (headline, sector, skills, bio, your college or company, and what you need or can help with).</li>
          <li><strong>Verification record:</strong> the email confirmation, the declarations you make at sign-up, and any document or registry reference you choose to give us — recorded for manual review.</li>
          <li><strong>What you do here:</strong> problems you post, responses, messages, Problem Room work, community posts, bookings, reviews and vouches.</li>
          <li><strong>Safety records:</strong> reports you file or that are filed about content, blocked-message attempts (kept as safety records, never delivered or published), strikes, and blocks.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Why we collect it">
        <h2 className={legalH}>Why we collect it</h2>
        <ul className={legalList}>
          <li>To run the network: your directory listing, your VPID page, matching, messages, rooms and bookings.</li>
          <li>To keep it professional: the safety system needs records to stop spam, abuse and scams, fairly — a strike is never given without a record behind it.</li>
          <li>To show real track records: Help Scores and outcome records are worked out from problems, responses, sessions and vouches — that is the product working as described.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="What we never do">
        <h2 className={legalH}>What we never do</h2>
        <ul className={legalList}>
          <li>We never sell or rent your personal data, and we do not share it with advertisers.</li>
          <li>Your email address is never shown publicly. Your public page shows only what your visibility setting allows.</li>
          <li>Partners do not receive your data from us. If you use a partner's service, you deal with them under their own terms.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Your controls">
        <h2 className={legalH}>Your controls</h2>
        <ul className={legalList}>
          <li><strong>Profile visibility</strong> (dashboard → Privacy &amp; security): Public, Members only, or Private. Founders and Mentors start Public; Mentees start Members only. When your profile is not public, people see only your initials, role, city, VPID status and verification receipt.</li>
          <li><strong>Who can message you:</strong> Verified members only (the starting setting), Founders &amp; Mentors only, My communities only, or Nobody.</li>
          <li><strong>Block</strong> anyone, any time — it stops messages both ways.</li>
          <li><strong>Delete your account</strong> from your dashboard. Personal data is removed; your VPID shows “Deleted” with only the deletion date; outcomes confirmed by both sides remain only as anonymised counts.</li>
        </ul>
        <button type="button" onClick={() => nav.go("ethics")} className="btn btn-soft btn-sm mt-3">Read Our Ethics</button>
      </section>
      <section className={legalCard} aria-label="Young members and questions">
        <h2 className={legalH}>Young members, and questions</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          Members under 18 are Young Mentee accounts with extra protection: strangers cannot message them,
          and 1:1 chat is only with a mentor they have a booked session with. For any privacy question or
          request, use the <button type="button" onClick={() => nav.go("grievance")} className="font-bold text-[var(--navy)] underline underline-offset-2">Grievance page</button> —
          grievance@veripeers.com, with a reply timeline we commit to there.
        </p>
      </section>
    </LegalShell>
  );
}

/** TERMS OF USE — plain language. DISCIPLINE (same as the live site's
 *  Terms): these terms must NOT promise introductions, funding, jobs,
 *  placements, customers or outcomes. */
function TermsView({ nav }: { nav: Nav }) {
  return (
    <LegalShell
      kicker="Legal"
      title="Terms of Use"
      sub="The agreement between you and VeriPeers, in plain words. By creating an account you accept these terms and the Professional Rules."
    >
      <section className={legalCard} aria-label="What VeriPeers is and is not">
        <h2 className={legalH}>What VeriPeers is — and is not</h2>
        <ul className={legalList}>
          <li>VeriPeers is a network where verified Founders, Mentors and Mentees post real problems, respond, work together in Problem Rooms, join communities and book mentorship sessions.</li>
          <li><strong>VeriPeers does not promise introductions, funding, investment, jobs, placements, customers, or any outcome.</strong> Whether a connection or a session leads anywhere is between the people involved.</li>
          <li>A VPID records the checks listed on the member's receipt. It does not guarantee a person's advice, honesty, skill or results, and it is not a government credential.</li>
          <li>Mentors are independent members, not VeriPeers employees. Advice you receive is the member's own.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Your account">
        <h2 className={legalH}>Your account</h2>
        <ul className={legalList}>
          <li>One account per person, with true details in your own name. Pretending to be someone else is banned and is flagged for review.</li>
          <li>Founder and Mentor accounts are for people aged 18 or older. Under-18 members are Young Mentees with the extra safety rules described in the Professional Rules.</li>
          <li>You are responsible for activity on your account. Keep your password to yourself; use “Sign out everywhere” in your dashboard if a device is lost.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Rules of conduct">
        <h2 className={legalH}>Rules of conduct</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          The <button type="button" onClick={() => nav.go("rules")} className="font-bold text-[var(--navy)] underline underline-offset-2">Professional Rules</button> are
          part of these terms: no spam, no abuse, no scams, no illegal content, no contact details in first
          messages, and no payment requests outside recorded bookings. Breaking the rules brings the
          three-strike system — warning, 24 hours read-only, then suspension, with your VPID showing
          “Suspended” publicly. We may remove content and suspend accounts to enforce these rules.
        </p>
      </section>
      <section className={legalCard} aria-label="Sessions, clinics and money">
        <h2 className={legalH}>Sessions, clinics and money</h2>
        <ul className={legalList}>
          <li>Prices are set by mentors inside published bands and are always shown in ₹ with the full split: what the mentor receives and what VeriPeers keeps. There are no hidden charges.</li>
          <li>Payment for sessions is made only inside VeriPeers. Never pay a member directly outside the app — a request to do so breaks the rules and should be reported.</li>
          <li>A booking is an agreement between you and the mentor. No-shows and completions are recorded on both members' accountability records, fairly, from what both sides report.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Your content and ending your account">
        <h2 className={legalH}>Your content, and ending your account</h2>
        <ul className={legalList}>
          <li>Your words are yours. By posting them on VeriPeers you allow us to show them inside the network as the feature requires (for example, a resolved problem may appear in the Knowledge Library under your VPID, or anonymously if you posted it anonymously).</li>
          <li>Do not post anything illegal, abusive, or that belongs to someone else without their permission.</li>
          <li>You may delete your account at any time from your dashboard. What deletion removes — and the one thing it keeps, anonymised outcome counts — is described on the <button type="button" onClick={() => nav.go("ethics")} className="font-bold text-[var(--navy)] underline underline-offset-2">Our Ethics</button> and <button type="button" onClick={() => nav.go("privacy")} className="font-bold text-[var(--navy)] underline underline-offset-2">Privacy</button> pages.</li>
          <li>We may update these terms; the version on this page is the current one, and continuing to use VeriPeers means you accept it.</li>
        </ul>
      </section>
    </LegalShell>
  );
}

/** COOKIE POLICY — honest about this build: sign-in is kept in the
 *  browser's local storage; there are no advertising cookies or
 *  third-party trackers in the app. */
function CookiesView() {
  return (
    <LegalShell
      kicker="Legal"
      title="Cookie Policy"
      sub="Short, because there is little to say: this app does not run advertising cookies or third-party trackers."
    >
      <section className={legalCard} aria-label="What this app stores in your browser">
        <h2 className={legalH}>What this app stores in your browser</h2>
        <ul className={legalList}>
          <li><strong>Your sign-in, on this device only.</strong> When you sign in, your browser keeps your member record (name, role, VPID and a session version number) in its local storage, so you stay signed in when you come back. It holds no password.</li>
          <li><strong>Nothing for advertising.</strong> No ad cookies, no cross-site trackers, no analytics beacons selling your behaviour.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Your control">
        <h2 className={legalH}>Your control</h2>
        <ul className={legalList}>
          <li>Signing out removes the stored sign-in on this device.</li>
          <li>“Sign out everywhere” in your dashboard ends your sessions on every device.</li>
          <li>Clearing your browser's site data also signs you out here — you can sign in again any time.</li>
        </ul>
      </section>
    </LegalShell>
  );
}

/** GRIEVANCE — the named mailbox, what to send, and the response
 *  timeline we commit to. The in-app route (Report → Trust Shield
 *  reference ID) is the fastest path and is stated first. */
function GrievanceView({ nav }: { nav: Nav }) {
  return (
    <LegalShell
      kicker="Trust"
      title="Grievance &amp; reporting"
      sub="If something is wrong — a member, a message, a booking, or your own data — here is exactly how to raise it and how fast we respond."
    >
      <section className={legalCard} aria-label="Fastest: report inside the app">
        <h2 className={legalH}>Fastest: report inside the app</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          Every profile, chat, response and session has a Report option. A report creates a Trust Shield
          record with a reference ID (for example TS-2026-0001) that you can track from your dashboard as
          it moves: <strong>Received → Under review → Resolved</strong>. In a chat, you can also pause the
          conversation while the report is reviewed.
        </p>
        <button type="button" onClick={() => nav.go("trust")} className="btn btn-soft btn-sm mt-3">Open Trust Shield</button>
      </section>
      <section className={legalCard} aria-label="Write to the grievance mailbox">
        <h2 className={legalH}>Or write to the grievance mailbox</h2>
        <ul className={legalList}>
          <li><strong>Email:</strong> <a href="mailto:grievance@veripeers.com" className="font-bold text-[var(--navy)] underline underline-offset-2">grievance@veripeers.com</a></li>
          <li><strong>Grievance Officer:</strong> Shrikant Dhavale.</li>
          <li><strong>Please include:</strong> your name and VPID, your Trust Shield reference ID if you have one, and a short description of what happened and when.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Our response timeline">
        <h2 className={legalH}>Our response timeline</h2>
        <ul className={legalList}>
          <li><strong>Within 48 hours:</strong> we acknowledge your grievance and give you a reference.</li>
          <li><strong>Within 30 days:</strong> we aim to resolve every grievance — sooner for safety issues, which are treated first.</li>
          <li><strong>If we miss the timeline:</strong> write again to the same mailbox with “Escalation” in the subject line, quoting your reference; the Grievance Officer reviews it directly.</li>
        </ul>
      </section>
    </LegalShell>
  );
}

/** VERIFICATION STANDARD (Compliance): what a VPID is, its statuses,
 *  what is and is not checked — mirroring checklistsFor() in actions.ts.
 *  If those lists change in code, this page must change in the same edit. */
function ComplianceView({ nav }: { nav: Nav }) {
  return (
    <LegalShell
      kicker="Trust"
      title="Verification standard"
      sub="What a VeriPeers Professional Identity (VPID) means, what stands behind it, and its limits — the same standard every public VPID page applies."
    >
      <section className={legalCard} aria-label="What a VPID is">
        <h2 className={legalH}>What a VPID is</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          A VPID is a member's unique VeriPeers identity — CN-FND (Founder), CN-MTR (Mentor) or CN-MTE
          (Mentee), the year, and a number. Anyone can look a VPID up on the{" "}
          <button type="button" onClick={() => nav.go("verify")} className="font-bold text-[var(--navy)] underline underline-offset-2">Verify page</button>{" "}
          and see its status and its Verification Receipt: per check, what was recorded, how, when, and
          when it is due for re-check (12 months after the check).
        </p>
      </section>
      <section className={legalCard} aria-label="VPID statuses">
        <h2 className={legalH}>The four statuses a VPID can show</h2>
        <ul className={legalList}>
          <li><strong>Verification recorded — under review:</strong> the member has signed up and their record is with a person for review. Every new account starts here.</li>
          <li><strong>Basic checks complete:</strong> the review is done and the basic checks on the receipt stand as recorded.</li>
          <li><strong>Suspended:</strong> the account broke the Professional Rules three times (three strikes). The receipt notes the suspension; no private details are shown.</li>
          <li><strong>Deleted:</strong> the member deleted their account. The page shows only the deletion date — no personal details.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="What is checked">
        <h2 className={legalH}>What is checked</h2>
        <ul className={legalList}>
          <li>Account email confirmed at sign-up.</li>
          <li>Full name and role declaration recorded.</li>
          <li>For Founders: startup / venture details recorded as declared. For Mentors: employment and experience details recorded as declared.</li>
          <li>Profile completeness review — headline, sector, city and bio present.</li>
          <li>If the member gives a document or registry reference, it is recorded for manual review.</li>
          <li>Mentees: email confirmed and profile details recorded. Mentees are not required to complete Founder/Mentor verification.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="What is not checked">
        <h2 className={legalH}>What is NOT checked</h2>
        <ul className={legalList}>
          <li>Government-issued identity documents.</li>
          <li>MCA / company registry filing status.</li>
          <li>DPIIT / Startup India recognition status. VeriPeers does not claim DPIIT recognition for itself or for any member.</li>
          <li>Degree or credential authenticity with the issuing institution.</li>
          <li>Employer confirmation of a member's current role.</li>
        </ul>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          A check moves from “not checked” to “checked” only when the check is actually performed — and
          the receipt's method line says how. Until then, it stays on the NOT-checked list, in the open.
        </p>
      </section>
    </LegalShell>
  );
}

/** FOR DEVELOPERS (production handover): the README, rendered in the app.
 *  This page is the brief the company's developers use with the codebase:
 *  architecture, tables, how each system works (with pointers to the code
 *  comments), tuning constants, and the production deployment steps.
 *  Environment variables are listed by NAME only — never values. */
function DevelopersView() {
  const tableCls = "vp-table w-full text-left text-[13px]";
  const th = "py-1.5 pr-3 font-bold text-[var(--navy)] align-top";
  const td = "py-1.5 pr-3 align-top text-[var(--text)]";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHead
        kicker="Company"
        title="For Developers"
        sub="The handover brief for the VeriPeers codebase: architecture, data, how each system works, the tuning constants, and the production deployment steps for veripeers.com."
      />
      <section className={legalCard} aria-label="Architecture overview">
        <h2 className={legalH}>Architecture overview</h2>
        <ul className={legalList}>
          <li><strong>Client</strong> — React + TypeScript in <span className="font-mono text-[12px]">client/src/App.tsx</span> (single-file UI by view) with the design system in <span className="font-mono text-[12px]">client/src/theme.css</span> (navy/white/gold tokens, one button system). The client holds no business rules — it renders action payloads.</li>
          <li><strong>Server</strong> — typed actions in <span className="font-mono text-[12px]">server/src/actions.ts</span>. Actions are the ONLY client↔server boundary; every rule (role gates, safety filter, pricing bands, deletion) is enforced there. The file is sectioned (§0 helpers … §15 ethics) and heavily commented — start at its header.</li>
          <li><strong>Data</strong> — Drizzle schema in <span className="font-mono text-[12px]">server/src/schema.ts</span>, SQL migrations in <span className="font-mono text-[12px]">drizzle/</span>, SQLite via the runtime's database. No external APIs; everything is first-party data.</li>
          <li><strong>Pages (client views)</strong> — Home · Problems + Problem detail · Mentors/Discover + Profile · Communities + Community · Community Seal · Sponsorship Marketplace · E-Cell Problem League · Messages + Chat · Problem Room · More · Sessions · Clinics + Clinic · Leaderboard · Library + Article · Verify · Trust Shield · Dashboard · Sign-in/Join · Professional Rules · Partners · Our Ethics · Privacy · Terms · Cookies · Grievance · Verification standard · For Developers.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Data tables">
        <h2 className={legalH}>Data tables — what each holds</h2>
        <div className="mt-2 overflow-x-auto">
          <table className={tableCls}>
            <tbody>
              {[
                ["users", "Login accounts: email, password hash, name, role, session version, is_deleted flag."],
                ["profiles", "The public identity, 1:1 with users: VPID, sector/city, verification record (checked + NOT-checked JSON lists), privacy choices, deleted_at."],
                ["problems / responses", "Founder Problem Discovery and its answers; an accepted response is the intro in the chain."],
                ["problem_rooms / room_messages", "The private room auto-created per accepted intro; checklist + two-sided outcome confirmation."],
                ["communities / community_members / community_posts", "Official broadcast + member-created communities, membership, discussion (host moderation flags included)."],
                ["mentor_offers / sessions", "Bookable offers (two price bands) and the booking lifecycle requested → accepted/declined → completed/no_show."],
                ["clinics / clinic_panelists / clinic_registrations", "Problem Clinics: panel of responders + observer seats for one problem."],
                ["reviews / vouches", "Outcome-verified reviews (only via a completed chain) and skill vouches under the voucher's VPID."],
                ["conversations / direct_messages", "1:1 chat: request/accepted/declined status, pause flag, payment-warning flags."],
                ["reports", "Trust Shield records (TS-YYYY-NNNN): manual + automatic filter records, SLA status, uphold/dismiss decision."],
                ["user_safety / blocks / moderation_logs / community_moderation_logs", "Strikes & restrictions, both-ways blocks, blocked-attempt log, host moderation log."],
                ["login_attempts / notifications / meta", "Sign-in throttle per email, in-app notifications, key/value store (VPID + report sequences, seed guards)."],
                ["community_chapters / community_roles", "Magnet layer (§18): city chapters of a Partner Community and its Director-appointed Chapter Leads / Moderators."],
                ["sponsorship_proposals / community_fund_withdrawals", "Magnet layer: Director-negotiated sponsorships (90/10) and withdrawals against the computed community-earnings balance."],
                ["corporate_client_requests / corporate_client_interests / talent_requests", "Magnet layer: the corporate client board, interest records, and consent-per-request talent window approvals."],
              ].map(([t, d]) => (
                <tr key={t} className="border-b border-[var(--border)] last:border-0">
                  <td className={`${td} font-mono text-[12px] font-bold whitespace-nowrap`}>{t}</td>
                  <td className={td}>{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className={legalCard} aria-label="How the key systems work">
        <h2 className={legalH}>How the key systems work</h2>
        <ul className={legalList}>
          <li><strong>VPID generation</strong> — <span className="font-mono text-[12px]">nextVpid()</span> (actions.ts §0): per-role counters in the <span className="font-mono text-[12px]">meta</span> table, format CN-&lt;FND|MTR|MTE&gt;-&lt;year&gt;-&lt;6-digit sequence&gt;, minted once at sign-up, never re-issued — including after deletion.</li>
          <li><strong>Verification receipt</strong> — <span className="font-mono text-[12px]">checklistsFor()</span> + <span className="font-mono text-[12px]">verificationReceipt()</span> (§0): the stored checked / NOT-checked lists become a per-check record (method, date, re-check at +12 months). Rule: a check moves to “checked” only in the same change that implements it. Suspended and Deleted receipts are special-cased in the same function.</li>
          <li><strong>Safety filter &amp; strikes</strong> — actions.ts §13–§14: rule-based FILTER_* word lists + contact/payment patterns run before delivery; serious categories auto-create Trust Shield reports; strikes live in <span className="font-mono text-[12px]">user_safety</span> and come only from filter violations and UPHELD reports (<span className="font-mono text-[12px]">resolveReport</span>). Message requests, blocks, slow mode and the pledges are all in the same sections.</li>
          <li><strong>Problem Room both-confirm</strong> — <span className="font-mono text-[12px]">roomConfirmOutcome()</span> (§12): each side confirms an outcome independently; the room closes only when both confirmations are equal, and closing writes the outcome onto the problem row — which is what feeds the Outcome Graph, Help Score and Library.</li>
          <li><strong>Matching</strong> — <span className="font-mono text-[12px]">matchForProblem()</span> (§9): same sector +40, same city +25, each matching skill +10 (cap +30), Help Score (cap +20). Reasons are returned with every match. There is NO paid-boost input anywhere — see the §15 claims check before adding anything ranking-related.</li>
          <li><strong>Help Score</strong> — <span className="font-mono text-[12px]">computeStatsMap()</span>: +10 per helped problem marked resolved, +3 per accepted intro, +2 per completed session as mentor, +1 per vouch received, +1 per ANSWER inside a community discussion (a reply to someone else's post; removed posts and self-replies earn nothing; capped at <span className="font-mono text-[12px]">COMMUNITY_HELP_CAP</span> = 20 so community activity can never outweigh confirmed outcomes). Computed live from the chain on every read — never stored, never editable.</li>
          <li><strong>Community Magnet layer (§18)</strong> — federation on top of the Partner system, additive only. The Director (the community's creator) carries the Premium Badge on the same VPID; the gold Director card is a client render of that identity. Role ladder enforced server-side by <span className="font-mono text-[12px]">communityRoleOf()</span>: Director → Chapter Lead (own chapter: join approvals + chapter announcements; NO export/sponsorship) → Moderator (posts + slow mode; NO approvals; member removal is Director-only). The <strong>Verified Community Seal</strong> (<span className="font-mono text-[12px]">getCommunitySeal</span>) always shows the EXACT live member count — never a range. <strong>Clinic hosting</strong>: a Director-hosted clinic splits each seat three ways via <span className="font-mono text-[12px]">clinicSplit()</span> — community share set by the Director per event (0–20%, stored on the clinic row at creation = locked), VeriPeers 10%, host the rest. <strong>Sponsorships</strong>: Director negotiates per deal (accept/reject/counter); the agreed amount splits 90% community / 10% VeriPeers; delivery closes only when BOTH sides confirm (<span className="font-mono text-[12px]">confirmSponsorshipDelivery</span>). <strong>Community earnings</strong> (“fund”) are COMPUTED by <span className="font-mono text-[12px]">communityFund()</span> — delivered clinic shares + delivered sponsorship 90%s − withdrawals; never a stored balance; withdrawals are Director-only and capped at the computed balance. <strong>Milestone premium access</strong> (<span className="font-mono text-[12px]">MILESTONE_TIERS</span>): 50 members → sponsor directory (<span className="font-mono text-[12px]">listSponsorDirectory</span> — only companies with real sponsorship records here); 100 → mentor office-hours priority; 250 → featured discovery placement (list ordering in <span className="font-mono text-[12px]">listCommunities</span>). <strong>Talent window</strong>: <span className="font-mono text-[12px]">getProfile</span> reveals a redacted profile to a requester ONLY while an approved, unrevoked talent_requests row exists for that pair. Migration 0011; demo seed <span className="font-mono text-[12px]">seedCommunityMagnet</span> (guard meta.demo_seed_v8).</li>
          <li><strong>Admin approvals</strong> — actions.ts §17: a staff role (“Admin”) with NO profile and NO VPID, so it can never appear in the directory, matching, leaderboard or communities. Every admin action calls <span className="font-mono text-[12px]">requireAdmin()</span> first (role read from the users table, server-side): verification approve/reject (the manual review sign-up promises), Trust Shield decisions (<span className="font-mono text-[12px]">resolveReport</span> / <span className="font-mono text-[12px]">updateReportStatus</span> are admin-gated too), suspend/reinstate (the pre-suspension status is kept in <span className="font-mono text-[12px]">profiles.status_before_suspension</span> so reinstate restores it exactly), and Partner badge removal. No admin action writes to the outcome chain — outcomes, Help Scores and verified history cannot be edited by an admin.</li>
          <li><strong>Account deletion</strong> — <span className="font-mono text-[12px]">deleteAccount()</span> (§15): the delete-vs-anonymise table is written out in its section comment. Directory, matching, leaderboard, offers and messaging all filter <span className="font-mono text-[12px]">is_deleted</span>.</li>
          <li><strong>Fair pricing</strong> — <span className="font-mono text-[12px]">COMMISSION_PCT</span> + <span className="font-mono text-[12px]">priceSplit()</span> (§15) server-side; the client mirrors the constant for its PriceSplit line. Change both together.</li>
        </ul>
      </section>
      <section className={legalCard} aria-label="Tuning constants">
        <h2 className={legalH}>Tuning constants — and where they live</h2>
        <div className="mt-2 overflow-x-auto">
          <table className={tableCls}>
            <thead>
              <tr className="border-b border-[var(--border)]">
                <th className={th}>Constant</th><th className={th}>Value</th><th className={th}>Where</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Commission", "10% of session / clinic-seat price", "COMMISSION_PCT — actions.ts §15 + App.tsx (mirror)"],
                ["Price bands", "Calls ₹299–₹1,199 · Packages ₹499–₹2,999 · Clinic seats ₹299–₹1,199", "setMentorOffer / createClinic request schemas"],
                ["New-account limits", "3 message requests + 20 messages per day", "SAFETY_LIMITS — actions.ts §13"],
                ["Verified limits", "20 requests + 200 messages per day", "SAFETY_LIMITS — actions.ts §13"],
                ["Mass-spam rule", "Same text to 3+ people → 24h sending hold", "SAFETY_LIMITS — actions.ts §13"],
                ["Strike 2", "24 hours read-only", "SAFETY_LIMITS — actions.ts §13"],
                ["Slow mode", "1 post per member per 10 minutes", "SAFETY_LIMITS — actions.ts §13"],
                ["Sign-in lock", "5 failed attempts → 15-minute lock", "LOGIN_LIMITS — actions.ts §14"],
                ["Receipt re-check", "12 months after the check date", "verificationReceipt() — actions.ts §0"],
                ["Filter word lists", "Abuse / sexual / threats / scams / illegal / spam", "FILTER_* lists — actions.ts §13 (edit to tune)"],
                ["Community clinic share", "Director-set per event, 0–20% (VeriPeers always 10%)", "createClinic schema + clinicSplit() — actions.ts §18"],
                ["Sponsorship split", "Community 90% / VeriPeers 10% of the AGREED amount", "sponsorshipSplit() — actions.ts §18"],
                ["Milestone tiers", "50 → sponsor directory · 100 → mentor priority · 250 → featured", "MILESTONE_TIERS — actions.ts §18"],
                ["Community Help Score cap", "20 points from community answers", "COMMUNITY_HELP_CAP — actions.ts §0/§18"],
              ].map(([a, b, c]) => (
                <tr key={a} className="border-b border-[var(--border)] last:border-0">
                  <td className={`${td} font-semibold whitespace-nowrap`}>{a}</td>
                  <td className={td}>{b}</td>
                  <td className={`${td} font-mono text-[12px]`}>{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className={legalCard} aria-label="Deploy on Netlify">
        <h2 className={legalH}>Deploy on Netlify — the frontend only</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
          The React client is a static single-page app, so it deploys to Netlify as-is. The server
          actions do <strong>not</strong> run on Netlify static hosting — they need the company server
          (or Netlify Functions). The split, in plain words: <strong>Netlify serves the pages; the
          actions server answers the data calls.</strong> The file <span className="font-mono text-[12px]">netlify.toml</span> at
          the project root already carries the build settings, the SPA fallback redirect and the
          basic security headers — you should not need to type build settings by hand.
        </p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Connect the repo:</strong> Netlify dashboard → “Add new site” → “Import an existing project” → pick this repository. Netlify reads <span className="font-mono text-[12px]">netlify.toml</span> automatically.</li>
          <li><strong>Build settings (from netlify.toml — check they match):</strong> build command <span className="font-mono text-[12px]">bun install &amp;&amp; bun run build:client</span>, publish directory <span className="font-mono text-[12px]">client/dist</span>. The build uses Bun (see <span className="font-mono text-[12px]">packageManager</span> in package.json).</li>
          <li><strong>Point the frontend at the actions server:</strong> host <span className="font-mono text-[12px]">server/src</span> on the company's Node/Express server (steps below), or port each action to a Netlify Function under <span className="font-mono text-[12px]">netlify/functions/</span> — one function per action name, same request schemas, same handlers. Then set the environment variable <span className="font-mono text-[12px]">VITE_API_BASE_URL</span> in Netlify (Site settings → Environment variables) to that server's base URL and redeploy. <span className="font-mono text-[12px]">client/src/api.ts</span> reads it at build time and sends action calls to <span className="font-mono text-[12px]">&lt;base&gt;/actions</span>; with the variable unset, calls stay on the relative <span className="font-mono text-[12px]">./actions</span> endpoint, exactly as in this hosted build. Environment variable <em>names</em> only ever live in docs — values go in the Netlify/server vault, never in code.</li>
          <li><strong>Test on the staging URL first:</strong> run the full regression on the <span className="font-mono text-[12px]">*.netlify.app</span> address — sign-in (including the admin login), directory, problems, the booking wizard, and a phone-width pass with no horizontal overflow.</li>
          <li><strong>Custom domain — LAST, and carefully:</strong> only after staging passes, attach the domain in Netlify (Site settings → Domain management) and follow Netlify's DNS instructions. <strong>Do not change the live veripeers.com DNS until staging passes</strong> — the live site keeps working untouched until the new deploy is proven.</li>
        </ol>
      </section>
      <section className={legalCard} aria-label="Production deployment steps">
        <h2 className={legalH}>Production deployment — moving to veripeers.com</h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text)]">
          <li><strong>Auth:</strong> replace the demo auth (client-held user id + session version; see the AUTH MODEL note at the top of actions.ts) with Google OAuth and server-side sessions — the product's anti-spam plan. Keep the sessionVersion idea as “sign out everywhere”. Store consent text version + timestamp at sign-up (the demo records the tick server-side only).</li>
          <li><strong>QR:</strong> the VPID card renders a QR-style pattern from the VPID string (<span className="font-mono text-[12px]">QrPattern</span> in App.tsx). Swap it for a real QR library encoding the public verify URL (https://veripeers.com/verify/&lt;VPID&gt;).</li>
          <li><strong>Email / OTP:</strong> the sign-up email code is simulated in this build (any 6 digits pass the form; the server records the declaration). Wire a real transactional email provider before launch, and India mobile OTP at sign-up if the plan still requires it.</li>
          <li><strong>Payments:</strong> session prices and splits are computed and displayed; actual collection is not wired in this build. Connect the payments partner (Razorpay, as per partner terms) server-side and pay mentors out on the displayed split.</li>
          <li><strong>Environment variables (names only — set values in the server vault, never in code):</strong> <span className="font-mono text-[12px]">DATABASE_URL · SESSION_SECRET · GOOGLE_OAUTH_CLIENT_ID · GOOGLE_OAUTH_CLIENT_SECRET · EMAIL_PROVIDER_API_KEY · OTP_PROVIDER_API_KEY · PAYMENTS_PROVIDER_KEY_ID · PAYMENTS_PROVIDER_KEY_SECRET · APP_BASE_URL · GRIEVANCE_EMAIL</span>.</li>
          <li><strong>Database migration order:</strong> apply <span className="font-mono text-[12px]">drizzle/</span> files in filename order — 0001 initial → 0002 core tables → 0003 clinics &amp; outcome reviews → 0004 vouches &amp; trust shield → 0005 simple UX (DMs, rooms) → 0006 professional safety → 0007 safety v2 &amp; partners settings → 0008 account deletion → 0009 community partner onboarding → 0010 admin role &amp; suspension restore → 0011 community magnet federation layer. Never edit an applied migration; add the next one.</li>
          <li><strong>Demo seed:</strong> the seedDemo / seedDifferentiators / seedV2Features / seedSimpleUx / seedSafetyDemo / seedPartnerDemo / seedAdminDemo actions are one-time, guarded demo seeds for this hosted build. Do NOT call them on production data. Production staff accounts (role “Admin”, §17 in actions.ts) are created directly by the company — there is no admin sign-up, by design.</li>
        </ol>
      </section>
      <section className={legalCard} aria-label="Go-live checklist">
        <h2 className={legalH}>Go-live checklist</h2>
        <ul className={legalList}>
          <li>Run the §15 claims-check grep (top of actions.ts) — every hit is a comment or a “we do NOT…” sentence.</li>
          <li>Google OAuth + server sessions live; demo password accounts removed; sign-up email code is real.</li>
          <li>Real QR codes on VPID cards resolve to the public verify page.</li>
          <li>Payments connected; a test booking shows and settles the exact displayed split.</li>
          <li>Delete-account tested end to end: directory, matching, messaging, Verify page “Deleted”.</li>
          <li>grievance@veripeers.com mailbox monitored; Trust Shield queue has a named owner.</li>
          <li>Database backups scheduled; migration order above applied cleanly on a staging copy first.</li>
          <li>Privacy, Terms, Cookies, Grievance, Verification standard and Ethics pages reviewed by counsel and consistent with the code.</li>
          <li>Phone-width pass: no horizontal page overflow on any view; decline buttons as visible as accept buttons.</li>
        </ul>
      </section>
    </div>
  );
}

/** More (edit v6): everything that is NOT one of the 5 main items lives
 *  here, as big plain rows — Discover, Sessions, Clinics, Leaderboard,
 *  Library, Verify, Trust Shield, Dashboard. Nothing is hidden in a menu
 *  a first-time user cannot find. */
function MoreView({ nav, user }: { nav: Nav; user: Member | null }) {
  const rows: Array<{ label: string; line: string; onClick: () => void }> = [
    // Admin Panel row (admin edit): shown only to the Admin account,
    // like the nav item — staff tooling is never listed for members.
    ...(user?.role === "Admin"
      ? [{ label: "Admin Panel", line: "Verification approvals, Trust Shield decisions, suspensions and partner badges.", onClick: () => nav.go("admin") }]
      : []),
    { label: "My dashboard", line: "Your VPID card, receipt, Problem Rooms, sessions and settings.", onClick: () => nav.go(user ? "dashboard" : "auth") },
    { label: "Professional Rules", line: "What is allowed, what is banned, and how the three strikes work — in plain words.", onClick: () => nav.go("rules") },
    { label: "Find people", line: "Search all verified Founders, Mentors and Mentees.", onClick: () => nav.goDiscover() },
    { label: "Book a mentor session", line: "1:1 calls and mentorship packages, prices in ₹.", onClick: () => nav.go("sessions") },
    { label: "Problem Clinics", line: "One problem, solved live by up to 3 verified people.", onClick: () => nav.go("clinics") },
    { label: "Sponsorship Marketplace", line: "Sponsor a verified community — its Director decides, the split is printed: community 90%, VeriPeers 10%.", onClick: () => nav.go("sponsors") },
    { label: "E-Cell Problem League", line: "College E-Cells ranked by confirmed outcomes and problems answered — never by signups.", onClick: () => nav.go("league") },
    { label: "Help Leaderboard", line: "Members ranked by help that ended in real outcomes.", onClick: () => nav.go("leaderboard") },
    { label: "Knowledge Library", line: "Solved problems, written up as answers anyone can read.", onClick: () => nav.go("library") },
    { label: "Check a VPID", line: "See what was checked for any member — and what was not.", onClick: () => nav.go("verify") },
    { label: "Trust Shield", line: "Reports and their status: Received → Under review → Resolved.", onClick: () => nav.go("trust") },
    { label: "Partners", line: "GoDaddy, Razorpay, HubSpot for Startups and E-Cell MESWCOE — benefits as per partner terms.", onClick: () => nav.go("partners") },
  ];
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead kicker="More" title="More" sub="Everything else on VeriPeers, in plain words." />
      <div className="space-y-2.5">
        {rows.map((r) => (
          <button
            key={r.label}
            type="button"
            onClick={r.onClick}
            className="vp-card flex w-full items-center gap-3 p-4 text-left ring-1 ring-[var(--border)]"
            aria-label={r.label}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-[var(--navy)]">{r.label}</span>
              <span className="mt-0.5 block text-sm text-[var(--dim)]">{r.line}</span>
            </span>
            <span className="text-lg font-bold text-[var(--navy)]" aria-hidden>→</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Auth (edit v6 — REGISTRATION + VERIFICATION WIZARD, brief §B).
 *  Sign-up is 3 steps, one thing per step:
 *    Step 1 · Your account — name, email, password, role, city.
 *    Step 2 · About you — sector, college/company, what you need (or what
 *             you can help with), skills, a short bio.
 *    Step 3 · Verification — the checklist of what this app records. The
 *             email code here is SIMULATED in this demo build (any 6
 *             digits) and the page says so. A document/registry reference
 *             the member types is recorded for MANUAL review — the app
 *             never claims MCA/DPIIT auto-verification, and the receipt
 *             on the dashboard + Verify page shows exactly that, plus the
 *             NOT-checked list. Submitting mints the VPID with status
 *             "Verification recorded — under review".
 *  Sign-in stays one small form. Demo accounts are listed below it. */
function AuthView({ nav, onSignedIn }: { nav: Nav; onSignedIn: (m: Member) => void }) {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<(typeof ROLES)[number]>("Founder");
  const [headline, setHeadline] = useState("");
  const [sector, setSector] = useState(SECTORS[0] ?? "SaaS");
  const [city, setCity] = useState(CITIES[0] ?? "Pune");
  const [bio, setBio] = useState("");
  const [skills, setSkills] = useState("");
  // Wizard step 2/3 fields (edit v6).
  const [affiliation, setAffiliation] = useState("");
  const [needText, setNeedText] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [docRef, setDocRef] = useState("");
  const [error, setError] = useState("");
  // Age confirmation (safety v2): "I am 18 or older". Unticking it makes
  // the account a Young Mentee account (the server forces role Mentee).
  const [isAdult, setIsAdult] = useState(true);
  // CONSENT (§15, business ethics): the step-3 tick box. It starts
  // UNTICKED — no pre-ticked boxes anywhere on VeriPeers — and sign-up
  // is refused (here and on the server) until the member ticks it.
  const [consent, setConsent] = useState(false);
  // COMMUNITY INVITE CODE (partner edit): optional, step 1. A member of
  // an existing community types the code their admin shared; after
  // sign-up completes, a join request to that Partner Community is
  // already waiting for the admin (server-side, in signUp).
  const [inviteCode, setInviteCode] = useState("");

  const signUp = useMutation({
    mutationFn: async () => api.signUp({
      name, email, password, role, headline, sector, city, bio, skills,
      affiliation, needText, docRef, isAdult, consent, inviteCode,
    }),
    onSuccess: (res) => onSignedIn(res.user),
    onError: (e) => setError(e instanceof Error ? e.message : "Sign-up failed. Try again."),
  });
  const signIn = useMutation({
    mutationFn: async () => api.signIn({ email, password }),
    onSuccess: (res) => onSignedIn(res.user),
    onError: (e) => setError(e instanceof Error ? e.message : "Sign-in failed. Try again."),
  });
  // DEMO SIGN-IN (audit correction): one-tap entry for the seeded demo
  // MEMBER accounts. No demo password is printed anywhere in this
  // client — the server action itself refuses non-demo accounts and
  // always refuses the Admin (staff sign-in needs its real password,
  // which is never published on this page).
  const demoSignIn = useMutation({
    mutationFn: async (demoEmail: string) => api.demoSignIn({ email: demoEmail }),
    onSuccess: (res) => onSignedIn(res.user),
    onError: (e) => setError(e instanceof Error ? e.message : "Demo sign-in failed. Try again."),
  });

  // Per-step checks with plain corrections (server enforces the same).
  const checkStep = (s: number): boolean => {
    if (s === 1) {
      if (name.trim().length < 2) { setError("Please enter your full name."); return false; }
      if (!email.includes("@")) { setError("Please enter a valid email address."); return false; }
      // Strong password rule (safety v2) — the server enforces the same.
      if (password.length < 8) { setError("Password needs at least 8 characters."); return false; }
      if (!/\d/.test(password)) { setError("Password needs at least one number (0–9)."); return false; }
    }
    if (s === 3) {
      if (!/^\d{6}$/.test(emailCode.trim())) { setError("Enter the 6-digit email code (demo: any 6 digits)."); return false; }
      // Consent is required — the correction points at the box itself.
      if (!consent) { setError("Please tick the consent box to finish — it confirms you have read the Privacy Policy, the Terms and the Professional Rules."); return false; }
    }
    setError("");
    return true;
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === "signin") { signIn.mutate(); return; }
    if (step < 3) { if (checkStep(step)) setStep(step + 1); return; }
    if (!checkStep(3)) return;
    signUp.mutate();
  };

  const needLabel = role === "Mentor" ? "What can you help with?" : "What do you need help with?";
  const docLabel = role === "Founder"
    ? "Company / registry reference (optional)"
    : role === "Mentor"
      ? "Employer / credential reference (optional)"
      : "College ID reference (optional)";

  return (
    <div className="mx-auto max-w-md">
      <PageHead
        kicker="Your VeriPeers account"
        title={mode === "signup" ? "Join VeriPeers" : "Welcome back"}
        sub={mode === "signup"
          ? "Three short steps. At the end you get your VPID — your verified ID card on VeriPeers."
          : "Sign in with your email and password."}
      />
      <div className="mb-4 grid grid-cols-2 rounded-lg bg-[var(--navy-soft)] p-1" role="tablist" aria-label="Sign up or sign in">
        {(["signup", "signin"] as const).map((m) => (
          <button
            key={m} type="button" role="tab" aria-selected={mode === m}
            onClick={() => { setMode(m); setError(""); setStep(1); }}
            className={`min-h-10 rounded-md text-sm font-bold ${mode === m ? "bg-[var(--navy)] text-white" : "text-[var(--navy)]"}`}
          >
            {m === "signup" ? "Sign up" : "Sign in"}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="rounded-2xl bg-white p-5 ring-1 ring-[var(--border)]" aria-label={mode === "signup" ? "Sign up form" : "Sign in form"}>
        {mode === "signup" && (
          <StepBar step={step} total={3} label={step === 1 ? "Your account" : step === 2 ? "About you" : "Verification"} />
        )}

        {mode === "signin" && (
          <div className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="a-email">Email</label>
              <input id="a-email" {...FIELDS.signIn.email} className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
            </div>
            <div>
              <label className={labelCls} htmlFor="a-password">Password</label>
              <input id="a-password" {...FIELDS.signIn.password} className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="Your password" />
            </div>
          </div>
        )}

        {mode === "signup" && step === 1 && (
          <div className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="a-name">Full name</label>
              <input id="a-name" {...FIELDS.signUp.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your full name" />
            </div>
            {/* Age confirmation (safety v2): one simple checkbox. Under
                18 → a Young Mentee account with extra safety rules. */}
            <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3 ring-1 ring-[var(--border)]">
              <label className="flex min-h-11 items-start gap-2.5 text-sm font-semibold text-[var(--text)]">
                <input
                  type="checkbox"
                  className="mt-0.5 h-5 w-5 shrink-0"
                  checked={isAdult}
                  onChange={(e) => {
                    setIsAdult(e.target.checked);
                    if (!e.target.checked) setRole("Mentee");
                  }}
                  aria-label="I am 18 or older"
                />
                <span>
                  I am 18 or older
                  <span className="mt-0.5 block text-xs font-medium text-[var(--dim)]">
                    {isAdult
                      ? "Untick this only if you are under 18."
                      : "Under-18 accounts are Young Mentee accounts, so your role is set to Mentee."}
                  </span>
                </span>
              </label>
              {!isAdult && (
                <p className="mt-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-[13px] leading-relaxed font-semibold text-[var(--gold-deep)]">
                  Young Mentee safety: you can join communities, post problems and book mentor sessions
                  through VeriPeers. For your safety, strangers cannot send you message requests, and
                  1:1 chat is only with a mentor you have a booked session with.
                </p>
              )}
            </div>
            <div>
              <label className={labelCls} htmlFor="a-role">I am joining as a</label>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Choose your role">
                {ROLES.map((r) => (
                  <button
                    key={r} type="button" role="radio" aria-checked={role === r}
                    disabled={!isAdult && r !== "Mentee"}
                    onClick={() => setRole(r)}
                    className={`min-h-11 rounded-lg text-sm font-bold ring-1 ${role === r ? "bg-[var(--navy)] text-white ring-[var(--navy)]" : "bg-white text-[var(--navy)] ring-[var(--border)]"} ${!isAdult && r !== "Mentee" ? "cursor-not-allowed opacity-40" : ""}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-[var(--dim)]">
                {role === "Founder" && "Founders post problems and create communities."}
                {role === "Mentor" && "Mentors answer problems, run sessions and create communities."}
                {role === "Mentee" && "Mentees ask, learn, join communities and observe Problem Rooms."}
              </p>
            </div>
            <div>
              <label className={labelCls} htmlFor="a-email">Email</label>
              <input id="a-email" {...FIELDS.signUp.email} className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
            </div>
            <div>
              <label className={labelCls} htmlFor="a-password">Password</label>
              <input id="a-password" {...FIELDS.signUp.password} className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters, with a number" aria-describedby="a-password-note" />
              <p id="a-password-note" className="mt-1 text-xs text-[var(--dim)]">At least 8 characters and at least one number (0–9).</p>
            </div>
            <div>
              <label className={labelCls} htmlFor="a-city">City</label>
              <select id="a-city" className={inputCls} value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {/* Community invite code (partner edit): how a community
                admin's members arrive already connected to their
                community — the request is sent when sign-up finishes. */}
            <div>
              <label className={labelCls} htmlFor="a-invite">Community invite code (if you have one)</label>
              <input
                id="a-invite" {...FIELDS.signUp.inviteCode} className={inputCls}
                value={inviteCode} onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="VP-XXXXXX-XXXX" autoComplete="off" aria-describedby="a-invite-note"
              />
              <p id="a-invite-note" className="mt-1 text-xs text-[var(--dim)]">
                If your existing community (a founders club, meetup group, E-Cell…) is on VeriPeers, your admin has a code.
                With it, your request to join that community is sent as soon as you finish signing up.
              </p>
            </div>
          </div>
        )}

        {mode === "signup" && step === 2 && (
          <div className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="a-sector">Sector</label>
              <select id="a-sector" className={inputCls} value={sector} onChange={(e) => setSector(e.target.value)}>
                {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="a-affiliation">{role === "Mentee" ? "College" : "Company / organisation"}</label>
              <input id="a-affiliation" {...FIELDS.signUp.affiliation} className={inputCls} value={affiliation} onChange={(e) => setAffiliation(e.target.value)} placeholder={role === "Mentee" ? "e.g. COEP Tech University, Pune" : "e.g. My Startup Pvt Ltd"} />
            </div>
            <div>
              <label className={labelCls} htmlFor="a-headline">One line about you</label>
              <input id="a-headline" {...FIELDS.signUp.headline} className={inputCls} value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="e.g. Founder, logistics SaaS for transporters" />
            </div>
            <div>
              <label className={labelCls} htmlFor="a-need">{needLabel}</label>
              <textarea id="a-need" {...FIELDS.signUp.needText} className={inputCls} rows={3} value={needText} onChange={(e) => setNeedText(e.target.value)} placeholder={role === "Mentor" ? "e.g. GST filing and first customers for early startups" : "e.g. My first GST filing, and finding a co-founder"} />
            </div>
            <div>
              <label className={labelCls} htmlFor="a-skills">Skills / topics</label>
              <input id="a-skills" {...FIELDS.signUp.skills} className={inputCls} value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="e.g. GST filing, first customers, hiring" />
            </div>
            <div>
              <label className={labelCls} htmlFor="a-bio">Short bio (optional)</label>
              <textarea id="a-bio" {...FIELDS.signUp.bio} className={inputCls} rows={2} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Two or three lines is enough." />
            </div>
            {/* Profile visibility default, stated at sign-up (safety v2):
                Public for Founders/Mentors, Members only for Mentees —
                changeable any time in the dashboard. */}
            <p className="rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-[13px] leading-relaxed text-[var(--navy)]">
              Your profile visibility starts as <strong>{role === "Mentee" ? "“Members only”" : "“Public”"}</strong>
              {role === "Mentee"
                ? " — signed-in members see your full profile; the public sees only your initials, role, city and verification receipt."
                : " — anyone can see your public VPID page."}{" "}
              You can change this any time in your dashboard, under “Privacy &amp; security”. Message requests
              start as “Verified members only”.
            </p>
          </div>
        )}

        {mode === "signup" && step === 3 && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-[var(--text)]">
              Last step. We record what you give us below. A person reviews it — nothing here is
              auto-checked against MCA, DPIIT or any government record, and your receipt will say so.
            </p>
            <div>
              <label className={labelCls} htmlFor="a-code">Email code</label>
              <input id="a-code" className={inputCls} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" aria-describedby="a-code-note" />
              <p id="a-code-note" className="mt-1 text-xs text-[var(--dim)]">We sent a 6-digit code to {email || "your email"}. Demo build: the code is simulated — enter any 6 digits.</p>
            </div>
            <div>
              <label className={labelCls} htmlFor="a-docref">{docLabel}</label>
              <input id="a-docref" {...FIELDS.signUp.docRef} className={inputCls} value={docRef} onChange={(e) => setDocRef(e.target.value)} placeholder="Type the reference exactly as on your document" aria-describedby="a-doc-note" />
              <p id="a-doc-note" className="mt-1 text-xs text-[var(--dim)]">Recorded for manual review. It is NOT auto-verified — your receipt will show it as “recorded, manual review”.</p>
            </div>
            {/* The checklist the member is agreeing to — the same lists the
                server stores and the public receipt shows. */}
            <div className="rounded-xl bg-[var(--surface-2)] p-3.5 ring-1 ring-[var(--border)]">
              <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">What will be recorded</p>
              <ul className="mt-1.5 space-y-1 text-[13px] text-[var(--text)]">
                <li>✓ Email code entered</li>
                <li>✓ Name, role, city and profile details — as you typed them</li>
                {docRef.trim() && <li>✓ {docLabel.replace(" (optional)", "")} — recorded, manual review</li>}
              </ul>
              <p className="mt-2.5 text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">What is NOT checked</p>
              <ul className="mt-1.5 space-y-1 text-[13px] text-[var(--dim)]">
                <li>— Government ID document</li>
                <li>— MCA / company registry status</li>
                <li>— DPIIT / Startup India recognition</li>
                <li>— Degrees or employer confirmation</li>
              </ul>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--dim)]">
                After this step your status is “Verification recorded — under review” until the review is done.
                Your full receipt is on your dashboard and on the public VPID page.
              </p>
            </div>
            {/* CONSENT (§15): one plain line, links to the three documents,
                and a required tick box that starts UNTICKED. The server
                refuses sign-up without it (signUp consent field). */}
            <div className="rounded-xl bg-[var(--navy-soft)] px-3.5 py-3 ring-1 ring-[var(--border)]">
              <label className="flex min-h-11 items-start gap-2.5 text-sm font-semibold text-[var(--text)]">
                <input
                  type="checkbox"
                  className="mt-0.5 h-5 w-5 shrink-0"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  aria-label="I agree to the Privacy Policy, Terms of Use and Professional Rules"
                />
                <span>
                  I agree to the{" "}
                  <button type="button" onClick={() => nav.go("privacy")} className="font-bold text-[var(--navy)] underline underline-offset-2">Privacy Policy</button>, the{" "}
                  <button type="button" onClick={() => nav.go("terms")} className="font-bold text-[var(--navy)] underline underline-offset-2">Terms of Use</button> and the{" "}
                  <button type="button" onClick={() => nav.go("rules")} className="font-bold text-[var(--navy)] underline underline-offset-2">Professional Rules</button>.
                  <span className="mt-0.5 block text-xs font-medium text-[var(--dim)]">
                    In short: we record what you declare for review, we never sell your data, and this is a
                    professional network — no spam, no abuse, no scams. You can delete your account and
                    your data at any time from your dashboard.
                  </span>
                </span>
              </label>
            </div>
          </div>
        )}

        {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--bad)]">{error}</p>}
        <div className="mt-4 flex gap-2">
          {mode === "signup" && step > 1 && (
            <button type="button" onClick={() => { setStep(step - 1); setError(""); }} className="btn btn-soft flex-1">Back</button>
          )}
          {mode === "signin" ? (
            <button type="submit" disabled={signIn.isPending} className="btn btn-primary flex-1">
              {signIn.isPending ? "Signing in…" : "Sign in"}
            </button>
          ) : step < 3 ? (
            <button type="submit" className="btn btn-primary flex-1">Next</button>
          ) : (
            <button type="submit" disabled={signUp.isPending} className="btn btn-primary flex-1">
              {signUp.isPending ? "Creating your VPID…" : "Finish — get my VPID"}
            </button>
          )}
        </div>
      </form>
      <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
        <p className="text-xs font-bold tracking-wide text-[var(--navy)] uppercase">Try a demo account</p>
        <p className="mt-1 text-sm text-[var(--dim)]">
          One tap signs you into a seeded demo account so you can test every flow — no password
          needed, and no password is published here. Demo accounts hold demo data only.
        </p>
        <div className="mt-2.5 flex flex-col gap-2">
          {[
            { email: "aarav@demo.veripeers.in", label: "Sign in as Aarav — Founder (Pune, SaaS)" },
            { email: "priya@demo.veripeers.in", label: "Sign in as Priya — Mentor (Bengaluru, FinTech)" },
            { email: "rohan@demo.veripeers.in", label: "Sign in as Rohan — Mentee (Delhi, EdTech)" },
          ].map((d) => (
            <button
              key={d.email} type="button" disabled={demoSignIn.isPending}
              onClick={() => demoSignIn.mutate(d.email)}
              className="btn btn-soft w-full justify-start"
              aria-label={d.label}
            >
              {d.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
          The demo staff (Admin) account is deliberately not listed here: staff sign-in always
          needs its real password, which is never published on this page. All demo accounts —
          members and staff — are removed before any public launch.
        </p>
      </div>
    </div>
  );
}

/** MY PARTNER COMMUNITY (partner edit) — the Community Partner Admin's
 *  tools for ONE partner community, rendered inside the dashboard: real
 *  counts only, the invite kit (code + copy buttons + the ready WhatsApp
 *  text), the approval queue, the intake switch, an announcement
 *  composer, the identity (About) editor, and the member-list export.
 *  Every number and row comes from getPartnerAdmin, which is admin-only
 *  on the server — a non-admin never sees this data. */
/** VERIFIED COMMUNITY SEAL (magnet edit) — the public seal page for a
 *  Partner Community: the community-equivalent of the VPID Verify page.
 *  The Director links it from their own website and WhatsApp description.
 *  Founder's rule: the member count is ALWAYS the exact real count —
 *  this page counts it live and says so. */
function SealView({ nav, communityId }: { nav: Nav; communityId: number }) {
  const seal = useQuery({
    queryKey: ["community-seal", communityId],
    queryFn: () => api.getCommunitySeal({ communityId }),
  });
  if (seal.isPending) return <EmptyState text="Loading the seal…" />;
  const d = seal.data;
  if (!d || !d.found || !d.community) {
    return (
      <div>
        <button type="button" onClick={() => nav.go("communities")} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← All communities</button>
        <EmptyState text="We could not find a Verified Community Seal for this community. Seals exist for Partner Communities — a community gets one when its own Director brings it to VeriPeers." />
      </div>
    );
  }
  const c = d.community;
  const sealText = `${c.name} is a Verified Community on VeriPeers — ${d.memberCount} verified members, directed by ${d.director?.name ?? "its Director"} (${d.director?.vpid ?? ""}).`;
  return (
    <div>
      <button type="button" onClick={() => nav.openCommunity(c.id)} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">← Back to {c.name}</button>
      <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-[var(--border)]">
        <div className="h-2 bg-gradient-to-r from-[var(--navy)] via-[var(--accent-2)] to-[var(--navy)]" />
        <div className="p-5 sm:p-6">
          <div className="flex flex-col items-start gap-5 sm:flex-row">
            {/* The seal mark: a gold ring — the community's trust mark,
                designed to be recognised at small sizes anywhere. */}
            <div className="flex h-28 w-28 shrink-0 flex-col items-center justify-center rounded-full bg-[var(--navy)] text-center ring-4 ring-[var(--accent-2)]" aria-label="Verified Community seal">
              <span className="text-xl text-[var(--accent-2)]" aria-hidden="true">★</span>
              <span className="px-2 text-[9px] font-extrabold tracking-[0.14em] text-white uppercase">Verified Community</span>
              <span className="text-[9px] font-semibold text-white/70">VeriPeers</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <PartnerBadge />
                {c.isFoundingPartner && <FoundingTag />}
                <TrackTag track={c.track} />
                {c.isDemo && <DemoTag />}
              </div>
              <h1 className="mt-2 text-3xl font-extrabold text-[var(--navy)]">{c.name}</h1>
              <p className="text-xs font-semibold tracking-wide text-[var(--dim)] uppercase">Hosted on VeriPeers</p>
              <p className="mt-2 text-sm text-[var(--dim)]">{c.description}</p>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <StatBox label="Members — exact count" value={String(d.memberCount)} />
                <StatBox label="Verified members" value={`${d.verifiedMemberCount} (${d.pctVerified}%)`} />
                <StatBox label="Founded" value={c.foundedYear ? String(c.foundedYear) : "—"} />
                <StatBox label="On VeriPeers since" value={fmtDate(c.joinedVeriPeersAt)} />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                The member count on this seal is the exact number of members in this community right now — counted live
                from its real member list, never a range and never rounded up. A small community's strength here is that
                every member is a verified real person.
              </p>
            </div>
          </div>

          {d.director && (
            <div className="mt-5 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-2)] px-4 py-3 ring-1 ring-[var(--border)]">
              <Initials name={d.director.name} size={36} />
              <p className="min-w-0 flex-1 text-sm">
                Directed by <span className="font-bold text-[var(--navy)]">{d.director.name}</span> <VerifiedTick name={d.director.name} />{" "}
                <DirectorBadge communityName={c.name} />
                <span className="block text-[var(--dim)]">{d.director.role} · {d.director.vpid} · identity verified by VeriPeers — check it on the Verify page</span>
              </p>
              <button type="button" onClick={() => nav.verifyVpid(d.director!.vpid)} className="btn btn-soft btn-sm" aria-label={`Verify ${d.director.name}'s VPID`}>
                Verify the Director
              </button>
            </div>
          )}

          <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
            <StatBox label="Problems answered by members" value={String(d.activity.problemsAnswered)} />
            <StatBox label="Outcomes confirmed" value={String(d.activity.outcomesConfirmed)} />
            <StatBox label="Clinics held" value={String(d.activity.clinicsHeld)} />
          </div>

          {d.chapters.length > 0 && (
            <div className="mt-5">
              <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Chapters ({d.chapterCount})</p>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {d.chapters.map((ch) => (
                  <li key={ch.name} className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5 text-sm ring-1 ring-[var(--border)]">
                    <span className="font-bold text-[var(--navy)]">{ch.name}</span>
                    <span className="text-[var(--dim)]"> · {ch.city} · {ch.memberCount} member{ch.memberCount === 1 ? "" : "s"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {c.aboutText && (
            <div className="mt-5 rounded-xl bg-[var(--surface-2)] px-4 py-3 ring-1 ring-[var(--border)]">
              <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">About this community{c.partnerCity ? ` · ${c.partnerCity}` : ""}</p>
              <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-[var(--text)]">{c.aboutText}</p>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={() => nav.openCommunity(c.id)} className="btn btn-primary">Visit the community</button>
            <button
              type="button" className="btn btn-soft"
              aria-label="Copy the seal text to share"
              onClick={() => {
                void copyText(sealText).then((ok) => nav.toast(ok ? "Seal text copied — the Director can paste it on the community's website or WhatsApp description." : "Copy did not work on this device — long-press the text to copy it."));
              }}
            >
              Copy seal text
            </button>
            {c.sponsorOptIn && (
              <button type="button" onClick={() => nav.go("sponsors")} className="btn btn-outline" aria-label="Sponsor this community">
                Sponsor this community
              </button>
            )}
          </div>
          {c.isDemo && (
            <p className="mt-3 text-xs font-semibold text-[var(--gold-deep)]">
              This is a demo Partner Community's seal, shown so you can see exactly what a real community's seal looks like. Real communities appear here only when their own Director creates them.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

type SponsorDeal = ApiResponse<typeof api, "listSponsorships">["outgoing"][number];

/** One sponsorship deal card — the pipeline state, the printed 90/10
 *  split, and the action that belongs to the viewer's side of it. */
function SponsorshipCard({ deal, perspective, user, nav }: { deal: SponsorDeal; perspective: "incoming" | "outgoing"; user: Member; nav: Nav }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [counter, setCounter] = useState("");
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["sponsorships", user.userId] });
    void queryClient.invalidateQueries({ queryKey: ["partner-admin"] });
    void queryClient.invalidateQueries({ queryKey: ["sponsor-directory", user.userId] });
  };
  const decide = useMutation({
    mutationFn: async (args: { decision: "accepted" | "rejected" | "counter"; counterAmountInr?: number }) =>
      api.decideSponsorship({ userId: user.userId, proposalId: deal.id, ...args }),
    onSuccess: (_res, args) => {
      invalidate();
      nav.toast(args.decision === "accepted" ? "Accepted — the sponsor has been notified with the full split." : args.decision === "counter" ? "Counter sent — the sponsor decides now." : "Proposal rejected. The sponsor was told, politely.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save that decision."),
  });
  const respondCounter = useMutation({
    mutationFn: async (decision: "accepted" | "declined") => api.respondToSponsorshipCounter({ userId: user.userId, proposalId: deal.id, decision }),
    onSuccess: (_res, decision) => {
      invalidate();
      nav.toast(decision === "accepted" ? "Counter accepted — the deal is agreed. Pay inside VeriPeers to complete it." : "Counter declined — the proposal is closed.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not answer the counter."),
  });
  const pay = useMutation({
    mutationFn: async () => api.paySponsorship({ userId: user.userId, proposalId: deal.id }),
    onSuccess: () => {
      invalidate();
      nav.toast("Payment recorded inside VeriPeers. The deal completes when both sides confirm delivery.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not record the payment."),
  });
  const confirm = useMutation({
    mutationFn: async () => api.confirmSponsorshipDelivery({ userId: user.userId, proposalId: deal.id }),
    onSuccess: (res) => {
      invalidate();
      nav.toast(res.delivered ? "Delivered and confirmed by both sides — the outcome is recorded." : "Your confirmation is recorded. The deal closes when the other side confirms too.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not confirm delivery."),
  });
  const myConfirmed = perspective === "incoming" ? deal.directorConfirmed : deal.sponsorConfirmed;
  const statusText: Record<string, string> = {
    proposed: "Waiting for the Director's decision",
    countered: perspective === "incoming" ? "You countered — waiting for the sponsor" : "The Director countered — your decision",
    accepted: "Agreed — waiting for the sponsor to pay inside VeriPeers",
    rejected: "Not accepted",
    paid: "Paid — delivery confirmation open",
    delivered: "Delivered — confirmed by both sides",
  };
  return (
    <article className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill status={deal.status === "delivered" || deal.status === "paid" ? "completed" : deal.status === "rejected" ? "declined" : deal.status === "proposed" ? "requested" : "in_progress"} />
        {deal.isDemo && <DemoTag />}
        <span className="text-xs text-[var(--dim)]">{fmtDateTime(deal.createdAt)}</span>
      </div>
      <h3 className="mt-1.5 font-extrabold text-[var(--navy)]">
        {deal.companyName} <span className="font-semibold text-[var(--dim)]">→ {deal.communityName}</span>
      </h3>
      <p className="mt-1 text-sm text-[var(--text)]">{deal.deliverables}</p>
      <p className="mt-1 text-xs text-[var(--dim)]">When: {deal.datesText}</p>
      {deal.sponsor && (
        <p className="mt-1 text-xs text-[var(--dim)]">
          Sponsor: {deal.sponsor.name} · {deal.sponsor.vpid}
        </p>
      )}
      <dl className="mt-2 space-y-1 text-sm">
        <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Proposed</dt><dd className="font-medium">{inr(deal.amountInr)}</dd></div>
        {deal.counterAmountInr != null && (
          <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Director's counter</dt><dd className="font-medium">{inr(deal.counterAmountInr)}</dd></div>
        )}
        {deal.agreedAmountInr != null && (
          <>
            <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Agreed</dt><dd className="font-bold text-[var(--navy)]">{inr(deal.agreedAmountInr)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Community receives (90%)</dt><dd className="font-medium">{inr(deal.communityGetsInr)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">VeriPeers keeps (10%)</dt><dd className="font-medium">{inr(deal.veripeersKeepsInr)}</dd></div>
          </>
        )}
      </dl>
      <p className="mt-2 text-xs font-semibold text-[var(--dim)]">{statusText[deal.status] ?? deal.status}</p>
      {deal.status === "paid" && (
        <p className="mt-1 text-xs text-[var(--dim)]">
          Delivery confirmed: Director {deal.directorConfirmed ? "✓" : "—"} · Sponsor {deal.sponsorConfirmed ? "✓" : "—"} — both sides must confirm, like a Problem Room outcome.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {perspective === "incoming" && deal.status === "proposed" && (
          <>
            <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "accepted" })} className="btn btn-primary btn-sm" aria-label={`Accept the sponsorship from ${deal.companyName}`}>
              Accept {inr(deal.amountInr)}
            </button>
            <span className="flex items-center gap-1.5">
              <label className="sr-only" htmlFor={`counter-${deal.id}`}>Counter amount in rupees</label>
              <input id={`counter-${deal.id}`} {...FIELDS.decideSponsorship.counterAmountInr} className="min-h-10 w-28 rounded-lg px-2 text-sm ring-1 ring-[var(--border)]" placeholder="₹ counter" value={counter} onChange={(e) => setCounter(e.target.value)} />
              <button
                type="button" disabled={decide.isPending || !counter}
                onClick={() => decide.mutate({ decision: "counter", counterAmountInr: Number(counter) })}
                className="btn btn-soft btn-sm" aria-label={`Counter the sponsorship from ${deal.companyName}`}
              >
                Counter
              </button>
            </span>
            <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ decision: "rejected" })} className="btn btn-danger btn-sm" aria-label={`Reject the sponsorship from ${deal.companyName}`}>
              Reject
            </button>
          </>
        )}
        {perspective === "outgoing" && deal.status === "countered" && deal.counterAmountInr != null && (
          <>
            <button type="button" disabled={respondCounter.isPending} onClick={() => respondCounter.mutate("accepted")} className="btn btn-primary btn-sm" aria-label={`Accept the Director's counter of ${deal.counterAmountInr} rupees`}>
              Accept counter — {inr(deal.counterAmountInr)}
            </button>
            <button type="button" disabled={respondCounter.isPending} onClick={() => respondCounter.mutate("declined")} className="btn btn-danger btn-sm">
              Decline counter
            </button>
          </>
        )}
        {perspective === "outgoing" && deal.status === "accepted" && deal.agreedAmountInr != null && (
          <button type="button" disabled={pay.isPending} onClick={() => pay.mutate()} className="btn btn-primary btn-sm" aria-label={`Pay ${deal.agreedAmountInr} rupees for the sponsorship of ${deal.communityName}`}>
            Pay {inr(deal.agreedAmountInr)} inside VeriPeers
          </button>
        )}
        {deal.status === "paid" && !myConfirmed && (
          <button type="button" disabled={confirm.isPending} onClick={() => confirm.mutate()} className="btn btn-primary btn-sm" aria-label="Confirm delivery of this sponsorship">
            Confirm delivery
          </button>
        )}
        {deal.status === "paid" && myConfirmed && (
          <span className="self-center text-sm font-semibold text-[var(--navy)]">You confirmed — waiting for the other side.</span>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">{error}</p>}
    </article>
  );
}

/** SPONSORSHIP MARKETPLACE (magnet edit) — sponsors browse OPTED-IN
 *  Partner Communities by verified numbers and propose; Directors decide.
 *  Honesty rule (founder's design): VeriPeers markets the CAPABILITY —
 *  it never promises a community that sponsors will come. Below the
 *  marketplace: my deals (both sides) and, for Directors who unlocked
 *  the 50-member milestone, the SPONSOR DIRECTORY — real sponsor
 *  companies from this platform's own sponsorship records. */
function SponsorsView({ nav, user }: { nav: Nav; user: Member | null }) {
  const market = useQuery({ queryKey: ["sponsor-marketplace"], queryFn: () => api.listSponsorMarketplace({}) });
  const mine = useQuery({
    queryKey: ["sponsorships", user?.userId ?? 0],
    queryFn: () => api.listSponsorships({ userId: user!.userId }),
    enabled: !!user,
  });
  const directory = useQuery({
    queryKey: ["sponsor-directory", user?.userId ?? 0],
    queryFn: () => api.listSponsorDirectory({ userId: user!.userId }),
    enabled: !!user,
  });
  const [formFor, setFormFor] = useState<number | null>(null);
  const [company, setCompany] = useState("");
  const [amount, setAmount] = useState(10000);
  const [deliverables, setDeliverables] = useState("");
  const [datesText, setDatesText] = useState("");
  const [formError, setFormError] = useState("");
  const queryClient = useQueryClient();
  const propose = useMutation({
    mutationFn: async (communityId: number) => {
      if (!user) throw new Error("Sign in first.");
      return api.createSponsorshipProposal({ userId: user.userId, communityId, companyName: company, amountInr: amount, deliverables, datesText });
    },
    onSuccess: () => {
      setFormFor(null); setCompany(""); setDeliverables(""); setDatesText(""); setFormError("");
      void queryClient.invalidateQueries({ queryKey: ["sponsorships", user?.userId] });
      nav.toast("Proposal sent — the community's Director decides. Nothing is public and nothing is owed until they accept.");
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "Could not send the proposal."),
  });

  return (
    <div>
      <PageHead
        kicker="Sponsorship Marketplace"
        title="Sponsor a verified community"
        sub="Communities below opted in themselves. Their member counts are exact and verified — the numbers a WhatsApp group cannot show a sponsor. The community's Director approves or rejects every proposal and negotiates the amount; VeriPeers' share is fixed at 10% and the community keeps 90%. VeriPeers does not promise any community that sponsors will come — this marketplace is the capability, offered honestly."
      />
      {market.isPending && <SkeletonCards count={2} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {(market.data?.communities ?? []).map((c) => (
          <article key={c.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <PartnerBadge />
              {c.isFoundingPartner && <FoundingTag />}
              <TrackTag track={c.track} />
              {c.isDemo && <DemoTag />}
              <MetaChip>{c.sector}</MetaChip>
              {c.partnerCity && <MetaChip>{c.partnerCity}</MetaChip>}
            </div>
            <h3 className="mt-2 text-lg font-extrabold text-[var(--navy)]">{c.name}</h3>
            <p className="text-xs font-semibold text-[var(--dim)]">Hosted on VeriPeers</p>
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Members (exact)</dt><dd className="font-bold text-[var(--navy)]">{c.memberCount}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Verified members</dt><dd className="font-medium">{c.verifiedMemberCount} ({c.pctVerified}%)</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Problems answered by members</dt><dd className="font-medium">{c.problemsAnswered}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Outcomes confirmed</dt><dd className="font-medium">{c.outcomesConfirmed}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Clinics held</dt><dd className="font-medium">{c.clinicsHeld}</dd></div>
              {c.chapterCount > 0 && (
                <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">City chapters</dt><dd className="font-medium">{c.chapterCount}</dd></div>
              )}
            </dl>
            <p className="mt-2 text-xs text-[var(--dim)]">Director: {c.directorName} · {c.directorVpid}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => nav.openSeal(c.id)} className="btn btn-soft btn-sm" aria-label={`View the Verified Community Seal for ${c.name}`}>
                View Seal
              </button>
              {user?.role === "Founder" && formFor !== c.id && (
                <button type="button" onClick={() => { setFormFor(c.id); setFormError(""); }} className="btn btn-primary btn-sm" aria-label={`Propose a sponsorship to ${c.name}`}>
                  Propose sponsorship
                </button>
              )}
            </div>
            {user?.role !== "Founder" && (
              <p className="mt-2 text-xs text-[var(--dim)]">
                {user ? "Sponsorship proposals come from Founder accounts — a sponsor is a company, verified like a founder." : "Sign in with a Founder account to propose a sponsorship."}
              </p>
            )}
            {formFor === c.id && user?.role === "Founder" && (
              <form
                className="mt-3 space-y-2 border-t border-dashed border-[var(--border)] pt-3"
                aria-label={`Propose a sponsorship to ${c.name}`}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (company.trim().length < 2) { setFormError("Name your company."); return; }
                  if (deliverables.trim().length < 10) { setFormError("Say what you are asking for (logo, speaking slot, demo table…) in a sentence."); return; }
                  if (datesText.trim().length < 3) { setFormError("Say when — which meetup or dates?"); return; }
                  setFormError("");
                  propose.mutate(c.id);
                }}
              >
                <div>
                  <label className={labelCls} htmlFor={`sp-company-${c.id}`}>Your company</label>
                  <input id={`sp-company-${c.id}`} {...FIELDS.createSponsorshipProposal.companyName} className={inputCls} value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Company name as it should appear" />
                </div>
                <div>
                  <label className={labelCls} htmlFor={`sp-amount-${c.id}`}>Amount you propose (₹)</label>
                  <input id={`sp-amount-${c.id}`} {...FIELDS.createSponsorshipProposal.amountInr} className={inputCls} type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
                  <p className="mt-1 text-xs text-[var(--dim)]">If the Director accepts: the community receives {inr(Math.round(amount * 0.9))} (90%), VeriPeers keeps {inr(amount - Math.round(amount * 0.9))} (10%). The Director may counter — you decide then.</p>
                </div>
                <div>
                  <label className={labelCls} htmlFor={`sp-deliv-${c.id}`}>What you are asking for</label>
                  <textarea id={`sp-deliv-${c.id}`} {...FIELDS.createSponsorshipProposal.deliverables} className={inputCls} rows={2} value={deliverables} onChange={(e) => setDeliverables(e.target.value)} placeholder="Logo on the meetup banner, a 10-minute demo slot, a table at demo day…" />
                </div>
                <div>
                  <label className={labelCls} htmlFor={`sp-dates-${c.id}`}>When</label>
                  <input id={`sp-dates-${c.id}`} {...FIELDS.createSponsorshipProposal.datesText} className={inputCls} value={datesText} onChange={(e) => setDatesText(e.target.value)} placeholder="e.g. The next two monthly meetups" />
                </div>
                {formError && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{formError}</p>}
                <div className="flex gap-2">
                  <button type="submit" disabled={propose.isPending} className="btn btn-primary btn-sm">
                    {propose.isPending ? "Sending…" : "Send proposal to the Director"}
                  </button>
                  <button type="button" onClick={() => setFormFor(null)} className="btn btn-ghost btn-sm">Cancel</button>
                </div>
              </form>
            )}
          </article>
        ))}
      </div>
      {market.data && market.data.communities.length === 0 && (
        <EmptyState text="No community has opted into the Marketplace yet. A Director opts in from their Director tools — a community is never listed here without its Director's choice." />
      )}

      {user && mine.data && (mine.data.outgoing.length > 0 || mine.data.incoming.length > 0) && (
        <section className="mt-6" aria-label="My sponsorships">
          <SectionTitle sub="Every deal you are part of — as a sponsor, or as the Director of the community being sponsored. Decisions for incoming proposals also live in your Director tools.">
            My sponsorships
          </SectionTitle>
          <div className="space-y-3">
            {mine.data.incoming.map((d) => <SponsorshipCard key={`in-${d.id}`} deal={d} perspective="incoming" user={user} nav={nav} />)}
            {mine.data.outgoing.map((d) => <SponsorshipCard key={`out-${d.id}`} deal={d} perspective="outgoing" user={user} nav={nav} />)}
          </div>
        </section>
      )}

      {/* SPONSOR DIRECTORY (milestone tier 1): Premium Badge holders
          whose community reached 50 real members can see the companies
          that actually sponsor on VeriPeers, and approach them. */}
      {user && directory.data && (
        <section className="mt-6" aria-label="Sponsor directory">
          <SectionTitle sub="For Premium Badge holders: the companies that sponsor communities on VeriPeers, so you can approach them for yours. Only real sponsorship records from this platform are listed — contact runs through VeriPeers (message the sponsor's VPID), never an email or phone list.">
            Sponsor directory
          </SectionTitle>
          {directory.data.unlocked ? (
            <>
            {/* VeriPeers' partner companies — the sponsor/partner details
                VeriPeers itself provides to Premium Badge holders. Same
                list and wording as the public Partners page. */}
            <p className="mb-2 text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">VeriPeers partners — approach them for your community</p>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              {directory.data.partners.map((pt) => (
                <article key={pt.name} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
                  <h3 className="font-extrabold text-[var(--navy)]">{pt.name}</h3>
                  <p className="text-xs font-bold tracking-wide text-[var(--gold-deep)] uppercase">{pt.category}</p>
                  <p className="mt-1.5 text-sm text-[var(--text)]">{pt.line}</p>
                  <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">{pt.status}</p>
                </article>
              ))}
            </div>
            <p className="mb-2 text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Companies already sponsoring on VeriPeers</p>
            {directory.data.sponsors.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {directory.data.sponsors.map((s) => (
                  <article key={s.companyName} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-extrabold text-[var(--navy)]">{s.companyName}</h3>
                      {s.isDemo && <DemoTag />}
                    </div>
                    <dl className="mt-2 space-y-1 text-sm">
                      <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Deals proposed</dt><dd className="font-medium">{s.dealsProposed}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Deals paid / delivered</dt><dd className="font-medium">{s.dealsPaidOrDelivered}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Total agreed</dt><dd className="font-medium">{inr(s.totalAgreedInr)}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-[var(--dim)]">Communities sponsored</dt><dd className="font-medium">{s.communities.join(", ") || "—"}</dd></div>
                    </dl>
                    {s.contact && (
                      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                        <span className="text-[var(--dim)]">Contact on VeriPeers: {s.contact.name} · {s.contact.vpid}</span>
                        <button type="button" onClick={() => nav.openChatWith(s.contact!.userId)} className="btn btn-soft btn-sm" aria-label={`Message ${s.contact.name} about sponsorship`}>
                          Message
                        </button>
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState text="No sponsor has completed a deal on VeriPeers yet — this part of the directory fills from real sponsorship records as they happen." />
            )}
            </>
          ) : (
            <p className="rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-sm font-semibold text-[var(--gold-deep)]">
              Locked — the sponsor directory unlocks when your community reaches 50 members. Your largest community has {directory.data.memberCount} right now. Grow it with your invite code; the unlock is counted from real members only.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

/** E-CELL PROBLEM LEAGUE (magnet edit) — E-Cell Partner Communities
 *  ranked by CONFIRMED OUTCOMES and problems answered by their members.
 *  Never by raw signups: a league a college can respect, built only from
 *  records the outcome graph already proves. */
function LeagueView({ nav }: { nav: Nav }) {
  const league = useQuery({ queryKey: ["ecell-league"], queryFn: () => api.getEcellLeague({}) });
  return (
    <div>
      <PageHead
        kicker="E-Cell Problem League"
        title="E-Cell Problem League"
        sub="College Entrepreneurship Cells on VeriPeers, ranked by what their members actually did: confirmed outcomes first, then problems answered. Signups alone never move a college up this table — that is deliberate."
      />
      {league.isPending && <SkeletonCards count={2} />}
      <div className="space-y-3">
        {(league.data?.entries ?? []).map((e, i) => (
          <article key={e.communityId} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--navy)] text-sm font-extrabold text-white" aria-label={`Rank ${i + 1}`}>
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-1.5 font-extrabold text-[var(--navy)]">
                {e.name}
                {e.isDemo && <DemoTag />}
              </p>
              <p className="text-xs text-[var(--dim)]">{e.partnerCity} · {e.memberCount} members · {e.verifiedMemberCount} verified</p>
            </div>
            <div className="flex gap-4 text-center">
              <div>
                <p className="tnum text-lg font-extrabold text-[var(--navy)]">{e.outcomesConfirmed}</p>
                <p className="text-[11px] font-semibold text-[var(--dim)] uppercase">Outcomes</p>
              </div>
              <div>
                <p className="tnum text-lg font-extrabold text-[var(--navy)]">{e.problemsAnswered}</p>
                <p className="text-[11px] font-semibold text-[var(--dim)] uppercase">Answered</p>
              </div>
              <div>
                <p className="tnum text-lg font-extrabold text-[var(--navy)]">{e.clinicsHeld}</p>
                <p className="text-[11px] font-semibold text-[var(--dim)] uppercase">Clinics</p>
              </div>
            </div>
            <button type="button" onClick={() => nav.openCommunity(e.communityId)} className="btn btn-soft btn-sm" aria-label={`Open ${e.name}`}>
              Open
            </button>
          </article>
        ))}
      </div>
      {league.data && league.data.entries.length === 0 && (
        <EmptyState
          text="No E-Cell has joined yet. An E-Cell joins when its own lead creates it here as an E-Cell Community — nothing is pre-listed."
          action={{ label: "Create a community", onClick: () => nav.go("communities") }}
        />
      )}
      <p className="mt-4 rounded-lg bg-[var(--navy-soft)] px-3 py-2 text-sm text-[var(--navy)]">
        Student organisers earn the other half of this system: clinics they organise and problems they answer are recorded on
        their own VPIDs — a checkable record a certificate PDF cannot give. E-Cell leads hold the Premium Badge as their
        community's Director, exactly like a founders-club admin.
      </p>
    </div>
  );
}

function PartnerAdminPanel({ nav, user, communityId }: { nav: Nav; user: Member; communityId: number }) {
  const queryClient = useQueryClient();
  const panel = useQuery({
    queryKey: ["partner-admin", communityId, user.userId],
    queryFn: () => api.getPartnerAdmin({ userId: user.userId, communityId }),
  });
  const safety = useQuery({
    queryKey: ["my-safety", user.userId],
    queryFn: () => api.getMySafety({ userId: user.userId }),
  });
  // MAGNET tools (this edit): member list with userIds (for chapter-lead
  // and moderator picks), the sponsorship inbox, and community earnings.
  const detail = useQuery({
    queryKey: ["community", communityId, user.userId],
    queryFn: () => api.getCommunity({ communityId, userId: user.userId }),
  });
  const deals = useQuery({
    queryKey: ["sponsorships", user.userId],
    queryFn: () => api.listSponsorships({ userId: user.userId }),
  });
  const fund = useQuery({
    queryKey: ["community-fund", communityId, user.userId],
    queryFn: () => api.getCommunityFund({ userId: user.userId, communityId }),
  });
  const [chapterName, setChapterName] = useState("");
  const [chapterCity, setChapterCity] = useState("Pune");
  const [leadPick, setLeadPick] = useState<Record<number, number | "">>({});
  const [modPick, setModPick] = useState<number | "">("");
  const [modChapter, setModChapter] = useState<number | "">("");
  const [withdrawAmt, setWithdrawAmt] = useState("");
  const [withdrawNote, setWithdrawNote] = useState("");
  const [error, setError] = useState("");
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [pledgeTicked, setPledgeTicked] = useState(false);
  const [aboutText, setAboutText] = useState("");
  const [aboutCity, setAboutCity] = useState("");
  const [aboutInit, setAboutInit] = useState(false);
  useEffect(() => {
    if (panel.data && !aboutInit) {
      setAboutText(panel.data.aboutText);
      setAboutCity(panel.data.partnerCity || (CITIES[0] ?? "Pune"));
      setAboutInit(true);
    }
  }, [panel.data, aboutInit]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["partner-admin", communityId] });
    void queryClient.invalidateQueries({ queryKey: ["community", communityId] });
    void queryClient.invalidateQueries({ queryKey: ["community-posts", communityId] });
    void queryClient.invalidateQueries({ queryKey: ["communities"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard", user.userId] });
  };
  const decide = useMutation({
    mutationFn: async (args: { requestId: number; decision: "approved" | "rejected" }) =>
      api.decideJoinRequest({ userId: user.userId, requestId: args.requestId, decision: args.decision }),
    onSuccess: (_res, args) => {
      invalidate();
      nav.toast(args.decision === "approved" ? "Approved — they are a member now and got a welcome notification." : "Request rejected. The member was told, politely.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not decide that request."),
  });
  const regen = useMutation({
    mutationFn: async () => api.regenerateInviteCode({ userId: user.userId, communityId }),
    onSuccess: (res) => {
      setConfirmRegen(false);
      invalidate();
      nav.toast(`New invite code: ${res.inviteCode}. The old code has stopped working — share the new one with your members.`);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not regenerate the code."),
  });
  const intake = useMutation({
    mutationFn: async (open: boolean) => api.setCommunityIntake({ userId: user.userId, communityId, open }),
    onSuccess: (res) => {
      invalidate();
      nav.toast(res.intakeOpen ? "Intake is OPEN — new members join instantly." : "Intake is CLOSED — new members join only with your approval.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not change intake."),
  });
  const announce = useMutation({
    mutationFn: async () => {
      if (safety.data && !safety.data.pledgePosts) {
        if (!pledgeTicked) throw new Error("Tick the pledge box first: “I will keep this professional. No spam, no abuse, no scams.”");
        await api.acceptPledge({ userId: user.userId, kind: "posts" });
      }
      return api.postAnnouncement({ userId: user.userId, communityId, body: announcement });
    },
    onSuccess: () => {
      setAnnouncement("");
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["my-safety", user.userId] });
      nav.toast("Announcement posted — every member has been notified.");
    },
    onError: (e) => setError(e instanceof Error ? e.message.replace(/^PLEDGE_REQUIRED: /, "") : "Could not post the announcement."),
  });
  const saveAbout = useMutation({
    mutationFn: async () => api.updatePartnerCommunity({ userId: user.userId, communityId, aboutText, partnerCity: aboutCity }),
    onSuccess: () => {
      invalidate();
      nav.toast("Your community's About block is updated on its page.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save the About block."),
  });
  // --- Magnet mutations: sponsor opt-in, chapters, roles, earnings. ---
  const optIn = useMutation({
    mutationFn: async (optInValue: boolean) => api.setSponsorOptIn({ userId: user.userId, communityId, optIn: optInValue }),
    onSuccess: (res) => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["sponsor-marketplace"] });
      nav.toast(res.sponsorOptIn ? "Your community is now listed in the Sponsorship Marketplace. Sponsors propose; you decide — nothing is public without your approval." : "Removed from the Sponsorship Marketplace. Existing proposals are untouched.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not change the Marketplace listing."),
  });
  const addChapter = useMutation({
    mutationFn: async () => api.createChapter({ userId: user.userId, communityId, name: chapterName, city: chapterCity }),
    onSuccess: () => {
      setChapterName("");
      invalidate();
      nav.toast("Chapter created. Appoint its Chapter Lead below — they run that city, inside your community.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not create the chapter."),
  });
  const setLead = useMutation({
    mutationFn: async (args: { chapterId: number; leadUserId: number | null }) =>
      api.setChapterLead({ userId: user.userId, chapterId: args.chapterId, leadUserId: args.leadUserId }),
    onSuccess: () => {
      invalidate();
      nav.toast("Chapter Lead updated. A Lead approves members and posts announcements for their chapter only — no export, no other chapters, no sponsorships.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not set the Chapter Lead."),
  });
  const setRole = useMutation({
    mutationFn: async (args: { targetUserId: number; role: "Moderator" | "none"; chapterId?: number }) =>
      api.setCommunityRole({ userId: user.userId, communityId, targetUserId: args.targetUserId, role: args.role, ...(args.chapterId ? { chapterId: args.chapterId } : {}) }),
    onSuccess: () => {
      invalidate();
      nav.toast("Community role updated.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update that role."),
  });
  const withdraw = useMutation({
    mutationFn: async () => api.withdrawCommunityFund({ userId: user.userId, communityId, amountInr: Number(withdrawAmt), note: withdrawNote }),
    onSuccess: (res) => {
      setWithdrawAmt(""); setWithdrawNote("");
      void queryClient.invalidateQueries({ queryKey: ["community-fund", communityId] });
      nav.toast(`Withdrawal recorded. ${inr(res.balanceInr)} remains in your community earnings.`);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not record the withdrawal."),
  });

  if (panel.isPending) return <SkeletonCards count={1} />;
  if (panel.isError || !panel.data) return <EmptyState text="These partner tools could not be loaded." />;
  const p = panel.data;
  const exportText = p.exportMembers
    .map((m, i) => `${i + 1}. ${m.name} — ${m.role} — ${m.vpid} — ${m.city} — joined ${fmtDate(m.joinedAt)}`)
    .join("\n");
  const copy = async (text: string, okMsg: string) => {
    const ok = await copyText(text);
    nav.toast(ok ? okMsg : "Copy did not work on this device — long-press the text to copy it.");
  };

  return (
    <article className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)] sm:p-5" aria-label={`Partner tools for ${p.name}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <PartnerBadge />
        {p.isFoundingPartner && <FoundingTag />}
        <DirectorBadge communityName={p.name} />
      </div>
      <h3 className="mt-2 text-lg font-extrabold text-[var(--navy)]">{p.name}</h3>
      <p className="text-xs font-semibold text-[var(--dim)]">Hosted on VeriPeers · You are this community's Director — its real head, carrying the Premium Badge</p>
      <div className="mt-1 flex flex-wrap gap-3">
        <button type="button" onClick={() => nav.openCommunity(communityId)} className="min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">
          Open the community page →
        </button>
        <button type="button" onClick={() => nav.openSeal(communityId)} className="min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">
          View your Verified Community Seal →
        </button>
      </div>

      {/* Real counts only — every number is counted from live rows. */}
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <StatBox label="Members joined" value={String(p.counts.members)} />
        <StatBox label="Joined via invite" value={String(p.counts.joinedViaInvite)} />
        <StatBox label="Requests via invite code" value={String(p.counts.requestsViaInvite)} />
        <StatBox label="Verified members" value={String(p.counts.verifiedMembers)} />
        <StatBox label="Members under review" value={String(p.counts.underReviewMembers)} />
        <StatBox label="Pending join requests" value={String(p.counts.pendingRequests)} />
      </div>

      {/* THE GOLD DIRECTOR CARD: the Premium Badge as a shareable image —
          the same VPID, gold-edged, naming this community. */}
      <div className="mt-4">
        <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Your Premium Badge card — share it anywhere</p>
        <p className="mt-1 text-sm text-[var(--dim)]">
          One identity, two forms: the Premium Badge sits on your VPID everywhere in the app, and this gold card is the
          image you post on LinkedIn or WhatsApp. Your community keeps its own name — this card says so.
        </p>
        <div className="mt-2 max-w-md">
          {p.director && <GoldDirectorCard member={p.director} communityName={p.name} toast={nav.toast} />}
        </div>
      </div>

      {/* MILESTONE PREMIUM ACCESS: real member count → tiered unlocks,
          with the progress bar to the next unlock. */}
      <div className="mt-4 rounded-xl bg-[var(--surface-2)] p-4 ring-1 ring-[var(--border)]">
        <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Premium access — grows with your community</p>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {p.premium.nextAt
            ? <>Your community has <span className="font-bold text-[var(--navy)]">{p.premium.memberCount} members</span>. The next unlock comes at {p.premium.nextAt} — {p.premium.memberCount} of {p.premium.nextAt} there.</>
            : <>Your community has <span className="font-bold text-[var(--navy)]">{p.premium.memberCount} members</span> — every premium tier is unlocked.</>}
        </p>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white ring-1 ring-[var(--border)]" role="progressbar" aria-valuenow={p.premium.progressPct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progress to the next premium unlock: ${p.premium.progressPct}%`}>
          <div className="h-full rounded-full bg-[var(--accent-2)]" style={{ width: `${p.premium.progressPct}%` }} />
        </div>
        <ul className="mt-3 space-y-1.5">
          {p.premium.tiers.map((t) => (
            <li key={t.key} className="flex flex-wrap items-center gap-2 text-sm">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${t.unlocked ? "bg-[var(--ok-bg)] text-[var(--ok)] ring-[var(--ok-ring)]" : "bg-white text-[var(--dim)] ring-[var(--border)]"}`}>
                {t.unlocked ? "Unlocked" : `At ${t.at} members`}
              </span>
              <span className={t.unlocked ? "font-semibold text-[var(--navy)]" : "text-[var(--dim)]"}>{t.label}</span>
            </li>
          ))}
        </ul>
        {p.premium.sponsorDetailsUnlocked && (
          <button type="button" onClick={() => nav.go("sponsors")} className="btn btn-soft btn-sm mt-3" aria-label="Open the sponsor directory">
            Open the sponsor directory →
          </button>
        )}
      </div>

      {/* INVITE KIT: the code, copy buttons, and the ready WhatsApp text.
          This is how the admin onboards THEIR members. */}
      <div className="mt-4 rounded-xl bg-[var(--surface-2)] p-4 ring-1 ring-[var(--border)]">
        <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Invite your members</p>
        <p className="mt-2 flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-white px-3 py-2 font-mono text-lg font-extrabold tracking-wider text-[var(--navy)] ring-1 ring-[var(--border)]">{p.inviteCode}</span>
          <button type="button" onClick={() => void copy(p.inviteCode, "Invite code copied.")} className="btn btn-primary btn-sm" aria-label={`Copy invite code for ${p.name}`}>
            Copy code
          </button>
        </p>
        <p className="mt-3 text-sm text-[var(--text)]">
          Send this to your WhatsApp group or mailing list — members type the code on the Communities page, or while signing up:
        </p>
        <p className="mt-1.5 rounded-lg bg-white px-3 py-2 text-sm text-[var(--text)] ring-1 ring-[var(--border)]">“{p.shareText}”</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => void copy(p.shareText, "Invite message copied — paste it into WhatsApp.")} className="btn btn-soft btn-sm" aria-label="Copy the WhatsApp invite message">
            Copy WhatsApp message
          </button>
          {confirmRegen ? (
            <>
              <span className="self-center text-xs font-semibold text-[var(--bad)]">The old code stops working right away. Sure?</span>
              <button type="button" disabled={regen.isPending} onClick={() => regen.mutate()} className="btn btn-danger btn-sm" aria-label="Confirm — regenerate the invite code">
                Yes, new code
              </button>
              <button type="button" onClick={() => setConfirmRegen(false)} className="btn btn-ghost btn-sm">Keep old code</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmRegen(true)} className="btn btn-ghost btn-sm" aria-label="Regenerate the invite code — the old code stops working">
              Regenerate code
            </button>
          )}
        </div>
      </div>

      {/* INTAKE switch: approval-based (default) or open joining. */}
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[var(--surface-2)] px-4 py-3 ring-1 ring-[var(--border)]">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-bold text-[var(--navy)]">Member intake: {p.intakeOpen ? "Open" : "Approval-based"}</span>
          <span className="block text-xs text-[var(--dim)]">
            {p.intakeOpen
              ? "Anyone in the roles you chose joins instantly. Switch to approval-based any time."
              : "Every new member waits for your approval below. This is the setting that keeps spam out."}
          </span>
        </p>
        <button
          type="button" disabled={intake.isPending}
          onClick={() => intake.mutate(!p.intakeOpen)}
          className="btn btn-primary btn-sm"
          aria-label={p.intakeOpen ? "Close intake — joining by approval" : "Open intake — instant joining"}
        >
          {p.intakeOpen ? "Close intake" : "Open intake"}
        </button>
      </div>

      {/* SPONSORSHIP MARKETPLACE opt-in (magnet edit): the community is
          listed to sponsors only by the Director's choice. */}
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[var(--surface-2)] px-4 py-3 ring-1 ring-[var(--border)]">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-bold text-[var(--navy)]">Sponsorship Marketplace: {p.sponsorOptIn ? "Listed" : "Not listed"}</span>
          <span className="block text-xs text-[var(--dim)]">
            {p.sponsorOptIn
              ? "Sponsors can see your verified member counts and send proposals. You approve, reject or counter every one — VeriPeers takes a fixed 10%, you keep 90%."
              : "List your community so sponsors can find it by its verified numbers. You still decide on every proposal — listing promises nothing and obliges nothing."}
          </span>
        </p>
        <button
          type="button" disabled={optIn.isPending}
          onClick={() => optIn.mutate(!p.sponsorOptIn)}
          className="btn btn-primary btn-sm"
          aria-label={p.sponsorOptIn ? "Remove this community from the Sponsorship Marketplace" : "List this community in the Sponsorship Marketplace"}
        >
          {p.sponsorOptIn ? "Unlist" : "List in Marketplace"}
        </button>
      </div>

      {/* APPROVAL QUEUE. */}
      <div className="mt-4">
        <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Join requests ({p.pending.length})</p>
        {p.pending.length === 0 && (
          <p className="mt-1.5 text-sm text-[var(--dim)]">No one is waiting. Share your invite code to bring your members in.</p>
        )}
        <ul className="mt-2 space-y-2">
          {p.pending.map((r) => (
            <li key={r.requestId} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2.5 ring-1 ring-[var(--border)]">
              <Initials name={r.member.name} size={32} />
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-bold text-[var(--navy)]">{r.member.name}</span>{" "}
                <span className="text-[var(--dim)]">{r.member.role} · {r.member.vpid} · {r.member.city}</span>
                <span className="block text-xs text-[var(--dim)]">
                  Asked {fmtDateTime(r.createdAt)}{r.viaInvite ? " · came via your invite code" : ""}{r.chapterName ? ` · joining the ${r.chapterName}` : ""} · {r.member.verificationStatus}
                </span>
              </p>
              <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ requestId: r.requestId, decision: "approved" })} className="btn btn-primary btn-sm" aria-label={`Approve ${r.member.name}'s request to join ${p.name}`}>
                Approve
              </button>
              <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ requestId: r.requestId, decision: "rejected" })} className="btn btn-danger btn-sm" aria-label={`Reject ${r.member.name}'s request to join ${p.name}`}>
                Reject
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* CHAPTERS manager (magnet edit): the multi-city structure. A
          Chapter Lead runs their own city only. */}
      <div className="mt-4 border-t border-dashed border-[var(--border)] pt-4">
        <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Chapters ({p.chapters.length}) — one community, many cities</p>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Chapters are how a multi-city network lives here: each city has its own Chapter Lead who approves that city's
          members and posts that city's announcements. Leads never see the member export, other chapters, or sponsorships — those stay yours.
        </p>
        <ul className="mt-2 space-y-2">
          {p.chapters.map((ch) => (
            <li key={ch.id} className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5 ring-1 ring-[var(--border)]">
              <p className="text-sm">
                <span className="font-bold text-[var(--navy)]">{ch.name}</span>
                <span className="text-[var(--dim)]"> · {ch.city} · {ch.memberCount} member{ch.memberCount === 1 ? "" : "s"}</span>
                <span className="block text-xs text-[var(--dim)]">
                  Chapter Lead: {ch.lead ? `${ch.lead.name} (${ch.lead.vpid})` : "not appointed yet"}
                </span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`lead-${communityId}-${ch.id}`}>Chapter Lead for {ch.name}</label>
                <select
                  id={`lead-${communityId}-${ch.id}`} className={`${inputCls} max-w-64`}
                  value={leadPick[ch.id] ?? ch.lead?.userId ?? ""}
                  onChange={(e) => setLeadPick((prev) => ({ ...prev, [ch.id]: e.target.value === "" ? "" : Number(e.target.value) }))}
                >
                  <option value="">— no lead —</option>
                  {(detail.data?.members ?? []).map((m) => (
                    <option key={m.userId} value={m.userId}>{m.name} ({m.role})</option>
                  ))}
                </select>
                <button
                  type="button" disabled={setLead.isPending}
                  onClick={() => setLead.mutate({ chapterId: ch.id, leadUserId: leadPick[ch.id] ? Number(leadPick[ch.id]) : null })}
                  className="btn btn-soft btn-sm" aria-label={`Save the Chapter Lead for ${ch.name}`}
                >
                  Save lead
                </button>
              </div>
            </li>
          ))}
          {p.chapters.length === 0 && <li className="text-sm text-[var(--dim)]">No chapters yet — create the first one below.</li>}
        </ul>
        <form
          className="mt-2 flex flex-wrap items-end gap-2"
          aria-label={`Create a chapter in ${p.name}`}
          onSubmit={(e) => {
            e.preventDefault();
            if (chapterName.trim().length < 3) { setError("Give the chapter a name, like “Pune Chapter”."); return; }
            setError("");
            addChapter.mutate();
          }}
        >
          <div className="min-w-44 flex-1">
            <label className={labelCls} htmlFor={`ch-name-${communityId}`}>New chapter name</label>
            <input id={`ch-name-${communityId}`} {...FIELDS.createChapter.name} className={inputCls} value={chapterName} onChange={(e) => setChapterName(e.target.value)} placeholder="e.g. Bengaluru Chapter" />
          </div>
          <div>
            <label className={labelCls} htmlFor={`ch-city-${communityId}`}>City</label>
            <select id={`ch-city-${communityId}`} className={inputCls} value={chapterCity} onChange={(e) => setChapterCity(e.target.value)}>
              {CITIES.map((ct) => <option key={ct} value={ct}>{ct}</option>)}
            </select>
          </div>
          <button type="submit" disabled={addChapter.isPending} className="btn btn-primary btn-sm">
            {addChapter.isPending ? "Creating…" : "Create chapter"}
          </button>
        </form>
      </div>

      {/* ROLES manager (magnet edit): Moderators community-wide, or an
          extra Chapter Lead. Removal of members stays Director-only. */}
      <div className="mt-4 border-t border-dashed border-[var(--border)] pt-4">
        <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Your team — who runs this community</p>
        <ul className="mt-2 space-y-1.5">
          {p.roles.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm ring-1 ring-[var(--border)]">
              <span className="min-w-0 flex-1">
                <span className="font-bold text-[var(--navy)]">{r.member.name}</span>{" "}
                {r.role === "ChapterLead" ? <ChapterLeadBadge chapterName={r.chapterName} /> : <ModeratorBadge />}{" "}
                <span className="text-[var(--dim)]">{r.member.vpid}</span>
              </span>
              <button
                type="button" disabled={setRole.isPending}
                onClick={() => setRole.mutate({ targetUserId: r.member.userId, role: "none" })}
                className="btn btn-ghost btn-sm" aria-label={`Remove ${r.member.name}'s community role`}
              >
                Remove role
              </button>
            </li>
          ))}
          {p.roles.length === 0 && <li className="text-sm text-[var(--dim)]">No Chapter Leads or Moderators appointed yet.</li>}
        </ul>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div className="min-w-44 flex-1">
            <label className={labelCls} htmlFor={`role-member-${communityId}`}>Member</label>
            <select id={`role-member-${communityId}`} className={inputCls} value={modPick} onChange={(e) => setModPick(e.target.value === "" ? "" : Number(e.target.value))}>
              <option value="">— pick a member —</option>
              {(detail.data?.members ?? []).filter((m) => m.userId !== user.userId).map((m) => (
                <option key={m.userId} value={m.userId}>{m.name} ({m.role})</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor={`role-chapter-${communityId}`}>Moderator scope</label>
            <select id={`role-chapter-${communityId}`} className={inputCls} value={modChapter} onChange={(e) => setModChapter(e.target.value === "" ? "" : Number(e.target.value))}>
              <option value="">Whole community</option>
              {p.chapters.map((ch) => <option key={ch.id} value={ch.id}>{ch.name} only</option>)}
            </select>
          </div>
          <button
            type="button" disabled={setRole.isPending || !modPick}
            onClick={() => setRole.mutate({ targetUserId: Number(modPick), role: "Moderator", ...(modChapter ? { chapterId: Number(modChapter) } : {}) })}
            className="btn btn-primary btn-sm" aria-label="Appoint the selected member as a Moderator"
          >
            Appoint Moderator
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
          Moderators keep discussions clean (remove posts, slow mode) but cannot approve members. Chapter Leads are
          appointed per chapter in the Chapters manager above — they approve members and post announcements in their
          chapter only. Removing a member from the community stays with you, the Director.
        </p>
      </div>

      {/* ANNOUNCEMENT composer (also on the community page). */}
      <form
        className="mt-4 space-y-2"
        aria-label={`Post an announcement in ${p.name}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!announcement.trim()) { setError("Write the announcement first."); return; }
          setError("");
          announce.mutate();
        }}
      >
        <label className={labelCls} htmlFor={`pa-ann-${communityId}`}>Post an announcement — every member is notified</label>
        {safety.data && !safety.data.pledgePosts && <PledgeBox checked={pledgeTicked} onChange={setPledgeTicked} />}
        <textarea id={`pa-ann-${communityId}`} {...FIELDS.postAnnouncement.body} className={inputCls} rows={2} value={announcement} onChange={(e) => setAnnouncement(e.target.value)} placeholder="Meetup date, demo day, a change your members must know…" />
        <button type="submit" disabled={announce.isPending} className="btn btn-primary btn-sm">
          {announce.isPending ? "Posting…" : "Post announcement"}
        </button>
      </form>

      {/* IDENTITY editor: the About block on the community page. */}
      <form
        className="mt-4 space-y-2 border-t border-dashed border-[var(--border)] pt-4"
        aria-label={`Edit About for ${p.name}`}
        onSubmit={(e) => { e.preventDefault(); saveAbout.mutate(); }}
      >
        <label className={labelCls} htmlFor={`pa-city-${communityId}`}>Home city</label>
        <select id={`pa-city-${communityId}`} className={inputCls} value={aboutCity} onChange={(e) => setAboutCity(e.target.value)}>
          {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label className={labelCls} htmlFor={`pa-about-${communityId}`}>About your community — its story, in your words</label>
        <textarea id={`pa-about-${communityId}`} {...FIELDS.updatePartnerCommunity.aboutText} className={inputCls} rows={3} value={aboutText} onChange={(e) => setAboutText(e.target.value)} placeholder="Where the community started, what you do offline — meetups, demo days, dinners…" />
        <button type="submit" disabled={saveAbout.isPending} className="btn btn-soft btn-sm">
          {saveAbout.isPending ? "Saving…" : "Save About block"}
        </button>
      </form>

      {/* SPONSORSHIP INBOX (magnet edit): proposals to THIS community.
          The Director accepts, rejects or counters; delivery closes the
          deal only when both sides confirm. */}
      <div className="mt-4 border-t border-dashed border-[var(--border)] pt-4">
        <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Sponsorships for this community</p>
        <div className="mt-2 space-y-3">
          {(deals.data?.incoming ?? []).filter((d) => d.communityId === communityId).map((d) => (
            <SponsorshipCard key={d.id} deal={d} perspective="incoming" user={user} nav={nav} />
          ))}
          {(deals.data?.incoming ?? []).filter((d) => d.communityId === communityId).length === 0 && (
            <p className="text-sm text-[var(--dim)]">
              No proposals yet. {p.sponsorOptIn ? "Your community is listed in the Marketplace — proposals arrive here when a sponsor sends one." : "List your community in the Marketplace above so sponsors can find it."}
            </p>
          )}
        </div>
      </div>

      {/* COMMUNITY EARNINGS (magnet edit): in plain words — the money
          this community itself earns on VeriPeers: its share of paid
          clinics it hosts + 90% of sponsorships it delivers, minus what
          the Director has withdrawn. Computed live, never a stored
          number someone could edit. */}
      <div className="mt-4 rounded-xl bg-[var(--surface-2)] p-4 ring-1 ring-[var(--border)]">
        <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Community earnings — {p.name}'s own money</p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
          This is simply the money your community itself earns on VeriPeers: its share of the paid clinics and sessions it
          hosts, plus 90% of every sponsorship it delivers. It collects here, in your community's wallet, and as Director
          you can withdraw from it any time. The balance below is counted live from those earnings — it is never typed in by anyone.
        </p>
        {fund.isPending && <p className="mt-2 text-sm text-[var(--dim)]">Counting your earnings…</p>}
        {fund.data && (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <StatBox label="Available to withdraw" value={inr(fund.data.balanceInr)} />
              <StatBox label="Earned from clinics" value={inr(fund.data.clinicCreditsInr)} />
              <StatBox label="Earned from sponsorships" value={inr(fund.data.sponsorshipCreditsInr)} />
              <StatBox label="Withdrawn so far" value={inr(fund.data.withdrawnInr)} />
            </div>
            {fund.data.lines.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm">
                {fund.data.lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span className="text-[var(--dim)]">{l.label} · {fmtDate(l.at)}</span>
                    <span className="font-semibold text-[var(--navy)]">{inr(l.amountInr)}</span>
                  </li>
                ))}
              </ul>
            )}
            {fund.data.withdrawals.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {fund.data.withdrawals.map((w) => (
                  <li key={w.id} className="flex justify-between gap-2">
                    <span className="text-[var(--dim)]">Withdrawal{w.note ? ` — ${w.note}` : ""} · {fmtDate(w.createdAt)}</span>
                    <span className="font-semibold text-[var(--bad)]">− {inr(w.amountInr)}</span>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              aria-label={`Withdraw from ${p.name}'s community earnings`}
              onSubmit={(e) => {
                e.preventDefault();
                const amt = Number(withdrawAmt);
                if (!amt || amt <= 0) { setError("Type the amount to withdraw first."); return; }
                if (amt > fund.data!.balanceInr) { setError(`You can withdraw up to ${inr(fund.data!.balanceInr)} — that is the balance right now.`); return; }
                setError("");
                withdraw.mutate();
              }}
            >
              <div>
                <label className={labelCls} htmlFor={`wd-amt-${communityId}`}>Amount (₹)</label>
                <input id={`wd-amt-${communityId}`} {...FIELDS.withdrawCommunityFund.amountInr} className={`${inputCls} w-32`} type="number" value={withdrawAmt} onChange={(e) => setWithdrawAmt(e.target.value)} placeholder="0" />
              </div>
              <div className="min-w-44 flex-1">
                <label className={labelCls} htmlFor={`wd-note-${communityId}`}>Note (optional)</label>
                <input id={`wd-note-${communityId}`} {...FIELDS.withdrawCommunityFund.note} className={inputCls} value={withdrawNote} onChange={(e) => setWithdrawNote(e.target.value)} placeholder="e.g. Venue booking for the March meetup" />
              </div>
              <button type="submit" disabled={withdraw.isPending || fund.data.balanceInr <= 0} className="btn btn-primary btn-sm">
                {withdraw.isPending ? "Recording…" : "Withdraw"}
              </button>
            </form>
            <p className="mt-2 text-xs text-[var(--dim)]">
              In this demonstration the withdrawal is recorded here; in production it pays out to the Director's verified
              bank account through the payments partner. A withdrawal can never exceed the balance.
            </p>
          </>
        )}
      </div>

      {/* MEMBER LIST EXPORT: on-screen list + copy. Names, roles, VPIDs,
          city and joined dates only — the privacy line is part of the
          promise and is printed right here. */}
      <div className="mt-4 border-t border-dashed border-[var(--border)] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">Your member list ({p.exportMembers.length})</p>
          <button type="button" onClick={() => void copy(exportText, "Member list copied — it is yours to keep.")} className="btn btn-soft btn-sm" aria-label={`Copy the member list of ${p.name}`}>
            Copy member list
          </button>
        </div>
        <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-xl bg-[var(--surface-2)] px-3 py-2.5 ring-1 ring-[var(--border)]">
          {p.exportMembers.map((m) => (
            <li key={m.vpid} className="text-sm text-[var(--text)]">
              <span className="font-semibold">{m.name}</span> · {m.role} · {m.vpid} · {m.city} · joined {fmtDate(m.joinedAt)}
              {m.viaInvite && <span className="text-[var(--dim)]"> · via invite</span>}
            </li>
          ))}
          {p.exportMembers.length === 0 && <li className="text-sm text-[var(--dim)]">No members yet.</li>}
        </ul>
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
          This is your community's member list on VeriPeers — names, roles and VPIDs only, no emails or phone numbers,
          and we never sell it. Your member list is always yours: take it with you any time.
        </p>
      </div>

      {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--bad)]">{error}</p>}
    </article>
  );
}

/** TALENT REQUESTS (magnet edit) — the consent inbox of the corporate
 *  talent window. INCOMING: someone asks to see MY full profile; I
 *  approve (only they see it), decline, or revoke an approval later.
 *  OUTGOING: my asks and their state. Nothing is shared by a request
 *  itself — approval is the only key, and it is revocable. */
function TalentRequestsSection({ nav, user }: { nav: Nav; user: Member }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const mine = useQuery({
    queryKey: ["talent-requests", user.userId],
    queryFn: () => api.listMyTalentRequests({ userId: user.userId }),
  });
  const decide = useMutation({
    mutationFn: async (args: { requestId: number; decision: "approved" | "declined" | "revoked" }) =>
      api.decideTalentRequest({ userId: user.userId, requestId: args.requestId, decision: args.decision }),
    onSuccess: (_res, args) => {
      void queryClient.invalidateQueries({ queryKey: ["talent-requests", user.userId] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      nav.toast(args.decision === "approved" ? "Approved — they can see your full profile now, and only them. Revoke any time from here." : args.decision === "revoked" ? "Access revoked — your full profile is closed to them again." : "Declined. They were told, politely, and nothing was shared.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save that decision."),
  });
  if (!mine.data || (mine.data.incoming.length === 0 && mine.data.outgoing.length === 0)) return null;
  return (
    <section aria-label="Talent requests">
      <SectionTitle sub="The corporate talent window runs on your consent: a member of a corporate community can ask to see your full profile, stating why. Approving opens it to that one person only — and you can revoke it whenever you like.">
        Talent requests
      </SectionTitle>
      <div className="space-y-2">
        {mine.data.incoming.map((r) => (
          <div key={`in-${r.id}`} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
            <p className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className="font-bold text-[var(--navy)]">{r.other.name}</span>
              <span className="text-[var(--dim)]">{r.other.vpid} · via {r.communityName}</span>
              <StatusPill status={r.status === "approved" ? "accepted" : r.status === "pending" ? "requested" : "declined"} />
              {r.other.isDemo && <DemoTag />}
            </p>
            <p className="mt-1 text-sm text-[var(--text)]">“{r.purpose}”</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {r.status === "pending" && (
                <>
                  <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ requestId: r.id, decision: "approved" })} className="btn btn-primary btn-sm" aria-label={`Approve ${r.other.name}'s request to see your full profile`}>
                    Approve — open my profile to them
                  </button>
                  <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ requestId: r.id, decision: "declined" })} className="btn btn-danger btn-sm" aria-label={`Decline ${r.other.name}'s request`}>
                    Decline
                  </button>
                </>
              )}
              {r.status === "approved" && (
                <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ requestId: r.id, decision: "revoked" })} className="btn btn-danger btn-sm" aria-label={`Revoke ${r.other.name}'s access to your full profile`}>
                  Revoke access
                </button>
              )}
            </div>
          </div>
        ))}
        {mine.data.outgoing.map((r) => (
          <div key={`out-${r.id}`} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
            <p className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className="text-[var(--dim)]">You asked</span>
              <span className="font-bold text-[var(--navy)]">{r.other.name}</span>
              <span className="text-[var(--dim)]">{r.other.vpid} · via {r.communityName}</span>
              <StatusPill status={r.status === "approved" ? "accepted" : r.status === "pending" ? "requested" : "declined"} />
              {r.other.isDemo && <DemoTag />}
            </p>
            <p className="mt-1 text-sm text-[var(--dim)]">“{r.purpose}”</p>
            {r.status === "approved" && (
              <button type="button" onClick={() => nav.openProfile(r.other.userId)} className="mt-2 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">
                View their full profile →
              </button>
            )}
          </div>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">{error}</p>}
    </section>
  );
}

/** Dashboard: role-aware home for a signed-in member — VPID + verification,
 *  notifications, my problems/responses, my sessions (both directions),
 *  my communities, mentor offer editor (Mentors), profile editor. */
function DashboardView({ nav, user, onUserRefresh, onAccountDeleted }: { nav: Nav; user: Member; onUserRefresh: (m: Member) => void; onAccountDeleted: () => void }) {
  const queryClient = useQueryClient();
  const dash = useQuery({
    queryKey: ["dashboard", user.userId],
    queryFn: () => api.getDashboard({ userId: user.userId }),
  });
  // Daily Return data (#11): Help Streak + the compact Today panel.
  const today = useQuery({
    queryKey: ["today", user.userId],
    queryFn: () => api.getToday({ userId: user.userId }),
  });
  // My standing (safety edit): strikes, restrictions, pledges, blocks.
  const safety = useQuery({
    queryKey: ["my-safety", user.userId],
    queryFn: () => api.getMySafety({ userId: user.userId }),
  });
  const unblock = useMutation({
    mutationFn: async (otherUserId: number) => api.blockUser({ userId: user.userId, otherUserId, block: false }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-safety", user.userId] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      nav.toast("Unblocked. They can message you again, and you will see their posts.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not unblock."),
  });
  // RE-SUBMIT FOR REVIEW (admin edit): shown only when an admin rejected
  // this member's verification ("Verification not approved — [reason]").
  // Fixing the profile first is on the member; this button puts them
  // back into the admin approvals queue (resubmitVerification, §17).
  const resubmit = useMutation({
    mutationFn: async () => api.resubmitVerification({ userId: user.userId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard", user.userId] });
      onUserRefresh({ ...user, verificationStatus: "Verification recorded — under review" });
      nav.toast("Re-submitted — your verification is back in the review queue.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not re-submit. Please try again."),
  });
  const [error, setError] = useState("");

  // Privacy & security (safety v2): the two member-chosen controls plus
  // "Sign out everywhere". Initialised once from the dashboard payload.
  const [msgPrivacy, setMsgPrivacy] = useState("verified");
  const [visibility, setVisibility] = useState("public");
  const [privacyInit, setPrivacyInit] = useState(false);
  useEffect(() => {
    if (dash.data && !privacyInit) {
      setMsgPrivacy(dash.data.privacy.msgPrivacy);
      setVisibility(dash.data.privacy.visibility);
      setPrivacyInit(true);
    }
  }, [dash.data, privacyInit]);
  const savePrivacy = useMutation({
    mutationFn: async () => api.updatePrivacySettings({
      userId: user.userId,
      msgPrivacy: msgPrivacy as "verified" | "founders_mentors" | "communities" | "nobody",
      visibility: visibility as "public" | "members" | "private",
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard", user.userId] });
      void queryClient.invalidateQueries({ queryKey: ["directory"] });
      nav.toast("Privacy settings saved. They apply right away.");
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save privacy settings."),
  });
  const signOutAll = useMutation({
    mutationFn: async () => api.signOutEverywhere({ userId: user.userId }),
    onSuccess: (res) => {
      // This device adopts the new session version and stays signed in;
      // every other session fails its next check and signs out.
      onUserRefresh({ ...user, sessionVersion: res.sessionVersion });
      nav.toast("Signed out everywhere else. This device stays signed in.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not sign out everywhere."),
  });

  // DELETE MY ACCOUNT (§15, business ethics): two-step confirm in the UI
  // (the section at the bottom of the dashboard), then the server deletes
  // / anonymises as documented in deleteAccount. On success this device
  // signs out (App clears the session) and shows the confirmation toast.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const deleteAccount = useMutation({
    mutationFn: async () => api.deleteAccount({ userId: user.userId, confirm: true }),
    onSuccess: () => {
      onAccountDeleted();
      nav.toast("Your account has been deleted. Your personal data has been removed, and your VPID now shows “Deleted”.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not delete your account. Please try again."),
  });

  // Profile editor state (initialised from the dashboard payload once loaded).
  const [headline, setHeadline] = useState("");
  const [sector, setSector] = useState("");
  const [city, setCity] = useState("");
  const [bio, setBio] = useState("");
  const [skills, setSkills] = useState("");
  const [profileInit, setProfileInit] = useState(false);
  useEffect(() => {
    if (dash.data && !profileInit) {
      setHeadline(dash.data.user.headline); setSector(dash.data.user.sector || (SECTORS[0] ?? "SaaS"));
      setCity(dash.data.user.city || (CITIES[0] ?? "Pune")); setBio(dash.data.user.bio); setSkills(dash.data.user.skills);
      setProfileInit(true);
    }
  }, [dash.data, profileInit]);

  // Mentor offer editor state.
  const [availability, setAvailability] = useState("");
  const [callPrice, setCallPrice] = useState(499);
  const [packagePrice, setPackagePrice] = useState(1499);
  const [packageDesc, setPackageDesc] = useState("");
  const [offerInit, setOfferInit] = useState(false);
  useEffect(() => {
    if (dash.data && !offerInit) {
      if (dash.data.mentorOffer) {
        setAvailability(dash.data.mentorOffer.availability);
        setCallPrice(dash.data.mentorOffer.callPriceInr ?? 499);
        setPackagePrice(dash.data.mentorOffer.packagePriceInr ?? 1499);
        setPackageDesc(dash.data.mentorOffer.packageDescription);
      }
      setOfferInit(true);
    }
  }, [dash.data, offerInit]);

  const invalidateDash = () => void queryClient.invalidateQueries({ queryKey: ["dashboard", user.userId] });
  const saveProfile = useMutation({
    mutationFn: async () => api.updateProfile({ userId: user.userId, headline, sector, city, bio, skills }),
    onSuccess: () => {
      invalidateDash();
      onUserRefresh({ ...user, headline, sector, city, bio, skills });
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save your profile."),
  });
  const saveOffer = useMutation({
    mutationFn: async () => api.setMentorOffer({
      userId: user.userId, availability, callPriceInr: callPrice, packagePriceInr: packagePrice, packageDescription: packageDesc,
    }),
    onSuccess: () => { invalidateDash(); void queryClient.invalidateQueries({ queryKey: ["offers"] }); setError(""); },
    onError: (e) => setError(e instanceof Error ? e.message : "Prices must be inside the bands: calls ₹299–₹1,199, packages ₹499–₹2,999."),
  });
  const sessionDecision = useMutation({
    mutationFn: async (args: { sessionId: number; decision: "accepted" | "declined" | "completed" | "no_show" }) =>
      api.respondToSession({ userId: user.userId, sessionId: args.sessionId, decision: args.decision }),
    onSuccess: invalidateDash,
    onError: (e) => setError(e instanceof Error ? e.message : "Could not update the session."),
  });
  const markRead = useMutation({
    mutationFn: async () => api.markNotificationsRead({ userId: user.userId }),
    onSuccess: invalidateDash,
  });

  if (dash.isPending) return <SkeletonCards count={3} tall />;
  if (dash.isError || !dash.data) return <EmptyState text="Your dashboard could not be loaded. Please sign in again." />;
  const d = dash.data;
  const unread = d.notifications.filter((n) => !n.isRead).length;

  const sessionRow = (s: (typeof d.sessionsAsMentor)[number], asMentor: boolean) => (
    <li key={s.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill status={s.status} />
        <span className="text-xs text-[var(--dim)]">{s.kind === "call" ? "1:1 call" : "Package"} · {inr(s.priceInr)} · {s.requestedSlot}</span>
      </div>
      <p className="mt-1 text-sm">
        {asMentor ? "Requested by" : "Mentor"}: <span className="font-semibold">{s.otherName}</span> ({s.otherRole})
      </p>
      {/* FAIR PRICING (§15): every session row shows its full split. */}
      <PriceSplit price={s.priceInr} pct={d.commissionPct} className="mt-0.5" />
      {s.note && <p className="text-sm text-[var(--dim)]">“{s.note}”</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {asMentor && s.status === "requested" && (
          <>
            <button type="button" onClick={() => sessionDecision.mutate({ sessionId: s.id, decision: "accepted" })} className="btn btn-primary btn-sm" aria-label={`Accept session ${s.id}`}>Accept</button>
            <button type="button" onClick={() => sessionDecision.mutate({ sessionId: s.id, decision: "declined" })} className="btn btn-danger btn-sm" aria-label={`Decline session ${s.id}`}>Decline</button>
          </>
        )}
        {s.status === "accepted" && (
          <>
            <button type="button" onClick={() => sessionDecision.mutate({ sessionId: s.id, decision: "completed" })} className="btn btn-soft btn-sm" aria-label={`Mark session ${s.id} completed`}>Mark completed</button>
            <button type="button" onClick={() => sessionDecision.mutate({ sessionId: s.id, decision: "no_show" })} className="btn btn-danger btn-sm" aria-label={`Mark session ${s.id} as no-show`}>Mark no-show</button>
          </>
        )}
        {/* Trust Shield entry point on every session I took part in (#12). */}
        <ReportButton user={user} targetType="session" targetId={s.id} targetLabel={`this session with ${s.otherName}`} toast={nav.toast} />
      </div>
    </li>
  );

  return (
    <div className="space-y-7">
      <div>
        <PageHead
          kicker="Dashboard"
          title={`Namaste, ${d.user.name.split(" ")[0]}`}
          sub={`${d.user.role} dashboard · ${d.user.verificationStatus} · Verified ${fmtDate(d.user.verifiedAt)}`}
        />
        {/* VERIFICATION NOT APPROVED (admin edit): an admin reviewed this
            member and said no, with a reason. The banner repeats the
            reason (it is part of the status itself), tells the member
            what to fix, and offers the re-submit once they have. */}
        {d.user.verificationStatus.startsWith("Verification not approved") && (
          <section className="mb-5 rounded-2xl bg-[var(--warn-bg)] p-4 ring-1 ring-[var(--accent-2)]/40 sm:p-5" aria-label="Verification not approved">
            <h3 className="font-extrabold text-[var(--navy)]">Your verification was not approved</h3>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--text)]">
              Reason from the review: <strong>{d.user.verificationStatus.replace("Verification not approved — ", "")}</strong>.
              Fix the details or the document / registry reference in “Edit profile” below, then re-submit —
              an admin will review it again. Nothing else about your account is affected.
            </p>
            <button type="button" disabled={resubmit.isPending} onClick={() => resubmit.mutate()} className="btn btn-primary btn-sm mt-3">
              {resubmit.isPending ? "Re-submitting…" : "Re-submit for review"}
            </button>
          </section>
        )}
        {/* Summary strip — the member's headline numbers at a glance, all
            computed live from their outcome chain (never stored). */}
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Help Score", value: String(d.stats.helpScore), gold: true },
            { label: "Problems helped", value: String(d.stats.problemsHelped), gold: false },
            { label: "Intros completed", value: String(d.stats.introsCompleted), gold: false },
            { label: "Outcomes resolved", value: String(d.stats.outcomesResolved), gold: false },
          ].map((s) => (
            <div key={s.label} className="vp-panel px-4 py-3.5">
              <p className={`tnum text-[26px] leading-none font-extrabold tracking-tight ${s.gold ? "text-[var(--gold-deep)]" : "text-[var(--navy)]"}`}>{s.value}</p>
              <p className="mt-1.5 text-[11px] font-bold tracking-[0.08em] text-[var(--dim)] uppercase">{s.label}</p>
            </div>
          ))}
        </div>
        {/* MY STANDING (safety edit): the three-strike system, visible
            and fair. The member always knows exactly where they stand,
            what happens next, and who they have blocked. */}
        {safety.data && (
          <section className={`mb-5 rounded-2xl p-4 ring-1 sm:p-5 ${safety.data.isSuspended || safety.data.restrictedUntil ? "bg-[var(--bad-bg)] ring-[var(--bad-ring)]" : "bg-white ring-[var(--border)]"}`} aria-label="My standing">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-extrabold text-[var(--navy)]">My standing</h3>
                <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--text)]">
                  {safety.data.isSuspended
                    ? "Your account is suspended (Strike 3). Your VPID shows “Suspended” on the public Verify page. You can read, but you cannot send or post."
                    : safety.data.restrictedUntil
                      ? `Strike 2 — you are in read-only mode until ${fmtDateTime(safety.data.restrictedUntil)}. You can read everything; sending and posting start again after that time. One more strike suspends the account.`
                      : safety.data.strikes === 1
                        ? "Strike 1 — this is a warning. Please follow the Professional Rules. Strike 2 brings a 24-hour read-only restriction; Strike 3 suspends the account."
                        : "Good standing. No strikes. Keep it professional and it stays that way."}
                </p>
                {safety.data.spamHoldUntil && (
                  <p className="mt-1 text-sm font-semibold text-[var(--gold-deep)]">Sending is paused until {fmtDateTime(safety.data.spamHoldUntil)} (same message sent to many people).</p>
                )}
                <p className="mt-1 text-xs text-[var(--dim)]">
                  Your limits: {safety.data.maxRequestsPerDay} new message requests and {safety.data.maxMessagesPerDay} messages a day
                  ({safety.data.isVerified ? "verified account" : "new / under-review account"}).{" "}
                  <button type="button" onClick={() => nav.go("rules")} className="font-bold text-[var(--navy)] underline underline-offset-2">Read the Professional Rules</button>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5" aria-label={`Strikes: ${safety.data.strikes} of 3`}>
                {[1, 2, 3].map((n) => (
                  <span key={n} className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-extrabold ${safety.data!.strikes >= n ? "bg-[var(--bad)] text-white" : "bg-[var(--navy-soft)] text-[var(--dim)]"}`}>
                    {n}
                  </span>
                ))}
                <span className="ml-1 text-xs font-bold text-[var(--dim)]">strikes</span>
              </div>
            </div>
            {safety.data.blocked.length > 0 && (
              <div className="mt-3 border-t border-dashed border-[var(--border)] pt-3">
                <p className="text-xs font-extrabold tracking-wide text-[var(--navy)] uppercase">People you have blocked ({safety.data.blocked.length})</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {safety.data.blocked.map((b) => (
                    <li key={b.userId} className="flex items-center gap-2 rounded-full bg-white py-1 pr-1.5 pl-3 text-sm ring-1 ring-[var(--border)]">
                      <span className="font-semibold text-[var(--text)]">{b.name}</span>
                      <span className="text-xs text-[var(--dim)]">{b.vpid}</span>
                      <button type="button" disabled={unblock.isPending} onClick={() => unblock.mutate(b.userId)} className="btn btn-soft btn-sm" aria-label={`Unblock ${b.name}`}>
                        Unblock
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
        {/* PRIVACY & SECURITY (safety v2): who can send me a message
            request, who can see my profile, my account-security line,
            and "Sign out everywhere". All enforced server-side. */}
        <section className="mb-5 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)] sm:p-5" aria-label="Privacy and security">
          <h3 className="font-extrabold text-[var(--navy)]">Privacy &amp; security</h3>
          {d.privacy.isYoung && (
            <p className="mt-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-[13px] leading-relaxed font-semibold text-[var(--gold-deep)]">
              Young Mentee account (under 18): strangers cannot send you message requests at all.
              You can use communities and problems, and book mentor sessions through VeriPeers —
              1:1 chat is only with a mentor you have a booked session with.
            </p>
          )}
          {d.privacy.underReview && (
            <p className="mt-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-[13px] leading-relaxed font-semibold text-[var(--gold-deep)]">
              Your profile is under review: your name is very similar to an existing verified member's
              name, so the Trust Shield team is checking it is really you. You can keep using VeriPeers meanwhile.
            </p>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="privacy-msg">Who can send me a message request?</label>
              <select id="privacy-msg" className={inputCls} value={msgPrivacy} onChange={(e) => setMsgPrivacy(e.target.value)}>
                <option value="verified">Verified members only</option>
                <option value="founders_mentors">Founders &amp; Mentors only</option>
                <option value="communities">My communities only</option>
                <option value="nobody">Nobody</option>
              </select>
              <p className="mt-1 text-xs text-[var(--dim)]">People you are already connected with can always keep talking to you.</p>
            </div>
            <div>
              <label className={labelCls} htmlFor="privacy-vis">Who can see my full profile?</label>
              <select id="privacy-vis" className={inputCls} value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                <option value="public">Public — anyone</option>
                <option value="members">Members only</option>
                <option value="private">Private — only people connected with me</option>
              </select>
              <p className="mt-1 text-xs text-[var(--dim)]">When your profile is not public, people see only your initials, role, city, VPID status and verification receipt.</p>
            </div>
          </div>
          <button type="button" disabled={savePrivacy.isPending} onClick={() => savePrivacy.mutate()} className="btn btn-primary btn-sm mt-3">
            {savePrivacy.isPending ? "Saving…" : "Save privacy settings"}
          </button>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[var(--border)] pt-3">
            <p className="text-sm text-[var(--dim)]">
              Last sign-in: <span className="font-semibold text-[var(--text)]">{d.privacy.lastSignInAt ? fmtDateTime(d.privacy.lastSignInAt) : "—"}</span>
              <span className="mt-0.5 block text-xs">If that was not you, use “Sign out everywhere” now — it ends every other session on this account.</span>
            </p>
            <button type="button" disabled={signOutAll.isPending} onClick={() => signOutAll.mutate()} className="btn btn-outline btn-sm" aria-label="Sign out everywhere">
              {signOutAll.isPending ? "Signing out…" : "Sign out everywhere"}
            </button>
          </div>
        </section>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
          <div>
            {/* Flipping VPID card — front identity, back receipt summary. */}
            <VpidCard member={d.user} receipt={d.receipt} />
            {/* HELP STREAK (#11): consecutive weeks with a response, an
                accepted intro, a completed session or a vouch given. */}
            <div className="mt-3 flex items-center justify-between rounded-2xl bg-[var(--navy)] px-4 py-3 text-white">
              <div>
                <p className="text-2xl leading-none font-extrabold">
                  {today.data ? today.data.helpStreakWeeks : "–"}
                  <span className="ml-1.5 text-sm font-bold text-white/70">week{today.data?.helpStreakWeeks === 1 ? "" : "s"}</span>
                </p>
                <p className="mt-1 text-[11px] font-bold tracking-wide text-white/70 uppercase">Help Streak</p>
              </div>
              <p className="max-w-[55%] text-right text-xs leading-snug text-white/75">
                {today.data && today.data.helpStreakWeeks > 0
                  ? "You have helped every week of this streak. One response this week keeps it alive."
                  : "Answer one problem this week to start your streak."}
              </p>
            </div>
          </div>
          {/* VPID SHARE KIT (#13): the self-marketing loop, on the dashboard. */}
          <ShareKit member={d.user} toast={nav.toast} />
        </div>
        {/* My track record — the same computed Outcome Record and
            Accountability metrics everyone sees on my public profile. */}
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <section className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]" aria-label="My outcome record">
            <h3 className="mb-2 font-bold text-[var(--navy)]">My Outcome Record · Help Score {d.stats.helpScore}</h3>
            <OutcomeRecord stats={d.stats} />
          </section>
          <section className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]" aria-label="My accountability">
            <h3 className="mb-2 font-bold text-[var(--navy)]">Accountability, not sales</h3>
            <Accountability stats={d.stats} />
          </section>
        </div>
        <div className="mt-3 max-w-3xl">
          <VerificationReceipt receipt={d.receipt} vpid={d.user.vpid} />
        </div>
      </div>

      {/* TODAY BOX (edit v6): the three daily-return numbers in one line. */}
      <TodayBox user={user} nav={nav} />

      {/* MY PROBLEM ROOMS (edit v6, brief §E): the uncopyable core on the
          dashboard — rooms I am in, with "waiting for you" and "new
          activity" markers so a member always knows what needs them. */}
      <section aria-label="My Problem Rooms">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle>My Problem Rooms</SectionTitle>
          {d.unreadMessages > 0 && (
            <button type="button" onClick={() => nav.go("messages")} className="btn btn-primary btn-sm">
              {d.unreadMessages} unread message{d.unreadMessages === 1 ? "" : "s"}
            </button>
          )}
        </div>
        {d.myRooms.length === 0 ? (
          <EmptyState
            text="No Problem Rooms yet. When a founder accepts an answer as an intro, a private room opens here for the two of you."
            action={{ label: "See problems", onClick: () => nav.go("problems") }}
          />
        ) : (
          <div className="space-y-3">
            {d.myRooms.map((r) => (
              <article key={r.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${r.status === "closed" ? "bg-[var(--ok-bg)] text-[var(--ok)]" : "bg-[var(--navy-soft)] text-[var(--navy)]"}`}>
                    {r.status === "closed" ? "Closed · outcome recorded" : "Open"}
                  </span>
                  {r.isDemo && <DemoTag />}
                  {r.status === "open" && r.needsMyConfirm && (
                    <span className="rounded-full bg-[var(--warn-bg)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--gold-deep)]">Waiting for your confirmation</span>
                  )}
                  {r.status === "open" && !r.needsMyConfirm && r.hasUpdate && (
                    <span className="rounded-full bg-[var(--navy)] px-2 py-0.5 text-[11px] font-extrabold text-white">New activity</span>
                  )}
                </div>
                <h3 className="mt-1.5 leading-snug font-bold text-[var(--navy)]">{r.problemTitle}</h3>
                <p className="mt-0.5 text-sm text-[var(--dim)]">
                  With <span className="font-semibold text-[var(--text)]">{r.otherName}</span> ({r.otherRole}) · {r.otherVpid}
                  {" "}· Next step {r.stepNextDone ? "✓" : "—"} · Call {r.stepCallDone ? "✓" : "—"}
                </p>
                <button type="button" onClick={() => nav.openRoom(r.id)} className="btn btn-primary btn-sm mt-3" aria-label={`Open Problem Room for ${r.problemTitle}`}>
                  Open room
                </button>
              </article>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-[var(--dim)]">
          Buttons can be copied. A history of confirmed outcomes between real verified people cannot — Problem Rooms are where that history is made.
        </p>
      </section>

      {/* TODAY ON VERIPEERS, compact — the daily-return panel (#11). */}
      {today.data && <TodayPanel today={today.data} nav={nav} compact />}

      {error && <p role="alert" className="text-sm font-medium text-[var(--bad)]">{error}</p>}

      <section aria-label="Notifications">
        <div className="flex items-center justify-between">
          <SectionTitle>Notifications {unread > 0 && <span className="text-base text-[var(--accent-2)]">({unread} new)</span>}</SectionTitle>
          {unread > 0 && (
            <button type="button" onClick={() => markRead.mutate()} className="min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">Mark all read</button>
          )}
        </div>
        {d.notifications.length === 0 && (
          <EmptyState
            text="No notifications yet. Responses, intros and session updates will appear here."
            action={{ label: "Browse the problem board", onClick: () => nav.go("problems") }}
          />
        )}
        <ul className="space-y-2">
          {d.notifications.slice(0, 8).map((n) => (
            <li key={n.id} className={`rounded-lg px-3 py-2 text-sm ring-1 ring-[var(--border)] ${n.isRead ? "bg-white text-[var(--dim)]" : "bg-[var(--navy-soft)] font-medium text-[var(--navy)]"}`}>
              {n.text} <span className="block text-xs font-normal text-[var(--dim)]">{fmtDateTime(n.createdAt)}</span>
            </li>
          ))}
        </ul>
      </section>

      {user.role === "Founder" && (
        <section aria-label="My problems">
          <SectionTitle>My problems</SectionTitle>
          <div className="space-y-3">
            {d.myProblems.map((p) => <ProblemCard key={p.id} problem={p} onOpen={nav.openProblem} />)}
            {d.myProblems.length === 0 && <EmptyState text="You have not posted a problem yet. Your first problem is the fastest way to get verified help." />}
          </div>
          <button type="button" onClick={() => nav.go("problems")} className="mt-3 btn btn-primary">Post a problem</button>
          {/* MATCHED FOR YOU (#9) — smart matches for my open problems,
              computed server-side from sector, city, skills, Help Score. */}
          {d.problemMatches.map((pm) => (
            <div key={pm.problemId} className="mt-4">
              <p className="mb-2 text-sm font-bold text-[var(--navy)]">Matched for: <span className="font-semibold">{pm.problemTitle}</span></p>
              <MatchedPanel matches={pm.matches} onProfile={nav.openProfile} />
            </div>
          ))}
        </section>
      )}

      <section aria-label="My responses">
        <SectionTitle>My responses</SectionTitle>
        {d.myResponses.length === 0 && <EmptyState text="You have not responded to any problem yet. Answering problems builds your track record." />}
        <ul className="space-y-2">
          {d.myResponses.map((r) => (
            <li key={r.id} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusPill status={r.problemStatus} />
                {r.isIntroAccepted && <span className="rounded-full bg-[var(--ok-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ok)]">Intro accepted</span>}
              </div>
              <button type="button" onClick={() => nav.openProblem(r.problemId)} className="mt-1 text-left font-bold text-[var(--navy)] underline-offset-4 hover:underline">
                {r.problemTitle}
              </button>
              <p className="mt-1 line-clamp-2 text-sm text-[var(--dim)]">{r.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="My sessions">
        <SectionTitle>My sessions</SectionTitle>
        {user.role === "Mentor" && (
          <>
            <h3 className="mb-2 text-sm font-bold tracking-wide text-[var(--navy)] uppercase">Requests to you</h3>
            {d.sessionsAsMentor.length === 0 && <EmptyState text="No session requests yet. Publish your offer below so members can book you." />}
            <ul className="space-y-2">{d.sessionsAsMentor.map((s) => sessionRow(s, true))}</ul>
          </>
        )}
        <h3 className="mt-4 mb-2 text-sm font-bold tracking-wide text-[var(--navy)] uppercase">Sessions you booked</h3>
        {d.sessionsAsRequester.length === 0 && <EmptyState text="You have not booked a session yet. Browse mentor offers on the Sessions page." />}
        <ul className="space-y-2">{d.sessionsAsRequester.map((s) => sessionRow(s, false))}</ul>
        <button type="button" onClick={() => nav.go("sessions")} className="mt-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">Browse mentor offers →</button>
      </section>

      {user.role === "Mentor" && (
        <section aria-label="My mentor offer" className="rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
          <SectionTitle sub="1:1 calls ₹299–₹1,199 · Packages ₹499–₹2,999. Members book at these prices from the Sessions page.">
            My mentor offer
          </SectionTitle>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => { e.preventDefault(); saveOffer.mutate(); }}
          >
            <div className="sm:col-span-2">
              <label className={labelCls} htmlFor="o-avail">Availability</label>
              <input id="o-avail" {...FIELDS.setMentorOffer.availability} className={inputCls} value={availability} onChange={(e) => setAvailability(e.target.value)} placeholder="e.g. Weekdays 6–8 PM IST" />
            </div>
            <div>
              <label className={labelCls} htmlFor="o-call">1:1 call price (₹)</label>
              <input id="o-call" {...FIELDS.setMentorOffer.callPriceInr} className={inputCls} type="number" value={callPrice} onChange={(e) => setCallPrice(Number(e.target.value))} />
            </div>
            <div>
              <label className={labelCls} htmlFor="o-pack">Package price (₹)</label>
              <input id="o-pack" {...FIELDS.setMentorOffer.packagePriceInr} className={inputCls} type="number" value={packagePrice} onChange={(e) => setPackagePrice(Number(e.target.value))} />
            </div>
            {/* FAIR PRICING (§15): the mentor sees, before saving, exactly
                what a member pays and what they themselves receive. */}
            <div className="space-y-1 sm:col-span-2">
              <PriceSplit price={Number.isFinite(callPrice) ? callPrice : 0} pct={d.commissionPct} />
              <PriceSplit price={Number.isFinite(packagePrice) ? packagePrice : 0} pct={d.commissionPct} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls} htmlFor="o-desc">Package description</label>
              <input id="o-desc" {...FIELDS.setMentorOffer.packageDescription} className={inputCls} value={packageDesc} onChange={(e) => setPackageDesc(e.target.value)} placeholder="e.g. 4 sessions over one month: …" />
            </div>
            <button type="submit" disabled={saveOffer.isPending} className="btn btn-primary sm:col-span-2">
              {saveOffer.isPending ? "Saving…" : "Save my offer"}
            </button>
          </form>
        </section>
      )}

      <section aria-label="My communities">
        <SectionTitle>My communities</SectionTitle>
        {d.myCommunities.length === 0 && <EmptyState text="You have not joined any community yet." />}
        <ul className="flex flex-wrap gap-2">
          {d.myCommunities.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => nav.openCommunity(c.id)} className="min-h-10 rounded-full bg-white px-4 text-sm font-semibold text-[var(--navy)] ring-1 ring-[var(--border)]">
                {c.name}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* MY PARTNER COMMUNITY (partner edit): shown only to members who
          run a Partner Community. Counts, invite kit, approval queue,
          intake switch, announcements and the member-list export — the
          Partner Admin's special tools, in one place. */}
      {d.partnerCommunities.length > 0 && (
        <section aria-label="My Partner Community">
          <SectionTitle sub="You brought your own community to VeriPeers, and it stays yours: your name leads, you approve every member, and your member list is always yours to take with you.">
            My Partner Community
          </SectionTitle>
          <div className="space-y-5">
            {d.partnerCommunities.map((pc) => (
              <PartnerAdminPanel key={pc.id} nav={nav} user={user} communityId={pc.id} />
            ))}
          </div>
        </section>
      )}

      {/* TALENT REQUESTS (magnet edit): the consent inbox — renders only
          when the member actually has requests. */}
      <TalentRequestsSection nav={nav} user={user} />

      <section aria-label="My clinics">
        <SectionTitle>My clinics</SectionTitle>
        {d.myClinics.length === 0 && <EmptyState text="No clinics yet. Founders create a clinic from one of their problems; mentees register as observers from the Clinics page." />}
        <ul className="space-y-2">
          {d.myClinics.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-[var(--border)]">
              <StatusPill status={c.status} />
              <span className="rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--navy)] capitalize">{c.asRole}</span>
              <button type="button" onClick={() => nav.openClinic(c.id)} className="min-w-0 flex-1 text-left font-bold text-[var(--navy)] underline-offset-4 hover:underline">
                {c.problemTitle}
              </button>
              <span className="text-xs text-[var(--dim)]">{fmtDateTime(c.scheduledAt)} · seat {inr(c.seatPriceInr)}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => nav.go("clinics")} className="mt-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">Browse all clinics →</button>
      </section>

      <section aria-label="Reviews about me">
        <SectionTitle sub="Only outcome-verified reviews can exist — each one names the problem or session it came from.">
          Reviews about me ({d.reviewsReceived.length})
        </SectionTitle>
        {d.reviewsReceived.length === 0 && <EmptyState text="No reviews yet. A review becomes possible when someone completes an intro or session with you." />}
        <div className="space-y-3">
          {d.reviewsReceived.map((r) => <ReviewCard key={r.id} review={r} />)}
        </div>
      </section>

      {/* VOUCHES I RECEIVED (#10) — the same list my public profile shows. */}
      <section aria-label="Vouches I received">
        <SectionTitle sub="Skill vouches other verified members have staked their VPID on. Each one adds +1 to your Help Score.">
          Vouches I received ({d.vouchesReceived.length})
        </SectionTitle>
        {d.vouchesReceived.length === 0 && <EmptyState text="No vouches yet. Vouches come from members whose problems you helped or who have seen your work." />}
        <div className="space-y-3">
          {d.vouchesReceived.map((v) => (
            <article key={v.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[var(--navy)] px-2.5 py-0.5 text-[11px] font-bold text-white">{v.skill}</span>
                {v.isDemo && <DemoTag />}
                <span className="text-xs text-[var(--dim)]">{fmtDate(v.createdAt)}</span>
              </div>
              <p className="mt-1.5 text-sm text-[var(--text)]">“{v.reason}”</p>
              <p className="mt-2 text-xs text-[var(--dim)]">
                — {v.voucher.name} ({v.voucher.role}) · {v.voucher.vpid}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* TRUST SHIELD — MY REPORTS (#12): reference IDs + SLA timeline. */}
      <section aria-label="My Trust Shield reports">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle sub="Reports you filed, tracked against the SLA: Received → Under review → Resolved. You are notified at every step.">
            My Trust Shield reports
          </SectionTitle>
          <button type="button" onClick={() => nav.go("trust")} className="mb-3 min-h-10 text-sm font-bold text-[var(--navy)] underline underline-offset-4">
            Open the Trust Shield queue (demo admin view) →
          </button>
        </div>
        {d.myReports.length === 0 && <EmptyState text="You have not filed any reports. You can report any profile, response or session — look for “Report” next to it." />}
        <div className="space-y-3">
          {d.myReports.map((r) => (
            <article key={r.id} className="vp-card p-4 ring-1 ring-[var(--border)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-[var(--navy)]">{r.referenceId}</span>
                {r.isDemo && <DemoTag />}
                <span className="rounded-full bg-[var(--navy-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--navy)]">{r.category}</span>
                <span className="text-xs text-[var(--dim)]">{fmtDateTime(r.createdAt)}</span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-[var(--text)]">{r.targetLabel}</p>
              <p className="mt-0.5 line-clamp-2 text-sm text-[var(--dim)]">{r.description}</p>
              <div className="mt-2.5">
                <SlaTimeline status={r.status} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section aria-label="Edit profile" className="rounded-2xl bg-white p-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--border)]">
        <SectionTitle>Edit profile</SectionTitle>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => { e.preventDefault(); saveProfile.mutate(); }}
        >
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="e-headline">Headline</label>
            <input id="e-headline" {...FIELDS.updateProfile.headline} className={inputCls} value={headline} onChange={(e) => setHeadline(e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="e-sector">Sector</label>
            <select id="e-sector" className={inputCls} value={sector} onChange={(e) => setSector(e.target.value)}>
              {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="e-city">City</label>
            <select id="e-city" className={inputCls} value={city} onChange={(e) => setCity(e.target.value)}>
              {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="e-bio">Bio</label>
            <textarea id="e-bio" {...FIELDS.updateProfile.bio} className={inputCls} rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="e-skills">Skills</label>
            <input id="e-skills" {...FIELDS.updateProfile.skills} className={inputCls} value={skills} onChange={(e) => setSkills(e.target.value)} />
          </div>
          <button type="submit" disabled={saveProfile.isPending} className="btn btn-primary sm:col-span-2">
            {saveProfile.isPending ? "Saving…" : "Save profile"}
          </button>
        </form>
      </section>

      {/* DELETE MY ACCOUNT (§15): the member's right to leave with their
          data. Step 1 explains exactly what happens, in plain words.
          Step 2 is the confirm — "Keep my account" is exactly as visible
          as "Yes, delete my account" (no dark patterns). */}
      <section aria-label="Delete my account" className="rounded-2xl bg-white p-4 ring-1 ring-[var(--bad-ring)] sm:p-5">
        <h3 className="font-extrabold text-[var(--bad)]">Delete my account</h3>
        {!confirmingDelete ? (
          <>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--text)]">
              You can delete your account and your data at any time. This cannot be undone.
            </p>
            <button type="button" onClick={() => setConfirmingDelete(true)} className="btn btn-danger btn-sm mt-3" aria-label="Delete my account">
              Delete my account
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--text)]">
              If you delete: your personal details, messages, posts and profile are removed; you leave the
              directory, matching and messaging; and you are signed out everywhere. Your VPID page will show
              “Deleted” with only the deletion date — no personal details. Outcomes that were confirmed by
              both sides stay in the platform's totals as anonymised counts only, never with your name.
            </p>
            {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">{error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={deleteAccount.isPending} onClick={() => deleteAccount.mutate()} className="btn btn-danger flex-1" aria-label="Yes, delete my account permanently">
                {deleteAccount.isPending ? "Deleting…" : "Yes, delete my account"}
              </button>
              <button type="button" disabled={deleteAccount.isPending} onClick={() => setConfirmingDelete(false)} className="btn btn-soft flex-1" aria-label="Keep my account">
                Keep my account
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. App shell — header nav, view routing, session state, demo seed.
// ---------------------------------------------------------------------------

const SESSION_KEY = "vp_user";

function loadSession(): Member | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Member) : null;
  } catch {
    return null;
  }
}

export function App() {
  const [view, setView] = useState<View>("home");
  const [user, setUser] = useState<Member | null>(() => loadSession());
  const [problemId, setProblemId] = useState<number>(0);
  const [communityId, setCommunityId] = useState<number>(0);
  const [clinicId, setClinicId] = useState<number>(0);
  const [profileUserId, setProfileUserId] = useState<number>(0);
  const [articleId, setArticleId] = useState<number>(0);
  const [verifySeed, setVerifySeed] = useState("");
  // Simple-UX core state (edit v6): open conversation, open Problem Room,
  // and the directory preset behind the "Mentors" nav item.
  const [conversationId, setConversationId] = useState<number>(0);
  const [roomId, setRoomId] = useState<number>(0);
  const [discoverPreset, setDiscoverPreset] = useState<"All" | "Mentor">("All");
  // Toast stack: short confirmations for key actions, newest last, each
  // auto-dismissing. Rendered fixed at the bottom of the viewport.
  const [toasts, setToasts] = useState<Array<{ id: number; text: string }>>([]);
  const toast = (text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  };

  // One-time demo seeds: all server actions are guarded (meta.demo_seeded,
  // meta.demo_seed_v2, meta.demo_seed_v3), so calling them on load is safe —
  // they no-op after the first run and never touch real user rows. They run
  // in order: each seed builds on the previous demo network.
  useQuery({
    queryKey: ["seed-demo"],
    queryFn: async () => {
      await api.seedDemo({});
      await api.seedDifferentiators({});
      await api.seedV2Features({});
      // v4 seed (edit v6): demo DMs, the in-progress demo Problem Room,
      // community discussion posts, demo "Verified" status.
      await api.seedSimpleUx({});
      // v5 seed (safety edit): two blocked-attempt examples in the Trust
      // Shield demo view (a mild scam placeholder + a masked contact
      // first message). Nothing abusive is shown anywhere public.
      await api.seedSafetyDemo({});
      // v7 seed (admin edit): the ONE demo admin login
      // (admin@demo.veripeers.in) — a staff account with no profile and
      // no VPID. Guarded server-side like every other seed.
      await api.seedAdminDemo({});
      // v6 seed (partner edit): the demo Partner Community example —
      // "Pune SaaS Founders" converted with a working invite code, a
      // pinned post, an announcement and one pending join request.
      await api.seedPartnerDemo({});
      // v8 seed (magnet edit): the Community Magnet examples — chapters
      // + Chapter Leads + a Moderator on the demo partner community,
      // sponsorship proposals, a community fund with real credits, a
      // demo E-Cell (Problem League) and a demo corporate community
      // (client board + talent window).
      return api.seedCommunityMagnet({});
    },
    staleTime: Infinity,
  });

  // Unread DM total for the Messages nav badge (edit v6).
  const convList = useQuery({
    queryKey: ["conversations", user?.userId ?? 0],
    queryFn: () => api.listConversations({ userId: user!.userId }),
    enabled: !!user,
  });
  const totalUnread = convList.data?.totalUnread ?? 0;

  const nav: Nav = {
    go: (v) => { setView(v); window.scrollTo({ top: 0 }); },
    openProblem: (id) => { setProblemId(id); setView("problem"); window.scrollTo({ top: 0 }); },
    openCommunity: (id) => { setCommunityId(id); setView("community"); window.scrollTo({ top: 0 }); },
    openSeal: (id) => { setCommunityId(id); setView("seal"); window.scrollTo({ top: 0 }); },
    openClinic: (id) => { setClinicId(id); setView("clinic"); window.scrollTo({ top: 0 }); },
    openProfile: (userId) => { setProfileUserId(userId); setView("profile"); window.scrollTo({ top: 0 }); },
    openArticle: (id) => { setArticleId(id); setView("article"); window.scrollTo({ top: 0 }); },
    verifyVpid: (vpid) => { setVerifySeed(vpid); setView("verify"); window.scrollTo({ top: 0 }); },
    goMentors: () => { setDiscoverPreset("Mentor"); setView("discover"); window.scrollTo({ top: 0 }); },
    goDiscover: () => { setDiscoverPreset("All"); setView("discover"); window.scrollTo({ top: 0 }); },
    // "Message" buttons everywhere call this: get-or-create the thread
    // on the server, then open it. Signed-out visitors go to sign-in.
    openChatWith: (otherUserId) => {
      if (!user) { setView("auth"); window.scrollTo({ top: 0 }); return; }
      void api.startConversation({ userId: user.userId, otherUserId }).then((res) => {
        setConversationId(res.conversationId);
        setView("chat");
        window.scrollTo({ top: 0 });
      }).catch((e: unknown) => {
        // Privacy / young-safety refusals carry a plain reason from the
        // server (e.g. "This member does not accept message requests") —
        // show it word for word instead of a generic failure.
        toast(e instanceof Error && e.message ? e.message : "Could not open the chat. Try again.");
      });
    },
    openConversation: (id) => { setConversationId(id); setView("chat"); window.scrollTo({ top: 0 }); },
    openRoom: (id) => { setRoomId(id); setView("room"); window.scrollTo({ top: 0 }); },
    toast,
  };

  const signInAs = (m: Member) => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(m));
    setUser(m);
    // Admin sign-in lands directly on the Admin Panel (admin edit) —
    // an admin has no member dashboard, VPID card or profile.
    setView(m.role === "Admin" ? "admin" : "dashboard");
    window.scrollTo({ top: 0 });
  };
  const signOut = () => {
    localStorage.removeItem(SESSION_KEY);
    setUser(null);
    setView("home");
  };

  // SESSION VALIDATION (safety v2): if this account used "Sign out
  // everywhere" on another device, the stored session version here is
  // stale — checkSession says so and this device signs out too. Runs
  // once per signed-in identity/version, never in a loop.
  const sessionKey = user ? `${user.userId}:${user.sessionVersion}` : "";
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void api.checkSession({ userId: user.userId, sessionVersion: user.sessionVersion }).then((res) => {
      if (!cancelled && !res.valid) {
        signOut();
        toast("You were signed out — “Sign out everywhere” was used on this account.");
      }
    }).catch(() => { /* offline / transient: stay signed in, retry next load */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);

  // MAIN NAV (edit v6, brief §A): exactly 5 plain items — Home, Problems,
  // Mentors, Communities, Messages — plus "More" for everything else
  // (Discover, Sessions, Clinics, Leaderboard, Library, Verify, Trust
  // Shield, Dashboard). A first-time user should not need a manual.
  const navItems: Array<{ key: string; label: string; onClick: () => void; active: boolean; badge?: number }> = [
    { key: "home", label: "Home", onClick: () => nav.go("home"), active: view === "home" },
    { key: "problems", label: "Problems", onClick: () => nav.go("problems"), active: view === "problems" || view === "problem" || view === "room" },
    { key: "mentors", label: "Mentors", onClick: () => nav.goMentors(), active: view === "discover" && discoverPreset === "Mentor" },
    { key: "communities", label: "Communities", onClick: () => nav.go("communities"), active: view === "communities" || view === "community" || view === "seal" || view === "league" },
    { key: "messages", label: "Messages", onClick: () => nav.go("messages"), active: view === "messages" || view === "chat", badge: user ? totalUnread : 0 },
    // ADMIN PANEL link (admin edit): rendered ONLY when the signed-in
    // account is the Admin account. Normal users never see this item —
    // and even if they called the actions directly, the server refuses
    // (§17 requireAdmin). It is staff tooling, not a member feature.
    ...(user?.role === "Admin"
      ? [{ key: "admin", label: "Admin Panel", onClick: () => nav.go("admin"), active: view === "admin" }]
      : []),
    { key: "more", label: "More", onClick: () => nav.go("more"), active: ["more", "discover", "sessions", "clinics", "clinic", "leaderboard", "library", "article", "verify", "trust", "rules", "partners", "ethics", "privacy", "terms", "cookies", "grievance", "compliance", "developers", "dashboard", "profile", "sponsors"].includes(view) && !(view === "discover" && discoverPreset === "Mentor") },
  ];
  // Footer link system — quiet white-on-navy text buttons, one per real view.
  const footHead = "text-[13px] font-bold text-white";
  const footBtn =
    "block min-h-9 py-1 text-left text-[13px] font-medium text-white/65 transition-colors hover:text-white";

  // (The old per-view isActive helper was replaced by the navItems
  //  `active` flags above in edit v6 — one place decides what is lit.)

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <SafeAreaTopScrim backgroundColor="var(--surface)" />
      {/* Sticky glassy header: translucent white + blur, gold underline on
          the active nav item. The nav WRAPS onto extra rows on small
          screens — every item stays fully visible and reachable, and the
          page itself never overflows horizontally. */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-white/85 pt-safe shadow-[0_1px_8px_rgb(11_35_64/0.05)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-1.5 sm:px-6">
          <button type="button" onClick={() => nav.go("home")} className="min-h-10 text-left" aria-label="VeriPeers home">
            <span className="text-[17px] font-extrabold tracking-tight text-[var(--navy)]">Veri<span className="text-[var(--gold-deep)]">Peers</span></span>
            <span className="block text-[10px] font-semibold tracking-[0.14em] text-[var(--dim)] uppercase">Verified People · Real Progress</span>
          </button>
          {user ? (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => nav.go(user.role === "Admin" ? "admin" : "dashboard")} className={`min-h-10 rounded-lg px-3 text-sm font-bold ${view === "dashboard" || view === "admin" ? "bg-[var(--navy)] text-white" : "bg-[var(--navy-soft)] text-[var(--navy)]"}`}>
                {user.name.split(" ")[0]} · {user.role}
              </button>
              <button type="button" onClick={signOut} className="btn btn-ghost btn-sm" aria-label="Sign out">
                Sign out
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => nav.go("auth")} className="btn btn-primary btn-compact">
              Sign in / Join
            </button>
          )}
        </div>
        <nav className="vp-nav-scroll mx-auto flex max-w-6xl flex-nowrap gap-1 overflow-x-auto px-4 pb-1.5 sm:flex-wrap sm:overflow-visible sm:px-6" aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              key={item.key} type="button" onClick={item.onClick}
              aria-current={item.active ? "page" : undefined}
              aria-label={item.badge ? `${item.label}, ${item.badge} unread` : item.label}
              className={`relative min-h-11 shrink-0 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap transition-colors ${item.active ? "bg-[var(--navy)] text-white" : "text-[var(--navy)] hover:bg-[var(--navy-soft)]"}`}
            >
              {item.label}
              {item.badge ? (
                <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent-2)] px-1 text-[11px] font-extrabold text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
        {view === "home" && <HomeView nav={nav} user={user} />}
        {view === "problems" && <ProblemsView nav={nav} user={user} />}
        {view === "problem" && <ProblemDetailView nav={nav} user={user} problemId={problemId} />}
        {view === "discover" && <DiscoverView key={discoverPreset} nav={nav} user={user} initialRole={discoverPreset} />}
        {view === "messages" && <MessagesView nav={nav} user={user} />}
        {view === "chat" && <ChatView nav={nav} user={user} conversationId={conversationId} />}
        {view === "room" && <RoomView nav={nav} user={user} roomId={roomId} />}
        {view === "more" && <MoreView nav={nav} user={user} />}
        {view === "profile" && <ProfileView nav={nav} user={user} userId={profileUserId} />}
        {view === "communities" && <CommunitiesView nav={nav} user={user} />}
        {view === "community" && <CommunityDetailView nav={nav} user={user} communityId={communityId} />}
        {view === "seal" && <SealView nav={nav} communityId={communityId} />}
        {view === "sponsors" && <SponsorsView nav={nav} user={user} />}
        {view === "league" && <LeagueView nav={nav} />}
        {view === "clinics" && <ClinicsView nav={nav} />}
        {view === "clinic" && <ClinicDetailView nav={nav} user={user} clinicId={clinicId} />}
        {view === "leaderboard" && <LeaderboardView nav={nav} />}
        {view === "library" && <LibraryView nav={nav} />}
        {view === "article" && <ArticleView nav={nav} problemId={articleId} />}
        {view === "trust" && <TrustView nav={nav} user={user} />}
        {view === "rules" && <RulesView nav={nav} />}
        {view === "partners" && <PartnersView nav={nav} />}
        {view === "ethics" && <EthicsView nav={nav} />}
        {view === "privacy" && <PrivacyView nav={nav} />}
        {view === "terms" && <TermsView nav={nav} />}
        {view === "cookies" && <CookiesView />}
        {view === "grievance" && <GrievanceView nav={nav} />}
        {view === "compliance" && <ComplianceView nav={nav} />}
        {view === "developers" && <DevelopersView />}
        {view === "sessions" && <SessionsView nav={nav} user={user} />}
        {view === "verify" && <VerifyView nav={nav} initialVpid={verifySeed} />}
        {view === "auth" && <AuthView nav={nav} onSignedIn={signInAs} />}
        {/* ADMIN PANEL (admin edit): only the Admin account ever renders
            this — the nav link is admin-only and signInAs routes admins
            here. Anyone else landing on the view (typed state, stale
            session) gets the sign-in form; and the actions behind the
            panel refuse non-admins on the server regardless (§17). */}
        {view === "admin" && (user?.role === "Admin"
          ? <AdminView nav={nav} user={user} />
          : <AuthView nav={nav} onSignedIn={signInAs} />)}
        {view === "dashboard" && (user
          ? (user.role === "Admin"
            ? <AdminView nav={nav} user={user} />
            : <DashboardView nav={nav} user={user} onUserRefresh={(m) => { localStorage.setItem(SESSION_KEY, JSON.stringify(m)); setUser(m); }} onAccountDeleted={signOut} />)
          : <AuthView nav={nav} onSignedIn={signInAs} />)}
      </main>

      {/* Toast stack — confirmations for key actions (bottom-centred,
          above the safe area, never blocking the content for long). */}
      <div className="vp-toast-stack pointer-events-none fixed inset-x-0 bottom-4 z-30 flex flex-col items-center gap-2 px-4 pb-safe" aria-live="polite">
        {toasts.map((t) => (
          <p key={t.id} className="vp-toast pointer-events-auto max-w-md rounded-xl bg-[var(--navy)] px-5 py-3 text-center text-sm font-semibold text-white shadow-[var(--shadow-lift)] ring-1 ring-white/25">
            {t.text}
          </p>
        ))}
      </div>

      {/* Navy footer: brand + Product / Trust / Company / Legal columns.
          Every link goes to a real view in this app. Small print carries
          the partners line (the same four names as the Partners page)
          and the verification note — no operator name. */}
      <footer className="bg-[var(--navy)] text-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
            <div>
              <p className="text-[17px] font-extrabold tracking-tight">
                Veri<span className="text-[var(--accent-2)]">Peers</span>
              </p>
              <p className="mt-2 max-w-xs text-[13px] leading-relaxed text-white/65">
                Verified People. Meaningful Connections. Real Progress. Founders post real problems;
                verified mentors and peers respond; the outcome is recorded.
              </p>
            </div>
            <nav aria-label="Product">
              <p className={footHead}>Product</p>
              <div className="mt-2">
                <button type="button" className={footBtn} onClick={() => nav.go("problems")}>Problem board</button>
                <button type="button" className={footBtn} onClick={() => nav.go("discover")}>Discover people</button>
                <button type="button" className={footBtn} onClick={() => nav.go("communities")}>Communities</button>
                <button type="button" className={footBtn} onClick={() => nav.go("clinics")}>Problem Clinics</button>
                <button type="button" className={footBtn} onClick={() => nav.go("sponsors")}>Sponsor a community</button>
                <button type="button" className={footBtn} onClick={() => nav.go("league")}>E-Cell Problem League</button>
                <button type="button" className={footBtn} onClick={() => nav.go("sessions")}>Mentorship sessions</button>
                <button type="button" className={footBtn} onClick={() => nav.go("library")}>Knowledge Library</button>
              </div>
            </nav>
            <nav aria-label="Trust">
              <p className={footHead}>Trust</p>
              <div className="mt-2">
                <button type="button" className={footBtn} onClick={() => nav.go("verify")}>Verify a VPID</button>
                <button type="button" className={footBtn} onClick={() => nav.go("ethics")}>Our Ethics</button>
                <button type="button" className={footBtn} onClick={() => nav.go("compliance")}>Verification standard</button>
                <button type="button" className={footBtn} onClick={() => nav.go("rules")}>Professional Rules</button>
                <button type="button" className={footBtn} onClick={() => nav.go("trust")}>Trust Shield reports</button>
                <button type="button" className={footBtn} onClick={() => nav.go("leaderboard")}>Help Leaderboard</button>
                <button type="button" className={footBtn} onClick={() => nav.go("discover")}>Member directory</button>
              </div>
            </nav>
            <nav aria-label="Company">
              <p className={footHead}>Company</p>
              <div className="mt-2">
                <button type="button" className={footBtn} onClick={() => nav.go("home")}>About VeriPeers</button>
                <button type="button" className={footBtn} onClick={() => nav.go("partners")}>Partners</button>
                <button type="button" className={footBtn} onClick={() => nav.go("developers")}>For Developers</button>
                <button type="button" className={footBtn} onClick={() => nav.go("auth")}>Join VeriPeers</button>
                <button type="button" className={footBtn} onClick={() => nav.go("auth")}>Sign in</button>
                <button type="button" className={footBtn} onClick={() => nav.go("dashboard")}>Your dashboard</button>
              </div>
            </nav>
            <nav aria-label="Legal">
              <p className={footHead}>Legal</p>
              <div className="mt-2">
                <button type="button" className={footBtn} onClick={() => nav.go("privacy")}>Privacy Policy</button>
                <button type="button" className={footBtn} onClick={() => nav.go("terms")}>Terms of Use</button>
                <button type="button" className={footBtn} onClick={() => nav.go("cookies")}>Cookie Policy</button>
                <button type="button" className={footBtn} onClick={() => nav.go("grievance")}>Grievance</button>
                <button type="button" className={footBtn} onClick={() => nav.go("partners")}>Our partners</button>
              </div>
            </nav>
          </div>
          <div className="mt-10 border-t border-white/10 pt-5 text-xs leading-relaxed text-white/55">
            <p>
              Partners: GoDaddy, Razorpay, HubSpot for Startups and E-Cell MESWCOE (member benefits
              as per partner terms). All prices in ₹ (INR).
            </p>
            <p className="mt-1">
              Verification on VeriPeers records the checks listed on each member's public VPID page —
              including what was not checked. Demo accounts and demo content are labelled “Demo”.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
