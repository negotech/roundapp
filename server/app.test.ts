import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { Server as SocketServer } from 'socket.io';
import request from 'supertest';
import { attachRealtime, createApp } from './app';
import { createDatabase, migrateDatabase, seedVenues } from './db';
import type { AuthEmail } from './email';
import { attachExpress } from './http';

const venues = [{
  name: 'K1 Klub House',
  neighborhood: 'Westlands',
  lat: -1.2647,
  lng: 36.8035,
  landmark: 'Public venue'
}];

function emailToken(email: AuthEmail, action: 'verify' | 'reset') {
  const link = email.text.match(/https?:\/\/\S+/)?.[0];
  assert.ok(link);
  const token = new URL(link).searchParams.get(action);
  assert.ok(token);
  return token;
}

test('database migration adds account status to existing users', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL)');
    db.exec("INSERT INTO users (id, email) VALUES ('legacy-user', 'legacy@example.test')");
    migrateDatabase(db);
    const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    assert.ok(userColumns.some((column) => column.name === 'status'));
    assert.ok(userColumns.some((column) => column.name === 'email_verified'));
    const legacyUser = db.prepare('SELECT status, email_verified FROM users WHERE id = ?').get('legacy-user') as {
      status: string;
      email_verified: number;
    };
    assert.equal(legacyUser.status, 'active');
    assert.equal(legacyUser.email_verified, 1);
  } finally {
    db.close();
  }
});

test('new accounts require email verification and verification links expire and are single-use', async () => {
  const db = createDatabase(':memory:');
  const sentEmails: AuthEmail[] = [];
  const app = createApp(db, undefined, {
    appUrl: 'https://roundup.example',
    sendEmail: async (email) => { sentEmails.push(email); }
  });
  const account = request.agent(app);

  try {
    await account.post('/api/auth/register').send({
      name: 'Verified User',
      email: 'verified@example.test',
      password: 'a very long safe passphrase'
    }).expect(201);
    const user = db.prepare('SELECT id, email_verified FROM users WHERE email = ?')
      .get('verified@example.test') as { id: string; email_verified: number };
    const firstToken = emailToken(sentEmails[0], 'verify');
    assert.equal(user.email_verified, 0);
    const storedToken = db.prepare('SELECT token_hash FROM auth_tokens WHERE user_id = ?').get(user.id) as { token_hash: string };
    assert.equal(storedToken.token_hash, createHash('sha256').update(firstToken).digest('hex'));
    assert.notEqual(storedToken.token_hash, firstToken);
    await account.get('/api/bootstrap').expect(401);
    await account.post('/api/auth/login').send({
      email: 'verified@example.test',
      password: 'a very long safe passphrase'
    }).expect(403);

    db.prepare('UPDATE auth_tokens SET expires_at = 0 WHERE user_id = ?').run(user.id);
    await account.post('/api/auth/verify-email').send({ token: firstToken }).expect(400);
    await account.post('/api/auth/resend-verification').send({ email: 'verified@example.test' }).expect(200);
    const freshToken = emailToken(sentEmails[1], 'verify');
    await account.post('/api/auth/verify-email').send({ token: freshToken }).expect(200);
    await account.get('/api/bootstrap').expect(200);
    await account.post('/api/auth/verify-email').send({ token: freshToken }).expect(400);
  } finally {
    db.close();
  }
});

test('password reset is non-enumerating, one-time, and revokes existing sessions', async () => {
  const db = createDatabase(':memory:');
  const sentEmails: AuthEmail[] = [];
  const app = createApp(db, undefined, {
    appUrl: 'https://roundup.example',
    sendEmail: async (email) => { sentEmails.push(email); }
  });
  const account = request.agent(app);

  try {
    await account.post('/api/auth/register').send({
      name: 'Reset User',
      email: 'reset@example.test',
      password: 'original safe passphrase'
    }).expect(201);
    await account.post('/api/auth/verify-email').send({ token: emailToken(sentEmails[0], 'verify') }).expect(200);
    const unknownEmail = await request(app).post('/api/auth/forgot-password').send({ email: 'unknown@example.test' }).expect(200);
    const knownEmail = await request(app).post('/api/auth/forgot-password').send({ email: 'reset@example.test' }).expect(200);
    assert.deepEqual(knownEmail.body, unknownEmail.body);
    const user = db.prepare('SELECT id FROM users WHERE email = ?').get('reset@example.test') as { id: string };
    const expiredToken = emailToken(sentEmails[1], 'reset');
    db.prepare("UPDATE auth_tokens SET expires_at = 0 WHERE user_id = ? AND purpose = 'reset_password'").run(user.id);
    await account.post('/api/auth/reset-password').send({
      token: expiredToken,
      password: 'new replacement passphrase'
    }).expect(400);
    await request(app).post('/api/auth/forgot-password').send({ email: 'reset@example.test' }).expect(200);
    const resetToken = emailToken(sentEmails[sentEmails.length - 1], 'reset');
    await account.post('/api/auth/reset-password').send({
      token: resetToken,
      password: 'new replacement passphrase'
    }).expect(200);
    await account.get('/api/bootstrap').expect(401);
    await account.post('/api/auth/reset-password').send({
      token: resetToken,
      password: 'another replacement passphrase'
    }).expect(400);
    await account.post('/api/auth/login').send({
      email: 'reset@example.test',
      password: 'original safe passphrase'
    }).expect(401);
    await account.post('/api/auth/login').send({
      email: 'reset@example.test',
      password: 'new replacement passphrase'
    }).expect(200);
  } finally {
    db.close();
  }
});

test('Socket.IO polling requests bypass the Express fallback', async () => {
  const db = createDatabase(':memory:');
  const server = http.createServer();
  const io = new SocketServer(server, { serveClient: false, cors: { origin: false } });
  attachRealtime(io, db);
  attachExpress(server, createApp(db, io));

  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const response = await fetch(`http://127.0.0.1:${address.port}/socket.io/?EIO=4&transport=polling`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /^0/);
  } finally {
    await new Promise<void>((resolve, reject) => io.close((error) => error ? reject(error) : resolve()));
    db.close();
  }
});

test('accounts, plan approvals, private locations, chat access, and moderation are server enforced', async () => {
  const db = createDatabase(':memory:');
  seedVenues(db, venues);
  const sentEmails: AuthEmail[] = [];
  const app = createApp(db, undefined, {
    appUrl: 'https://roundup.example',
    sendEmail: async (email) => { sentEmails.push(email); }
  });
  const host = request.agent(app);
  const guest = request.agent(app);
  const moderator = request.agent(app);

  try {
    await request(app).get('/api/bootstrap').expect(401);
    await host.post('/api/auth/register').send({
      name: 'Plan Host',
      email: 'host@example.test',
      password: 'a very long safe passphrase'
    }).expect(201);
    const hostRegistration = await host.post('/api/auth/verify-email').send({
      token: emailToken(sentEmails[sentEmails.length - 1], 'verify')
    }).expect(200);
    await guest.post('/api/auth/register').send({
      name: 'Plan Guest',
      email: 'guest@example.test',
      password: 'another long safe passphrase'
    }).expect(201);
    const guestRegistration = await guest.post('/api/auth/verify-email').send({
      token: emailToken(sentEmails[sentEmails.length - 1], 'verify')
    }).expect(200);
    await request(app).post('/api/auth/register').send({
      name: 'Short Password',
      email: 'short@example.test',
      password: 'short'
    }).expect(400);

    const created = await host.post('/api/plans').send({
      category: 'Drinks',
      title: 'Public meetup',
      description: 'Meet at the main venue.',
      timeLabel: 'Starting now',
      timeWindow: 'Happening Soon',
      neighborhood: 'Westlands',
      venue: 'K1 Klub House',
      maxSpots: 4,
      hostApprovalRequired: true,
      meetingPinNote: 'Secret table detail'
    }).expect(201);
    const planId = created.body.plan.id as string;
    await guest.post(`/api/plans/${planId}/join`).expect(201);

    const beforeApproval = await guest.get('/api/bootstrap').expect(200);
    const guestPlan = beforeApproval.body.plans.find((plan: { id: string }) => plan.id === planId);
    assert.equal(guestPlan.joinStatus, 'requested');
    assert.equal(guestPlan.meetingPinNote, 'Exact meeting spot unlocks after approval.');
    await guest.get(`/api/threads/${planId}/messages`).expect(403);

    const hostBootstrap = await host.get('/api/bootstrap').expect(200);
    const pending = hostBootstrap.body.pendingRequests[0];
    assert.equal(pending.userId, guestRegistration.body.user.id);
    await guest.post(`/api/plans/${planId}/members/${guestRegistration.body.user.id}/approve`).expect(403);
    await host.post(`/api/plans/${planId}/members/${guestRegistration.body.user.id}/approve`).expect(200);

    const afterApproval = await guest.get('/api/bootstrap').expect(200);
    const approvedPlan = afterApproval.body.plans.find((plan: { id: string }) => plan.id === planId);
    assert.equal(approvedPlan.joinStatus, 'approved');
    assert.equal(approvedPlan.meetingPinNote, 'Secret table detail');
    await guest.post(`/api/threads/${planId}/messages`).send({ text: 'I am on my way.' }).expect(201);
    const hostMessages = await host.get(`/api/threads/${planId}/messages`).expect(200);
    assert.equal(hostMessages.body.messages[0].text, 'I am on my way.');

    const checkedIn = await host.post('/api/checkins').send({
      jointName: 'K1 Klub House',
      drinkOrder: 'Tea',
      shareIntent: 'Open to company',
      tableOrSpot: 'Secret booth'
    }).expect(201);
    const publicCheckin = await guest.get('/api/bootstrap').expect(200);
    const hostDrinker = publicCheckin.body.drinkers.find((drinker: { id: string }) => drinker.id === checkedIn.body.id);
    assert.equal(hostDrinker.tableOrSpot, 'Spot revealed after mutual accept');
    const invite = await guest.post(`/api/checkins/${checkedIn.body.id}/invites`).expect(201);
    await guest.get(`/api/threads/drink-${invite.body.id}/messages`).expect(403);
    const incoming = await host.get('/api/bootstrap').expect(200);
    const incomingDrinker = incoming.body.drinkers.find((drinker: { incomingInviteId?: string }) => drinker.incomingInviteId === invite.body.id);
    assert.ok(incomingDrinker);
    await host.post(`/api/invites/${invite.body.id}/accept`).expect(200);
    const accepted = await guest.get('/api/bootstrap').expect(200);
    const acceptedDrinker = accepted.body.drinkers.find((drinker: { id: string }) => drinker.id === checkedIn.body.id);
    assert.equal(acceptedDrinker.tableOrSpot, 'Secret booth');
    await guest.get(`/api/threads/drink-${invite.body.id}/messages`).expect(200);

    await guest.post('/api/reports').send({
      targetUserId: hostRegistration.body.user.id,
      category: 'unsafe',
      details: 'Test report'
    }).expect(201);
    const previousAdmins = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = 'moderator@example.test';
    try {
      await moderator.post('/api/auth/register').send({
        name: 'Safety Moderator',
        email: 'moderator@example.test',
        password: 'moderator safe passphrase'
      }).expect(201);
      await moderator.post('/api/auth/verify-email').send({
        token: emailToken(sentEmails[sentEmails.length - 1], 'verify')
      }).expect(200);
      const reports = await moderator.get('/api/moderation/reports').expect(200);
      assert.equal(reports.body.reports.length, 1);
      await moderator.patch(`/api/moderation/users/${hostRegistration.body.user.id}`).send({ status: 'suspended' }).expect(200);
      await host.get('/api/bootstrap').expect(401);
    } finally {
      if (previousAdmins === undefined) delete process.env.ADMIN_EMAILS;
      else process.env.ADMIN_EMAILS = previousAdmins;
    }

    await guest.post(`/api/blocks/${hostRegistration.body.user.id}`).expect(204);
    await guest.get(`/api/threads/drink-${invite.body.id}/messages`).expect(403);
  } finally {
    db.close();
  }
});
