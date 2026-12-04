"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Status } from "@/components/control/dashboard";
import { ControlPage, ControlPanel, controlButtonPrimary } from "@/components/control/page-frame";
import { statOf, useControl, type AgentRow } from "@/components/control/shell";

export function AgentsPage() {
  const {
    ready,
    agents,
    stats,
    creating,
    createAgent,
    saveName,
    saveInternalName,
    savePassword,
    toggleDisabled,
    forceOffline,
    setAgentCanDeleteChats,
    busyId,
  } = useControl();
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [nameAgent, setNameAgent] = useState<AgentRow | null>(null);
  const [internalAgent, setInternalAgent] = useState<AgentRow | null>(null);
  const [passwordAgent, setPasswordAgent] = useState<AgentRow | null>(null);
  const [statusAgent, setStatusAgent] = useState<AgentRow | null>(null);
  const [offlineAgent, setOfflineAgent] = useState<AgentRow | null>(null);
  const [deleteChatsAgent, setDeleteChatsAgent] = useState<AgentRow | null>(null);

  return (
    <ControlPage
      lead="创建客服账号与客户昵称；在「管理 → 重置密码」里改客服登录密码。后台管理员请到左侧「后台管理员」。"
      action={
        <button type="button" onClick={() => setCreatingOpen(true)} className={controlButtonPrimary}>
          新建客服
        </button>
      }
    >
      <ControlPanel>
        {!ready ? <p className="px-5 py-8 text-sm text-slate-500">正在加载…</p> : null}
        {ready && agents.length === 0 ? <p className="px-5 py-12 text-center text-sm text-slate-500">还没有客服。点击右上角新建。</p> : null}
        {agents.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-[15px]">
              <thead className="bg-slate-50/90 text-sm text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">客户昵称</th>
                  <th className="px-3 py-3 font-medium">内部姓名</th>
                  <th className="px-3 py-3 font-medium">登录账号</th>
                  <th className="px-3 py-3 font-medium">状态</th>
                  <th className="px-3 py-3 text-right font-medium">当前</th>
                  <th className="px-3 py-3 text-right font-medium">今日</th>
                  <th className="px-3 py-3 text-right font-medium">累计</th>
                  <th className="px-3 py-3 text-right font-medium">消息</th>
                  <th className="px-5 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {agents.map((agent) => {
                  const stat = statOf(stats, agent.id);

                  return (
                    <tr key={agent.id} className="border-t border-slate-100">
                      <td className="px-5 py-3.5 font-medium text-slate-950">{agent.display_name}</td>
                      <td className="px-3 py-3.5 text-slate-500">{agent.internal_name?.trim() || "—"}</td>
                      <td className="px-3 py-3.5 text-slate-500">{agent.account}</td>
                      <td className="px-3 py-3.5">
                        <Status agent={agent} />
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{stat.active_count}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{stat.today_receptions}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{stat.total_receptions}</td>
                      <td className="px-3 py-3.5 text-right tabular-nums">{stat.sent_messages}</td>
                      <td className="px-5 py-3.5 text-right">
                        <AgentRowActions
                          agent={agent}
                          onName={() => setNameAgent(agent)}
                          onInternal={() => setInternalAgent(agent)}
                          onPassword={() => setPasswordAgent(agent)}
                          onOffline={() => setOfflineAgent(agent)}
                          onStatus={() => setStatusAgent(agent)}
                          onDeleteChats={() => setDeleteChatsAgent(agent)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </ControlPanel>

      {creatingOpen ? (
        <Dialog title="新建客服" onClose={() => setCreatingOpen(false)}>
          <CreateForm
            creating={creating}
            onCancel={() => setCreatingOpen(false)}
            onSubmit={async (input) => {
              const saved = await createAgent(input);
              if (saved) {
                setCreatingOpen(false);
              }
            }}
          />
        </Dialog>
      ) : null}
      {nameAgent ? (
        <Dialog title="编辑客户昵称" onClose={() => setNameAgent(null)}>
          <NameForm
            agent={nameAgent}
            busy={busyId === nameAgent.id}
            onCancel={() => setNameAgent(null)}
            onSubmit={async (name) => {
              const saved = await saveName(nameAgent.id, name);
              if (saved) {
                setNameAgent(null);
              }
            }}
          />
        </Dialog>
      ) : null}
      {internalAgent ? (
        <Dialog title="内部姓名" onClose={() => setInternalAgent(null)}>
          <InternalForm
            agent={internalAgent}
            busy={busyId === internalAgent.id}
            onCancel={() => setInternalAgent(null)}
            onSubmit={async (name) => {
              const saved = await saveInternalName(internalAgent.id, name);
              if (saved) {
                setInternalAgent(null);
              }
            }}
          />
        </Dialog>
      ) : null}
      {passwordAgent ? (
        <Dialog title="重置密码" onClose={() => setPasswordAgent(null)}>
          <PasswordForm
            agent={passwordAgent}
            busy={busyId === passwordAgent.id}
            onCancel={() => setPasswordAgent(null)}
            onSubmit={async (password) => {
              const saved = await savePassword(passwordAgent.id, password);
              if (saved) {
                setPasswordAgent(null);
              }
            }}
          />
        </Dialog>
      ) : null}
      {offlineAgent ? (
        <Dialog title="强制下线" onClose={() => setOfflineAgent(null)}>
          <p className="text-sm leading-6 text-slate-600">
            {offlineAgent.display_name}（{offlineAgent.account}）会变成离线。正在接待的会话仍留在该客服那里。
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setOfflineAgent(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">
              取消
            </button>
            <button
              type="button"
              disabled={busyId === offlineAgent.id}
              onClick={() => {
                void forceOffline(offlineAgent).then((saved) => {
                  if (saved) {
                    setOfflineAgent(null);
                  }
                });
              }}
              className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {busyId === offlineAgent.id ? "正在保存…" : "强制下线"}
            </button>
          </div>
        </Dialog>
      ) : null}
      {deleteChatsAgent ? (
        <Dialog title={deleteChatsAgent.can_delete_chats ? "禁止删会话" : "允许删会话"} onClose={() => setDeleteChatsAgent(null)}>
          <p className="text-sm leading-6 text-slate-600">
            {deleteChatsAgent.can_delete_chats
              ? `禁止后，${deleteChatsAgent.display_name} 不能删除会话，接待中只能置顶等操作。`
              : `允许后，${deleteChatsAgent.display_name} 可以删除待接待和自己正在接待的会话。删除后无法恢复。`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDeleteChatsAgent(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">
              取消
            </button>
            <button
              type="button"
              disabled={busyId === deleteChatsAgent.id}
              onClick={() => {
                void setAgentCanDeleteChats(deleteChatsAgent, !deleteChatsAgent.can_delete_chats).then((saved) => {
                  if (saved) {
                    setDeleteChatsAgent(null);
                  }
                });
              }}
              className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {busyId === deleteChatsAgent.id ? "正在保存…" : deleteChatsAgent.can_delete_chats ? "禁止" : "允许"}
            </button>
          </div>
        </Dialog>
      ) : null}
      {statusAgent ? (
        <Dialog title={statusAgent.disabled ? "启用客服" : "停用客服"} onClose={() => setStatusAgent(null)}>
          <p className="text-sm leading-6 text-slate-600">
            {statusAgent.disabled
              ? `启用后，${statusAgent.display_name} 可以重新登录。`
              : `停用后，${statusAgent.display_name} 不能登录和上线。正在接待的会话仍留在该客服那里。`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setStatusAgent(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">
              取消
            </button>
            <button
              type="button"
              disabled={busyId === statusAgent.id}
              onClick={() => {
                void toggleDisabled(statusAgent).then((saved) => {
                  if (saved) {
                    setStatusAgent(null);
                  }
                });
              }}
              className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {statusAgent.disabled ? "启用" : "停用"}
            </button>
          </div>
        </Dialog>
      ) : null}
    </ControlPage>
  );
}

function AgentRowActions({
  agent,
  onName,
  onInternal,
  onPassword,
  onOffline,
  onStatus,
  onDeleteChats,
}: {
  agent: AgentRow;
  onName: () => void;
  onInternal: () => void;
  onPassword: () => void;
  onOffline: () => void;
  onStatus: () => void;
  onDeleteChats: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function close(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  const items: { label: string; onClick: () => void; danger?: boolean }[] = [
    { label: "编辑昵称", onClick: onName },
    { label: "内部姓名", onClick: onInternal },
    { label: "重置密码", onClick: onPassword },
    ...(agent.is_online && !agent.disabled ? [{ label: "强制下线", onClick: onOffline }] : []),
    { label: agent.disabled ? "启用" : "停用", onClick: onStatus, danger: !agent.disabled },
    {
      label: agent.can_delete_chats ? "禁止删会话" : "允许删会话",
      onClick: onDeleteChats,
    },
  ];

  return (
    <div ref={rootRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-sm"
      >
        管理
        <svg viewBox="0 0 16 16" className="size-3.5 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6.5 8 10l4-3.5" />
        </svg>
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-20 mt-1 w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${
                item.danger ? "text-red-700 hover:bg-red-50" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 px-4" onMouseDown={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onMouseDown={(event) => event.stopPropagation()}>
        <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

function CreateForm({
  creating,
  onCancel,
  onSubmit,
}: {
  creating: boolean;
  onCancel: () => void;
  onSubmit: (input: { account: string; password: string; name: string }) => Promise<void>;
}) {
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void onSubmit({ account, password, name });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label="登录账号" value={account} onChange={setAccount} placeholder="4 到 20 位字母或数字" />
      <Field label="密码" value={password} onChange={setPassword} type="password" placeholder="至少 6 位" />
      <Field label="客户昵称" value={name} onChange={setName} placeholder="客户接入后看到的名字" />
      <FormActions pending={creating} submitLabel="创建" onCancel={onCancel} />
    </form>
  );
}

function NameForm({
  agent,
  busy,
  onCancel,
  onSubmit,
}: {
  agent: AgentRow;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(agent.display_name);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(name);
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-sm text-slate-500">账号 {agent.account}</p>
      <Field label="客户昵称" value={name} onChange={setName} />
      <FormActions pending={busy} submitLabel="保存" onCancel={onCancel} />
    </form>
  );
}

function InternalForm({
  agent,
  busy,
  onCancel,
  onSubmit,
}: {
  agent: AgentRow;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(agent.internal_name ?? "");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(name);
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-sm leading-6 text-slate-500">只在总控里看。客户看到的仍是客户昵称。留空则清除。</p>
      <label className="block text-sm text-slate-600">
        内部姓名
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="例如张三"
          maxLength={20}
          className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-400"
        />
      </label>
      <FormActions pending={busy} submitLabel="保存" onCancel={onCancel} />
    </form>
  );
}

function PasswordForm({
  agent,
  busy,
  onCancel,
  onSubmit,
}: {
  agent: AgentRow;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(password);
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-sm text-slate-500">
        为 {agent.display_name}（{agent.account}）设置新密码。
      </p>
      <Field label="新密码" value={password} onChange={setPassword} type="password" placeholder="至少 6 位" />
      <FormActions pending={busy} submitLabel="重置" onCancel={onCancel} />
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm text-slate-600">
      {label}
      <input
        value={value}
        type={type}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        required
        className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-400"
      />
    </label>
  );
}

function FormActions({ pending, submitLabel, onCancel }: { pending: boolean; submitLabel: string; onCancel: () => void }) {
  return (
    <div className="mt-2 flex justify-end gap-2">
      <button type="button" onClick={onCancel} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">
        取消
      </button>
      <button type="submit" disabled={pending} className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
        {pending ? "正在保存…" : submitLabel}
      </button>
    </div>
  );
}
