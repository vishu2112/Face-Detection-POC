import express from 'express';
import {
  MIN_SESSION_SECONDS,
  MAX_SESSION_SECONDS,
  MAX_PER_STEP_SECONDS,
  MIN_FRAMES_PROCESSED,
  SPOOF_FRAME_LIMIT,
  consumeAttempt,
  createSession,
  gcAll,
  getSession,
  isLocked,
  retryState,
} from '../lib/sessionStore.js';

const router = express.Router();

// In-memory event log for liveness/event posts (POC-only; persist in prod).
const livenessLog = [];

const now = () => Date.now() / 1000;

// GET /api/liveness/state?clientId=...
// Lets the client hydrate retry state on mount and short-circuit to manual
// verification if the user is already locked out.
router.get('/state', (req, res) => {
  gcAll();
  const clientId = req.query.clientId || req.get('X-Client-Id') || null;
  res.json(retryState(clientId));
});

// POST /api/liveness/start { clientId? }
// Issues a fresh challenge sequence + session token. Bound to clientId for
// retry accounting: if the client has already burned MAX_RETRIES attempts,
// refuse and signal manual verification.
router.post('/start', (req, res) => {
  gcAll();
  const clientId = req.body?.clientId || req.get('X-Client-Id') || null;
  if (isLocked(clientId)) {
    return res.status(429).json({
      error: 'retries_exhausted',
      ...retryState(clientId),
    });
  }
  const session = createSession(clientId);
  res.json({
    sessionId: session.sessionId,
    challenges: session.challenges,
    minSeconds: MIN_SESSION_SECONDS,
    maxSeconds: MAX_SESSION_SECONDS,
    maxPerStepSeconds: MAX_PER_STEP_SECONDS,
    ...retryState(clientId),
  });
});

// POST /api/liveness/step { sessionId, step }
// Client reports a completed step. Server enforces ordering.
router.post('/step', (req, res) => {
  const { sessionId, step } = req.body || {};
  const session = getSession(sessionId);
  if (!session) return res.status(404).json({ detail: 'unknown_session' });
  if (session.consumed) return res.status(410).json({ detail: 'session_consumed' });

  const expectedIdx = session.completedSteps.length;
  if (expectedIdx >= session.challenges.length) {
    return res.status(400).json({ detail: 'no_more_steps' });
  }
  const expected = session.challenges[expectedIdx];
  if (step !== expected) {
    // Out-of-order step = UI bug or replay attempt against a fresh sequence.
    session.spoofReasons.add('out_of_order_step');
    return res.status(400).json({ detail: 'wrong_step' });
  }

  const t = now();
  if (t - session.lastStepAt > MAX_PER_STEP_SECONDS) {
    session.spoofReasons.add('step_timeout');
    return res.status(408).json({ detail: 'step_timeout' });
  }

  session.completedSteps.push(step);
  session.lastStepAt = t;
  res.json({
    ok: true,
    completed: session.completedSteps.length,
    total: session.challenges.length,
  });
});

// POST /api/liveness/complete { sessionId }
// Final gate. Validates timing, completeness, spoof state. Single-use: the
// session is consumed regardless of outcome so a captured response can't be
// replayed.
router.post('/complete', (req, res) => {
  const { sessionId } = req.body || {};
  const session = getSession(sessionId);
  if (!session) return res.status(404).json({ detail: 'unknown_session' });
  if (session.consumed) return res.status(410).json({ detail: 'session_consumed' });
  session.consumed = true;

  const elapsed = now() - session.startedAt;
  const reasons = [];

  if (elapsed < MIN_SESSION_SECONDS) reasons.push('session_too_fast');
  if (elapsed > MAX_SESSION_SECONDS) reasons.push('session_too_slow');
  if (session.framesProcessed < MIN_FRAMES_PROCESSED) reasons.push('insufficient_frames');
  if (
    session.completedSteps.length !== session.challenges.length ||
    session.completedSteps.some((s, i) => s !== session.challenges[i])
  ) {
    reasons.push('incomplete_challenges');
  }
  if (session.spoofFrames >= SPOOF_FRAME_LIMIT) reasons.push('spoof_detected');
  for (const r of [...session.spoofReasons].sort()) reasons.push(r);

  const verified = reasons.length === 0;
  if (!verified) consumeAttempt(session);

  res.json({
    verified,
    reasons,
    elapsedSeconds: Math.round(elapsed * 100) / 100,
    framesProcessed: session.framesProcessed,
    spoofFrames: session.spoofFrames,
    ...retryState(session.clientId),
  });
});

// POST /api/liveness/event { sessionId?, step, status }
// Lightweight client-side analytics — kept compatible with the previous Node
// backend's endpoint at the same path.
router.post('/event', (req, res) => {
  const { sessionId = null, step, status } = req.body || {};
  if (!step || !status) {
    return res.status(400).json({ error: 'step and status are required' });
  }
  const entry = { sessionId, step, status, timestamp: new Date().toISOString() };
  livenessLog.push(entry);
  if (livenessLog.length > 1000) livenessLog.shift();
  console.log('[liveness]', entry);
  res.json({ ok: true });
});

router.get('/log', (req, res) => {
  const { sessionId } = req.query;
  const entries = sessionId
    ? livenessLog.filter((e) => e.sessionId === sessionId)
    : livenessLog.slice(-100);
  res.json(entries);
});

export default router;
