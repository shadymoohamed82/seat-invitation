"use client";

/**
 * Team panel (premium slice 3, flag on only — the page 404s while
 * off). Create a team, invite by a link the host copies and sends
 * themselves (nothing automatic, ever), accept an invite on an
 * explicit tap, remove members, assign own events. All authority
 * is server-side; this component only renders what the scoped
 * APIs return.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Dict } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";

type Role = "owner" | "admin" | "member" | "viewer";
interface Workspace { id: string; name: string; role: Role }
interface MyEvent { id: string; name: string; date: string; workspaceId: string | null }
interface Member { accountId: string; role: Role; joinedAt: string; isSelf?: boolean }
interface TeamEvent { id: string; name: string; date: string }

async function api(path: string, init?: RequestInit): Promise<Response> {
  return fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...csrfHeaders(), ...(init?.headers ?? {}) },
  });
}

export default function TeamPanel({ dict, inviteToken }: { dict: Dict; inviteToken: string | null }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [myEvents, setMyEvents] = useState<MyEvent[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [teamEvents, setTeamEvents] = useState<TeamEvent[]>([]);
  const [name, setName] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member" | "viewer">("member");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [confirming, setConfirming] = useState<"transfer" | "delete" | null>(null);

  const roleLabel = (role: Role) =>
    role === "owner" ? dict.teamRoleOwner
    : role === "admin" ? dict.teamRoleAdmin
    : role === "member" ? dict.teamRoleMember
    : dict.teamRoleViewer;

  const load = useCallback(async () => {
    const res = await api("/api/team/workspaces");
    if (!res.ok) { setError(true); return; }
    const data = (await res.json()) as { workspaces: Workspace[]; myEvents: MyEvent[] };
    setWorkspaces(data.workspaces);
    setMyEvents(data.myEvents);
    setSelected((cur) => cur ?? data.workspaces[0]?.id ?? null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!selected) { setMembers([]); setTeamEvents([]); return; }
    void (async () => {
      const res = await api(`/api/team/workspaces/${selected}`);
      if (!res.ok) return;
      const data = (await res.json()) as { members: Member[]; events: TeamEvent[] };
      setMembers(data.members);
      setTeamEvents(data.events);
    })();
  }, [selected, workspaces]);

  async function run(fn: () => Promise<Response>, after?: (data: never) => void) {
    setBusy(true); setError(false);
    try {
      const res = await fn();
      if (!res.ok) { setError(true); return; }
      after?.((await res.json().catch(() => ({}))) as never);
      await load();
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

  return (
    <div className="mt-8 space-y-8">
      {error && <p className="text-sm font-semibold" role="alert">{dict.teamError}</p>}
      {inviteToken && !joined && (
        <section className="chrome-card p-5">
          <h2 className="chrome-title text-2xl">{dict.teamAcceptTitle}</h2>
          <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.teamAcceptWhat}</p>
          <button type="button" disabled={busy}
            className="btn-gold mt-4 rounded-full px-5 py-3 text-sm font-bold"
            onClick={() => void run(
              () => api("/api/team/invites/accept", { method: "POST", body: JSON.stringify({ token: inviteToken }) }),
              () => setJoined(true))}>
            {dict.teamAcceptAction}
          </button>
        </section>
      )}
      {joined && <p className="text-sm font-semibold" role="status">{dict.teamAcceptDone}</p>}

      <section className="chrome-card p-5">
        <h2 className="chrome-title text-2xl">{dict.teamCreateTitle}</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80}
            placeholder={dict.teamNamePlaceholder} aria-label={dict.teamNamePlaceholder}
            className="chrome-input min-w-52 flex-1 rounded-full px-4 py-3 text-sm" />
          <button type="button" disabled={busy || !name.trim()}
            className="btn-gold rounded-full px-5 py-3 text-sm font-bold"
            onClick={() => void run(
              () => api("/api/team/workspaces", { method: "POST", body: JSON.stringify({ name: name.trim() }) }),
              (d: { workspace: Workspace }) => { setName(""); setSelected(d.workspace.id); })}>
            {dict.teamCreateAction}
          </button>
        </div>
      </section>

      <section>
        <h2 className="chrome-title text-2xl">{dict.teamYourTeams}</h2>
        {workspaces.length === 0 ? (
          <p className="mt-2 text-sm leading-relaxed chrome-ink-2">{dict.teamEmpty}</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {workspaces.map((w) => (
              <button key={w.id} type="button" onClick={() => setSelected(w.id)}
                aria-pressed={w.id === selected}
                className="chrome-btn-secondary rounded-full px-4 py-2 text-sm font-semibold">
                <bdi>{w.name}</bdi> · {roleLabel(w.role)}
              </button>
            ))}
          </div>
        )}
      </section>

      {current && (
        <>
          <section className="chrome-card p-5">
            <h2 className="chrome-title text-2xl">{dict.teamMembers}</h2>
            <ul className="mt-3 space-y-2">
              {members.map((m) => (
                <li key={m.accountId} className="flex items-center justify-between gap-3 text-sm">
                  {/* Slice 6: per-member permissions — the owner
                      sets each member's role; server enforces
                      owner-only, never grants owner. */}
                  {current.role === "owner" && m.role !== "owner" ? (
                    <select value={m.role} disabled={busy}
                      aria-label={dict.teamMembers}
                      onChange={(e) => void run(() => api(
                        `/api/team/workspaces/${current.id}/members/${m.accountId}`,
                        { method: "PATCH", body: JSON.stringify({ role: e.target.value }) }))}
                      className="chrome-input rounded-full px-4 py-2 text-sm">
                      <option value="admin">{dict.teamRoleAdmin}</option>
                      <option value="member">{dict.teamRoleMember}</option>
                      <option value="viewer">{dict.teamRoleViewer}</option>
                    </select>
                  ) : (
                    <span>{roleLabel(m.role)}</span>
                  )}
                  {canRemove(m) && (
                    <button type="button" disabled={busy}
                      className="font-semibold underline"
                      onClick={() => void run(() => api(
                        `/api/team/workspaces/${current.id}/members/${m.accountId}`, { method: "DELETE" }))}>
                      {m.isSelf ? dict.teamLeave : dict.teamRemove}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <h3 className="mt-6 text-base font-bold">{dict.teamEvents}</h3>
            {teamEvents.length === 0 ? (
              <p className="mt-1 text-sm chrome-ink-2">{dict.teamNoEvents}</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {teamEvents.map((e) => (
                  <li key={e.id}><Link href={`/events/${e.id}`} className="font-semibold underline"><bdi>{e.name}</bdi></Link></li>
                ))}
              </ul>
            )}
          </section>

          {canInvite && (
            <section className="chrome-card p-5">
              <h2 className="chrome-title text-2xl">{dict.teamInviteTitle}</h2>
              <p className="mt-1 text-sm leading-relaxed chrome-ink-2">{dict.teamInviteWhat}</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <select value={effectiveInviteRole} aria-label={dict.teamInviteTitle}
                  onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
                  className="chrome-input rounded-full px-4 py-3 text-sm">
                  {current.role === "owner" && <option value="admin">{dict.teamRoleAdmin}</option>}
                  <option value="member">{dict.teamRoleMember}</option>
                  <option value="viewer">{dict.teamRoleViewer}</option>
                </select>
                <input value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)}
                  type="email" placeholder={dict.teamInviteEmail} aria-label={dict.teamInviteEmail}
                  className="chrome-input min-w-52 flex-1 rounded-full px-4 py-3 text-sm" />
                <button type="button" disabled={busy}
                  className="btn-gold rounded-full px-5 py-3 text-sm font-bold"
                  onClick={() => void run(
                    () => api(`/api/team/workspaces/${current.id}/invites`, {
                      method: "POST",
                      body: JSON.stringify({ role: effectiveInviteRole, email: inviteEmail.trim() || null }),
                    }),
                    (d: { invitePath: string }) => {
                      setInviteLink(`${window.location.origin}${d.invitePath}`);
                      setCopied(false);
                    })}>
                  {dict.teamInviteCreate}
                </button>
              </div>
              {inviteLink && (
                <div className="mt-4">
                  <p className="text-sm font-semibold">{dict.teamInviteLinkOnce}</p>
                  <p dir="ltr" className="mt-2 break-all text-sm chrome-ink-2">{inviteLink}</p>
                  <button type="button" className="chrome-btn-secondary mt-3 rounded-full px-4 py-2 text-sm font-semibold"
                    onClick={() => { void navigator.clipboard?.writeText(inviteLink); setCopied(true); }}>
                    {copied ? dict.teamCopied : dict.teamCopy}
                  </button>
                </div>
              )}
            </section>
          )}
          {current.role === "owner" && (
            <section className="chrome-card p-5">
              <h2 className="chrome-title text-2xl">{dict.teamManageTitle}</h2>
              <p className="mt-3 text-sm leading-relaxed chrome-ink-2">{dict.teamRenameWhat}</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <input value={rename} onChange={(e) => setRename(e.target.value)} maxLength={80}
                  aria-label={dict.teamNamePlaceholder}
                  className="chrome-input min-w-52 flex-1 rounded-full px-4 py-3 text-sm" />
                <button type="button" disabled={busy || !rename.trim() || rename.trim() === current.name}
                  className="chrome-btn-secondary rounded-full px-5 py-3 text-sm font-bold"
                  onClick={() => void run(() => api(`/api/team/workspaces/${current.id}`,
                    { method: "PATCH", body: JSON.stringify({ name: rename.trim() }) }))}>
                  {dict.teamSave}
                </button>
              </div>
              {members.some((m) => m.role !== "owner") && (
                <>
                  <p className="mt-6 text-sm leading-relaxed chrome-ink-2">{dict.teamTransferWhat}</p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <select value={transferTo} onChange={(e) => { setTransferTo(e.target.value); setConfirming(null); }}
                      aria-label={dict.teamTransferAction}
                      className="chrome-input min-w-52 flex-1 rounded-full px-4 py-3 text-sm">
                      <option value="">{dict.teamMembers}</option>
                      {members.filter((m) => m.role !== "owner").map((m) => (
                        <option key={m.accountId} value={m.accountId}>
                          {roleLabel(m.role)} · {m.joinedAt.slice(0, 10)}
                        </option>
                      ))}
                    </select>
                    <button type="button" disabled={busy || !transferTo}
                      className="chrome-btn-secondary rounded-full px-5 py-3 text-sm font-bold"
                      onClick={() => setConfirming("transfer")}>
                      {dict.teamTransferAction}
                    </button>
                  </div>
                  {confirming === "transfer" && (
                    <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
                      <p className="text-sm font-semibold">{dict.teamTransferConfirm}</p>
                      <button type="button" disabled={busy}
                        className="btn-gold rounded-full px-5 py-2.5 text-sm font-bold"
                        onClick={() => void run(() => api(`/api/team/workspaces/${current.id}`,
                          { method: "PATCH", body: JSON.stringify({ transferToAccountId: transferTo }) }),
                          () => setConfirming(null))}>
                        {dict.teamTransferAction}
                      </button>
                      <button type="button" disabled={busy} className="font-semibold underline"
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
                  <button type="button" disabled={busy} className="font-semibold underline"
                    onClick={() => setConfirming(null)}>{dict.cancel}</button>
                </div>
              ) : (
                <button type="button" disabled={busy}
                  className="mt-3 font-semibold underline"
                  style={{ color: "var(--chrome-danger)" }}
                  onClick={() => setConfirming("delete")}>
                  {dict.teamDeleteAction}
                </button>
              )}
            </section>
          )}
        </>
      )}

      {myEvents.length > 0 && workspaces.some((w) => w.role === "owner") && (
        <section className="chrome-card p-5">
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
      <select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label={event.name}
        className="chrome-input rounded-full px-4 py-2 text-sm">
        <option value="">{dict.teamAssignNone}</option>
        {workspaces.filter((w) => w.role === "owner").map((w) => (
          <option key={w.id} value={w.id}>{w.name}</option>
        ))}
      </select>
      <button type="button" disabled={busy || choice === (event.workspaceId ?? "")}
        className="chrome-btn-secondary rounded-full px-4 py-2 text-sm font-semibold"
        onClick={() => onAssign(choice || null)}>
        {dict.teamSave}
      </button>
    </li>
  );
}
