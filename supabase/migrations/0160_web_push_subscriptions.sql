-- Notifications sur la version web installée (iPhone, Android, PC) : un abonnement par navigateur.
-- Comme push_tokens : chacun ne voit et ne touche que ses propres lignes ; le serveur (rôle service) les lit pour envoyer.

create table if not exists public.web_push_subscriptions (
  endpoint text primary key check (length(endpoint) between 20 and 1000 and endpoint like 'https://%'),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 10 and 100),
  updated_at timestamptz not null default now()
);
create index if not exists web_push_subscriptions_user_idx on public.web_push_subscriptions (user_id);

alter table public.web_push_subscriptions enable row level security;

drop policy if exists "web_push_subscriptions_own" on public.web_push_subscriptions;
create policy "web_push_subscriptions_own" on public.web_push_subscriptions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
