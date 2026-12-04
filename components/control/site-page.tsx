"use client";

import { ControlPage, ControlPanel, controlButtonPrimary, controlButtonSecondary } from "@/components/control/page-frame";
import { useControl } from "@/components/control/shell";

export function SitePage() {
  const { siteDraft, setSiteDraft, savingSite, saveSite, resetSite } = useControl();

  function patch(partial: Partial<typeof siteDraft>) {
    setSiteDraft({ ...siteDraft, ...partial });
  }

  return (
    <ControlPage lead="配置客户打开聊天页时看到的标题与文案。改完后点提交；取消会还原为上次保存的内容。">
      <form onSubmit={(event) => void saveSite(event)} className="max-w-2xl">
        <ControlPanel>
        <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
          <h2 className="text-lg font-semibold text-slate-950">客户打开的页面</h2>
          <p className="mt-1 text-[15px] leading-6 text-slate-500">未接入前按语言显示标题；繁体/英语留空则用简体。接入后标题换成接待客服的客户昵称。</p>
        </div>
        <div className="flex flex-col gap-6 px-5 py-5 sm:px-6">
          <fieldset className="flex flex-col gap-4">
            <legend className="text-sm font-medium text-slate-400">简体</legend>
            <TextField label="页面标题" value={siteDraft.pageTitle} required onChange={(pageTitle) => patch({ pageTitle })} />
            <AreaField label="接入前的一句话" value={siteDraft.welcomeText} placeholder="留空则不显示" onChange={(welcomeText) => patch({ welcomeText })} />
          </fieldset>
          <fieldset className="flex flex-col gap-4">
            <legend className="text-sm font-medium text-slate-400">繁体</legend>
            <TextField label="页面标题" value={siteDraft.pageTitleHant} onChange={(pageTitleHant) => patch({ pageTitleHant })} />
            <AreaField label="接入前的一句话" value={siteDraft.welcomeTextHant} placeholder="留空则用简体" onChange={(welcomeTextHant) => patch({ welcomeTextHant })} />
          </fieldset>
          <fieldset className="flex flex-col gap-4">
            <legend className="text-sm font-medium text-slate-400">English</legend>
            <TextField label="Page title" value={siteDraft.pageTitleEn} onChange={(pageTitleEn) => patch({ pageTitleEn })} />
            <AreaField label="Before the chat starts" value={siteDraft.welcomeTextEn} placeholder="Leave empty to use Simplified Chinese" onChange={(welcomeTextEn) => patch({ welcomeTextEn })} />
          </fieldset>
          <AreaField
            label="没人在线时给客户的一句话"
            value={siteDraft.offlineText}
            placeholder="留空则不显示"
            onChange={(offlineText) => patch({ offlineText })}
          />
          <AreaField
            label="给客服的公告"
            value={siteDraft.noticeText}
            placeholder="留空则接待台不显示"
            onChange={(noticeText) => patch({ noticeText })}
          />
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-4">
            <p className="text-sm text-slate-500">简体预览</p>
            <p className="mt-2 text-base font-semibold text-slate-950">{siteDraft.pageTitle.trim() || "千米"}</p>
            <p className="mt-1 text-[15px] leading-6 text-slate-600">{siteDraft.welcomeText.trim() || "没有接入前的一句话"}</p>
            <a href="/" target="_blank" rel="noreferrer" className="mt-3 inline-block text-[15px] font-medium text-slate-950 underline">
              打开客户页
            </a>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4 sm:px-6">
          <button type="button" onClick={resetSite} className={controlButtonSecondary}>
            取消
          </button>
          <button type="submit" disabled={savingSite} className={controlButtonPrimary}>
            {savingSite ? "正在提交…" : "提交"}
          </button>
        </div>
        </ControlPanel>
      </form>
    </ControlPage>
  );
}

function TextField({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  return (
    <label className="text-[15px] text-slate-600">
      {label}
      <input
        value={value}
        required={required}
        maxLength={40}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-950 outline-none focus:border-slate-400"
      />
    </label>
  );
}

function AreaField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="text-[15px] text-slate-600">
      {label}
      <textarea
        value={value}
        rows={3}
        maxLength={200}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-950 outline-none focus:border-slate-400"
      />
    </label>
  );
}
