import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Server as SocketServer } from 'socket.io';
import { DatabaseSync } from 'node:sqlite';
import { newId, purgeExpiredCheckins } from './db';
import { AuthEmailSender, sendAuthEmail } from './email';
import type { DrinkShareIntent, LiveDrinker } from '../src/types/plan';

const scrypt = promisify(scryptCallback);
const SESSION_COOKIE = 'roundup_session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const VERIFY_EMAIL_MS = 24 * 60 * 60 * 1000;
const RESET_PASSWORD_MS = 60 * 60 * 1000;
const SHARE_INTENTS = ['Share a drink', 'Buying a round', 'Splitting a bottle', 'Open to company'];
const CATEGORIES = ['Football', 'Drinks', 'Games', 'Coffee', 'Nightlife'];
const TIME_WINDOWS = ['Happening Soon', 'Today', 'This Weekend'];

type UserRow = { id: string; email: string; name: string; bio: string; password_hash?: string; status?: string; email_verified?: number };
type AuthRequest = Request & { user?: UserRow };
type AppOptions = { sendEmail?: AuthEmailSender; appUrl?: string };

function cleanText(value: unknown, max: number) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').trim().slice(0, max);
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function createSession(db: DatabaseSync, userId: string) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), userId, Date.now() + SESSION_MS);
  return token;
}

function createAuthToken(db: DatabaseSync, userId: string, purpose: 'verify_email' | 'reset_password', expiresIn: number) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM auth_tokens WHERE user_id = ? AND purpose = ?').run(userId, purpose);
  db.prepare('INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(hashToken(token), userId, purpose, Date.now() + expiresIn, new Date().toISOString());
  return token;
}

async function passwordHash(password: string, salt = randomBytes(16).toString('hex')) {
  const derived = await scrypt(password, salt, 64) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

async function passwordMatches(password: string, stored: string) {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const actual = await scrypt(password, salt, 64) as Buffer;
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function publicUser(user: UserRow) {
  return {
    id: user.id,
    initials: user.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join(''),
    name: user.name,
    bio: user.bio,
    verified: false,
    meetupsCount: 0,
    color: 'bg-orange-100 text-orange-800'
  };
}

function accountUser(user: UserRow) {
  return { ...publicUser(user), email: user.email };
}

function sessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_MS
  });
}

function addNotification(db: DatabaseSync, userId: string, title: string, body: string, tab: string, threadId?: string) {
  const id = newId('notification');
  const createdAt = new Date().toISOString();
  db.prepare(`INSERT INTO notifications (id, user_id, title, body, target_tab, target_thread_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, userId, title, body, tab, threadId || null, createdAt);
  return { id, title, body, timestamp: 'Just now', read: false, targetTab: tab, targetThreadId: threadId };
}

function userCanAccessThread(db: DatabaseSync, userId: string, threadId: string) {
  if (threadId.startsWith('plan-')) {
    return Boolean(db.prepare(`SELECT 1 FROM plans WHERE id = ? AND
      (host_id = ? OR EXISTS(SELECT 1 FROM memberships WHERE plan_id = plans.id AND user_id = ? AND status = 'approved'))
      AND NOT EXISTS(
        SELECT 1 FROM memberships AS member
        JOIN blocks ON (blocks.blocker_id = ? AND blocks.blocked_id = member.user_id)
          OR (blocks.blocker_id = member.user_id AND blocks.blocked_id = ?)
        WHERE member.plan_id = plans.id AND member.status = 'approved'
      )`).get(threadId, userId, userId, userId, userId));
  }
  if (threadId.startsWith('drink-')) {
    const inviteId = threadId.slice('drink-'.length);
    return Boolean(db.prepare(`SELECT 1 FROM drink_invites JOIN checkins ON checkins.id = drink_invites.checkin_id
      WHERE drink_invites.id = ? AND drink_invites.status = 'accepted' AND checkins.expires_at > ?
      AND (sender_id = ? OR recipient_id = ?)
      AND NOT EXISTS(SELECT 1 FROM blocks WHERE
        (blocker_id = ? AND blocked_id = CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END)
        OR (blocked_id = ? AND blocker_id = CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END)
      )`).get(inviteId, Date.now(), userId, userId, userId, userId, userId, userId));
  }
  return false;
}

function emitUser(io: SocketServer | undefined, userId: string, event: string, data: unknown) {
  io?.to(`user:${userId}`).emit(event, data);
}

export function createApp(db: DatabaseSync, io?: SocketServer, options: AppOptions = {}) {
  const app = express();
  const emailSender = options.sendEmail || sendAuthEmail;
  const createActionLink = (action: 'verify' | 'reset', token: string) => {
    const appUrl = options.appUrl || process.env.APP_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173');
    if (!appUrl) throw new Error('APP_URL must be configured before sending account emails.');
    const url = new URL(appUrl);
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
      throw new Error('APP_URL must use HTTPS in production.');
    }
    url.searchParams.set(action, token);
    return url.toString();
  };
  const sendAccountEmail = async (to: string, action: 'verify' | 'reset', token: string) => {
    const link = createActionLink(action, token);
    const verification = action === 'verify';
    await emailSender({
      to,
      subject: verification ? 'Verify your RoundUp email' : 'Reset your RoundUp password',
      text: verification
        ? `Verify your email address by opening this link within 24 hours:\n\n${link}\n\nIf you did not create this account, you can ignore this email.`
        : `Reset your password by opening this link within one hour:\n\n${link}\n\nIf you did not request a reset, you can ignore this email.`
    });
  };
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(express.json({ limit: '16kb' }));
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin) {
      try {
        const forwardedHost = req.get('x-forwarded-host')?.split(',')[0].trim();
        const requestHost = forwardedHost || req.get('host');
        if (new URL(origin).host !== requestHost) {
          res.status(403).json({ error: 'Cross-origin request rejected.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
    }
    next();
  });

  const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  });
  const apiRateLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  });
  const messageRateLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false
  });
  app.use('/api', apiRateLimit);

  const requireAuth = (req: AuthRequest, res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token || typeof token !== 'string') {
      res.status(401).json({ error: 'Sign in to continue.' });
      return;
    }
    const session = db.prepare(`SELECT users.id, users.email, users.name, users.bio, users.status
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?`).get(hashToken(token), Date.now()) as UserRow | undefined;
    if (!session) {
      res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', path: '/' });
      res.status(401).json({ error: 'Your session expired. Sign in again.' });
      return;
    }
    if (session.status === 'suspended') {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
      res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', path: '/' });
      res.status(403).json({ error: 'This account has been suspended. Contact a moderator for help.' });
      return;
    }
    req.user = session;
    next();
  };

  app.use((req, _res, next) => {
    const cookieHeader = req.headers.cookie || '';
    const token = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
    (req as AuthRequest & { cookies?: Record<string, string> }).cookies = token ? { [SESSION_COOKIE]: decodeURIComponent(token) } : {};
    next();
  });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.post('/api/auth/register', authRateLimit, async (req, res, next) => {
    try {
      const email = cleanText(req.body?.email, 254).toLowerCase();
      const name = cleanText(req.body?.name, 60);
      const bio = cleanText(req.body?.bio, 240);
      const password = req.body?.password;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || name.length < 2 || typeof password !== 'string' || password.length < 12 || password.length > 128) {
        res.status(400).json({ error: 'Provide a valid email, a name of at least 2 characters, and a password of 12–128 characters.' });
        return;
      }
      if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      const id = newId('user');
      db.prepare('INSERT INTO users (id, email, name, bio, password_hash, email_verified, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)')
        .run(id, email, name, bio, await passwordHash(password), new Date().toISOString());
      const token = createAuthToken(db, id, 'verify_email', VERIFY_EMAIL_MS);
      try {
        await sendAccountEmail(email, 'verify', token);
      } catch (error) {
        db.prepare('DELETE FROM users WHERE id = ?').run(id);
        console.error('Verification email delivery failed.', error);
        res.status(503).json({ error: 'We could not send a verification email. Please try again later.' });
        return;
      }
      res.status(201).json({ message: 'Account created. Check your email for a verification link.' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/resend-verification', authRateLimit, async (req, res, next) => {
    try {
      const email = cleanText(req.body?.email, 254).toLowerCase();
      const user = db.prepare('SELECT id, email FROM users WHERE email = ? AND email_verified = 0 AND status = ?')
        .get(email, 'active') as Pick<UserRow, 'id' | 'email'> | undefined;
      if (user) {
        const token = createAuthToken(db, user.id, 'verify_email', VERIFY_EMAIL_MS);
        try {
          await sendAccountEmail(user.email, 'verify', token);
        } catch (error) {
          console.error('Verification email resend failed.', error);
        }
      }
      res.json({ message: 'If this address needs verification, a link will be sent.' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/verify-email', authRateLimit, (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      res.status(400).json({ error: 'This verification link is invalid or expired.' });
      return;
    }
    const user = db.prepare(`SELECT users.id, users.email, users.name, users.bio, users.status
      FROM auth_tokens JOIN users ON users.id = auth_tokens.user_id
      WHERE auth_tokens.token_hash = ? AND auth_tokens.purpose = 'verify_email' AND auth_tokens.expires_at > ?`)
      .get(hashToken(token), Date.now()) as UserRow | undefined;
    if (!user || user.status !== 'active') {
      res.status(400).json({ error: 'This verification link is invalid or expired.' });
      return;
    }
    db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(user.id);
    db.prepare("DELETE FROM auth_tokens WHERE user_id = ? AND purpose = 'verify_email'").run(user.id);
    sessionCookie(res, createSession(db, user.id));
    res.json({ user: accountUser(user) });
  });

  app.post('/api/auth/forgot-password', authRateLimit, async (req, res, next) => {
    try {
      const email = cleanText(req.body?.email, 254).toLowerCase();
      const user = db.prepare('SELECT id, email FROM users WHERE email = ? AND status = ?')
        .get(email, 'active') as Pick<UserRow, 'id' | 'email'> | undefined;
      if (user) {
        const token = createAuthToken(db, user.id, 'reset_password', RESET_PASSWORD_MS);
        try {
          await sendAccountEmail(user.email, 'reset', token);
        } catch (error) {
          console.error('Password reset email delivery failed.', error);
        }
      }
      res.json({ message: 'If an account exists for this address, a password reset link will be sent.' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/reset-password', authRateLimit, async (req, res, next) => {
    try {
      const token = req.body?.token;
      const password = req.body?.password;
      if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
        res.status(400).json({ error: 'Choose a password between 12 and 128 characters.' });
        return;
      }
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        res.status(400).json({ error: 'This password reset link is invalid or expired.' });
        return;
      }
      const tokenHash = hashToken(token);
      const candidate = db.prepare(`SELECT users.id FROM auth_tokens JOIN users ON users.id = auth_tokens.user_id
        WHERE auth_tokens.token_hash = ? AND auth_tokens.purpose = 'reset_password'
          AND auth_tokens.expires_at > ? AND users.status = 'active'`)
        .get(tokenHash, Date.now()) as { id: string } | undefined;
      if (!candidate) {
        res.status(400).json({ error: 'This password reset link is invalid or expired.' });
        return;
      }
      const newPasswordHash = await passwordHash(password);
      db.exec('BEGIN IMMEDIATE');
      try {
        const current = db.prepare(`SELECT users.id FROM auth_tokens JOIN users ON users.id = auth_tokens.user_id
          WHERE auth_tokens.token_hash = ? AND auth_tokens.purpose = 'reset_password'
            AND auth_tokens.expires_at > ? AND users.status = 'active'`)
          .get(tokenHash, Date.now()) as { id: string } | undefined;
        if (!current) {
          db.exec('ROLLBACK');
          res.status(400).json({ error: 'This password reset link is invalid or expired.' });
          return;
        }
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newPasswordHash, current.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(current.id);
        db.prepare('DELETE FROM auth_tokens WHERE user_id = ?').run(current.id);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      res.json({ message: 'Password updated. Sign in with your new password.' });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/auth/login', authRateLimit, async (req, res, next) => {
    try {
      const email = cleanText(req.body?.email, 254).toLowerCase();
      const password = req.body?.password;
      const user = db.prepare('SELECT id, email, name, bio, password_hash, status, email_verified FROM users WHERE email = ?').get(email) as UserRow | undefined;
      const valid = user && user.status === 'active' && typeof password === 'string' && await passwordMatches(password, user.password_hash || '');
      if (!valid || !user) {
        res.status(401).json({ error: 'Email or password is incorrect.' });
        return;
      }
      if (!user.email_verified) {
        res.status(403).json({ error: 'Verify your email address before signing in. You can resend the verification link below.' });
        return;
      }
      sessionCookie(res, createSession(db, user.id));
      res.json({ user: accountUser(user) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/auth/me', (req: AuthRequest, res) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) {
      res.json({ user: null });
      return;
    }
    const session = db.prepare(`SELECT users.id, users.email, users.name, users.bio, users.status
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?`).get(hashToken(token), Date.now()) as UserRow | undefined;
    if (!session || session.status !== 'active') {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
      res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/' });
      res.json({ user: null });
      return;
    }
    res.json({ user: accountUser(session) });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthRequest, res) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/' });
    res.status(204).end();
  });

  app.get('/api/bootstrap', requireAuth, (req: AuthRequest, res) => {
    const user = req.user!;
    purgeExpiredCheckins(db);
    const blockedRows = db.prepare(`SELECT CASE WHEN blocker_id = ? THEN blocked_id ELSE blocker_id END AS blocked_id
      FROM blocks WHERE blocker_id = ? OR blocked_id = ?`).all(user.id, user.id, user.id) as Array<{ blocked_id: string }>;
    const blocked = new Set(blockedRows.map((row) => row.blocked_id));
    const plans = (db.prepare(`SELECT plans.id, plans.host_id, plans.payload, memberships.status AS member_status,
      EXISTS(SELECT 1 FROM saved_plans WHERE saved_plans.plan_id = plans.id AND saved_plans.user_id = ?) AS saved
      FROM plans JOIN users AS plan_host ON plan_host.id = plans.host_id AND plan_host.status = 'active'
      LEFT JOIN memberships ON memberships.plan_id = plans.id AND memberships.user_id = ?
      WHERE NOT EXISTS(SELECT 1 FROM blocks WHERE
        (blocker_id = ? AND blocked_id = plans.host_id) OR (blocked_id = ? AND blocker_id = plans.host_id))
      ORDER BY plans.created_at DESC`).all(user.id, user.id, user.id, user.id) as Array<Record<string, unknown>>)
      .filter((row) => !blocked.has(String(row.host_id)))
      .map((row) => {
        const plan = JSON.parse(String(row.payload));
        const status = row.member_status === 'approved' ? 'approved' : row.member_status === 'requested' ? 'requested' : 'none';
        const authorized = row.host_id === user.id || status === 'approved';
        const approvedMembers = db.prepare(`SELECT users.id, users.email, users.name, users.bio FROM memberships
          JOIN users ON users.id = memberships.user_id
          WHERE memberships.plan_id = ? AND memberships.status = 'approved' AND users.status = 'active'
            AND NOT EXISTS(SELECT 1 FROM blocks WHERE
              (blocker_id = ? AND blocked_id = users.id) OR (blocked_id = ? AND blocker_id = users.id))`)
          .all(String(row.id), user.id, user.id) as UserRow[];
        return {
          ...plan,
          host: row.host_id === user.id ? publicUser(user) : plan.host,
          attendees: approvedMembers.filter((member) => member.id !== user.id).map(publicUser),
          goingCount: approvedMembers.length,
          joinStatus: status,
          saved: Boolean(row.saved),
          meetingPinNote: authorized ? plan.meetingPinNote : 'Exact meeting spot unlocks after approval.'
        };
      });

    const checkins = db.prepare(`SELECT checkins.id, checkins.user_id, checkins.venue_name, checkins.neighborhood,
      checkins.drink_order, checkins.share_intent, checkins.spot, checkins.created_at, checkins.expires_at, users.name, users.bio
      FROM checkins JOIN users ON users.id = checkins.user_id
      WHERE checkins.expires_at > ? AND checkins.user_id != ?
        AND NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = users.id) OR (blocker_id = users.id AND blocked_id = ?))
      ORDER BY checkins.created_at DESC`).all(Date.now(), user.id, user.id, user.id) as Array<Record<string, unknown>>;
    const drinkers: LiveDrinker[] = checkins.map((row) => {
      const outgoing = db.prepare('SELECT id, status FROM drink_invites WHERE sender_id = ? AND checkin_id = ?').get(user.id, String(row.id)) as { id: string; status: string } | undefined;
      const incoming = db.prepare('SELECT id, status FROM drink_invites WHERE recipient_id = ? AND checkin_id = ?').get(user.id, String(row.id)) as { id: string; status: string } | undefined;
      const mutual = outgoing?.status === 'accepted' || incoming?.status === 'accepted';
      const shareIntent = SHARE_INTENTS.includes(String(row.share_intent)) ? String(row.share_intent) as DrinkShareIntent : 'Open to company';
      return {
        id: String(row.id),
        attendee: {
          id: String(row.user_id),
          initials: String(row.name).split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join(''),
          name: String(row.name),
          bio: String(row.bio),
          verified: false,
          meetupsCount: 0,
          color: 'bg-sky-100 text-sky-800'
        },
        jointName: String(row.venue_name),
        neighborhood: String(row.neighborhood),
        distanceLabel: String(row.neighborhood),
        tableOrSpot: mutual ? String(row.spot) : 'Spot revealed after mutual accept',
        drinkOrder: String(row.drink_order),
        shareIntent,
        checkedInAgo: 'Live',
        isSameJoint: true,
        inviteStatus: outgoing?.status === 'accepted' || incoming?.status === 'accepted' ? 'accepted' : outgoing ? 'sent' : 'none',
        incomingInviteId: incoming?.status === 'pending' ? String(incoming.id) : undefined,
        expiresAt: Number(row.expires_at)
      };
    });
    const incomingInvites = db.prepare(`SELECT drink_invites.id AS invite_id, users.id AS user_id, users.name, users.bio,
      checkins.venue_name, checkins.neighborhood, checkins.drink_order, checkins.share_intent, checkins.expires_at
      FROM drink_invites JOIN users ON users.id = drink_invites.sender_id
      JOIN checkins ON checkins.id = drink_invites.checkin_id
      WHERE drink_invites.recipient_id = ? AND drink_invites.status = 'pending'
        AND checkins.expires_at > ?
        AND NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = users.id) OR (blocker_id = users.id AND blocked_id = ?))
      ORDER BY drink_invites.created_at DESC`).all(user.id, Date.now(), user.id, user.id) as Array<Record<string, unknown>>;
    for (const invite of incomingInvites) {
      drinkers.push({
        id: `incoming-${invite.invite_id}`,
        attendee: {
          id: String(invite.user_id),
          initials: String(invite.name).split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join(''),
          name: String(invite.name),
          bio: String(invite.bio),
          verified: false,
          meetupsCount: 0,
          color: 'bg-sky-100 text-sky-800'
        },
        jointName: String(invite.venue_name),
        neighborhood: String(invite.neighborhood),
        distanceLabel: String(invite.neighborhood),
        tableOrSpot: 'Your exact spot stays private.',
        drinkOrder: String(invite.drink_order),
        shareIntent: SHARE_INTENTS.includes(String(invite.share_intent)) ? String(invite.share_intent) as DrinkShareIntent : 'Open to company',
        checkedInAgo: 'Just now',
        isSameJoint: true,
        inviteStatus: 'sent',
        incomingInviteId: String(invite.invite_id),
        expiresAt: Number(invite.expires_at)
      });
    }

    const notifications = db.prepare(`SELECT id, title, body, target_tab AS targetTab, target_thread_id AS targetThreadId,
      read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`).all(user.id) as Array<Record<string, unknown>>;
    const mappedNotifications = notifications.map((item) => ({
      ...item,
      read: Boolean(item.read),
      timestamp: item.created_at,
      targetTab: item.targetTab || 'profile',
      targetThreadId: item.targetThreadId || undefined
    }));

    const messages = db.prepare(`SELECT messages.id, messages.thread_id AS threadId, users.name AS senderName,
      messages.text, messages.created_at AS timestamp
      FROM messages JOIN users ON users.id = messages.sender_id ORDER BY messages.created_at ASC LIMIT 500`).all() as Array<Record<string, unknown>>;
    const accessibleMessages = messages.filter((message) => userCanAccessThread(db, user.id, String(message.threadId))).map((message) => ({
      ...message,
      senderInitials: String(message.senderName).split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('')
    }));
    const venues = db.prepare('SELECT name, neighborhood, lat, lng, landmark FROM venues ORDER BY name').all();
    const blockedUserIds = blockedRows.map((row) => row.blocked_id);
    const drinkChats = db.prepare(`SELECT drink_invites.id, drink_invites.checkin_id, users.id AS peer_id, users.name AS peer_name,
      users.bio, checkins.venue_name, checkins.neighborhood, checkins.drink_order, checkins.share_intent, checkins.spot
      FROM drink_invites JOIN users ON users.id = CASE WHEN drink_invites.sender_id = ? THEN drink_invites.recipient_id ELSE drink_invites.sender_id END
      JOIN checkins ON checkins.id = drink_invites.checkin_id
      WHERE drink_invites.status = 'accepted' AND checkins.expires_at > ?
        AND (drink_invites.sender_id = ? OR drink_invites.recipient_id = ?)
        AND NOT EXISTS(SELECT 1 FROM blocks WHERE
          (blocker_id = ? AND blocked_id = CASE WHEN drink_invites.sender_id = ? THEN drink_invites.recipient_id ELSE drink_invites.sender_id END)
          OR (blocked_id = ? AND blocker_id = CASE WHEN drink_invites.sender_id = ? THEN drink_invites.recipient_id ELSE drink_invites.sender_id END))`)
      .all(user.id, Date.now(), user.id, user.id, user.id, user.id, user.id, user.id) as Array<Record<string, unknown>>;
    const pendingRequests = db.prepare(`SELECT memberships.plan_id AS planId, memberships.user_id AS userId,
      users.name AS userName, plans.payload
      FROM memberships JOIN plans ON plans.id = memberships.plan_id JOIN users ON users.id = memberships.user_id
      WHERE plans.host_id = ? AND memberships.status = 'requested'`)
      .all(user.id) as Array<Record<string, unknown>>;

    res.json({
      user: publicUser(user),
      plans,
      drinkers,
      drinkChats: drinkChats.map((row) => ({
        id: `drink-${row.id}`,
        drinkerId: row.checkin_id,
        peer: {
          id: row.peer_id,
          initials: String(row.peer_name).split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join(''),
          name: row.peer_name,
          bio: row.bio,
          verified: false,
          meetupsCount: 0,
          color: 'bg-sky-100 text-sky-800'
        },
        jointName: row.venue_name,
        neighborhood: row.neighborhood,
        tableOrSpot: row.spot,
        drinkOrder: row.drink_order,
        shareIntent: row.share_intent
      })),
      messages: accessibleMessages,
      notifications: mappedNotifications,
      venues,
      blockedUserIds,
      isUserCheckedIn: Boolean(db.prepare('SELECT 1 FROM checkins WHERE user_id = ? AND expires_at > ?').get(user.id, Date.now())),
      pendingRequests: pendingRequests.map((item) => ({
        planId: item.planId,
        userId: item.userId,
        userName: item.userName,
        planTitle: JSON.parse(String(item.payload)).title
      }))
    });
  });

  app.post('/api/plans', requireAuth, (req: AuthRequest, res) => {
    const user = req.user!;
    const body = req.body || {};
    const title = cleanText(body.title, 100);
    const description = cleanText(body.description, 280);
    const venue = cleanText(body.venue, 100);
    const neighborhood = cleanText(body.neighborhood, 60);
    const meetingPinNote = cleanText(body.meetingPinNote, 140);
    if (!title || !venue || !neighborhood || !CATEGORIES.includes(body.category) || !TIME_WINDOWS.includes(body.timeWindow)) {
      res.status(400).json({ error: 'A title, approved venue, neighborhood, category, and time window are required.' });
      return;
    }
    const venueRow = db.prepare('SELECT neighborhood FROM venues WHERE name = ?').get(venue) as { neighborhood: string } | undefined;
    if (!venueRow || venueRow.neighborhood !== neighborhood) {
      res.status(400).json({ error: 'Choose a venue from the approved public venue list.' });
      return;
    }
    const id = newId('plan');
    const host = publicUser(user);
    const plan = {
      id, category: body.category, title, description, timeLabel: cleanText(body.timeLabel, 80),
      timeWindow: body.timeWindow, neighborhood, venue, host, attendees: [host],
      maxSpots: Math.max(2, Math.min(12, Number(body.maxSpots) || 6)),
      joinStatus: 'approved', saved: false, publicVenueOnly: true,
      hostApprovalRequired: body.hostApprovalRequired !== false,
      meetingPinNote: meetingPinNote || `Meet near the main entrance at ${venue}.`,
      vibeTag: cleanText(body.vibeTag, 40)
    };
    db.prepare('INSERT INTO plans (id, host_id, payload, created_at) VALUES (?, ?, ?, ?)')
      .run(id, user.id, JSON.stringify(plan), new Date().toISOString());
    db.prepare("INSERT INTO memberships (plan_id, user_id, status) VALUES (?, ?, 'approved')").run(id, user.id);
    res.status(201).json({ plan });
  });

  app.post('/api/plans/:id/join', requireAuth, (req: AuthRequest, res) => {
    const user = req.user!;
    const row = db.prepare('SELECT host_id, payload FROM plans WHERE id = ?').get(req.params.id) as { host_id: string; payload: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    if (db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(user.id, row.host_id, row.host_id, user.id)) {
      res.status(403).json({ error: 'This plan is unavailable.' });
      return;
    }
    const existing = db.prepare('SELECT status FROM memberships WHERE plan_id = ? AND user_id = ?').get(req.params.id, user.id) as { status: string } | undefined;
    if (existing) {
      if (existing.status === 'requested') {
        db.prepare('DELETE FROM memberships WHERE plan_id = ? AND user_id = ?').run(req.params.id, user.id);
        res.json({ status: 'none' });
        return;
      }
      res.json({ status: existing.status });
      return;
    }
    const plan = JSON.parse(row.payload);
    const count = Number((db.prepare("SELECT COUNT(*) AS count FROM memberships WHERE plan_id = ? AND status = 'approved'").get(req.params.id) as { count: number }).count);
    if (count >= plan.maxSpots) {
      res.status(409).json({ error: 'This plan is full.' });
      return;
    }
    const status = plan.hostApprovalRequired ? 'requested' : 'approved';
    db.prepare('INSERT INTO memberships (plan_id, user_id, status) VALUES (?, ?, ?)').run(req.params.id, user.id, status);
    const notice = addNotification(db, row.host_id, 'New plan request', `${user.name} requested to join "${plan.title}".`, 'my-plans', req.params.id);
    emitUser(io, row.host_id, 'notification:new', notice);
    if (status === 'approved') {
      const joined = addNotification(db, user.id, 'Plan confirmed', `You joined "${plan.title}".`, 'my-plans', req.params.id);
      emitUser(io, user.id, 'notification:new', joined);
    }
    res.status(201).json({ status });
  });

  app.post('/api/plans/:id/members/:userId/approve', requireAuth, (req: AuthRequest, res) => {
    const plan = db.prepare('SELECT host_id, payload FROM plans WHERE id = ?').get(req.params.id) as { host_id: string; payload: string } | undefined;
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    if (plan.host_id !== req.user!.id) {
      res.status(403).json({ error: 'Only the plan host can confirm join requests.' });
      return;
    }
    const member = db.prepare("SELECT 1 FROM memberships WHERE plan_id = ? AND user_id = ? AND status = 'requested'").get(req.params.id, req.params.userId);
    if (!member) {
      res.status(404).json({ error: 'Join request not found.' });
      return;
    }
    const capacity = JSON.parse(plan.payload).maxSpots;
    const count = Number((db.prepare("SELECT COUNT(*) AS count FROM memberships WHERE plan_id = ? AND status = 'approved'").get(req.params.id) as { count: number }).count);
    if (count >= capacity) {
      res.status(409).json({ error: 'This plan is full.' });
      return;
    }
    db.prepare("UPDATE memberships SET status = 'approved' WHERE plan_id = ? AND user_id = ?").run(req.params.id, req.params.userId);
    const notice = addNotification(db, req.params.userId, 'Plan approved', 'Your request was approved. The group chat is now available.', 'chats', req.params.id);
    emitUser(io, req.params.userId, 'notification:new', notice);
    io?.to(`thread:${req.params.id}`).emit('thread:access-updated', { threadId: req.params.id });
    res.json({ status: 'approved' });
  });

  app.post('/api/plans/:id/save', requireAuth, (req: AuthRequest, res) => {
    const plan = db.prepare('SELECT host_id FROM plans WHERE id = ?').get(req.params.id) as { host_id: string } | undefined;
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const existing = db.prepare('SELECT 1 FROM saved_plans WHERE plan_id = ? AND user_id = ?').get(req.params.id, req.user!.id);
    if (existing) db.prepare('DELETE FROM saved_plans WHERE plan_id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    else db.prepare('INSERT INTO saved_plans (plan_id, user_id) VALUES (?, ?)').run(req.params.id, req.user!.id);
    res.json({ saved: !existing });
  });

  app.post('/api/checkins', requireAuth, (req: AuthRequest, res) => {
    purgeExpiredCheckins(db);
    const venue = cleanText(req.body?.jointName, 100);
    const drink = cleanText(req.body?.drinkOrder, 80);
    const spot = cleanText(req.body?.tableOrSpot, 80);
    const intent = req.body?.shareIntent;
    const venueRow = db.prepare('SELECT neighborhood FROM venues WHERE name = ?').get(venue) as { neighborhood: string } | undefined;
    if (!venueRow || !SHARE_INTENTS.includes(intent)) {
      res.status(400).json({ error: 'Select an approved public venue and a valid share intent.' });
      return;
    }
    const expiresAt = Date.now() + 3 * 60 * 60 * 1000;
    const checkinId = newId('checkin');
    db.prepare(`INSERT INTO checkins (id, user_id, venue_name, neighborhood, drink_order, share_intent, spot, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET id=excluded.id, venue_name=excluded.venue_name, neighborhood=excluded.neighborhood,
      drink_order=excluded.drink_order, share_intent=excluded.share_intent, spot=excluded.spot, created_at=excluded.created_at, expires_at=excluded.expires_at`)
      .run(checkinId, req.user!.id, venue, venueRow.neighborhood, drink || 'Cold drink', intent, spot || 'Public lounge', new Date().toISOString(), expiresAt);
    io?.emit('checkins:updated');
    res.status(201).json({ id: checkinId, expiresAt });
  });

  app.delete('/api/checkins', requireAuth, (req: AuthRequest, res) => {
    db.prepare('DELETE FROM checkins WHERE user_id = ?').run(req.user!.id);
    io?.emit('checkins:updated');
    res.status(204).end();
  });

  app.post('/api/checkins/:id/invites', requireAuth, (req: AuthRequest, res) => {
    const checkin = db.prepare('SELECT user_id, venue_name FROM checkins WHERE id = ? AND expires_at > ?').get(req.params.id, Date.now()) as { user_id: string; venue_name: string } | undefined;
    if (!checkin || checkin.user_id === req.user!.id) {
      res.status(404).json({ error: 'Active check-in not found.' });
      return;
    }
    if (db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(req.user!.id, checkin.user_id, checkin.user_id, req.user!.id)) {
      res.status(403).json({ error: 'This check-in is unavailable.' });
      return;
    }
    const invite = db.prepare('SELECT id, status FROM drink_invites WHERE sender_id = ? AND checkin_id = ?').get(req.user!.id, req.params.id) as { id: string; status: string } | undefined;
    if (invite?.status === 'pending' || invite?.status === 'accepted') {
      res.status(409).json({ error: 'You already sent a drink wave.' });
      return;
    }
    const id = newId('invite');
    db.prepare('INSERT INTO drink_invites (id, sender_id, recipient_id, checkin_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, req.user!.id, checkin.user_id, req.params.id, 'pending', new Date().toISOString());
    const notice = addNotification(db, checkin.user_id, 'New drink wave', `${req.user!.name} waved at you at ${checkin.venue_name}.`, 'discover');
    emitUser(io, checkin.user_id, 'notification:new', notice);
    io?.emit('checkins:updated');
    res.status(201).json({ id, status: 'pending' });
  });

  app.post('/api/invites/:id/accept', requireAuth, (req: AuthRequest, res) => {
    const invite = db.prepare(`SELECT drink_invites.sender_id, drink_invites.recipient_id, drink_invites.status,
      drink_invites.checkin_id, checkins.expires_at FROM drink_invites
      JOIN checkins ON checkins.id = drink_invites.checkin_id WHERE drink_invites.id = ?`)
      .get(req.params.id) as { sender_id: string; recipient_id: string; status: string; checkin_id: string; expires_at: number } | undefined;
    if (!invite || invite.recipient_id !== req.user!.id) {
      res.status(404).json({ error: 'Drink wave not found.' });
      return;
    }
    if (invite.status !== 'pending') {
      res.status(409).json({ error: 'This drink wave is no longer pending.' });
      return;
    }
    if (invite.expires_at <= Date.now()) {
      res.status(410).json({ error: 'This drink wave has expired.' });
      return;
    }
    if (db.prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').get(req.user!.id, invite.sender_id, invite.sender_id, req.user!.id)) {
      res.status(403).json({ error: 'This drink wave is unavailable.' });
      return;
    }
    db.prepare("UPDATE drink_invites SET status = 'accepted' WHERE id = ?").run(req.params.id);
    const threadId = `drink-${req.params.id}`;
    for (const participant of [invite.sender_id, invite.recipient_id]) {
      const notice = addNotification(db, participant, 'Drink wave accepted', 'You both accepted. Your private chat is ready.', 'chats', threadId);
      emitUser(io, participant, 'notification:new', notice);
    }
    io?.emit('checkins:updated');
    res.json({ status: 'accepted', threadId });
  });

  app.post('/api/blocks/:userId', requireAuth, (req: AuthRequest, res) => {
    if (req.params.userId === req.user!.id) {
      res.status(400).json({ error: 'You cannot block your own account.' });
      return;
    }
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(req.params.userId)) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    db.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(req.user!.id, req.params.userId, new Date().toISOString());
    io?.emit('checkins:updated');
    io?.emit('access:updated');
    res.status(204).end();
  });

  app.post('/api/reports', requireAuth, (req: AuthRequest, res) => {
    const targetUserId = cleanText(req.body?.targetUserId, 128);
    const category = cleanText(req.body?.category, 40);
    const details = cleanText(req.body?.details, 500);
    if (!targetUserId || targetUserId === req.user!.id || !category || !db.prepare('SELECT 1 FROM users WHERE id = ?').get(targetUserId)) {
      res.status(400).json({ error: 'Provide a valid user and report category.' });
      return;
    }
    const id = newId('report');
    db.prepare('INSERT INTO reports (id, reporter_id, target_user_id, category, details, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, req.user!.id, targetUserId, category, details, new Date().toISOString());
    res.status(201).json({ id, status: 'open' });
  });

  app.get('/api/moderation/reports', requireAuth, (req: AuthRequest, res) => {
    const admins = (process.env.ADMIN_EMAILS || '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
    if (!admins.includes(req.user!.email.toLowerCase())) {
      res.status(403).json({ error: 'Moderator access required.' });
      return;
    }
    const reports = db.prepare(`SELECT reports.id, reports.reporter_id AS reporterId, reporter.name AS reporterName,
      reports.target_user_id AS targetUserId, target.name AS targetName, reports.category, reports.details,
      reports.status, reports.created_at AS createdAt
      FROM reports JOIN users AS reporter ON reporter.id = reports.reporter_id
      JOIN users AS target ON target.id = reports.target_user_id ORDER BY reports.created_at DESC`).all();
    res.json({ reports });
  });

  app.patch('/api/moderation/reports/:id', requireAuth, (req: AuthRequest, res) => {
    const admins = (process.env.ADMIN_EMAILS || '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
    if (!admins.includes(req.user!.email.toLowerCase())) {
      res.status(403).json({ error: 'Moderator access required.' });
      return;
    }
    const status = req.body?.status;
    if (!['reviewing', 'resolved', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Choose a valid moderation status.' });
      return;
    }
    const result = db.prepare('UPDATE reports SET status = ? WHERE id = ?').run(status, req.params.id);
    if (!result.changes) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ id: req.params.id, status });
  });

  app.patch('/api/moderation/users/:id', requireAuth, (req: AuthRequest, res) => {
    const admins = (process.env.ADMIN_EMAILS || '').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
    if (!admins.includes(req.user!.email.toLowerCase())) {
      res.status(403).json({ error: 'Moderator access required.' });
      return;
    }
    const status = req.body?.status;
    if (!['active', 'suspended'].includes(status)) {
      res.status(400).json({ error: 'Choose active or suspended status.' });
      return;
    }
    const result = db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, req.params.id);
    if (!result.changes) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (status === 'suspended') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id);
    io?.to(`user:${req.params.id}`).emit('account:status', { status });
    res.json({ id: req.params.id, status });
  });

  app.get('/api/threads/:threadId/messages', requireAuth, (req: AuthRequest, res) => {
    if (!userCanAccessThread(db, req.user!.id, req.params.threadId)) {
      res.status(403).json({ error: 'This chat is locked.' });
      return;
    }
    const messages = db.prepare(`SELECT messages.id, messages.thread_id AS threadId, messages.text,
      messages.created_at AS timestamp, users.name AS senderName, users.id AS senderId
      FROM messages JOIN users ON users.id = messages.sender_id WHERE messages.thread_id = ?
      ORDER BY messages.created_at ASC LIMIT 200`).all(req.params.threadId) as Array<Record<string, unknown>>;
    res.json({ messages: messages.map((message) => ({
      ...message,
      senderInitials: String(message.senderName).split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join(''),
      isSystem: false
    })) });
  });

  app.post('/api/threads/:threadId/messages', messageRateLimit, requireAuth, (req: AuthRequest, res) => {
    const threadId = cleanText(req.params.threadId, 160);
    const text = cleanText(req.body?.text, 300);
    if (!text) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    if (!userCanAccessThread(db, req.user!.id, threadId)) {
      res.status(403).json({ error: 'This chat is locked.' });
      return;
    }
    const id = newId('message');
    const timestamp = new Date().toISOString();
    db.prepare('INSERT INTO messages (id, thread_id, sender_id, text, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, threadId, req.user!.id, text, timestamp);
    const message = { id, threadId, senderId: req.user!.id, senderName: req.user!.name, senderInitials: publicUser(req.user!).initials, text, timestamp, isSystem: false };
    io?.to(`thread:${threadId}`).emit('message:new', message);
    res.status(201).json({ message });
  });

  app.post('/api/notifications/read', requireAuth, (req: AuthRequest, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user!.id);
    res.status(204).end();
  });

  const webPath = path.resolve(process.cwd(), 'dist');
  app.use(express.static(webPath, { index: false, maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    res.sendFile(path.join(webPath, 'index.html'), (error) => {
      if (error) next(error);
    });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    if (error instanceof SyntaxError) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    console.error(error);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}

export function attachRealtime(io: SocketServer, db: DatabaseSync) {
  io.use((socket, next) => {
    const cookieHeader = socket.handshake.headers.cookie || '';
    const token = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
    if (!token) {
      next(new Error('Authentication required.'));
      return;
    }
    const tokenHash = createHash('sha256').update(decodeURIComponent(token)).digest('hex');
    const session = db.prepare(`SELECT users.id FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?`).get(tokenHash, Date.now()) as { id: string } | undefined;
    if (!session) {
      next(new Error('Authentication required.'));
      return;
    }
    socket.data.userId = session.id;
    next();
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
    socket.on('thread:join', (threadId: unknown, acknowledge?: (result: { ok: boolean; error?: string }) => void) => {
      if (typeof threadId !== 'string' || !userCanAccessThread(db, socket.data.userId, threadId)) {
        acknowledge?.({ ok: false, error: 'This chat is locked.' });
        return;
      }
      socket.join(`thread:${threadId}`);
      acknowledge?.({ ok: true });
    });
    socket.on('thread:leave', (threadId: unknown) => {
      if (typeof threadId === 'string') socket.leave(`thread:${threadId}`);
    });
  });
}
