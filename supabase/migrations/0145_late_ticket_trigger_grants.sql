-- Fonctions de déclencheur de la 0144 : personne ne doit pouvoir les appeler directement.
revoke execute on function public.force_late_cap() from public, anon, authenticated;
revoke execute on function public.guard_blocked_customer() from public, anon, authenticated;
