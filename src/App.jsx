import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';

const collator = new Intl.Collator(undefined, {numeric:true, sensitivity:'base'});
const isAudio = file => (file.mimeType || '').startsWith('audio/') || (!(file.mimeType || '').startsWith('application/vnd.google-apps.') && /\.(mp3|m4a|aac|wav|wave|ogg|oga|opus|flac|aif|aiff|wma|weba|amr)$/i.test(file.name));
const formatTime = value => !Number.isFinite(value) || value < 0 ? '0:00' : `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2,'0')}`;
const size = bytes => bytes == null || !Number.isFinite(Number(bytes)) ? 'Size unavailable' : Number(bytes) < 1048576 ? `${(Number(bytes) / 1024).toFixed(1)} KB` : `${(Number(bytes) / 1048576).toFixed(1)} MB`;
function apiURL(path, params = {}) { const url = new URL(`/api/${path}`, window.location.origin); Object.entries(params).forEach(([k,v]) => {if (v) url.searchParams.set(k,v);}); return url; }
function apiError(code, body) {
  const detail = body?.error || {}; const reasons = (detail.errors || []).map(e => e.reason).join(' ') + ' ' + (detail.message || '');
  if (/quota|rateLimit|dailyLimit|downloadQuota/i.test(reasons) || code === 429) return 'Google Drive quota or rate limit reached. Wait and try again.';
  if (/key|referer|referrer|accessNotConfigured|SERVICE_DISABLED/i.test(reasons)) return 'API key rejected. Check the key, enable Google Drive API, and check the server key restrictions.';
  if (/no longer in the configured folder/i.test(reasons)) return 'This song is no longer in the configured folder. Refresh the library.';
  if (/Unable to verify the song in the configured folder/i.test(reasons)) return 'Could not verify the song in the configured folder. Please try again.';
  if (code === 500 && /configuration/i.test(reasons)) return 'Server configuration is missing or invalid. Set GOOGLE_API_KEY and GOOGLE_FOLDER_ID in Netlify, then redeploy.';
  if (code === 404) return 'Folder or file not found, deleted, or not publicly accessible. Check its ID and sharing.';
  if (code === 401 || code === 403) return 'Access denied. Check public sharing, download permission, API key restrictions, and organization sharing policies.';
  return `Google Drive request failed (${code}). Try again later.`;
}
async function request(path, params) {
  let response;
  try { response = await fetch(apiURL(path,params), {credentials:'omit', signal:AbortSignal.timeout(20000)}); }
  catch { throw new Error('Could not reach Google Drive. Check your connection and try again.'); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(apiError(response.status,body));
  return body;
}

export default function App() {
  const [files,setFiles] = useState([]), [token,setToken] = useState(''), [folderName,setFolderName] = useState('Music library');
  const [busy,setBusy] = useState(false), [libraryStatus,setLibraryStatus] = useState({text:'Loading your folder?',error:false});
  const [search,setSearch] = useState(''), [sort,setSort] = useState('asc');
  const [queue,setQueue] = useState([]), [position,setPosition] = useState(-1), [shuffle,setShuffle] = useState(false), [repeat,setRepeat] = useState('off');
  const [playerStatus,setPlayerStatus] = useState('Select a song from the library.'), [playing,setPlaying] = useState(false), [failed,setFailed] = useState(false);
  const [elapsed,setElapsed] = useState(0), [duration,setDuration] = useState(0), [volume,setVolume] = useState(.8), [volumeNote,setVolumeNote] = useState('');
  const audio = useRef(null), generation = useRef(0), history = useRef([]), libraryBusy = useRef(false);
  const visible = useMemo(() => files.filter(f => f.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort((a,b) => (sort === 'asc' ? 1 : -1)*collator.compare(a.name,b.name)),[files,search,sort]);
  const current = queue[position];
  const loadLibrary = useCallback(async (reset = false) => {
    if (libraryBusy.current) return;
    libraryBusy.current = true; setBusy(true); setLibraryStatus({text:'Loading your folder?',error:false});
    try {
      if (reset) { const folder = await request('folder'); if (folder.trashed || folder.mimeType !== 'application/vnd.google-apps.folder') throw new Error('GOOGLE_FOLDER_ID must point to an existing, publicly shared folder.'); setFolderName(folder.name); }
      const page = await request('files', reset ? {} : {pageToken:token});
      const base = reset ? [] : files; const seen = new Set(base.map(f => f.id));
      const added = (page.files || []).filter(f => {if (!isAudio(f) || seen.has(f.id)) return false; seen.add(f.id); return true;});
      const nextFiles = [...base,...added], nextToken = page.nextPageToken || '';
      setFiles(nextFiles); setToken(nextToken);
      setLibraryStatus({text:nextFiles.length ? `Ready to listen.${nextToken ? ' Load more to expand your library.' : ''}` : nextToken ? 'No audio in this batch. Load more to keep checking this folder.' : 'No public audio files found. Add audio files and check their sharing.',error:false});
    } catch (error) { setLibraryStatus({text:error.message,error:true}); }
    finally { libraryBusy.current = false; setBusy(false); }
  },[files,token]);
  useEffect(() => { loadLibrary(true); return () => {generation.current++;}; },[]); // Initial load only.
  useEffect(() => { if (audio.current) audio.current.volume = volume; },[]);
  const resume = async () => { try { await audio.current.play(); } catch (error) { if (error.name === 'AbortError') return; if (error.name === 'NotAllowedError') setPlayerStatus('Your browser requires a tap to start audio. Press Play.'); else playbackFailure(); } };
  const select = async (index, list = queue, remember = true) => {
    if (index < 0 || index >= list.length) return;
    if (remember && position >= 0) history.current.push(position);
    const seq = ++generation.current, element = audio.current, file = list[index];
    element.pause(); element.removeAttribute('src'); element.load(); setPosition(index); setFailed(false); setPlaying(false); setElapsed(0); setDuration(0); setPlayerStatus('Checking file and loading audio?');
    try {
      const metadata = await request(`files/${encodeURIComponent(file.id)}`, {resourceKey:file.resourceKey});
      if (seq !== generation.current) return;
      if (metadata.trashed) throw new Error('This song was moved to the trash. Restore it, then refresh the library.');
      if (metadata.capabilities?.canDownload === false) throw new Error('The owner has disabled downloads for this file.');
      element.src = apiURL(`files/${encodeURIComponent(file.id)}`, {alt:'media',resourceKey:metadata.resourceKey || file.resourceKey}).href;
      await resume();
    } catch (error) { if (seq === generation.current) {setFailed(true); setPlayerStatus(`${error.message} Open the Drive link to check access, then retry Play.`);} }
  };
  const playbackFailure = async () => {
    if (failed || !current) return;
    setFailed(true); const seq = generation.current;
    let message = 'This file could not play. Check public access, download permission, browser audio support, and Drive quotas.';
    setPlayerStatus(`${message} Open the Drive link to check the file, then retry Play.`);
    try { const response = await fetch(apiURL(`files/${encodeURIComponent(current.id)}`,{alt:'media',resourceKey:current.resourceKey}),{headers:{Range:'bytes=0-0'},credentials:'omit',signal:AbortSignal.timeout(10000)}); if (!response.ok) message = apiError(response.status,await response.json().catch(() => ({}))); else if (response.body) await response.body.cancel(); } catch { /* Keep the playback error. */ }
    if (seq === generation.current) setPlayerStatus(`${message} Open the Drive link to check the file, then retry Play.`);
  };
  const advance = (ended = false) => {
    if (!queue.length) return;
    if (ended && repeat === 'one') {audio.current.currentTime = 0; resume(); return;}
    let next = position + 1;
    if (shuffle && queue.length > 1) {next = Math.floor(Math.random() * (queue.length - 1)); if (next >= position) next++;}
    if (next >= queue.length) {if (repeat === 'all') next = 0; else {setPlayerStatus('Queue finished. Choose another song or press Play to listen again.'); return;}}
    select(next);
  };
  const driveLink = current ? new URL(`https://drive.google.com/file/d/${encodeURIComponent(current.id)}/view`) : null;
  if (driveLink && current.resourceKey) driveLink.searchParams.set('resourcekey',current.resourceKey);
  const updateTime = () => {setElapsed(Number.isFinite(audio.current.currentTime) ? audio.current.currentTime : 0); setDuration(Number.isFinite(audio.current.duration) ? audio.current.duration : 0);};
  return <div className="wrap">
    <header><div className="brand">? Folder Radio</div><span className="badge">Google Drive / Public library</span></header>
    <main><h1>Your folder. Your soundtrack.</h1><p>A little space to press play and tune in.</p><div className="layout">
      <section className="panel" aria-labelledby="library-title"><div className="eyebrow">The collection</div><h2 id="library-title">{folderName}</h2>
        <div className="tools"><label>Search loaded songs<input type="search" placeholder="Find a filename?" value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Sort by filename<select value={sort} onChange={e=>setSort(e.target.value)}><option value="asc">A ? Z</option><option value="desc">Z ? A</option></select></label><button disabled={busy} onClick={()=>loadLibrary(true)}>Refresh</button></div>
        <div className={`status${libraryStatus.error ? ' error' : ''}`} role="status" aria-live="polite">{libraryStatus.text}</div><small>{visible.length} shown / {files.length} audio files loaded{token ? ' ? More files available' : ''}</small>
        <ol className="songs" aria-label="Songs" aria-busy={busy}>{visible.map((file,index)=><li className={`song${current?.id === file.id ? ' active' : ''}`} key={file.id}><span className="number">{String(index+1).padStart(2,'0')}</span><div className="song-info"><div className="name">{file.name}</div><div className="size">{size(file.size)}</div></div><button aria-label={`Play ${file.name}`} onClick={()=>{setQueue([...visible]); history.current=[]; select(index,visible,false);}}>?</button><button aria-label={`Add ${file.name} to queue`} onClick={()=>{setQueue(q=>[...q,file]); setPlayerStatus(`Added ${file.name} to queue.`);}}>+</button></li>)}{!visible.length && <li className="status">{files.length ? 'No loaded songs match your search.' : 'No audio files loaded.'}</li>}</ol>
        {token && <button id="more" disabled={busy} onClick={()=>loadLibrary()}>Load more</button>}<p><small>Only this folder?s direct audio files. Search and sort cover loaded songs. Load more to include additional files.</small></p>
      </section>
      <aside className="panel" aria-label="Music player"><div className="player-body"><div className={`art${playing ? ' playing' : ''}`} aria-hidden="true"/><div className="eyebrow">Now playing</div><h2 id="current">{current?.name || 'Choose your first song'}</h2><div id="player-status" role="status" aria-live="polite">{playerStatus}</div></div>
        <audio ref={audio} preload="metadata" onPlaying={()=>{setFailed(false);setPlaying(true);setPlayerStatus('Playing from Google Drive');}} onPause={()=>{setPlaying(false); if (!failed && !audio.current.ended && audio.current.getAttribute('src')) setPlayerStatus('Paused');}} onWaiting={()=>{if (!failed) setPlayerStatus('Buffering? Check your connection or open the Drive link if this persists.');}} onError={playbackFailure} onEnded={()=>advance(true)} onTimeUpdate={updateTime} onLoadedMetadata={updateTime} onDurationChange={updateTime} onEmptied={updateTime}/>
        {driveLink && <a id="drive-link" href={driveLink.href} target="_blank" rel="noopener noreferrer">Open this file in Google Drive ?</a>}
        <label htmlFor="seek">Playback position</label><input id="seek" type="range" min="0" max={duration || 100} step="0.1" value={Math.min(elapsed,duration || 100)} disabled={!duration} aria-valuetext={`${formatTime(elapsed)} of ${formatTime(duration)}`} onChange={e=>{audio.current.currentTime=Number(e.target.value); setElapsed(Number(e.target.value));}}/><div className="times"><span>{formatTime(elapsed)}</span><span>{formatTime(duration)}</span></div>
        <div className="transport"><button aria-label="Previous song" disabled={!queue.length} onClick={()=>{if(audio.current.currentTime>3){audio.current.currentTime=0;return;} select(history.current.length ? history.current.pop() : Math.max(0,position-1),queue,false);}}>?</button><button className="primary" disabled={!queue.length} onClick={()=>{if(failed || !audio.current.getAttribute('src')) select(Math.max(0,position),queue,false); else if(audio.current.paused) resume(); else audio.current.pause();}}>{playing ? 'Pause' : 'Play'}</button><button aria-label="Next song" disabled={!queue.length} onClick={()=>advance()}>?</button></div>
        <div className="modes"><button aria-pressed={shuffle} onClick={()=>setShuffle(!shuffle)}>Shuffle</button><button aria-label={`Repeat mode: ${repeat}`} onClick={()=>setRepeat({off:'all',all:'one',one:'off'}[repeat])}>Repeat: {repeat}</button></div>
        <div className="volume"><label htmlFor="volume">Volume</label><input id="volume" type="range" min="0" max="1" step="0.01" value={volume} onChange={e=>{const v=Number(e.target.value); setVolume(v); audio.current.volume=v; if(Math.abs(audio.current.volume-v)>.02) setVolumeNote('This browser uses the device volume buttons.');}}/></div><small>{volumeNote}</small>
        <h2 style={{marginTop:28}}>Play queue <small>({queue.length})</small></h2><small>Playing a library song starts its queue. Use + to append songs.</small><ol className="queue" aria-label="Play queue">{queue.map((file,index)=><li key={`${file.id}-${index}`}><button className={index===position ? 'current' : ''} aria-label={`Play queued ${file.name}`} aria-current={index===position ? 'true' : undefined} onClick={()=>select(index)}>{index===position ? '? ' : ''}{file.name}</button><button aria-label={`Remove ${file.name} from queue`} disabled={index===position} onClick={()=>{setQueue(q=>q.filter((_,i)=>i!==index)); if(index<position) setPosition(p=>p-1); history.current=[];}}>?</button></li>)}</ol>
      </aside></div><details><summary>Setup & playback help</summary><p>Set GOOGLE_API_KEY and GOOGLE_FOLDER_ID in Netlify environment variables, enable the Google Drive API, and share the folder and songs publicly. See README.md for setup instructions.</p><p>If a song fails, open its Drive link, check public sharing and download permission, or upload an MP3/AAC version supported by your browser.</p></details></main><footer>Folder Radio ? Audio from Google Drive.</footer>
  </div>;
}
