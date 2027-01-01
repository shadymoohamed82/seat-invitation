"use client";

/**
 * Team panel (premium slice 3, flag on only — the page 404s while
 * off). Create a team, invite by a link the host copies and sends
 * themselves (nothing automatic, ever), accept an invite on an
 * explicit tap, remove members, assign own events. All authority
 * is server-side; this component only renders what the scoped
 * APIs return.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import { LoadFailedNotice } from "@/components/ui";
import { useLang } from "@/components/LanguageProvider";
import cmd from "@/components/organizer/command-center.module.css";
import {
  inviteLinkFrom, nextSelected, parseDetailPayload, parseWorkspacesPayload,
  type Member, type MyEvent, type Role, type TeamEvent, type Workspace,
} from "./team-load";

async function api(path: string, init?: RequestInit): Promise<Response> {
  return fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...csrfHeaders(), ...(init?.headers ?? {}) },
  });
}

/* What each role can do — words mirror the server matrix
   (src/lib/shared/team-permissions.ts), never wider. Local
   EN/AR parity (NightReadiness precedent); dict keys are the
   union lane's to add. */
const PERMISSION_COPY = {
  title: { en: "What each role can do", ar: "كل دور يقدر يعمل إيه" },
  owner: { en: "Everything, including settings, door PIN, exporting the guest list, deleting the event and changing roles.", ar: "كل حاجة، بما فيها الإعدادات والرقم السري للباب وتصدير قائمة الضيوف وحذف المناسبة وتغيير الأدوار." },
  admin: { en: "Manage guests and settings, export the guest list, invite members and viewers. No door PIN, no deleting.", ar: "إدارة الضيوف والإعدادات وتصدير قائمة الضيوف ودعوة الأعضاء والمشاهدين. من غير الرقم السري للباب ولا حذف." },
  member: { en: "Manage guests and replies on assigned events, and export their guest list. No settings changes.", ar: "إدارة الضيوف والردود في المناسبات المخصصة ليه، وتصدير قائمة ضيوفها. من غير تغيير الإعدادات." },
  viewer: { en: "Look only, on assigned events. No export — guest contact details and entry codes stay hidden.", ar: "مشاهدة بس، في المناسبات المخصصة ليه. من غير تصدير — بيانات تواصل الضيوف ورموز الدخول بتفضل مخفية." },
} as const;

export default function TeamPanel({ dict, inviteToken }: { dict: Dict; inviteToken: string | null }) {
  const { lang } = useLang();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [myEvents, setMyEvents] = useState<MyEvent[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [teamEvents, setTeamEvents] = useState<TeamEvent[]>([]);
  const [name, setName] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member" | "viewer">("member");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteEmailInvalid, setInviteEmailInvalid] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState(false);
  // A failed load is not "no teams" / "no events": each load
  // carries its own failure + retry, and empty copy renders only
  // after that load has actually landed.
  const [loadFailed, setLoadFailed] = useState(false);
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [detailFailed, setDetailFailed] = useState(false);
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const [loadBusy, setLoadBusy] = useState(false);
  // Overlapping loads: only the latest list/detail response may
  // write state — a slow previous team's detail must never stand
  // under the team selected since (its member actions would aim
  // at the wrong workspace).
  const loadSeq = useRef(0);
  const detailSeq = useRef(0);
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [confirming, setConfirming] = useState<"transfer" | "delete" | null>(null);
  // Remove/leave is destructive and was one tap: first tap arms,
  // second confirms (the guest-remove pattern). Armed member only.
  const [removeArmed, setRemoveArmed] = useState<string | null>(null);

  const roleLabel = (role: Role) =>
    role === "owner" ? dict.teamRoleOwner
    : role === "admin" ? dict.teamRoleAdmin
    : role === "member" ? dict.teamRoleMember
    : dict.teamRoleViewer;

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const current = () => seq === loadSeq.current;
    setLoadBusy(true);
    try {
      const res = await api("/api/team/workspaces");
      if (!current()) return;
      if (!res.ok) { setLoadFailed(true); return; }
      // A 200 with the wrong shape is a failed load, not an
      // empty team list and not a crash mid-render.
      const data = parseWorkspacesPayload(await res.json().catch(() => null));
      if (!current()) return;
      if (!data) { setLoadFailed(true); return; }
      setWorkspaces(data.workspaces);
      setMyEvents(data.myEvents);
      setSelected((cur) => nextSelected(cur, data.workspaces));
      setTeamsLoaded(true);
      setLoadFailed(false);
      // Recovery clears the stale mutation error too.
      setError(false);
    } catch {
      if (current()) setLoadFailed(true);
    } finally {
      if (current()) setLoadBusy(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const loadDetail = useCallback(async (workspaceId: string) => {
    const seq = ++detailSeq.current;
    const current = () => seq === detailSeq.current;
    setLoadBusy(true);
    try {
      const res = await api(`/api/team/workspaces/${workspaceId}`);
      if (!current()) return;
      if (!res.ok) { setDetailFailed(true); return; }
      const data = parseDetailPayload(await res.json().catch(() => null));
      if (!current()) return;
      if (!data) { setDetailFailed(true); return; }
      setMembers(data.members);
      setTeamEvents(data.events);
      setDetailFor(workspaceId);
      setDetailFailed(false);
    } catch {
      if (current()) setDetailFailed(true);
    } finally {
      if (current()) setLoadBusy(false);
    }
  }, []);

  // Switching teams drops the previous team's invite link and
  // detail failure — neither may stand under the new team. (Keyed
  // on selected only: a list reload after creating an invite must
  // not clear the link it just made.)
  useEffect(() => {
    setInviteLink(null);
    setCopied(false);
    setDetailFailed(false);
    // An email/role chosen for one team must not invite that
    // person into the next team by inertia.
    setInviteEmail("");
    setInviteEmailInvalid(false);
    setInviteRole("member");
  }, [selected]);

  useEffect(() => {
    if (!selected) { setMembers([]); setTeamEvents([]); setDetailFor(null); return; }
    // Another team's members never stand in for this one while
    // its load is in flight or failed.
    if (detailFor !== selected) { setMembers([]); setTeamEvents([]); }
    void loadDetail(selected);
    // detailFor is read for the clear above, not a trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, workspaces, loadDetail]);

  async function run(
    fn: () => Promise<Response>,
    after?: (data: never) => boolean | void,
  ) {
    setBusy(true); setError(false);
    try {
      const res = await fn();
      if (!res.ok) { setError(true); return; }
      // A 200 whose body cannot support the success claim (no
      // invite path, no created workspace) is an honest error —
      // never a fake link or a thrown-after-success that skips
      // the resync. The list reloads either way.
      let claimed = true;
      try {
        claimed = after?.((await res.json().catch(() => ({}))) as never) !== false;
      } catch { claimed = false; }
      await load();
      if (!claimed) setError(true);
    } catch { setError(true); } finally { setBusy(false); }
  }

  const current = workspaces.find((w) => w.id === selected) ?? null;
  useEffect(() => { setRename(current?.name ?? ""); setTransferTo(""); setConfirming(null); }, [current?.id, current?.name]);
  const canInvite = current?.role === "owner" || current?.role === "admin";
  // An admin invites strictly below admin; never submit a role the
  // server must refuse (state may carry "admin" from an owner team).
  const effectiveInviteRole = current?.role === "admin" && inviteRole === "admin" ? "member" : inviteRole;
  // Mirror the server exactly (roundperm): owner removes any
  // non-owner; admin removes member/viewer only; anyone non-owner
  // may leave. No button the server would refuse.
  const canRemove = (m: Member) =>
    m.isSelf ? m.role !== "owner"
    : current?.role === "owner" ? m.role !== "owner"
    : current?.role === "admin" ? (m.role === "member" || m.role === "viewer")
    : false;

  // Rebuild38 order: invite waiting on you first, your teams and
  // members (the operating surface), invite/assign, create a new
  // team, owner manage/danger last. Role-true throughout: invite
  // owner/admin only, manage owner only, remove mirrors server.
  return (
    <div className="mt-8 space-y-8">
      {error && <p className="text-sm font-semibold" role="alert">{dict.teamError}</p>}
      {loadFailed && <LoadFailedNotice onRetry={() => void load()} retryBusy={loadBusy} />}
      {inviteToken && !joined && (
        <section className="card p-5">
          <h2 className="chrome-title text-2xl">{dict.teamAcceptTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.teamAcceptWhat}</p>
          <button type="button" disabled={busy}
            className="btn-primary mt-4 rounded-full px-5 py-3 text-sm font-bold"
            onClick={() => void run(
              () => api("/api/team/invites/accept", { method: "POST", body: JSON.stringify({ token: inviteToken }) }),
              () => setJoined(true))}>
            {dict.teamAcceptAction}
          </button>
        </section>
      )}
      {joined && <p className="text-sm font-semibold" role="status">{dict.teamAcceptDone}</p>}

      <section>
        <h2 className="chrome-title text-2xl">{dict.teamYourTeams}</h2>
        {workspaces.length === 0 ? (
          teamsLoaded && !loadFailed ? (
            <p data-team-empty className="card mt-3 p-5 text-sm font-semibold leading-relaxed">{dict.teamEmpty}</p>
          ) : null
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {workspaces.map((w) => (
              <button key={w.id} type="button" onClick={() => setSelected(w.id)}
                aria-pressed={w.id === selected}
                className="btn-secondary rounded-full px-4 py-2 text-sm font-semibold">
                <bdi>{w.name}</bdi> · {roleLabel(w.role)}
              </button>
            ))}
          </div>
        )}
      </section>

      {current && (
        <>
          <section className="card p-5">
            <h2 className="chrome-title text-2xl">{dict.teamMembers}</h2>
            {detailFailed && <LoadFailedNotice onRetry={() => void loadDetail(current.id)} retryBusy={loadBusy} />}
            {detailFor !== current.id && !detailFailed && (
              <p className="mt-3 text-sm chrome-ink-2" role="status">{dict.loading}</p>
            )}
            <ul className="mt-3 space-y-2">
              {members.map((m) => (
                <li key={m.accountId} className={`flex items-center justify-between gap-3 text-sm ${cmd.memberRow}`}>
                  {/* Slice 6: per-member permissions — the owner
                      sets each member's role; server enforces
                      owner-only, never grants owner. */}
                  {(m.displayName || m.email) && (
                    <span className={`min-w-0 flex-1 ${cmd.memberName}`} dir="auto">
                      <bdi>{m.displayName || m.email}</bdi>
                      {m.displayName && m.email ? <span className="chrome-ink-2"> · <bdi>{m.email}</bdi></span> : null}
                      {m.email && m.emailVerified === false ? <span className="chrome-ink-2"> · {dict.teamEmailUnverified}</span> : null}
                    </span>
                  )}
                  {current.role === "owner" && m.role !== "owner" ? (
                    <select value={m.role} disabled={busy}
                      aria-label={`${dict.teamRoleLabel}: ${m.displayName || m.email || roleLabel(m.role)}`}
                      onChange={(e) => void run(() => api(
                        `/api/team/workspaces/${current.id}/members/${m.accountId}`,
                        { method: "PATCH", body: JSON.stringify({ role: e.target.value }) }))}
                      className="field rounded-full px-4 py-2">
                      <option value="admin">{dict.teamRoleAdmin}</option>
                      <option value="member">{dict.teamRoleMember}</option>
                      <option value="viewer">{dict.teamRoleViewer}</option>
                    </select>
                  ) : (
                    <span>{roleLabel(m.role)}</span>
                  )}
                  {canRemove(m) && (removeArmed === m.accountId ? (
                    <span className="flex items-center gap-2">
                      <button type="button" disabled={busy}
                        className="inline-flex min-h-11 items-center font-bold underline"
                        style={{ color: "var(--chrome-danger)" }}
                        onClick={() => { setRemoveArmed(null); void run(() => api(
                          `/api/team/workspaces/${current.id}/members/${m.accountId}`, { method: "DELETE" })); }}>
                        {m.isSelf ? dict.teamLeave : dict.teamRemove}
                      </button>
                      <button type="button" disabled={busy}
                        className="inline-flex min-h-11 items-center font-semibold underline"
                        onClick={() => setRemoveArmed(null)}>
                        {dict.cancel}
                      </button>
                    </span>
                  ) : (
                    <button type="button" disabled={busy}
                      className="inline-flex min-h-11 items-center font-semibold underline"
                      onClick={() => setRemoveArmed(m.accountId)}>
                      {m.isSelf ? dict.teamLeave : dict.teamRemove}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
            <h3 className="mt-6 text-base font-bold">{PERMISSION_COPY.title[lang]}</h3>
            <div data-team-permissions>
              {(["owner", "admin", "member", "viewer"] as const).map((role) => (
                <p key={role} className={cmd.permissionRow}>
                  <span className={cmd.permissionRole}>{roleLabel(role)}</span>
                  <span className={cmd.permissionWhat}>{PERMISSION_COPY[role][lang]}</span>
                </p>
              ))}
            </div>
            <h3 className="mt-6 text-base font-bold">{dict.teamEvents}</h3>
            {teamEvents.length === 0 ? (
              detailFor === current.id && !detailFailed ? (
                <p className="mt-1 text-sm chrome-ink-2">{dict.teamNoEvents}</p>
              ) : null
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {teamEvents.map((e) => (
                  <li key={e.id}><Link href={`/events/${e.id}`} className="inline-flex min-h-11 items-center font-semibold underline"><bdi>{e.name}</bdi></Link></li>
                ))}
              </ul>
            )}
          </section>

          {canInvite && (
            <section className="card p-5">
              <h2 className="chrome-title text-2xl">{dict.teamInviteTitle}</h2>
              <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.teamInviteWhat}</p>
              <form className="mt-4 flex flex-wrap gap-3" noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  const email = inviteEmail.trim();
                  // Optional, but a typed email must be whole:
                  // refuse in place with the reason, never a
                  // generic server error after the tap.
                  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    setInviteEmailInvalid(true);
                    return;
                  }
                  setInviteEmailInvalid(false);
                  void run(
                    () => api(`/api/team/workspaces/${current.id}/invites`, {
                      method: "POST",
                      body: JSON.stringify({ role: effectiveInviteRole, email: email || null }),
                    }),
                    (d: { invitePath?: string }) => {
                      const link = inviteLinkFrom(window.location.origin, d);
                      if (!link) return false;
                      setInviteLink(link);
                      setCopied(false);
                    });
                }}>
                <select value={effectiveInviteRole} aria-label={dict.teamRoleLabel}
                  onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
                  className="field rounded-full px-4 py-3">
                  {current.role === "owner" && <option value="admin">{dict.teamRoleAdmin}</option>}
                  <option value="member">{dict.teamRoleMember}</option>
                  <option value="viewer">{dict.teamRoleViewer}</option>
                </select>
                <input value={inviteEmail} onChange={(e) => { setInviteEmail(e.target.value); setInviteEmailInvalid(false); }}
                  type="email" autoComplete="email" inputMode="email" dir="ltr"
                  placeholder={dict.teamInviteEmail} aria-label={dict.teamInviteEmail}
                  aria-invalid={inviteEmailInvalid || undefined}
                  className="field min-w-52 flex-1 rounded-full px-4 py-3" />
                <button type="submit" disabled={busy}
                  className="btn-primary rounded-full px-5 py-3 text-sm font-bold">
                  {dict.teamInviteCreate}
                </button>
              </form>
              {inviteEmailInvalid && (
                <p role="alert" className="mt-2 text-sm font-semibold" style={{ color: "var(--chrome-danger)" }}>
                  {dict.teamInviteEmailInvalid}
                </p>
              )}
              {inviteLink && (
                <div className="mt-4">
                  <p className="text-sm font-semibold">{dict.teamInviteLinkOnce}</p>
                  <p dir="ltr" className="mt-2 break-all text-sm chrome-ink-2">{inviteLink}</p>
                  <button type="button" className="btn-secondary mt-3 rounded-full px-4 py-2 text-sm font-semibold"
                    onClick={() => void (async () => {
                      try {
                        await navigator.clipboard.writeText(inviteLink);
                        setCopied(true);
                      } catch {
                        // No clipboard / denied: never claim "Copied".
                        setCopied(false);
                        setError(true);
                      }
                    })()}>
                    {copied ? dict.teamCopied : dict.teamCopy}
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {myEvents.length > 0 && workspaces.some((w) => w.role === "owner") && (
        <section className="card p-5">
          <h2 className="chrome-title text-2xl">{dict.teamAssignTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.teamAssignWhat}</p>
          <ul className="mt-4 space-y-3">
            {myEvents.map((e) => (
              <AssignRow key={e.id} event={e} workspaces={workspaces} dict={dict}
                busy={busy} onAssign={(workspaceId) => void run(() => api(
                  `/api/team/events/${e.id}/workspace`,
                  { method: "PUT", body: JSON.stringify({ workspaceId }) }))} />
            ))}
          </ul>
        </section>
      )}
      <section className="card p-5">
        <h2 className="chrome-title text-2xl">{dict.teamCreateTitle}</h2>
        <form className="mt-4 flex flex-wrap gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void run(
              () => api("/api/team/workspaces", { method: "POST", body: JSON.stringify({ name: name.trim() }) }),
              (d: { workspace?: Workspace }) => {
                if (!d.workspace?.id) return false;
                setName(""); setSelected(d.workspace.id);
              });
          }}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80}
            placeholder={dict.teamNamePlaceholder} aria-label={dict.teamNamePlaceholder}
            className="field min-w-52 flex-1 rounded-full px-4 py-3" />
          <button type="submit" disabled={busy || !name.trim()}
            className="btn-secondary rounded-full px-5 py-3 text-sm font-bold">
            {dict.teamCreateAction}
          </button>
        </form>
      </section>

        {current && current.role === "owner" && (
          <section className="card p-5">
            <h2 className="chrome-title text-2xl">{dict.teamManageTitle}</h2>
            <p className="mt-3 text-sm leading-relaxed chrome-ink-2">{dict.teamRenameWhat}</p>
            <form className="mt-3 flex flex-wrap gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!rename.trim() || rename.trim() === current.name) return;
                void run(() => api(`/api/team/workspaces/${current.id}`,
                  { method: "PATCH", body: JSON.stringify({ name: rename.trim() }) }));
              }}>
              <input value={rename} onChange={(e) => setRename(e.target.value)} maxLength={80}
                aria-label={dict.teamNamePlaceholder}
                className="field min-w-52 flex-1 rounded-full px-4 py-3" />
              <button type="submit" disabled={busy || !rename.trim() || rename.trim() === current.name}
                className="btn-secondary rounded-full px-5 py-3 text-sm font-bold">
                {dict.teamSave}
              </button>
            </form>
            {members.some((m) => m.role !== "owner") && (
              <>
                <p className="mt-6 text-sm leading-relaxed chrome-ink-2">{dict.teamTransferWhat}</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <select value={transferTo} onChange={(e) => { setTransferTo(e.target.value); setConfirming(null); }}
                    aria-label={dict.teamTransferAction}
                    className="field min-w-52 flex-1 rounded-full px-4 py-3">
                    <option value="">{dict.teamMembers}</option>
                    {members.filter((m) => m.role !== "owner").map((m) => (
                      <option key={m.accountId} value={m.accountId}>
                        {(m.displayName || m.email || roleLabel(m.role))} · {roleLabel(m.role)} · {m.joinedAt.slice(0, 10)}
                      </option>
                    ))}
                  </select>
                  <button type="button" disabled={busy || !transferTo}
                    className="btn-secondary rounded-full px-5 py-3 text-sm font-bold"
                    onClick={() => setConfirming("transfer")}>
                    {dict.teamTransferAction}
                  </button>
                </div>
                {confirming === "transfer" && (
                  <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
                    <p className="text-sm font-semibold">{dict.teamTransferConfirm}</p>
                    <button type="button" disabled={busy}
                      className="btn-secondary rounded-full px-5 py-2.5 text-sm font-bold"
                      onClick={() => void run(() => api(`/api/team/workspaces/${current.id}`,
                        { method: "PATCH", body: JSON.stringify({ transferToAccountId: transferTo }) }),
                        () => setConfirming(null))}>
                      {dict.teamTransferAction}
                    </button>
                    <button type="button" disabled={busy} className="inline-flex min-h-11 items-center font-semibold underline"
                      onClick={() => setConfirming(null)}>{dict.cancel}</button>
                  </div>
                )}
              </>
            )}
            <p className="mt-6 text-sm leading-relaxed chrome-ink-2">{dict.teamDeleteWhat}</p>
            {confirming === "delete" ? (
              <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
                <p className="text-sm font-semibold">{dict.teamDeleteConfirm}</p>
                <button type="button" disabled={busy}
                  className="rounded-full px-5 py-2.5 text-sm font-bold"
                  style={{ background: "var(--chrome-danger)", color: "var(--chrome-on-danger)" }}
                  onClick={() => void run(() => api(`/api/team/workspaces/${current.id}`, { method: "DELETE" }),
                    () => { setConfirming(null); setSelected(null); })}>
                  {dict.teamDeleteAction}
                </button>
                <button type="button" disabled={busy} className="inline-flex min-h-11 items-center font-semibold underline"
                  onClick={() => setConfirming(null)}>{dict.cancel}</button>
              </div>
            ) : (
              <button type="button" disabled={busy}
                className="mt-3 inline-flex min-h-11 items-center font-semibold underline"
                style={{ color: "var(--chrome-danger)" }}
                onClick={() => setConfirming("delete")}>
                {dict.teamDeleteAction}
              </button>
            )}
          </section>
        )}
    </div>
  );
}

function AssignRow({ event, workspaces, dict, busy, onAssign }: {
  event: MyEvent; workspaces: Workspace[]; dict: Dict; busy: boolean;
  onAssign: (workspaceId: string | null) => void;
}) {
  const [choice, setChoice] = useState<string>(event.workspaceId ?? "");
  useEffect(() => { setChoice(event.workspaceId ?? ""); }, [event.workspaceId]);
  return (
    <li className="flex flex-wrap items-center gap-3 text-sm">
      <span className="min-w-40 flex-1 font-semibold"><bdi>{event.name}</bdi></span>
      <select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label={`${dict.teamAssignTitle}: ${event.name}`}
        className="field rounded-full px-4 py-2">
        <option value="">{dict.teamAssignNone}</option>
        {workspaces.filter((w) => w.role === "owner").map((w) => (
          <option key={w.id} value={w.id}>{w.name}</option>
        ))}
      </select>
      <button type="button" disabled={busy || choice === (event.workspaceId ?? "")}
        className="btn-secondary rounded-full px-4 py-2 text-sm font-semibold"
        onClick={() => onAssign(choice || null)}>
        {dict.teamSave}
      </button>
    </li>
  );
}
