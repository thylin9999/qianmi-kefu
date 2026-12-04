"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { formatTime } from "@/lib/chat";
import { ControlPage, ControlPanel, controlButtonPrimary } from "@/components/control/page-frame";
import { useControl, type SupervisorRow } from "@/components/control/shell";

export function AdminsPage() {
  const { ready, supervisors, account, creatingSupervisor, createSupervisor, resetSupervisorPassword, deleteSupervisor, busyId } =
    useControl();
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [passwordTarget, setPasswordTarget] = useState<SupervisorRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SupervisorRow | null>(null);

  return (
    <ControlPage
      lead="创建总控管理员、重置密码或删除。客服账号在「客服管理」，不会出现在这里。"
      action={
        <button type="button" onClick={() => setCreatingOpen(true)} className={controlButtonPrimary}>
          新建管理员
        </button>
      }
    >
      <ControlPanel>
        {!ready ? <p className="px-5 py-8 text-sm text-slate-500">正在加载…</p> : null}
        {ready && supervisors.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">还没有管理员。</p>
        ) : null}
        {supervisors.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[15px]">
              <thead className="bg-slate-50/90 text-sm text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">登录账号</th>
                  <th className="px-3 py-3 font-medium">创建时间</th>
                  <th className="px-5 py-3 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {supervisors.map((row) => (
                  <tr key={row.id} className="border-t border-slate-100">
                    <td className="px-5 py-3.5 font-medium text-slate-950">
                      {row.account}
                      {row.account === account ? (
                        <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-500">
                          当前登录
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3.5 text-slate-500">{formatTime(row.created_at)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPasswordTarget(row)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 shadow-sm"
                        >
                          重置密码
                        </button>
                        {row.account === account ? null : (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm text-red-700 shadow-sm"
                          >
                            删除
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </ControlPanel>

      {creatingOpen ? (
        <Dialog title="新建管理员" onClose={() => setCreatingOpen(false)}>
          <CreateSupervisorForm
            creating={creatingSupervisor}
            onCancel={() => setCreatingOpen(false)}
            onSubmit={async (input) => {
              const saved = await createSupervisor(input);
              if (saved) {
                setCreatingOpen(false);
              }
            }}
          />
        </Dialog>
      ) : null}

      {deleteTarget ? (
        <Dialog title="删除管理员" onClose={() => setDeleteTarget(null)}>
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-6 text-slate-600">
              确定删除管理员 <span className="font-medium text-slate-950">{deleteTarget.account}</span>？删除后该账号不能再登录总控。
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">
                取消
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => {
                  void deleteSupervisor(deleteTarget.id).then((deleted) => {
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
          </div>
        </Dialog>
      ) : null}

      {passwordTarget ? (
        <Dialog title="重置管理员密码" onClose={() => setPasswordTarget(null)}>
          <PasswordForm
            account={passwordTarget.account}
            busy={busyId === passwordTarget.id}
            onCancel={() => setPasswordTarget(null)}
            onSubmit={async (password) => {
              const saved = await resetSupervisorPassword(passwordTarget.id, password);
              if (saved) {
                setPasswordTarget(null);
              }
            }}
          />
        </Dialog>
      ) : null}
    </ControlPage>
  );
}

function CreateSupervisorForm({
  creating,
  onCancel,
  onSubmit,
}: {
  creating: boolean;
  onCancel: () => void;
  onSubmit: (input: { account: string; password: string }) => Promise<void>;
}) {
  const [loginAccount, setLoginAccount] = useState("");
  const [password, setPassword] = useState("");

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void onSubmit({ account: loginAccount, password });
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-sm leading-6 text-slate-500">4～20 位小写字母或数字，用于登录总控。</p>
      <Field
        label="登录账号"
        value={loginAccount}
        onChange={setLoginAccount}
        placeholder="例如 ops01"
        autoComplete="username"
      />
      <Field
        label="初始密码"
        value={password}
        onChange={setPassword}
        type="password"
        placeholder="至少 6 位"
        autoComplete="new-password"
      />
      <FormActions pending={creating} submitLabel="创建" onCancel={onCancel} />
    </form>
  );
}

function PasswordForm({
  account,
  busy,
  onCancel,
  onSubmit,
}: {
  account: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void onSubmit(password);
      }}
      className="flex flex-col gap-3"
    >
      <p className="text-sm text-slate-500">为管理员 {account} 设置新密码，保存后立即生效。</p>
      <Field label="新密码" value={password} onChange={setPassword} type="password" placeholder="至少 6 位" autoComplete="new-password" />
      <FormActions pending={busy} submitLabel="重置" onCancel={onCancel} />
    </form>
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

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block text-sm text-slate-600">
      {label}
      <input
        value={value}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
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