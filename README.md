# AURA - Stage 1

Static web app (no build step) + Supabase.

## Setup
1. Create a project at supabase.com.
2. SQL Editor -> New query -> paste `supabase/schema.sql` -> Run.
3. Project Settings -> API: copy the Project URL and the anon/publishable key into `config.js`.
   Never put the service_role/secret key there.
4. Publish this folder to a static host (for example Vercel: new project, no framework, no build command).
5. Supabase -> Authentication -> URL Configuration: set Site URL and Redirect URL to your published address.
6. Optional Google login: enable Google under Authentication -> Providers (needs a Google OAuth client),
   then set `GOOGLE_LOGIN = true` in `config.js`.

To run locally: `python3 -m http.server 3000` and open http://localhost:3000 (add it to the redirect URLs).

The default Supabase email sender is heavily rate limited; set up custom SMTP before inviting people.

## In this stage
Design, navigation, sign up / log in / password reset, profile settings, database with per-user security.
Screens marked "בפיתוח" are planned: tasks (stage 2), onboarding (3), AI chat (4), week (5), daily check-ins (6).
The AI key will live on the server (Supabase Edge Function), never in the browser.
