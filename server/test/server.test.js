import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { io as createClient } from 'socket.io-client';
import { createAppServer } from '../src/app.js';
import { extractPlaylistId, parseIsoDuration } from '../src/utils/youtube.js';

function waitForEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event "${eventName}"`));
    }, timeoutMs);
    socket.once(eventName, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

function emitAck(socket, eventName, payload = {}) {
  return new Promise((resolve) => {
    socket.emit(eventName, payload, (res) => resolve(res));
  });
}

function createMockFetch() {
  return async (urlStr) => {
    const url = new URL(urlStr);
    const endpoint = url.pathname.split('/').pop();

    if (endpoint === 'search') {
      return new Response(
        JSON.stringify({
          items: [
            { id: { videoId: 'dQw4w9WgXcQ' } },
            { id: { videoId: '9bZkp7q19f0' } },
            { id: { videoId: '3JZ_D3ELwOQ' } },
            { id: { videoId: 'fJ9rUzIMcZQ' } },
            { id: { videoId: 'kJQP7kiw5Fk' } },
            { id: { videoId: 'OPf0YbXqDm0' } },
            { id: { videoId: 'YQHsXMglC9A' } }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (endpoint === 'playlists') {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'PLtest1234567890',
              snippet: { title: 'Weekend Vibes', channelTitle: 'Curator' },
              status: { privacyStatus: 'public' },
              contentDetails: { itemCount: 4 }
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (endpoint === 'playlistItems') {
      const pageToken = url.searchParams.get('pageToken');
      if (!pageToken) {
        return new Response(
          JSON.stringify({
            nextPageToken: 'PAGE_2',
            items: [
              {
                snippet: { title: 'Track One', resourceId: { videoId: 'dQw4w9WgXcQ' } },
                contentDetails: { videoId: 'dQw4w9WgXcQ' },
                status: { privacyStatus: 'public' }
              },
              {
                snippet: { title: 'Deleted video', resourceId: { videoId: 'AAAAAAAAAAA' } },
                contentDetails: { videoId: 'AAAAAAAAAAA' },
                status: { privacyStatus: 'public' }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          items: [
            {
              snippet: { title: 'Private video', resourceId: { videoId: 'BBBBBBBBBBB' } },
              contentDetails: { videoId: 'BBBBBBBBBBB' },
              status: { privacyStatus: 'private' }
            },
            {
              snippet: { title: 'Track Two', resourceId: { videoId: 'fJ9rUzIMcZQ' } },
              contentDetails: { videoId: 'fJ9rUzIMcZQ' },
              status: { privacyStatus: 'public' }
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (endpoint === 'videos') {
      const ids = (url.searchParams.get('id') || '').split(',').filter(Boolean);
      const items = ids.map((id, idx) => ({
        id,
        snippet: {
          title: `Official Audio Song ${idx + 1}`,
          channelTitle: 'Artist Topic',
          thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` } },
          liveBroadcastContent: 'none'
        },
        contentDetails: { duration: `PT3M${10 + idx}S` },
        status: { privacyStatus: 'public', embeddable: true, uploadStatus: 'processed' }
      }));
      return new Response(JSON.stringify({ items }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ error: { message: 'Unknown endpoint' } }), {
      status: 404
    });
  };
}

describe('YouTube utility parsers', () => {
  it('extracts playlist IDs from valid URLs and rejects invalid inputs', () => {
    assert.equal(
      extractPlaylistId('https://www.youtube.com/playlist?list=PL1234567890abcdef'),
      'PL1234567890abcdef'
    );
    assert.equal(
      extractPlaylistId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_abc1234567'),
      'OLAK5uy_abc1234567'
    );
    assert.equal(extractPlaylistId('PLrawPlaylistId123'), 'PLrawPlaylistId123');
    assert.equal(extractPlaylistId('https://evil.example.com/playlist?list=PL1234567890'), null);
    assert.equal(extractPlaylistId('not a url'), null);
  });

  it('parses ISO-8601 durations accurately', () => {
    assert.equal(parseIsoDuration('PT3M45S'), 225);
    assert.equal(parseIsoDuration('PT1H2M3S'), 3723);
    assert.equal(parseIsoDuration('PT42S'), 42);
    assert.equal(parseIsoDuration(''), 0);
  });
});

describe('SyncSound API & Real-Time Integration', () => {
  let appServer;
  let baseUrl;
  const openSockets = [];

  function connectSocket() {
    const s = createClient(baseUrl, { transports: ['websocket'], forceNew: true });
    openSockets.push(s);
    return s;
  }

  before(async () => {
    appServer = await createAppServer(
      {
        port: 0,
        nodeEnv: 'test',
        corsOrigins: ['*'],
        clientOrigin: 'http://localhost:5173',
        youtubeApiKey: '',
        youtubeConfigured: false,
        databaseUrl: '',
        sqlitePath: ':memory:',
        maxRoomParticipants: 5,
        roomEmptyTtlMs: 60000,
        youtubeCacheTtlMs: 60000,
        maxPlaylistImportItems: 200,
        maxChatHistory: 100,
        clientDistPath: '/nonexistent'
      }
    );
    await new Promise((resolve) => appServer.server.listen(0, '127.0.0.1', resolve));
    const addr = appServer.server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    for (const s of openSockets) s.close();
    await appServer.close();
  });

  it('serves health check without exposing secrets and lists 10 genres', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.youtubeConfigured, false);
    assert.equal(health.maxRoomParticipants, 5);
    assert.equal('youtubeApiKey' in health, false);

    const genresRes = await fetch(`${baseUrl}/api/genres`);
    const genresData = await genresRes.json();
    assert.equal(genresData.genres.length, 10);
  });

  it('returns structured error when YOUTUBE_API_KEY is missing', async () => {
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Alice', genre: 'chill' })
    });
    const created = await createRes.json();

    const searchRes = await fetch(
      `${baseUrl}/api/rooms/${created.room.inviteToken}/youtube/search?q=lofi`,
      { headers: { 'X-Participant-Token': created.participantToken } }
    );
    assert.equal(searchRes.status, 503);
    const err = await searchRes.json();
    assert.equal(err.error.code, 'YOUTUBE_API_NOT_CONFIGURED');
  });

  it('enforces room creation, 5-participant capacity, RBAC, sync playback, genre themes, chat & reconnect', async () => {
    // 1. Host creates room
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Maya', roomName: 'Midnight Jam', genre: 'chill' })
    });
    assert.equal(createRes.status, 201);
    const hostSession = await createRes.json();
    const { inviteToken, roomCode } = hostSession.room;
    assert.ok(inviteToken.length >= 24);
    assert.match(roomCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Lookup by room code without hyphen works
    const lookupRes = await fetch(
      `${baseUrl}/api/rooms/lookup/${roomCode.replace('-', '').toLowerCase()}`
    );
    assert.equal(lookupRes.status, 200);
    const lookupData = await lookupRes.json();
    assert.equal(lookupData.inviteToken, inviteToken);
    assert.equal(lookupData.participantCount, 1);
    assert.equal(lookupData.isFull, false);

    // Invalid code returns 404
    const badLookup = await fetch(`${baseUrl}/api/rooms/lookup/ZZZZ-9999`);
    assert.equal(badLookup.status, 404);

    // 2. Join 4 guests (fills room to 5/5)
    const guests = [];
    for (let i = 1; i <= 4; i += 1) {
      const joinRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: `Guest${i}` })
      });
      assert.equal(joinRes.status, 201);
      guests.push(await joinRes.json());
    }

    // 6th participant rejected with 409 ROOM_FULL
    const fullRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Overflow' })
    });
    assert.equal(fullRes.status, 409);
    const fullErr = await fullRes.json();
    assert.equal(fullErr.error.code, 'ROOM_FULL');

    // Guest cannot hit host-only YouTube REST endpoint
    const guestYtRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/youtube/search?q=pop`, {
      headers: { 'X-Participant-Token': guests[0].participantToken }
    });
    assert.equal(guestYtRes.status, 403);

    // 3. Connect host + guest sockets
    const hostSocket = connectSocket();
    const guestSocket = connectSocket();
    await Promise.all([waitForEvent(hostSocket, 'connect'), waitForEvent(guestSocket, 'connect')]);

    const hostJoin = await emitAck(hostSocket, 'join-room', {
      inviteToken,
      participantToken: hostSession.participantToken
    });
    assert.equal(hostJoin.ok, true);
    assert.equal(hostJoin.snapshot.you.role, 'host');
    assert.equal(hostJoin.snapshot.participants.length, 5);

    const guestJoin = await emitAck(guestSocket, 'join-room', {
      inviteToken,
      participantToken: guests[0].participantToken
    });
    assert.equal(guestJoin.ok, true);
    assert.equal(guestJoin.snapshot.you.role, 'guest');

    // Clock sync ping
    const ping = await emitAck(guestSocket, 'sync-ping', { clientSentAtMs: Date.now() });
    assert.ok(ping.serverNowMs > 0);

    // 4. Guest RBAC checks via Socket.IO
    for (const evt of ['play-song', 'pause-song', 'seek-song', 'next-song', 'genre-changed', 'queue-add']) {
      const denied = await emitAck(guestSocket, evt, {
        genre: 'edm',
        positionSec: 15,
        track: { videoId: 'dQw4w9WgXcQ', title: 'Test' }
      });
      assert.equal(denied.ok, false, `Guest must be blocked from ${evt}`);
      assert.equal(denied.error.code, 'HOST_ONLY');
    }

    // 5. Host adds two tracks & auto-plays first
    const queueUpdatedPromise = waitForEvent(guestSocket, 'queue-updated');
    const playbackPromise = waitForEvent(guestSocket, 'playback-update');
    const addRes = await emitAck(hostSocket, 'queue-add-batch', {
      tracks: [
        {
          videoId: 'dQw4w9WgXcQ',
          title: 'Song A',
          channelTitle: 'Channel A',
          durationSec: 212,
          source: 'search'
        },
        {
          videoId: 'fJ9rUzIMcZQ',
          title: 'Song B',
          channelTitle: 'Channel B',
          durationSec: 354,
          source: 'search'
        }
      ],
      playNow: true
    });
    assert.equal(addRes.ok, true);
    assert.equal(addRes.queue.length, 2);

    const guestQueue = await queueUpdatedPromise;
    const guestPlayback = await playbackPromise;
    assert.equal(guestQueue.queue.length, 2);
    assert.equal(guestPlayback.playback.videoId, 'dQw4w9WgXcQ');
    assert.equal(guestPlayback.playback.status, 'playing');

    // Seek & pause sync
    const seekWait = waitForEvent(guestSocket, 'playback-update');
    const seekAck = await emitAck(hostSocket, 'seek-song', { positionSec: 45 });
    assert.equal(seekAck.ok, true);
    const guestSeek = await seekWait;
    assert.equal(Math.round(guestSeek.playback.positionSec), 45);

    const pauseWait = waitForEvent(guestSocket, 'playback-update');
    await emitAck(hostSocket, 'pause-song', { positionSec: 46 });
    const guestPause = await pauseWait;
    assert.equal(guestPause.playback.status, 'paused');

    // Next song advances to Song B
    const nextWait = waitForEvent(guestSocket, 'playback-update');
    await emitAck(hostSocket, 'next-song');
    const guestNext = await nextWait;
    assert.equal(guestNext.playback.videoId, 'fJ9rUzIMcZQ');
    assert.equal(guestNext.playback.status, 'playing');

    // 6. Genre change broadcasts theme to guests
    const genreWait = waitForEvent(guestSocket, 'genre-changed');
    const genreAck = await emitAck(hostSocket, 'genre-changed', { genre: 'edm' });
    assert.equal(genreAck.ok, true);
    const guestGenre = await genreWait;
    assert.equal(guestGenre.genre, 'edm');
    assert.equal(guestGenre.changedBy, 'Maya');

    // 7. Live chat works for guest -> host
    const chatWait = waitForEvent(hostSocket, 'chat-message');
    const chatAck = await emitAck(guestSocket, 'chat-message', { body: 'This drop is fire!' });
    assert.equal(chatAck.ok, true);
    const receivedMsg = await chatWait;
    assert.equal(receivedMsg.message.body, 'This drop is fire!');
    assert.equal(receivedMsg.message.genreAtSend, 'edm');

    // 8. Host disconnect + reconnect preserves host role and room state
    hostSocket.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    const reconnectedHost = connectSocket();
    await waitForEvent(reconnectedHost, 'connect');
    const rejoin = await emitAck(reconnectedHost, 'join-room', {
      inviteToken,
      participantToken: hostSession.participantToken
    });
    assert.equal(rejoin.ok, true);
    assert.equal(rejoin.snapshot.you.role, 'host');
    assert.equal(rejoin.snapshot.room.genre, 'edm');
    assert.equal(rejoin.snapshot.playback.videoId, 'fJ9rUzIMcZQ');

    // 9. Explicit leave frees seat so a new guest can join
    const leaveRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/leave`, {
      method: 'POST',
      headers: { 'X-Participant-Token': guests[3].participantToken }
    });
    assert.equal(leaveRes.status, 200);
    const newGuestRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'NewFriend' })
    });
    assert.equal(newGuestRes.status, 201);
  });

  it('supports YouTube search, paginated playlist import with unavailable filtering, and top-5 recommendations', async () => {
    const ytServer = await createAppServer(
      {
        port: 0,
        nodeEnv: 'test',
        corsOrigins: ['*'],
        clientOrigin: 'http://localhost:5173',
        youtubeApiKey: 'test-mock-key',
        youtubeConfigured: true,
        databaseUrl: '',
        sqlitePath: ':memory:',
        maxRoomParticipants: 5,
        roomEmptyTtlMs: 60000,
        youtubeCacheTtlMs: 60000,
        maxPlaylistImportItems: 200,
        maxChatHistory: 100,
        clientDistPath: '/nonexistent'
      },
      { fetchImpl: createMockFetch() }
    );
    await new Promise((resolve) => ytServer.server.listen(0, '127.0.0.1', resolve));
    const ytUrl = `http://127.0.0.1:${ytServer.server.address().port}`;

    try {
      const createRes = await fetch(`${ytUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'DJ', genre: 'romantic' })
      });
      const created = await createRes.json();
      const headers = {
        'Content-Type': 'application/json',
        'X-Participant-Token': created.participantToken
      };

      // Search
      const searchRes = await fetch(
        `${ytUrl}/api/rooms/${created.room.inviteToken}/youtube/search?q=synthwave`,
        { headers }
      );
      assert.equal(searchRes.status, 200);
      const searchData = await searchRes.json();
      assert.equal(searchData.items.length, 7);
      assert.ok(searchData.items[0].durationSec > 0);

      // Paginated Playlist Import (2 pages, filters deleted & private)
      const plRes = await fetch(
        `${ytUrl}/api/rooms/${created.room.inviteToken}/youtube/playlist`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            url: 'https://www.youtube.com/playlist?list=PLtest1234567890'
          })
        }
      );
      assert.equal(plRes.status, 200);
      const plData = await plRes.json();
      assert.equal(plData.playlistTitle, 'Weekend Vibes');
      assert.equal(plData.totalFound, 4);
      assert.equal(plData.playableCount, 2);
      assert.equal(plData.unavailableCount, 2);

      // Top 5 recommendations
      const recRes = await fetch(
        `${ytUrl}/api/rooms/${created.room.inviteToken}/youtube/recommendations?genre=romantic`,
        { headers }
      );
      assert.equal(recRes.status, 200);
      const recData = await recRes.json();
      assert.equal(recData.genre, 'romantic');
      assert.equal(recData.items.length, 5);
    } finally {
      await ytServer.close();
    }
  });
});
