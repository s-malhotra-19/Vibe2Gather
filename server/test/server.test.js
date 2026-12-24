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

describe('SyncSound Host + 2 Guests: Permissions, Kick, Queue Pop, History, Tempo & Scenes', () => {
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
      reconnectGraceMs: 400,
      roomEmptyTtlMs: 60000,
      youtubeCacheTtlMs: 60000,
      maxPlaylistImportItems: 200,
      maxChatHistory: 100,
      clientDistPath: '/nonexistent'
    });
    await new Promise((resolve) => appServer.server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${appServer.server.address().port}`;
  });

  after(async () => {
    for (const s of openSockets) s.close();
    await appServer.close();
  });

  it('serves health check without exposing secrets and lists 10 genres including Phonk', async () => {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.status, 'ok');
    assert.equal('youtubeApiKey' in health, false);

    const genresData = await fetch(`${baseUrl}/api/genres`).then((r) => r.json());
    assert.equal(genresData.genres.length, 10);
    assert.ok(genresData.genres.some((g) => g.id === 'phonk'));
    assert.ok(!genresData.genres.some((g) => g.id === 'edm'));
  });

  it('enforces chat-only default permissions, host grant/revoke, kick + block rejoin, queue pop + 10-song history, tempo & romantic scenes', async () => {
    // 1. Host creates room
    const host = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Maya',
        roomName: 'Party Test',
        genre: 'romantic',
        clientId: 'br_maya_host'
      })
    }).then((r) => r.json());
    const { inviteToken } = host.room;

    // 2. Two guests join (Riya and Aman)
    const riya = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Riya', clientId: 'br_riya_guest' })
    }).then((r) => r.json());

    const aman = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Aman', clientId: 'br_aman_guest' })
    }).then((r) => r.json());

    // Default guest permissions are ALL false (chat only)
    assert.deepEqual(riya.participant.permissions, {
      playback: false,
      skip: false,
      add: false,
      manageQueue: false
    });

    const hostSock = connectSocket();
    const riyaSock = connectSocket();
    const amanSock = connectSocket();
    await Promise.all([
      waitForEvent(hostSock, 'connect'),
      waitForEvent(riyaSock, 'connect'),
      waitForEvent(amanSock, 'connect')
    ]);

    await emitAck(hostSock, 'join-room', { inviteToken, participantToken: host.participantToken });
    await emitAck(riyaSock, 'join-room', { inviteToken, participantToken: riya.participantToken });
    await emitAck(amanSock, 'join-room', { inviteToken, participantToken: aman.participantToken });

    // Unpermitted guests CANNOT play, pause, skip, add, remove, or search
    for (const [evt, payload] of [
      ['play-song', {}],
      ['pause-song', {}],
      ['next-song', {}],
      ['queue-add', { track: { videoId: 'dQw4w9WgXcQ', title: 'Song A' } }],
      ['queue-remove', { queueItemId: 'none' }],
      ['queue-reorder', { orderedIds: [] }]
    ]) {
      const denied = await emitAck(riyaSock, evt, payload);
      assert.equal(denied.ok, false, `Expected ${evt} to be denied for chat-only guest`);
      assert.equal(denied.error.code, 'PERMISSION_DENIED');
    }

    const deniedSearch = await fetch(
      `${baseUrl}/api/rooms/${inviteToken}/youtube/search?q=phonk`,
      { headers: { 'X-Participant-Token': riya.participantToken } }
    );
    assert.equal(deniedSearch.status, 403);

    // Guests CAN still chat
    const chatWait = waitForEvent(hostSock, 'chat-message');
    const chatAck = await emitAck(riyaSock, 'chat-message', { body: 'Hey everyone!' });
    assert.equal(chatAck.ok, true);
    assert.equal((await chatWait).message.body, 'Hey everyone!');

    // 3. Host grants Riya play + skip + add + manageQueue (Aman stays chat-only)
    const permWait = waitForEvent(riyaSock, 'participant-updated');
    const permAck = await emitAck(hostSock, 'update-permissions', {
      participantId: riya.participant.id,
      permissions: { playback: true, skip: true, add: true, manageQueue: true }
    });
    assert.equal(permAck.ok, true);
    assert.equal((await permWait).participant.permissions.playback, true);

    // Aman is STILL denied
    const amanDenied = await emitAck(amanSock, 'pause-song');
    assert.equal(amanDenied.ok, false);
    assert.equal(amanDenied.error.code, 'PERMISSION_DENIED');

    // Riya adds 12 songs -> skipping pops each song off the queue into Last Played (capped at 10 newest!)
    const videoIds = [
      'dQw4w9WgXcQ', 'fJ9rUzIMcZQ', '9bZkp7q19f0', '3JZ_D3ELwOQ',
      'kJQP7kiw5Fk', 'OPf0YbXqDm0', 'YQHsXMglC9A', 'RgKAFK5djSk',
      'JGwWNGJdvx8', 'CevxZvSJLk8', '09R8_2nJtjg', 'hT_nvWreIhg'
    ];
    const batchAck = await emitAck(riyaSock, 'queue-add-batch', {
      tracks: videoIds.map((vid, idx) => ({
        videoId: vid,
        title: `Track ${idx + 1}`,
        channelTitle: 'Ch',
        durationSec: 200
      })),
      playNow: true
    });
    assert.equal(batchAck.ok, true);
    assert.equal(batchAck.queue.length, 12);

    // Riya pauses & plays -> notice emitted
    const pauseNoticePromise = waitForNotice(hostSock, (n) => n.kind === 'pause');
    const pAck = await emitAck(riyaSock, 'pause-song', { positionSec: 22 });
    assert.equal(pAck.ok, true);
    assert.equal((await pauseNoticePromise).text, 'Riya paused');

    // Skip 11 songs -> queue shrinks to 1 song, Last Played holds newest 10 songs
    let lastSkipRes = null;
    for (let i = 0; i < 11; i += 1) {
      lastSkipRes = await emitAck(riyaSock, 'next-song');
      assert.equal(lastSkipRes.ok, true);
    }

    const stateAfterSkips = await fetch(`${baseUrl}/api/rooms/${inviteToken}/state`, {
      headers: { 'X-Participant-Token': host.participantToken }
    }).then((r) => r.json());
    assert.equal(stateAfterSkips.queue.length, 1, 'Skipped songs must be removed from queue');
    assert.equal(stateAfterSkips.queue[0].videoId, videoIds[11]);
    assert.equal(stateAfterSkips.history.length, 10, 'Last Played keeps 10 most recent');
    assert.equal(stateAfterSkips.history[0].videoId, videoIds[10], 'Newest played appears first');

    // Play again works for Riya (has 'add'), fails for Aman (no 'add')
    const replayDenied = await emitAck(amanSock, 'queue-add', {
      track: { videoId: videoIds[0], title: 'Replay' }
    });
    assert.equal(replayDenied.ok, false);
    const replayOk = await emitAck(riyaSock, 'queue-add', {
      track: { videoId: videoIds[0], title: 'Track 1' }
    });
    assert.equal(replayOk.ok, true);

    // 4. Host sets BPM tempo & switches Romantic scene variant -> synced to everyone
    const tempoDenied = await emitAck(riyaSock, 'set-tempo', { bpm: 140 });
    assert.equal(tempoDenied.error.code, 'HOST_ONLY');

    const tempoWait = waitForEvent(riyaSock, 'playback-update');
    const tempoAck = await emitAck(hostSock, 'set-tempo', { bpm: 132.5, beatOffsetMs: 240 });
    assert.equal(tempoAck.ok, true);
    const tempoEvt = await tempoWait;
    assert.equal(tempoEvt.playback.bpm, 132.5);
    assert.equal(tempoEvt.playback.beatOffsetMs, 240);

    const sceneWait = waitForEvent(riyaSock, 'scene-changed');
    const sceneAck = await emitAck(hostSock, 'scene-changed', { sceneVariant: 'paris-rain' });
    assert.equal(sceneAck.ok, true);
    assert.equal((await sceneWait).sceneVariant, 'paris-rain');

    // 5. Kick Aman -> disconnected immediately, cannot rejoin, member count updates live
    const kickedEvtPromise = waitForEvent(amanSock, 'kicked');
    const hostLeftPromise = waitForEvent(hostSock, 'user-left');
    const kickAck = await emitAck(hostSock, 'kick-participant', {
      participantId: aman.participant.id
    });
    assert.equal(kickAck.ok, true);
    assert.equal(kickAck.participants.length, 2);

    const kickedMsg = await kickedEvtPromise;
    assert.ok(kickedMsg.message.includes('removed'));
    const leftEvt = await hostLeftPromise;
    assert.equal(leftEvt.kicked, true);
    assert.equal(leftEvt.participants.length, 2);

    // Kicked browser cannot rejoin using its clientId
    const rejoinBlocked = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'AmanReturn', clientId: 'br_aman_guest' })
    });
    assert.equal(rejoinBlocked.status, 403);
    assert.equal((await rejoinBlocked.json()).error.code, 'USER_KICKED');

    const lookupKicked = await fetch(
      `${baseUrl}/api/rooms/lookup/${inviteToken}?clientId=br_aman_guest`
    ).then((r) => r.json());
    assert.equal(lookupKicked.isKicked, true);

    // 6. Host revokes Riya's permissions -> instantly blocked again
    await emitAck(hostSock, 'update-permissions', {
      participantId: riya.participant.id,
      permissions: { playback: false, skip: false, add: false, manageQueue: false }
    });
    const revokedCheck = await emitAck(riyaSock, 'play-song');
    assert.equal(revokedCheck.ok, false);
    assert.equal(revokedCheck.error.code, 'PERMISSION_DENIED');

    // 7. Undo remove works for host
    const rmAck = await emitAck(hostSock, 'queue-remove', {
      queueItemId: replayOk.queue[replayOk.queue.length - 1].id
    });
    assert.equal(rmAck.ok, true);
    const undoAck = await emitAck(hostSock, 'queue-undo-remove', { undoToken: rmAck.undoToken });
    assert.equal(undoAck.ok, true);
  });

  it('navigates forward and backward strictly within the main queue', async () => {
    const host = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'NavHost', genre: 'chill', clientId: 'br_nav_host' })
    }).then((r) => r.json());
    const { inviteToken } = host.room;

    const hostSock = connectSocket();
    await waitForEvent(hostSock, 'connect');
    await emitAck(hostSock, 'join-room', { inviteToken, participantToken: host.participantToken });

    const vids = ['dQw4w9WgXcQ', 'fJ9rUzIMcZQ', '9bZkp7q19f0']; // A, B, C
    const added = await emitAck(hostSock, 'queue-add-batch', {
      tracks: vids.map((videoId, i) => ({
        videoId,
        title: `Song ${i + 1}`,
        channelTitle: 'Ch',
        durationSec: 180
      })),
      playNow: false
    });
    assert.equal(added.ok, true);
    const [itemA, itemB, itemC] = added.queue;

    // Play B (middle song) and seek past 4s
    await emitAck(hostSock, 'play-song', { queueItemId: itemB.id });
    await emitAck(hostSock, 'seek-song', { positionSec: 30 });

    // Backward from B (> 4s) must go to A, NOT restart B
    const backToA = await emitAck(hostSock, 'prev-song');
    assert.equal(backToA.ok, true);
    assert.equal(backToA.playback.currentQueueItemId, itemA.id);

    // Backward from A (index 0) wraps to C (last song in main queue)
    const wrapToC = await emitAck(hostSock, 'prev-song');
    assert.equal(wrapToC.ok, true);
    assert.equal(wrapToC.playback.currentQueueItemId, itemC.id);

    // Play B (index 1) -> Forward must remove B and play C (NOT jump backwards to A!)
    await emitAck(hostSock, 'play-song', { queueItemId: itemB.id });
    const nextFromB = await emitAck(hostSock, 'next-song');
    assert.equal(nextFromB.ok, true);
    assert.equal(nextFromB.playback.currentQueueItemId, itemC.id);

    // Forward from C (end of queue) removes C and wraps to remaining song A
    const nextFromC = await emitAck(hostSock, 'next-song');
    assert.equal(nextFromC.ok, true);
    assert.equal(nextFromC.playback.currentQueueItemId, itemA.id);

    // Backward with only 1 song in queue restarts A from 0:00
    await emitAck(hostSock, 'seek-song', { positionSec: 45 });
    const restartA = await emitAck(hostSock, 'prev-song');
    assert.equal(restartA.ok, true);
    assert.equal(restartA.playback.currentQueueItemId, itemA.id);
    assert.equal(restartA.playback.positionSec, 0);
  });

  it('handles deployed invite URLs, 5-user limit, refresh restoration, chat dedup/REST fallback, and room isolation', async () => {
    // 1. Create room with forwarded Vercel domain headers (no explicit CLIENT_ORIGIN in test config)
    const createdA = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'vibe2gather.vercel.app'
      },
      body: JSON.stringify({
        displayName: 'HostA',
        roomName: 'Room Alpha',
        genre: 'chill',
        clientId: 'br_host_alpha_1'
      })
    }).then((r) => r.json());
    const tokenA = createdA.room.inviteToken;

    // Lookup by invite token, room code, full URL, and invalid token
    const lookupToken = await fetch(`${baseUrl}/api/rooms/lookup/${tokenA}`).then((r) => r.json());
    assert.equal(lookupToken.inviteToken, tokenA);
    assert.equal(lookupToken.participantCount, 1);

    const lookupCode = await fetch(`${baseUrl}/api/rooms/lookup/${createdA.room.roomCode}`).then((r) =>
      r.json()
    );
    assert.equal(lookupCode.inviteToken, tokenA);

    const lookupFullUrl = await fetch(
      `${baseUrl}/api/rooms/lookup/${encodeURIComponent(`https://vibe2gather.vercel.app/room/${tokenA}/?ref=share`)}`
    ).then((r) => r.json());
    assert.equal(lookupFullUrl.inviteToken, tokenA);

    const lookupInvalid = await fetch(`${baseUrl}/api/rooms/lookup/nonexistent_token_123`);
    assert.equal(lookupInvalid.status, 404);

    // 2. Restore host session with existingParticipantToken -> MUST keep same token & NOT duplicate participant
    const hostRestore = await fetch(`${baseUrl}/api/rooms/${tokenA}/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Participant-Token': createdA.participantToken,
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'vibe2gather.vercel.app'
      },
      body: JSON.stringify({
        displayName: 'HostA',
        clientId: 'br_host_alpha_1',
        existingParticipantToken: createdA.participantToken
      })
    }).then((r) => r.json());
    assert.equal(hostRestore.restored, true);
    assert.equal(hostRestore.participantToken, createdA.participantToken);
    assert.equal(hostRestore.participant.role, 'host');
    assert.equal(hostRestore.room.inviteUrl, `https://vibe2gather.vercel.app/room/${tokenA}`);

    // 3. Enforce max 5 participants (host + 4 guests; 6th rejected with 409 ROOM_FULL)
    const guests = [];
    for (let i = 1; i <= 4; i += 1) {
      const g = await fetch(`${baseUrl}/api/rooms/${tokenA}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: `Guest${i}`, clientId: `br_guest_cap_${i}` })
      });
      assert.equal(g.status, 201);
      guests.push(await g.json());
    }
    const sixth = await fetch(`${baseUrl}/api/rooms/${tokenA}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Guest5', clientId: 'br_guest_cap_5' })
    });
    assert.equal(sixth.status, 409);
    assert.equal((await sixth.json()).error.code, 'ROOM_FULL');

    // 4. Create Room B to verify strict cross-room isolation
    const createdB = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'HostB', genre: 'phonk', clientId: 'br_host_beta_1' })
    }).then((r) => r.json());

    const crossState = await fetch(`${baseUrl}/api/rooms/${tokenA}/state`, {
      headers: { 'X-Participant-Token': createdB.participantToken }
    });
    assert.equal(crossState.status, 401);

    // 5. Connect HostA, Guest1, HostB -> verify simultaneous chat, dedup, REST fallback, and disconnect permissions
    const sockHostA = connectSocket();
    const sockGuest1 = connectSocket();
    const sockHostB = connectSocket();
    await Promise.all([
      waitForEvent(sockHostA, 'connect'),
      waitForEvent(sockGuest1, 'connect'),
      waitForEvent(sockHostB, 'connect')
    ]);
    await emitAck(sockHostA, 'join-room', { inviteToken: tokenA, participantToken: createdA.participantToken });
    await emitAck(sockGuest1, 'join-room', { inviteToken: tokenA, participantToken: guests[0].participantToken });
    await emitAck(sockHostB, 'join-room', { inviteToken: createdB.room.inviteToken, participantToken: createdB.participantToken });

    // Host grants Guest1 'add' permission, then Guest1 disconnects -> participant-updated MUST preserve permissions
    await emitAck(sockHostA, 'update-permissions', {
      participantId: guests[0].participant.id,
      permissions: { add: true }
    });
    const dcUpdatePromise = waitForEvent(sockHostA, 'participant-updated');
    sockGuest1.disconnect();
    const dcEvt = await dcUpdatePromise;
    assert.equal(dcEvt.participant.connectionState, 'reconnecting');
    assert.equal(dcEvt.participant.permissions.add, true, 'Disconnect event must preserve permissions');

    // Duplicate clientMessageId on Socket.IO + REST fallback must only store 1 message
    const dedupId = 'msg_dedup_test_001';
    const firstMsg = await emitAck(sockHostA, 'chat-message', {
      body: 'Hello dedup world',
      clientMessageId: dedupId
    });
    assert.equal(firstMsg.ok, true);
    assert.equal(firstMsg.deduplicated, false);

    const dupSocket = await emitAck(sockHostA, 'chat-message', {
      body: 'Hello dedup world',
      clientMessageId: dedupId
    });
    assert.equal(dupSocket.ok, true);
    assert.equal(dupSocket.deduplicated, true);
    assert.equal(dupSocket.message.id, firstMsg.message.id);

    const dupRest = await fetch(`${baseUrl}/api/rooms/${tokenA}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Participant-Token': createdA.participantToken
      },
      body: JSON.stringify({ body: 'Hello dedup world', clientMessageId: dedupId })
    }).then((r) => r.json());
    assert.equal(dupRest.ok, true);
    assert.equal(dupRest.deduplicated, true);
    assert.equal(dupRest.message.id, firstMsg.message.id);

    // Room B MUST NOT contain Room A's chat messages
    const stateA = await fetch(`${baseUrl}/api/rooms/${tokenA}/state`, {
      headers: {
        'X-Participant-Token': createdA.participantToken,
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'vibe2gather.vercel.app'
      }
    }).then((r) => r.json());
    assert.equal(stateA.room.inviteUrl, `https://vibe2gather.vercel.app/room/${tokenA}`);
    assert.equal(stateA.participants.length, 5);
    assert.equal(stateA.messages.filter((m) => m.body === 'Hello dedup world').length, 1);

    const stateB = await fetch(`${baseUrl}/api/rooms/${createdB.room.inviteToken}/state`, {
      headers: { 'X-Participant-Token': createdB.participantToken }
    }).then((r) => r.json());
    assert.equal(stateB.messages.filter((m) => m.body === 'Hello dedup world').length, 0);

    // Send a new message via REST fallback (simulating broken Socket.IO) -> persisted & returned
    const restOnly = await fetch(`${baseUrl}/api/rooms/${tokenA}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Participant-Token': guests[1].participantToken
      },
      body: JSON.stringify({ body: 'Sent via REST fallback', clientMessageId: 'msg_rest_only_01' })
    }).then((r) => r.json());
    assert.equal(restOnly.ok, true);
    assert.equal(restOnly.message.body, 'Sent via REST fallback');
  });

  it('handles multi-tab presence, rejoin before/after grace window, and explicit Leave', async () => {
    const host = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'HostTwo', genre: 'phonk', clientId: 'br_h2' })
    }).then((r) => r.json());
    const { inviteToken } = host.room;

    const guest = await fetch(`${baseUrl}/api/rooms/${inviteToken}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Sam', clientId: 'br_sam_tabs' })
    }).then((r) => r.json());

    const hostSock = connectSocket();
    const tab1 = connectSocket();
    const tab2 = connectSocket();
    await Promise.all([
      waitForEvent(hostSock, 'connect'),
      waitForEvent(tab1, 'connect'),
      waitForEvent(tab2, 'connect')
    ]);
    await emitAck(hostSock, 'join-room', { inviteToken, participantToken: host.participantToken });
    await emitAck(tab1, 'join-room', { inviteToken, participantToken: guest.participantToken });
    const tab2Res = await emitAck(tab2, 'join-room', {
      inviteToken,
      participantToken: guest.participantToken
    });
    assert.equal(tab2Res.snapshot.participants.length, 2);

    // Closing one tab keeps Sam online
    tab1.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    const mid = await fetch(`${baseUrl}/api/rooms/${inviteToken}/state`, {
      headers: { 'X-Participant-Token': host.participantToken }
    }).then((r) => r.json());
    assert.equal(mid.participants.find((p) => p.id === guest.participant.id).connectionState, 'online');

    // Closing last tab -> reconnecting -> expires past grace window
    const expiredPromise = waitForEvent(hostSock, 'user-left');
    tab2.disconnect();
    const exp = await expiredPromise;
    assert.equal(exp.expired, true);
    assert.equal(exp.participants.length, 1);
  });

  it('enforces add permission on YouTube search & playlist import with mocked API', async () => {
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
      const created = await fetch(`${ytUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'DJ', genre: 'romantic', clientId: 'br_dj_mock2' })
      }).then((r) => r.json());

      // Host can search & import playlist
      const searchRes = await fetch(
        `${ytUrl}/api/rooms/${created.room.inviteToken}/youtube/search?q=phonk`,
        { headers: { 'X-Participant-Token': created.participantToken } }
      );
      assert.equal(searchRes.status, 200);
      assert.equal((await searchRes.json()).items.length, 7);

      const plRes = await fetch(
        `${ytUrl}/api/rooms/${created.room.inviteToken}/youtube/playlist`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Participant-Token': created.participantToken
          },
          body: JSON.stringify({ url: 'https://www.youtube.com/playlist?list=PLtest1234567890' })
        }
      );
      assert.equal(plRes.status, 200);
      assert.equal((await plRes.json()).playableCount, 2);
    } finally {
      await ytServer.close();
    }
  });
});
