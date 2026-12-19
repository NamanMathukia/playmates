# Deployment

## Supabase and Google

1. Create a Supabase project. Copy its project reference, project URL, publishable key, and server-only service role key from the project settings.
2. Install the Supabase CLI, authenticate, and link from the PlayMates directory.

   ```sh
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push --include-seed
   ```

   Alternatively, run all migration files in order in the SQL Editor and then execute `supabase/seed.sql`. The migrations install authorization policies on `realtime.messages`. The project uses private Broadcast and Presence without needing to publish sensitive tables through Postgres Changes. Disable public channel access in Realtime Settings. [Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)

3. Configure a Google Auth Platform consent screen. Add your test accounts while the Google application is in testing mode. Create a **Web application** OAuth client.
4. Under authorized JavaScript origins, add the actual app origins you use. Add the **Supabase** Google callback URI shown in the Google provider settings as an authorized Google redirect URI, normally `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`. Enter the Google client ID and secret in Supabase Auth's Google provider, and enable Google. Disable other sign-in providers on the production project. [Supabase Google OAuth setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
5. In Supabase Auth's URL Configuration, set **Site URL** to the canonical deployed app URL. Add each app callback used by this project under **Redirect URLs**, such as `http://localhost:3000/auth/callback` and `https://YOUR_DEPLOYED_HOST/auth/callback`. The app requests the exact callback URL and keeps the validated destination in a short-lived, HTTP-only cookie. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
6. Copy `.env.example` to `.env.local`, enter project values, and use `http://localhost:3000` as the local app URL. Keep the service-role credential out of browser variables and Git.

## GitHub and Vercel

1. Create an empty GitHub repository for PlayMates. If this directory is part of an existing monorepo, push the intended repository and configure the correct project subdirectory in Vercel. For a standalone copy, initialize Git at the PlayMates root and add the new GitHub repository as its remote. Verify that environment and generated files are ignored before committing.
2. In Vercel, choose **New Project** and import the GitHub repository. Select the Next.js preset. Use `playmates` as the Root Directory if the repository contains it as a subdirectory. Choose Node.js 24.
3. Set the same variables from `.env.example` for the deployment. Set `NEXT_PUBLIC_APP_URL` to its canonical HTTPS origin. Keep `ENABLE_MULTIPLAYER_TEST_GAME=false` for the public deployment and use a development or staging deployment to test the room.
4. Deploy, then confirm that the actual production and staging origins match their environment variables and their Supabase callback entries. Redeploy after changing public environment variables. Use an explicitly configured staging domain for authenticated previews. [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs)
5. Verify Google sign-in and run through the multiple-device checks in [Testing](TESTING.md). Confirm that your Vercel and Supabase plans allow your expected usage and review both dashboards for usage during load tests.
