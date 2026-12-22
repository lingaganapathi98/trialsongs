const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const source = fs.readFileSync('netlify/edge-functions/drive.js', 'utf8');
  const {default: handler} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  global.Netlify = {env:{get: name => ({GOOGLE_API_KEY:'secret-key', GOOGLE_FOLDER_ID:'folder-id'})[name]}};
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({url:new URL(url), options});
    if (calls.length === 1) return Response.json({parents:['folder-id'], capabilities:{canDownload:true}});
    return new Response('audio', {status:206, headers:{'Content-Range':'bytes 0-4/5','Content-Type':'audio/mpeg'}});
  };
  const result = await handler(new Request('https://example.com/api/files/song?alt=media', {headers:{Range:'bytes=0-4'}}));
  assert.equal(result.status,206); assert.equal(await result.text(),'audio');
  assert.equal(calls[1].options.headers.Range,'bytes=0-4');
  assert.equal(calls[1].options.headers['X-Goog-Api-Key'],'secret-key');
  assert.equal(result.headers.get('content-range'),'bytes 0-4/5');
  global.fetch = async () => Response.json({parents:['other-folder']});
  assert.equal((await handler(new Request('https://example.com/api/files/song?alt=media'))).status,403);
  const seen = [];
  global.fetch = async (url) => {
    const u = new URL(url); seen.push(u);
    if (u.pathname.endsWith('/song')) return seen.length === 1 ? Response.json({capabilities:{canDownload:true}}) : new Response('audio');
    if (!u.searchParams.get('pageToken')) return Response.json({files:[{id:'other'}],nextPageToken:'next'});
    return Response.json({files:[{id:'song'}]});
  };
  assert.equal((await handler(new Request('https://example.com/api/files/song?alt=media'))).status,200);
  assert.equal(seen[2].searchParams.get('pageToken'),'next');
  assert.equal(seen[1].searchParams.get('q'),"'folder-id' in parents and trashed = false");
  global.fetch = async url => new URL(url).pathname.endsWith('/song') ? Response.json({}) : Response.json({files:[{id:'other'}]});
  assert.equal((await handler(new Request('https://example.com/api/files/song'))).status,403);
  global.fetch = async url => new URL(url).pathname.endsWith('/song') ? Response.json({}) : Response.json({error:{}},{status:500});
  assert.equal((await handler(new Request('https://example.com/api/files/song'))).status,502);
  global.Netlify.env.get = () => undefined;
  assert.equal((await handler(new Request('https://example.com/api/folder'))).status,500);
  console.log('PASS: Edge Function configuration, membership, secret handling and range streaming.');
})().catch(e => {console.error(e); process.exitCode=1;});
