"use client";

import { useState, type FormEvent, type ReactNode } from "react";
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
    deleteAgent,
    saveInternalName,
    savePassword,
    toggleDisabled,
    forceOffline,
    setAgentCanDeleteChats,
    busyId,
  } = useControl();
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [editAgent, setEditAgent] = useState<AgentRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AgentRow | null>(null);
  const [statusAgent, setStatusAgent] = useState<AgentRow | null>(null);
  const [offlineAgent, setOfflineAgent] = useState<AgentRow | null>(null);
  const [deleteChatsAgent, setDeleteChatsAgent] = useState<AgentRow | null>(null);

  return (
    <ControlPage
      lead="创建客服账号。点「编辑」修改资料，点「删除」移除账号。后台管理员请到左侧「后台管理员」。"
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
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() => setEditAgent(agent)}
                            className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-sm"
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(agent)}
                            className="inline-flex h-9 items-center rounded-lg border border-red-200 bg-white px-3 text-sm text-red-700 shadow-sm"
                          >
                            删除
                          </button>
                        </div>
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
      {deleteTarget ? (
        <Dialog title="删除客服" onClose={() => setDeleteTarget(null)}>
          <p className="text-sm leading-6 text-slate-600">
            确定删除客服 <span className="font-medium text-slate-950">{deleteTarget.display_name}</span>（{deleteTarget.account}）？删除后这个账号不能再登录。正在接待的客户会回到待接待，以前的聊天记录会保留。
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">
              取消
            </button>
            <button
              type="button"
              disabled={busyId === deleteTarget.id}
              onClick={() => {
                void deleteAgent(deleteTarget.id).then((deleted) => {
                  if (deleted) {
                    setDeleteTarget(null);
                  }
                });
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {busyId === deleteTarget.id ? "正在删除…" : "确认删除"}
            </button>
          </div>
        </Dialog>
      ) : null}
      {editAgent ? (
        <Dialog title="编辑客服" onClose={() => setEditAgent(null)}>
          <EditForm
            agent={editAgent}
            busy={busyId === editAgent.id}
            onCancel={() => setEditAgent(null)}
            onSave={async ({ name, internalName, password }) => {
              if (name.trim() !== editAgent.display_name) {
                const saved = await saveName(editAgent.id, name);
                if (!saved) {
                  return false;
                }
              }

              if (internalName.trim() !== (editAgent.internal_name ?? "").trim()) {
                const saved = await saveInternalName(editAgent.id, internalName);
                if (!saved) {
                  return false;
                }
              }

              if (password.trim()) {
                const saved = await savePassword(editAgent.id, password);
                if (!saved) {
                  return false;
                }
              }

              setEditAgent(null);
              return true;
            }}
            onOffline={() => {
              setOfflineAgent(editAgent);
              setEditAgent(null);
            }}
            onStatus={() => {
              setStatusAgent(editAgent);
              setEditAgent(null);
            }}
            onDeleteChats={() => {
              setDeleteChatsAgent(editAgent);
              setEditAgent(null);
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

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 px-4 py-6" onMouseDown={onClose}>
      <div
        className="max-h-[calc(100vh-3rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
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

function EditForm({
  agent,
  busy,
  onCancel,
  onSave,
  onOffline,
  onStatus,
  onDeleteChats,
}: {
  agent: AgentRow;
  busy: boolean;
  onCancel: () => void;
  onSave: (input: { name: string; internalName: string; password: string }) => Promise<boolean>;
  onOffline: () => void;
  onStatus: () => void;
  onDeleteChats: () => void;
}) {
  const [name, setName] = useState(agent.display_name);
  const [internalName, setInternalName] = useState(agent.internal_name ?? "");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const saving = pending || busy;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const saved = await onSave({ name, internalName, password });
    if (!saved) {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <p className="text-sm text-slate-500">登录账号 {agent.account}</p>
      <Field label="客户昵称" value={name} onChange={setName} placeholder="客户接入后看到的名字" />
      <Field label="内部姓名" value={internalName} onChange={setInternalName} placeholder="只在总控里看，留空则清除" required={false} maxLength={20} />
      <Field label="新密码" value={password} onChange={setPassword} type="password" placeholder="留空则不修改，填写至少 6 位" required={false} />
      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {agent.is_online && !agent.disabled ? (
          <button type="button" onClick={onOffline} className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
            强制下线
          </button>
        ) : null}
        <button
          type="button"
          onClick={onStatus}
          className={`rounded-lg border px-3 py-2 text-sm ${agent.disabled ? "border-slate-200 text-slate-700" : "border-red-200 text-red-700"}`}
        >
          {agent.disabled ? "启用" : "停用"}
        </button>
        <button type="button" onClick={onDeleteChats} className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
          {agent.can_delete_chats ? "禁止删会话" : "允许删会话"}
        </button>
      </div>
      <FormActions pending={saving} submitLabel="保存" onCancel={onCancel} />
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  required = true,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
}) {
  return (
    <label className="block text-sm text-slate-600">
      {label}
      <input
        value={value}
        type={type}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        maxLength={maxLength}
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
