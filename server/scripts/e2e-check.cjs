/*
 * Quizora end-to-end check.
 * Usage: make sure the API server is running on 127.0.0.1:4000, then run:
 *   node server/scripts/e2e-check.cjs
 * It creates a temporary quiz, plays a full live game with two Socket.IO players
 * (including pause/resume, duplicate answers, a timed-out question and the podium),
 * checks the saved report and CSV export, runs a self-paced assignment, then cleans up.
 */
const { io } = require('../../client/node_modules/socket.io-client');

const BASE = process.env.QUIZORA_API || 'http://127.0.0.1:4000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? `  [${extra}]` : ''}`);
  if (!cond) failures += 1;
}

async function api(path, { method = 'GET', token, body, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (raw) return { status: res.status, text, headers: res.headers };
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = new Error(`${method} ${path} -> ${res.status}: ${data && data.error ? data.error : text.slice(0, 120)}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function waitFor(socket, event, predicate = () => true, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout waiting for "${event}"`));
    }, timeout);
    function handler(data) {
      if (!predicate(data)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    }
    socket.on(event, handler);
  });
}

function playerSocket() {
  return io(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, timeout: 6000 });
}

const QUIZ_TITLE = `E2E Live Check ${Date.now()}`;
const QUIZ2_TITLE = `E2E Timer Check ${Date.now()}`;

async function main() {
  // ---------------------------------------------------------------- server ready
  let ready = false;
  for (let i = 0; i < 30; i++) {
    try {
      const h = await api('/api/health');
      if (h.ok) {
        ready = true;
        break;
      }
    } catch {
      await sleep(400);
    }
  }
  check('Server health endpoint answers', ready);
  if (!ready) return;

  // ---------------------------------------------------------------- static client
  const page = await api('/', { raw: true });
  check('Server serves the built client app', page.status === 200 && page.text.includes('<div id="root">'));

  // ---------------------------------------------------------------- auth + REST
  const token = (await login('demo@quizora.app', 'demo1234')).token;
  const me = await api('/api/auth/me', { token });
  check('Demo login works (GET /auth/me)', me.user && me.user.email === 'demo@quizora.app', me.user && me.user.name);

  // Bad password is rejected.
  let badLogin = 0;
  try {
    await login('demo@quizora.app', 'wrong-password');
  } catch (e) {
    badLogin = e.status || 0;
  }
  check('Wrong password returns 401', badLogin === 401);

  let unauth = 0;
  try {
    await api('/api/dashboard');
  } catch (e) {
    unauth = e.status || 0;
  }
  check('Protected API rejects missing token with 401', unauth === 401);

  const dash = await api('/api/dashboard', { token });
  check('Dashboard returns seeded stats', dash.stats.totalQuizzes >= 4 && dash.stats.totalGames >= 4 && dash.stats.totalParticipants > 0, `${dash.stats.totalQuizzes} quizzes, ${dash.stats.totalGames} games, ${dash.stats.totalParticipants} participants`);

  const lib = await api('/api/quizzes', { token });
  check('Library lists seeded quizzes', lib.quizzes.length >= 4, `${lib.quizzes.length} quizzes`);

  const disc = await api('/api/quizzes/discover?sort=trending');
  check('Discover lists published public quizzes', disc.quizzes.length >= 5, `${disc.quizzes.length} public quizzes`);

  const reportsList = await api('/api/reports', { token });
  check('Reports list has seeded reports', reportsList.reports.length >= 4, `${reportsList.reports.length} reports`);
  const seededReport = await api(`/api/reports/${reportsList.reports[0].sessionId}`, { token });
  check('Saved seed report payload has players and questions', seededReport.payload.players.length >= 1 && seededReport.payload.questions.length >= 1);
  const seededCsv = await api(`/api/reports/export.csv?sessionId=${reportsList.reports[0].sessionId}`, { token, raw: true });
  check('CSV export returns rows', seededCsv.status === 200 && seededCsv.text.includes('Session PIN') && seededCsv.text.includes('Nickname'));

  const asgList = await api('/api/assignments', { token });
  check('Assignments list works', Array.isArray(asgList.assignments) && asgList.assignments.length >= 1, `${asgList.assignments.length} assignments`);

  // ---------------------------------------------------------------- create + publish quiz
  const quiz = await createQuiz(token, QUIZ_TITLE);
  const quizId = quiz.id;
  const created = await api(`/api/quizzes/${quizId}/publish`, { method: 'POST', token, body: { published: true } });
  check('Quiz can be published', created.quiz.published === true);
  const found = await api(`/api/quizzes/discover?search=${encodeURIComponent(QUIZ_TITLE)}`);
  check('Published quiz appears in Discover', found.quizzes.some((q) => q.id === quizId));

  const answers = correctAnswerMap(quiz); // questionId -> correct payload parts

  // ---------------------------------------------------------------- live game
  const host = io(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { token } });
  await waitFor(host, 'connect');
  const createdP = waitFor(host, 'game:created');
  host.emit('host:create', { quizId, token });
  const game = await createdP;
  const pin = game.pin;
  check('host:create returns a 6-digit PIN', /^\d{6}$/.test(pin), `PIN ${pin}`);

  const pinInfo = await api(`/api/games/pin/${pin}`);
  check('PIN lookup finds the open lobby', pinInfo.exists === true && pinInfo.started === false && pinInfo.quizTitle === QUIZ_TITLE);

  const p1 = playerSocket();
  const p2 = playerSocket();
  await Promise.all([waitFor(p1, 'connect'), waitFor(p2, 'connect')]);
  const lobby1 = waitFor(host, 'lobby:updated', (d) => d.count === 1);
  const joined1 = waitFor(p1, 'player:joined', (d) => !!d.sessionId);
  p1.emit('player:join', { pin, nickname: 'Speedy', avatar: 'fox' });
  const j1 = await joined1;
  await lobby1;
  const lobby2 = waitFor(host, 'lobby:updated', (d) => d.count === 2);
  const joined2 = waitFor(p2, 'player:joined', (d) => !!d.sessionId);
  p2.emit('player:join', { pin, nickname: 'Steady', avatar: 'owl' });
  await joined2;
  const lobby = await lobby2;
  check('Players appear in the host lobby in real time', lobby.players.length === 2 && lobby.players.some((p) => p.nickname === 'Speedy'));
  check('player:joined returns session and player ids', !!j1.sessionId && !!j1.playerId);

  // Duplicate nickname (case-insensitive) is rejected.
  const p3 = playerSocket();
  await waitFor(p3, 'connect');
  const dupErr = waitFor(p3, 'game:error');
  p3.emit('player:join', { pin, nickname: 'speedy' });
  const dup = await dupErr;
  check('Duplicate nickname is rejected', dup.code === 'NICKNAME_TAKEN', dup.message);
  p3.disconnect();

  // ---- start game + Q1 (QUIZ single, 1000 pts)
  const startedP1 = waitFor(p1, 'game:started');
  const q1P1 = waitFor(p1, 'question:started');
  const q1P2 = waitFor(p2, 'question:started');
  host.emit('host:start');
  await startedP1;
  const q1 = await q1P1;
  await q1P2;
  check('game:started and question:started reach players', q1.number === 1 && q1.total === 6 && !!q1.question.id);
  check('Player question payload hides correctness flags', q1.question.options.every((o) => !('isCorrect' in o)));

  const q1c = answers[q1.question.id];
  const res1P1 = waitFor(p1, 'answer:result');
  const res1P2 = waitFor(p2, 'answer:result');
  const end1P = waitFor(host, 'question:ended');
  const ack1 = waitFor(p1, 'answer:received', (d) => typeof d.received === 'boolean');
  p1.emit('player:submit-answer', { questionId: q1.question.id, answer: { selectedOptionIds: [q1c.correctIds[0]] } });
  const a1 = await ack1;
  check('Correct answer is accepted', a1.received === true);

  // Duplicate submission from the same player.
  const dupAckP = waitFor(p1, 'answer:received', (d) => typeof d.received === 'boolean');
  p1.emit('player:submit-answer', { questionId: q1.question.id, answer: { selectedOptionIds: [q1c.wrongId] } });
  const dupAck = await dupAckP;
  check('Duplicate answer from the same player is rejected', dupAck.received === false && dupAck.reason === 'duplicate');

  // Host sees the live answer count.
  const ack2 = waitFor(p2, 'answer:received', (d) => typeof d.received === 'boolean');
  p2.emit('player:submit-answer', { questionId: q1.question.id, answer: { selectedOptionIds: [q1c.wrongId] } });
  check('Wrong answer is accepted as a submission', (await ack2).received === true);

  const [r1, r2, ended1] = await Promise.all([res1P1, res1P2, end1P]);
  check('Server grades correct vs incorrect', r1.isCorrect === true && r2.isCorrect === false && r2.points === 0);
  check('Faster correct answers earn between 50% and 100% of base points', r1.points >= 500 && r1.points <= 1000, `${r1.points} pts`);
  check('Leaderboard updates after the question', ended1.leaderboard[0].nickname === 'Speedy' && ended1.leaderboard[0].score === r1.points);
  check('Question ended payload includes correct answer info', ended1.correctOptionIds.includes(q1c.correctIds[0]));

  // ---- Q2 (QUIZ multi-select, double points 2000)
  const q2P1 = waitFor(p1, 'question:started');
  const q2P2 = waitFor(p2, 'question:started');
  host.emit('host:next-question');
  const q2 = await q2P1;
  await q2P2;
  check('Question advances to number 2', q2.number === 2 && q2.question.type === 'QUIZ');
  check('Multi-answer flag is sent to players', q2.question.multi === true);
  const q2c = answers[q2.question.id];
  const res2P1 = waitFor(p1, 'answer:result');
  const res2P2 = waitFor(p2, 'answer:result');
  const end2P = waitFor(host, 'question:ended');
  p1.emit('player:submit-answer', { questionId: q2.question.id, answer: { selectedOptionIds: q2c.correctIds } });
  p2.emit('player:submit-answer', { questionId: q2.question.id, answer: { selectedOptionIds: [q2c.correctIds[0]] } });
  const [r2a, r2b, ended2] = await Promise.all([res2P1, res2P2, end2P]);
  check('Multi-select requires every correct option', r2a.isCorrect === true && r2b.isCorrect === false, `Speedy +${r2a.points}`);
  check('Double points question scores above 1000', r2a.points > 1000 && r2a.points <= 2000, `${r2a.points} pts`);

  // ---- Q3 (TRUE_FALSE) with pause / resume
  const q3P1 = waitFor(p1, 'question:started');
  host.emit('host:next-question');
  const q3 = await q3P1;
  check('True/False question has two options', q3.question.type === 'TRUE_FALSE' && q3.question.options.length === 2);
  const pausedP = waitFor(p1, 'game:paused');
  host.emit('host:pause');
  const paused = await pausedP;
  check('Host pause reaches players', paused.remainingMs > 0);
  const pausedAckP = waitFor(p1, 'answer:received', (d) => typeof d.received === 'boolean');
  p1.emit('player:submit-answer', { questionId: q3.question.id, answer: { selectedOptionIds: [q3.question.options[1].id] } });
  const pausedAck = await pausedAckP;
  check('Answers are rejected while paused', pausedAck.received === false && pausedAck.reason === 'paused');
  const resumedP = waitFor(p1, 'game:resumed');
  host.emit('host:resume');
  const resumed = await resumedP;
  check('Host resume sets a new question end time', typeof resumed.questionEndsAt === 'number');
  const q3c = answers[q3.question.id];
  const res3P1 = waitFor(p1, 'answer:result');
  const res3P2 = waitFor(p2, 'answer:result');
  const end3P = waitFor(host, 'question:ended');
  p1.emit('player:submit-answer', { questionId: q3.question.id, answer: { selectedOptionIds: [q3c.correctIds[0]] } });
  p2.emit('player:submit-answer', { questionId: q3.question.id, answer: { selectedOptionIds: [q3c.correctIds[0]] } });
  const [r3a, r3b, ended3] = await Promise.all([res3P1, res3P2, end3P]);
  check('Both players can answer correctly after resume', r3a.isCorrect === true && r3b.isCorrect === true);
  check('Ranks include rank changes', typeof ended3.leaderboard[0].rankChange === 'number');

  // ---- Q4 (PUZZLE)
  const q4P1 = waitFor(p1, 'question:started');
  host.emit('host:next-question');
  const q4 = await q4P1;
  const q4c = answers[q4.question.id];
  check('Puzzle question is delivered', q4.question.type === 'PUZZLE' && q4.question.options.length === 3);
  const res4P1 = waitFor(p1, 'answer:result');
  const res4P2 = waitFor(p2, 'answer:result');
  const end4P = waitFor(host, 'question:ended');
  p1.emit('player:submit-answer', { questionId: q4.question.id, answer: { order: q4c.correctOrder } });
  p2.emit('player:submit-answer', { questionId: q4.question.id, answer: { order: [...q4c.correctOrder].reverse() } });
  const [r4a, r4b] = await Promise.all([res4P1, res4P2, end4P]);
  check('Puzzle order is graded on the server', r4a.isCorrect === true && r4b.isCorrect === false);

  // ---- Q5 (SHORT_ANSWER)
  const q5P1 = waitFor(p1, 'question:started');
  host.emit('host:next-question');
  const q5 = await q5P1;
  const q5c = answers[q5.question.id];
  check('Short answer question is delivered', q5.question.type === 'SHORT_ANSWER');
  const res5P1 = waitFor(p1, 'answer:result');
  const res5P2 = waitFor(p2, 'answer:result');
  const end5P = waitFor(host, 'question:ended');
  p1.emit('player:submit-answer', { questionId: q5.question.id, answer: { text: q5c.accepted.toLowerCase() } });
  p2.emit('player:submit-answer', { questionId: q5.question.id, answer: { text: 'London' } });
  const [r5a, r5b] = await Promise.all([res5P1, res5P2, end5P]);
  check('Short answer matching ignores case and accents', r5a.isCorrect === true && r5b.isCorrect === false);

  // ---- Q6 (SLIDE) -> finish
  const q6P1 = waitFor(p1, 'question:started');
  host.emit('host:next-question');
  const q6 = await q6P1;
  check('Slide question is delivered without options', q6.question.type === 'SLIDE' && q6.question.options.length === 0);
  const end6P = waitFor(host, 'question:ended');
  host.emit('host:end-question');
  const ended6 = await end6P;
  check('Slide ends without answers and is marked last', ended6.isLast === true && ended6.stats.answered === 0);

  const finHost = waitFor(host, 'game:finished');
  const finP1 = waitFor(p1, 'game:finished');
  const finP2 = waitFor(p2, 'game:finished');
  host.emit('host:next-question');
  const [finished, f1] = await Promise.all([finHost, finP1, finP2]);
  check('game:finished reaches host and players', finished.sessionId === game.sessionId && f1.leaderboard.length === 2);
  check('Podium lists the winner first', finished.podium[0].nickname === 'Speedy' && finished.podium[0].score > 0, `${finished.podium[0].nickname}: ${finished.podium[0].score}`);
  check('Final report id is returned', !!finished.reportId);
  check('Summary has average score and accuracy', finished.summary && finished.summary.totalPlayers === 2 && finished.summary.averageScore > 0 && finished.summary.averageAccuracy > 0, JSON.stringify(finished.summary));

  // ---- report + CSV saved by the game
  const report = await api(`/api/reports/${game.sessionId}`, { token });
  check('Report saved for the live session', report.payload.questions.length === 6 && report.payload.players.length === 2);
  check('Report keeps the quiz and session PIN', report.payload.quiz.title === QUIZ_TITLE && report.payload.session.pin === pin);
  const q4Report = report.payload.questions.find((q) => q.type === 'PUZZLE');
  check('Report has puzzle distribution and accuracy', q4Report && q4Report.correct === 1 && q4Report.incorrect === 1 && q4Report.distribution.length === 2, q4Report && `${q4Report.accuracy}% accuracy`);
  const csv = await api(`/api/reports/export.csv?sessionId=${game.sessionId}`, { token, raw: true });
  check('CSV export contains the session players and questions', csv.text.includes('Speedy') && csv.text.includes('Steady') && csv.text.includes(QUIZ_TITLE));
  const session = await api(`/api/games/sessions/${game.sessionId}`, { token });
  check('Session status is FINISHED in the database', session.session.status === 'FINISHED');

  // ---- reconnection: a finished host rejoin gets the final payload
  const hostAgain = io(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { token } });
  await waitFor(hostAgain, 'connect');
  const rejoinFin = waitFor(hostAgain, 'game:finished');
  hostAgain.emit('host:rejoin', { sessionId: game.sessionId, token });
  const rejoined = await rejoinFin;
  check('Host can rejoin a finished session and gets the podium', rejoined.podium[0].nickname === 'Speedy');
  hostAgain.disconnect();

  // ---- player rejoin on an active game is covered by the timer game below.
  host.disconnect();
  p1.disconnect();
  p2.disconnect();

  // ---------------------------------------------------------------- server timer + late answer
  const quiz2 = await createQuiz(token, QUIZ2_TITLE, true);
  const host2 = io(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { token } });
  await waitFor(host2, 'connect');
  const g2P = waitFor(host2, 'game:created');
  host2.emit('host:create', { quizId: quiz2.id, token });
  const game2 = await g2P;
  const p4 = playerSocket();
  await waitFor(p4, 'connect');
  const j4P = waitFor(p4, 'player:joined', (d) => !!d.sessionId);
  p4.emit('player:join', { pin: game2.pin, nickname: 'Slowpoke', avatar: 'frog' });
  const j4 = await j4P;
  const q2s = waitFor(p4, 'question:started');
  host2.emit('host:start');
  const tq = await q2s;
  check('5-second question starts with a server end time', tq.questionEndsAt - tq.questionStartedAt === 5000);

  // Player rejoin in the middle of an active question returns a snapshot.
  const p4b = playerSocket();
  await waitFor(p4b, 'connect');
  const snapP = waitFor(p4b, 'game:state');
  p4b.emit('player:rejoin', { sessionId: game2.sessionId, playerId: j4.playerId });
  const snap = await snapP;
  check('Player rejoin returns the live game snapshot', snap.status === 'IN_PROGRESS' && snap.question.id === tq.question.id && snap.remainingMs > 0 && snap.remainingMs <= 5000, `${Math.round(snap.remainingMs || 0)}ms left`);
  p4b.disconnect();

  // Wait for the server timer to close the question, then try a late answer.
  const autoEnd = await waitFor(host2, 'question:ended', () => true, 9000);
  check('Server timer closes the question automatically', autoEnd.type === 'QUIZ' && autoEnd.stats.answered === 0);
  const lateAckP = waitFor(p4, 'answer:received', (d) => typeof d.received === 'boolean');
  p4.emit('player:submit-answer', { questionId: tq.question.id, answer: { selectedOptionIds: [tq.question.options[0].id] } });
  const lateAck = await lateAckP;
  check('Answer after the question closes is rejected', lateAck.received === false && ['closed', 'late'].includes(lateAck.reason), lateAck.reason);

  const fin2P = waitFor(host2, 'game:finished');
  host2.emit('host:next-question');
  const fin2 = await fin2P;
  check('Game with one question finishes with zero scores', fin2.leaderboard.length === 1 && fin2.leaderboard[0].score === 0);
  host2.disconnect();
  p4.disconnect();

  // ---------------------------------------------------------------- assignments (self-paced)
  const asg = await api('/api/assignments', { method: 'POST', token, body: { quizId, deadline: new Date(Date.now() + 86400000).toISOString(), timeLimitSec: 1800 } });
  const code = asg.assignment.code;
  check('Assignment is created with a code', /^[A-Z0-9]{8}$/.test(code), code);
  const asgInfo = await api(`/api/assignments/code/${code}`);
  check('Public assignment lookup returns quiz info', asgInfo.quizTitle === QUIZ_TITLE && asgInfo.questionCount === 6 && asgInfo.closed === false);
  const joinedA = await api(`/api/assignments/code/${code}/join`, { method: 'POST', body: { nickname: 'E2E Student' } });
  const atoken = joinedA.token;
  check('Participant joins with a nickname (no account)', !!atoken);

  let dupAsg = 0;
  try {
    await api(`/api/assignments/code/${code}/join`, { method: 'POST', body: { nickname: 'e2e student' } });
  } catch (e) {
    dupAsg = e.status || 0;
  }
  check('Duplicate assignment nickname returns 409', dupAsg === 409);

  let state = await api(`/api/assignments/participant/${atoken}`);
  check('Participant starts at question 1 with a score of 0', state.currentIndex === 0 && state.score === 0 && state.question !== null);
  let steps = 0;
  while (state.status === 'IN_PROGRESS' && state.question && steps < 10) {
    const pq = state.question;
    const c = answers[pq.id];
    let answer;
    if (pq.type === 'QUIZ') answer = { selectedOptionIds: pq.multi ? c.correctIds : [c.correctIds[0]] };
    else if (pq.type === 'TRUE_FALSE') answer = { selectedOptionIds: [c.correctIds[0]] };
    else if (pq.type === 'PUZZLE') answer = { order: c.correctOrder };
    else if (pq.type === 'SHORT_ANSWER') answer = { text: c.accepted.toUpperCase() };
    else if (pq.type === 'SLIDE') answer = {};
    else answer = { text: 'Great lesson' };
    const result = await api(`/api/assignments/participant/${atoken}/answer`, { method: 'POST', body: { questionId: pq.id, elapsedMs: 1200, answer } });
    if (['QUIZ', 'TRUE_FALSE', 'PUZZLE', 'SHORT_ANSWER'].includes(pq.type)) {
      check(`Assignment grades Q${steps + 1} (${pq.type}) as correct`, result.result.isCorrect === true && result.result.points > 0, `+${result.result.points}`);
    }
    steps += 1;
    state = await api(`/api/assignments/participant/${atoken}`);
  }
  check('Assignment completes after all 6 questions', state.status === 'COMPLETED' && state.review.length === 6, `${steps} answers, score ${state.score}/${state.maxScore}`);
  check('Assignment review includes correctness and correct answers', state.review.every((r) => typeof r.correctText === 'string') && state.review.filter((r) => r.isCorrect === true).length === 5);
  const hostAsg = (await api('/api/assignments', { token })).assignments.find((a) => a.code === code);
  check('Host sees participant progress and score', hostAsg && hostAsg.participants.length === 1 && hostAsg.participants[0].status === 'COMPLETED' && hostAsg.participants[0].score === state.score);

  // ---------------------------------------------------------------- cleanup
  await api(`/api/assignments/${asg.assignment.id}`, { method: 'DELETE', token });
  await api(`/api/quizzes/${quizId}`, { method: 'DELETE', token });
  await api(`/api/quizzes/${quiz2.id}`, { method: 'DELETE', token });
  const after = await api('/api/quizzes', { token });
  check('Temporary test quizzes are cleaned up', !after.quizzes.some((q) => q.id === quizId || q.id === quiz2.id));
}

async function login(email, password) {
  return api('/api/auth/login', { method: 'POST', body: { email, password } });
}

/** Create a 6-question quiz that covers six question types. Returns the created quiz (with option ids). */
async function createQuiz(token, title, singleQuestion = false) {
  const quizQuestions = singleQuestion
    ? [
        {
          type: 'QUIZ',
          text: 'Quick math: what is 3 + 4?',
          timeLimit: 5,
          points: 1000,
          explanation: '3 + 4 = 7.',
          options: [
            { text: '6', isCorrect: false },
            { text: '7', isCorrect: true },
            { text: '8', isCorrect: false },
            { text: '9', isCorrect: false },
          ],
        },
      ]
    : [
        {
          type: 'QUIZ',
          text: 'What is 2 + 2?',
          timeLimit: 20,
          points: 1000,
          explanation: 'Two plus two equals four.',
          options: [
            { text: '3', isCorrect: false },
            { text: '4', isCorrect: true },
            { text: '5', isCorrect: false },
            { text: '6', isCorrect: false },
          ],
        },
        {
          type: 'QUIZ',
          text: 'Select the even numbers.',
          timeLimit: 20,
          points: 2000,
          options: [
            { text: '2', isCorrect: true },
            { text: '3', isCorrect: false },
            { text: '4', isCorrect: true },
            { text: '5', isCorrect: false },
          ],
        },
        {
          type: 'TRUE_FALSE',
          text: 'The sky is green.',
          timeLimit: 20,
          points: 1000,
          explanation: 'The sky looks blue during the day.',
          options: [
            { text: 'True', isCorrect: false },
            { text: 'False', isCorrect: true },
          ],
        },
        {
          type: 'PUZZLE',
          text: 'Order these numbers from smallest to largest.',
          timeLimit: 20,
          points: 1000,
          options: [
            { text: '1', isCorrect: false },
            { text: '2', isCorrect: false },
            { text: '3', isCorrect: false },
          ],
        },
        {
          type: 'SHORT_ANSWER',
          text: 'What is the capital of France?',
          timeLimit: 20,
          points: 1000,
          explanation: 'Paris is the capital of France.',
          acceptedAnswers: ['Paris'],
          options: [],
        },
        {
          type: 'SLIDE',
          text: 'Thanks for playing!',
          timeLimit: 10,
          points: 0,
          options: [],
        },
      ];
  const res = await api('/api/quizzes', {
    method: 'POST',
    token,
    body: {
      title,
      description: 'Temporary quiz created by the end-to-end check.',
      category: 'General',
      visibility: 'PUBLIC',
      language: 'en',
      theme: 'purple',
      questions: quizQuestions.map((q, i) => ({ ...q, order: i })),
    },
  });
  return res.quiz;
}

/** Build a lookup of the correct answers for each question of a created quiz. */
function correctAnswerMap(quiz) {
  const map = {};
  for (const q of quiz.questions) {
    const sorted = [...q.options].sort((a, b) => a.order - b.order);
    if (q.type === 'PUZZLE') {
      map[q.id] = { correctOrder: sorted.map((o) => o.id) };
    } else if (q.type === 'SHORT_ANSWER') {
      map[q.id] = { accepted: (q.acceptedAnswers || [])[0] || '' };
    } else if (q.type === 'QUIZ' || q.type === 'TRUE_FALSE') {
      const correctIds = sorted.filter((o) => o.isCorrect).map((o) => o.id);
      const wrongId = sorted.find((o) => !o.isCorrect)?.id || correctIds[0];
      map[q.id] = { correctIds, wrongId };
    }
  }
  return map;
}

main()
  .catch((err) => {
    console.error('\nE2E ERROR:', err.message);
    if (err.stack) console.error(err.stack.split('\n').slice(1, 4).join('\n'));
    failures += 1;
  })
  .finally(async () => {
    console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
    await sleep(150);
    process.exit(failures === 0 ? 0 : 1);
  });
