import React from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import App from './App.jsx';

const response = body => ({ok:true, json:async () => body});
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
  vi.stubGlobal('fetch', vi.fn(async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/api/folder') return response({name:'My Music',mimeType:'application/vnd.google-apps.folder'});
    if (parsed.pathname === '/api/files' && !parsed.searchParams.has('pageToken')) return response({files:[{id:'a',name:'Alpha.mp3',mimeType:'audio/mpeg'},{id:'doc',name:'notes.pdf',mimeType:'application/pdf'}],nextPageToken:'second'});
    if (parsed.pathname === '/api/files') return response({files:[{id:'b',name:'Beta.wav',mimeType:'audio/wav'},{id:'a',name:'Alpha.mp3',mimeType:'audio/mpeg'}]});
    return response({capabilities:{canDownload:true}});
  }));
});
afterEach(() => {cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals();});
describe('homepage', () => {
  it('loads and filters the library, paginates, and plays a queued song without exposing the key', async () => {
    render(<App/>);
    expect(await screen.findByRole('heading',{name:'My Music'})).toBeTruthy();
    expect(screen.queryByText('notes.pdf')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Load more'}));
    await screen.findByText('Beta.wav');
    expect(screen.getByText('2 shown / 2 audio files loaded')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'),{target:{value:'beta'}});
    expect(screen.queryByText('Alpha.mp3')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Play Beta.wav'}));
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    expect(screen.getByRole('link',{name:/Open this file/}).getAttribute('href')).toContain('/b/view');
    const audio = document.querySelector('audio');
    expect(audio.src).toContain('/api/files/b?alt=media');
    expect(audio.src).not.toContain('key=');
    expect(screen.getByRole('button',{name:'Play queued Beta.wav'})).toBeTruthy();
  });
  it('reports configuration errors', async () => {
    fetch.mockResolvedValueOnce({ok:false,status:500,json:async()=>({error:{message:'Server configuration is missing or invalid.'}})});
    render(<App/>);
    expect(await screen.findByText(/Set GOOGLE_API_KEY and GOOGLE_FOLDER_ID/)).toBeTruthy();
  });
});
