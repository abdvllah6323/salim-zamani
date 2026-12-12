# Supabase setup checklist (one time, in the dashboard)

1. **SQL Editor → New query** → paste `migrations/0001_foundation.sql` → Run.
   A message about `pg_graphql` at the very end is fine.
2. **Authentication → Sign In / Providers**
   - Turn OFF "Allow new users to sign up".
   - Turn OFF "Allow anonymous sign-ins".
   - Leave only Email enabled. Keep "Confirm email" ON.
3. **Authentication → Users → Add user → Create new user**
   - The owner's email and a long, unique password. Tick "Auto confirm user".
4. **SQL Editor**, replacing the email:
   ```sql
   insert into private.admins (user_id)
   select id from auth.users where email = 'OWNER_EMAIL_HERE';
   ```
5. **Authentication → URL Configuration**
   - Site URL: the website's current address (only used if Supabase ever emails a link).
   - Redirect URLs: only that same address. Update both if the website moves.
6. **Advisors → Security Advisor**: should show no errors.

Two-factor login is set up by the owner the first time they open the admin
dashboard (Phase 4). Until then, nobody, including the owner, can edit data.
