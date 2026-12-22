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

function waitForNotice(socket, predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('room-notice', handler);
      reject(new Error('Timed out waiting for matching room-notice'));
    }, timeoutMs);
    const handler = (notice) => {
      if (predicate(notice)) {
        clearTimeout(timer);
        socket.off('room-notice', handler);
        resolve(notice);
      }
    };
    socket.on('room-notice', handler);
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

describe('SyncSound API, Shared Controls, Concurrency & Member Lifecycle', () => {
  let appServer;
  let baseUrl;
  const openSockets = [];

  function connectSocket() {
    const s = createClient(baseUrl, { transports: ['websocket'], forceNew: true });
    openSockets.push(s);
    return s;
  }

  before(async () => {
    appServer = await createAppServer({
      port: 0,
      nodeEnv: 'test',
      corsOrigins: ['*'],
      clientOrigin: 'http://localhost:5173',
      youtubeApiKey: '',
      youtubeConfigured: false,
      databaseUrl: '',
      sqlitePath: ':memory:',
      maxRoomParticipants: 5,
      reconnectGraceMs: 400, // Fast grace window for automated lifecycle testing
      roomEmptyTtlMs: 60000,
      youtubeCacheTtlMs: 60000,
      maxPlaylistImportItems: 200,
      maxChatHistory: 100,
      clientDistPath: '/nonexistent'
    });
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
      body: JSON.stringify({ displayName: 'Alice', genre: 'chill', clientId: 'br_alice_0001' })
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

  it('supports shared controls, action notices, Undo, concurrent actions, and preserves playback on theme switch', async () => {
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Maya',
        roomName: 'Shared Jam',
        genre: 'romantic',
        clientId: 'br_maya_shared'
      })
    });
    const hostSession = await createRes.json();
    const { inviteToken } = hostSession.room;

    // Join 4 guests to reach capacity 5/5
    const guests = [];
    for (let i = 1; i <= 4; i += 1) {
      const joinRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: i === 1 ? 'Riya' : `Guest${i}`, clientId: `br_guest_${i}_abc` })
      });
      assert.equal(joinRes.status, 201);
      guests.push(await joinRes.json());
    }

    // 6th participant rejected with 409 ROOM_FULL
    const fullRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Overflow', clientId: 'br_overflow_999' })
    });
    assert.equal(fullRes.status, 409);

    // Connect host & Riya (guest) sockets
    const hostSocket = connectSocket();
    const riyaSocket = connectSocket();
    await Promise.all([waitForEvent(hostSocket, 'connect'), waitForEvent(riyaSocket, 'connect')]);
    await emitAck(hostSocket, 'join-room', {
      inviteToken,
      participantToken: hostSession.participantToken
    });
    await emitAck(riyaSocket, 'join-room', {
      inviteToken,
      participantToken: guests[0].participantToken
    });

    // Host-only endpoints remain protected (genre-changed, queue-clear, recommendations)
    const deniedGenre = await emitAck(riyaSocket, 'genre-changed', { genre: 'phonk' });
    assert.equal(deniedGenre.ok, false);
    assert.equal(deniedGenre.error.code, 'HOST_ONLY');

    const deniedClear = await emitAck(riyaSocket, 'queue-clear');
    assert.equal(deniedClear.ok, false);
    assert.equal(deniedClear.error.code, 'HOST_ONLY');

    const guestRecsRes = await fetch(
      `${baseUrl}/api/rooms/${inviteToken}/youtube/recommendations?genre=pop`,
      { headers: { 'X-Participant-Token': guests[0].participantToken } }
    );
    assert.equal(guestRecsRes.status, 403);

    // Shared controls: guest CAN add songs, and simultaneous identical retry deduplicates cleanly
    const [addA, addDup] = await Promise.all([
      emitAck(riyaSocket, 'queue-add', {
        track: { videoId: 'dQw4w9WgXcQ', title: 'Song A', channelTitle: 'Ch A', durationSec: 212 },
        playNow: true,
        clientActionId: 'act_same_123'
      }),
      emitAck(hostSocket, 'queue-add', {
        track: { videoId: 'dQw4w9WgXcQ', title: 'Song A', channelTitle: 'Ch A', durationSec: 212 },
        clientActionId: 'act_same_123'
      })
    ]);
    assert.equal(addA.ok, true);
    assert.equal(addDup.ok, true);
    assert.equal(addA.queue.length, 1, 'Duplicate retry must not create duplicate queue rows');

    // Add second song from host
    const addB = await emitAck(hostSocket, 'queue-add', {
      track: { videoId: 'fJ9rUzIMcZQ', title: 'Song B', channelTitle: 'Ch B', durationSec: 354 }
    });
    assert.equal(addB.queue.length, 2);
    const secondSongId = addB.queue[1].id;

    // Guest pauses playback -> notice "Riya paused" broadcast & version increments cleanly
    const pauseNoticePromise = waitForNotice(hostSocket, (n) => n.kind === 'pause');
    const [pause1, pause2] = await Promise.all([
      emitAck(riyaSocket, 'pause-song', { positionSec: 30 }),
      emitAck(hostSocket, 'pause-song', { positionSec: 31 })
    ]);
    assert.equal(pause1.ok, true);
    assert.equal(pause2.ok, true);
    assert.equal(pause1.playback.status, 'paused');
    assert.equal(pause2.playback.status, 'paused');
    assert.equal(pause1.playback.version, pause2.playback.version, 'Second pause must not churn version');
    const pauseNotice = await pauseNoticePromise;
    assert.equal(pauseNotice.text, 'Riya paused');

    // Guest plays playback again
    const playAck = await emitAck(riyaSocket, 'play-song');
    assert.equal(playAck.ok, true);
    assert.equal(playAck.playback.status, 'playing');

    // Guest removes Song B -> notice includes Undo token -> Undo restores Song B at exact position
    const removeNoticePromise = waitForNotice(hostSocket, (n) => n.kind === 'remove');
    const rmAck = await emitAck(riyaSocket, 'queue-remove', { queueItemId: secondSongId });
    assert.equal(rmAck.ok, true);
    assert.equal(rmAck.queue.length, 1);

    const removeNotice = await removeNoticePromise;
    assert.equal(removeNotice.text, 'Riya removed a song');
    assert.ok(removeNotice.undoToken);

    const undoAck = await emitAck(hostSocket, 'queue-undo-remove', {
      undoToken: removeNotice.undoToken
    });
    assert.equal(undoAck.ok, true);
    assert.equal(undoAck.queue.length, 2);
    assert.equal(undoAck.queue[1].videoId, 'fJ9rUzIMcZQ');

    // Chat message before theme switch
    await emitAck(riyaSocket, 'chat-message', { body: 'Keep this message!' });

    // Host switches theme during playback -> video, queue & chat remain completely intact
    const genreWait = waitForEvent(riyaSocket, 'genre-changed');
    await emitAck(hostSocket, 'genre-changed', { genre: 'hip-hop' });
    const genreEvt = await genreWait;
    assert.equal(genreEvt.genre, 'hip-hop');

    const stateRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/state`, {
      headers: { 'X-Participant-Token': guests[0].participantToken }
    });
    const state = await stateRes.json();
    assert.equal(state.room.genre, 'hip-hop');
    assert.equal(state.playback.videoId, 'dQw4w9WgXcQ');
    assert.equal(state.playback.status, 'playing');
    assert.equal(state.queue.length, 2);
    assert.ok(state.messages.some((m) => m.body === 'Keep this message!'));

    // Quick reaction broadcasts cleanly
    const rxWait = waitForEvent(hostSocket, 'reaction');
    const rxAck = await emitAck(riyaSocket, 'reaction', { emoji: '🔥' });
    assert.equal(rxAck.ok, true);
    const rx = await rxWait;
    assert.equal(rx.emoji, '🔥');
    assert.equal(rx.senderName, 'Riya');
  });

  it('handles multi-tab presence, rejoin before/after grace window, and explicit Leave without duplicates', async () => {
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'HostOne',
        genre: 'chill',
        clientId: 'br_host_lifecycle'
      })
    });
    const host = await createRes.json();
    const { inviteToken } = host.room;

    const joinAman = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Aman', clientId: 'br_aman_browser' })
    });
    const aman = await joinAman.json();

    const hostSock = connectSocket();
    const amanTab1 = connectSocket();
    const amanTab2 = connectSocket();
    await Promise.all([
      waitForEvent(hostSock, 'connect'),
      waitForEvent(amanTab1, 'connect'),
      waitForEvent(amanTab2, 'connect')
    ]);

    await emitAck(hostSock, 'join-room', { inviteToken, participantToken: host.participantToken });
    await emitAck(amanTab1, 'join-room', { inviteToken, participantToken: aman.participantToken });
    const tab2Join = await emitAck(amanTab2, 'join-room', {
      inviteToken,
      participantToken: aman.participantToken
    });
    // Two tabs count as ONE member (2 total: HostOne + Aman)
    assert.equal(tab2Join.snapshot.participants.length, 2);

    // Closing one tab keeps Aman ONLINE
    amanTab1.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    const afterOneTab = await fetch(`${baseUrl}/api/rooms/${inviteToken}/state`, {
      headers: { 'X-Participant-Token': host.participantToken }
    }).then((r) => r.json());
    const amanAfterOne = afterOneTab.participants.find((p) => p.id === aman.participant.id);
    assert.equal(amanAfterOne.connectionState, 'online');

    // Closing last tab switches Aman to RECONNECTING
    const reconnectingWait = waitForEvent(hostSock, 'participant-updated');
    amanTab2.disconnect();
    const recEvt = await reconnectingWait;
    assert.equal(recEvt.participant.id, aman.participant.id);
    assert.equal(recEvt.participant.connectionState, 'reconnecting');

    // Rejoining BEFORE grace expires via same browser clientId restores SAME member row (no duplicate!)
    const rejoinRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'DifferentName', clientId: 'br_aman_browser' })
    });
    const rejoined = await rejoinRes.json();
    assert.equal(rejoined.restored, true);
    assert.equal(rejoined.participant.id, aman.participant.id);
    assert.equal(rejoined.participant.displayName, 'Aman');

    const amanBack = connectSocket();
    await waitForEvent(amanBack, 'connect');
    const backJoin = await emitAck(amanBack, 'join-room', {
      inviteToken,
      participantToken: rejoined.participantToken
    });
    assert.equal(backJoin.snapshot.participants.length, 2);

    // Disconnect again and wait PAST the 400ms grace window -> server removes Aman live
    const expiredLeftWait = waitForEvent(hostSock, 'user-left');
    amanBack.disconnect();
    const expiredEvt = await expiredLeftWait;
    assert.equal(expiredEvt.participant.id, aman.participant.id);
    assert.equal(expiredEvt.expired, true);
    assert.equal(expiredEvt.participants.length, 1);

    // Rejoining after expiry creates a fresh entry cleanly
    const freshAman = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'AmanNew', clientId: 'br_aman_browser' })
    }).then((r) => r.json());
    assert.equal(freshAman.restored, false);
    assert.notEqual(freshAman.participant.id, aman.participant.id);

    // Explicit Leave removes member immediately
    const leaveEvtWait = waitForEvent(hostSock, 'user-left');
    const leaveRes = await fetch(`${baseUrl}/api/rooms/${inviteToken}/leave`, {
      method: 'POST',
      headers: { 'X-Participant-Token': freshAman.participantToken }
    });
    assert.equal(leaveRes.status, 200);
    const leaveEvt = await leaveEvtWait;
    assert.equal(leaveEvt.explicit, true);
    assert.equal(leaveEvt.participants.length, 1);
  });

  it('supports shared YouTube search, paginated playlist import, and host top-5 recommendations', async () => {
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
        reconnectGraceMs: 2 * 60 * 1000,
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
        body: JSON.stringify({ displayName: 'DJ', genre: 'romantic', clientId: 'br_dj_mock' })
      });
      const created = await createRes.json();
      const guestRes = await fetch(`${ytUrl}/api/rooms/${created.room.inviteToken}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'Listener', clientId: 'br_listener_mock' })
      });
      const guest = await guestRes.json();

      // Guest can search & import playlists too
      const searchRes = await fetch(
        `${ytUrl}/api/rooms/${created.room.inviteToken}/youtube/search?q=synthwave`,
        { headers: { 'X-Participant-Token': guest.participantToken } }
      );
      assert.equal(searchRes.status, 200);
      const searchData = await searchRes.json();
      assert.equal(searchData.items.length, 7);

      const plRes = await fetch(
        `${ytUrl}/api/rooms/${created.room.inviteToken}/youtube/playlist`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Participant-Token': guest.participantToken
          },
          body: JSON.stringify({
            url: 'https://www.youtube.com/playlist?list=PLtest1234567890'
          })
        }
      );
      assert.equal(plRes.status, 200);
      const plData = await plRes.json();
      assert.equal(plData.playableCount, 2);
      assert.equal(plData.unavailableCount, 2);

      // Host top-5 recommendations still work
      const recRes = await fetch(
        `${ytUrl}/api/rooms/${created.room.inviteToken}/youtube/recommendations?genre=romantic`,
        { headers: { 'X-Participant-Token': created.participantToken } }
      );
      assert.equal(recRes.status, 200);
      const recData = await recRes.json();
      assert.equal(recData.items.length, 5);
    } finally {
      await ytServer.close();
    }
  });
});
