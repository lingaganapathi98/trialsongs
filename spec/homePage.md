# Homepage specification

## Purpose
Folder Radio is a responsive, accessible music player for the audio files directly inside one publicly shared Google Drive folder. The homepage loads the configured collection automatically without requiring visitors to sign in.

## Layout
- Header: Folder Radio identity and public-library label.
- Introduction: title and short description.
- Collection panel: Drive folder name, filename search, ascending/descending filename sort, refresh, loading and error status, song count, song list, and a load-more button when another page is available. Songs show filename and size, with play and add-to-queue actions.
- Player panel: artwork, current filename, playback status, Drive link, seek bar and elapsed/duration times, previous/play-pause/next controls, shuffle, repeat, volume and editable play queue. On narrow screens the player moves above the library.
- Setup and playback help and footer follow the panels.

## Behavior
- Initial load and refresh validate the configured folder and load its first page. Load more retrieves the next page and deduplicates files by ID. Audio MIME types and common audio extensions are accepted; Google Workspace files and shortcuts are excluded. Search and natural filename sorting apply only to loaded files.
- Playing a library song creates a queue from the currently visible results and selects that song. The plus button appends a song; a queue item can be played or removed except for the current item. Existing queues remain when the library is refreshed or filtered.
- Before playback the app requests file metadata and checks download permission, then streams media through the Edge Function. The Drive link includes a resource key when supplied. A failed playback probes the first byte for a useful server error.
- Previous restarts after three seconds, otherwise follows playback history; next advances or chooses another song in shuffle mode. Repeat cycles off, all, and one; repeat one applies when the track ends. Volume and seeking use native audio controls and depend on browser support.
- Loading, empty, API errors, playback errors, and browser autoplay restrictions have visible status messages. Controls use labels, live status regions, keyboard-native elements, focus outlines, and reduced-motion styling.

## Technical and deployment details
- React owns the homepage state and rendering; Vite produces the static `dist` output.
- The browser calls same-origin `/api/folder`, `/api/files`, and `/api/files/:id` endpoints. The Netlify Edge Function reads the existing `GOOGLE_API_KEY` and `GOOGLE_FOLDER_ID` environment variables, validates folder membership, and proxies metadata and streaming requests. Secrets are not embedded in client assets.
- Netlify must have both variables in the Functions scope and needs a new deploy after environment changes. The folder and files must be public and downloadable. API quotas, organization rules, browser codecs, network conditions, and Netlify usage limits can affect playback. Anyone who can access the site can see file metadata and use its API endpoints.
