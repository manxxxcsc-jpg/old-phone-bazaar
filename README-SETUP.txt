OLD PHONE BAZAAR – CONNECTED MULTI-PAGE BUILD

Files in this package:
index.html, buy.html, vintage.html, sell.html, chat.html, about.html,
contact.html, admin.html, style.css, app.js

SETUP:
1. Extract this ZIP.
2. Upload ALL files from this folder to the ROOT of the existing GitHub repository.
3. Replace files with the same names. Commit changes.
4. Netlify should deploy automatically from GitHub.
5. Supabase project URL and publishable key are already configured in app.js.
   The publishable key is intended for browser use. Never put a Supabase secret/service_role key in app.js.

DATABASE:
This build expects the tables and policies created by the SQL setup already run:
profiles, listings, conversations, messages, contact_messages.
It expects the public Storage bucket `phone-photos`.

IMPORTANT CHECKS:
- Supabase Auth email/password sign-up must be enabled.
- If email confirmation is enabled, new users must verify email before login.
- The existing admin UUID inserted into profiles must correspond to the admin account.
- Storage upload policy must allow authenticated users to upload into their own user-id folder.
- Public bucket permits public image reads; do not store private documents there.
- Test with a normal customer account and the admin account.
- This is a functional starter, but deployment and policies must be tested in the actual Supabase project.
