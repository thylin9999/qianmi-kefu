# 在线客服

一个客服同时接待多个客户。客户可以发文字和图片；客服可以上线、下线、接入待接待会话、结束会话。下线不会删除或转移已有会话。

还没有部署。下面先把本地跑起来。

## 本地启动

需要 Node.js 20.9 或更高版本。这台机器默认的 Node 18 不能跑当前项目：

```bash
nvm use
npm install
cp .env.example .env.local
npm run dev
```

把 Supabase 的 Project URL 和 anon public key 填进 `.env.local`。只填 anon key，不要填写 service_role key。保存后重新运行 `npm run dev`。

- 客户聊天页：http://localhost:3000
- 客服登录页：http://localhost:3000/agent/login
- 客服后台：http://localhost:3000/agent

## Supabase

在 [Supabase](https://supabase.com) 新建项目，然后：

1. Project Settings → API：复制 Project URL 和 anon public key。
2. Authentication → Providers → Email：关闭 Confirm email。密码可以很简单，例如 `AA1111`。
3. Authentication → Providers → Anonymous：打开。客户不注册账号，用这个匿名身份进入自己的会话。
4. SQL Editor 按顺序整段执行，都可以重复执行：
   - `supabase/migrations/001_agent_profiles.sql`
   - `supabase/migrations/002_conversations.sql`
   - `supabase/migrations/003_messages_images.sql`
   - `supabase/migrations/004_staff_accounts.sql`

第三个迁移会创建私有图片桶 `chat-images`，只允许 JPG、PNG、WEBP、GIF，单张最大 5MB。图片地址不会公开，只有这个会话的客户和负责的客服能看。

## 客服账号

已经配置好，不用在后台手工创建。登录页填写：

| 账号 | 密码 |
| --- | --- |
| `aa1111` | `aa2222` |
| `aa2222` | `aa2222` |

第一次登录时，如果库里还没有这两个用户，系统会自动创建。也可以先执行 `supabase/migrations/004_staff_accounts.sql`，执行后账号就直接在库里。

同一时间只保持一个客服在线。这个客服可以同时接待多个客户。

## 本地怎么测

用两个浏览器，或一个普通窗口加一个无痕窗口。同一个浏览器的两个标签页会共用同一个客户身份。

1. 客服打开 http://localhost:3000/agent/login 并登录，点右上角变成「在线」。
2. 客户甲打开 http://localhost:3000 ，填写昵称并开始咨询。因为客服在线，会话会直接出现在「接待中」。
3. 双方互发文字。各自刷新后，历史消息还在。
4. 再开一个客户乙。客服后台的「接待中」里应同时有甲和乙。点开乙不会关掉甲。
5. 客服先下线。甲和乙的会话仍留在「接待中」，消息还在。客户丙再发起咨询，会进入「待接待」。
6. 客服重新上线，打开丙，点「接入」。接入后可以回复。点「结束会话」后，这段记录留在「已结束」。
7. 客户和客服各发一张图片，刷新后图片还能打开。再试一张超过 5MB 或非图片文件，页面应提示失败原因。
8. 未登录时直接打开 http://localhost:3000/agent ，应回到登录页。

## 上线前要准备的配置

功能可以在本地用。先不要发布，也不要改 DNS。等你确认要上线，并提供下面这些信息后，再按你的托管环境操作：

- 生产域名
- 托管平台
- 生产环境用的 Supabase 项目，是否和本地是同一个
- 生产环境的 Project URL 和 anon key

到时候需要做的事：

- 在托管平台配置 `NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- 不要把 service_role key 配到浏览器能读到的环境变量
- Supabase → Authentication → URL Configuration 填写 `https://你的域名`
- 在生产库按顺序执行四份迁移
- 关闭邮箱验证，打开 Anonymous
- 客服使用 aa1111、aa2222，密码都是 aa2222
- 用 HTTPS 访问域名
