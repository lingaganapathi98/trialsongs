# Folder Radio

Folder Radio is a React music player for a publicly shared Google Drive folder. It uses Vite to build the homepage and a Netlify Edge Function to call Google Drive without sending the API key or folder ID to the browser.

## Setup and development

1. Install dependencies with `npm ci` (Node 24.15 or later).
2. Keep the existing Netlify environment variables `GOOGLE_API_KEY` and `GOOGLE_FOLDER_ID` in the Functions scope. They are read by `netlify/edge-functions/drive.js`; no values are stored in the React app. Enable the Google Drive API, restrict the API key appropriately for server-side use, and make the folder and audio files publicly accessible and downloadable.
3. Run `netlify dev` with the Netlify CLI for full local functionality, including the `/api/*` Edge Function. Configure the same variables in Netlify or in a local `.env` file. `npm run dev` starts only Vite; without a separately configured API proxy its Drive requests will not work.
4. Netlify runs `npm run build` and publishes `dist` according to `netlify.toml`. Redeploy after changing the environment variables. Keep `.env` and credentials out of Git.

The homepage behavior and constraints are documented in [spec/homePage.md](spec/homePage.md). Run the React checks with `npm test` and the Edge Function checks with `npm run test:edge`.

The folder must be public; site visitors can see file metadata and access its API endpoints. Drive quotas, sharing policies, codec support, and Netlify usage limits apply. If an API key was previously exposed, rotate it in Google Cloud.
