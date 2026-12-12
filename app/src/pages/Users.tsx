import { useState } from "react";
import { Check, Minus, UserPlus } from "lucide-react";
import { api } from "../lib/api";
import { useAction, useApi } from "../lib/hooks";
import { useSession } from "../lib/session";
import { fmtDateTime, ROLE_LABEL } from "../lib/format";
import { PERMISSIONS, ROLES, ROLE_LABELS } from "../../../shared/rbac";
import { Async, Badge, Button, Card, DataTable, Drawer, Field, Input, Notice, PageHeader, Select, type Column } from "../components/ui";

const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));

export default function Users() {
  const { can, session } = useSession();
  const admin = can("users:manage");
  const state = useApi<{ items: any[] }>("/users");
  const act = useAction();
  const [open, setOpen] = useState(false);
  const me = session?.user?.id;
  const patch = (u: any, body: Record<string, unknown>, msg: string) => act.run(() => api.patch(`/users/${u.id}`, body), { success: msg, onDone: state.reload });

  const columns: Column<any>[] = [
    { key: "name", header: "Name", render: (u) => <span className="text-fg">{u.name}{u.id === me && <span className="ml-2 text-[11px] text-fg-muted">(you)</span>}</span> },
    { key: "email", header: "Email", className: "font-mono text-[11px] text-fg-dim", render: (u) => u.email ?? <span className="text-fg-muted" title="Email is visible to administrators only">restricted</span> },
    {
      key: "role", header: "Role", sort: (u) => ROLE_LABEL[u.role] || u.role,
      render: (u) => admin ? (
        <select aria-label={`Role for ${u.name}`} className="input py-1 text-xs" value={u.role} disabled={act.pending || u.id === me} title={u.id === me ? "You cannot change your own role" : undefined} onChange={(e) => patch(u, { role: e.target.value }, `${u.name} → ${ROLE_LABEL[e.target.value]}`)}>
          {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : <Badge tone="neutral">{ROLE_LABEL[u.role] || u.role}</Badge>,
    },
    { key: "status", header: "Status", render: (u) => <Badge>{u.status}</Badge> },
    { key: "authProvider", header: "Auth", render: (u) => u.authProvider ? <Badge tone={u.authProvider === "oidc" ? "blue" : "brand"}>{u.authProvider === "oidc" ? "OIDC / SSO" : u.authProvider.toUpperCase()}</Badge> : <span className="text-fg-muted">—</span> },
    { key: "lastLoginAt", header: "Last login", className: "whitespace-nowrap font-mono text-[11px] text-fg-dim", render: (u) => (u.lastLoginAt === undefined ? "—" : fmtDateTime(u.lastLoginAt)) },
    ...(admin ? [{
      key: "_act", header: "Actions",
      render: (u: any) => u.status === "disabled"
        ? <Button size="sm" disabled={act.pending} onClick={() => patch(u, { status: "active" }, `${u.name} re-enabled`)}>Enable</Button>
        : <Button size="sm" variant="danger" disabled={act.pending || u.id === me} title={u.id === me ? "You cannot disable your own account" : undefined} onClick={() => { if (window.confirm(`Disable ${u.name}? They will no longer be able to sign in.`)) patch(u, { status: "disabled" }, `${u.name} disabled`); }}>Disable</Button>,
    } as Column<any>] : []),
  ];

  const perms = Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[];

  return (
    <div>
      <PageHeader eyebrow="ADMINISTRATION" title="Users & Roles" description="Tenant users and the role-based access matrix. The UI hides actions a role cannot perform; the API enforces every permission server-side."
        actions={<Button variant="primary" icon={<UserPlus className="size-4" aria-hidden />} disabled={!admin} title={admin ? undefined : "Requires users:manage (administrator)"} onClick={() => setOpen(true)}>Add user</Button>} />
      {!admin && <div className="mb-4"><Notice>You have read-only access. Only administrators can add users, change roles or disable accounts.{session?.user?.role !== "security_administrator" && " Email, auth provider and last login are visible to administrators and security administrators only."}</Notice></div>}
      <Card className="mb-6" bodyClass="p-3">
        <Async state={state}>{(d) => <DataTable rows={d.items} columns={columns} rowKey={(u) => u.id} initialSort={{ key: "name", dir: "asc" }} empty="No users" />}</Async>
      </Card>

      <Card title="Role permission matrix" subtitle="Source of truth: shared/rbac.ts — the same matrix the API uses for enforcement" bodyClass="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <caption className="sr-only">Permissions granted to each role. A check mark means granted.</caption>
            <thead className="bg-ink-850 text-fg-muted">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-mono text-[10.5px] font-medium uppercase tracking-wider">Permission</th>
                {ROLES.map((r) => <th key={r} scope="col" className="px-2 py-2.5 text-center font-mono text-[10.5px] font-medium uppercase tracking-wider">{ROLE_LABELS[r]}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {perms.map((p) => (
                <tr key={p} className="bg-ink-800/40">
                  <th scope="row" className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] font-normal text-fg">{p}</th>
                  {ROLES.map((r) => {
                    const has = (PERMISSIONS[p] as readonly string[]).includes(r);
                    return (
                      <td key={r} className="px-2 py-1.5 text-center">
                        {has ? <Check className="mx-auto size-4 text-ok" aria-hidden /> : <Minus className="mx-auto size-3.5 text-fg-muted/50" aria-hidden />}
                        <span className="sr-only">{has ? "Granted" : "Not granted"}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {open && <AddUser onClose={() => setOpen(false)} onDone={() => { setOpen(false); state.reload(); }} />}
    </div>
  );
}

function AddUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ email: "", name: "", role: "analyst" });
  const { pending, run } = useAction();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim());
  const ok = emailOk && f.name.trim();
  const submit = () => { if (ok) run(() => api.post("/users", { email: f.email.trim(), name: f.name.trim(), role: f.role }), { success: `${f.name.trim()} added`, onDone }); };
  return (
    <Drawer open onClose={onClose} title="Add user" subtitle="Pre-provision an SSO user with a role" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={pending} disabled={!ok} onClick={submit}>Add user</Button></>}>
      <div className="space-y-4">
        <Notice>Users are created with the OIDC auth provider. On their first SSO sign-in they are matched to this record <b>by email address</b> and receive the role assigned here.</Notice>
        <Field label="Email (required)" hint={f.email && !emailOk ? <span className="text-red-300">Enter a valid email address.</span> : undefined}>{(id) => <Input id={id} type="email" value={f.email} maxLength={200} aria-invalid={!!f.email && !emailOk} onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
        <Field label="Full name (required)">{(id) => <Input id={id} value={f.name} maxLength={100} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Role">{(id) => <Select id={id} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} options={ROLE_OPTIONS} />}</Field>
      </div>
    </Drawer>
  );
}
