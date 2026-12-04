-- 028_control_cannot_read_messages.sql
-- 总控可以看会话名单，不能读聊天正文和图片。
-- 未放行的消息也只有监管、发送方和已放行的接收方能读。

drop policy if exists "supervisors read messages" on public.messages;

create policy "desk reads messages"
  on public.messages
  for select
  to authenticated
  using (public.is_supervise_operator(auth.uid()));

drop policy if exists "supervisors read chat images" on storage.objects;

create policy "desk reads chat images"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'chat-images'
    and public.is_supervise_operator(auth.uid())
  );
