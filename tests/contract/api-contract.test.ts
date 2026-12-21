import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createKrikbuzzServer, type ServerBundle } from '../../server/src/app.js';
import { config } from '../../server/src/config.js';
import { SqliteRepository } from '../../server/src/db/sqlite.js';
import { InMemoryPubSub } from '../../server/src/pubsub/memory.js';

describe('Required API Contract Tests', () => {
  let bundle: ServerBundle;
  let baseUrl: string;
  let fanToken: string;
  let adminToken: string;

  before(async () => {
    const repo = new SqliteRepository(':memory:');
    await repo.init();
    const pubsub = new InMemoryPubSub();
    bundle = await createKrikbuzzServer({
      repo,
      pubsub,
      instanceId: 'contract-node',
      simulatorEnabled: false,
      seedInitialBalls: 3,
    });
    await new Promise<void>((resolve) => bundle.httpServer.listen(0, '127.0.0.1', () => resolve()));
    const { port } = bundle.httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await bundle.close();
  });

  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string };
    assert.equal(body.status, 'ok');
  });

  it('auth signup/login works and prevents role escalation on signup', async () => {
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'virat.fan@example.com',
        password: 'Password123',
        name: 'Virat Fan',
        role: 'admin', // attacker tries to escalate role!
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupBody = (await signupRes.json()) as { token: string; user: { role: string } };
    assert.ok(signupBody.token);
    assert.equal(signupBody.user.role, 'fan'); // MUST be forced to fan!
    fanToken = signupBody.token;

    // Duplicate email -> 409
    const dupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'virat.fan@example.com', password: 'Password123', name: 'Dup' }),
    });
    assert.equal(dupRes.status, 409);

    // Invalid login -> 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'virat.fan@example.com', password: 'WrongPassword' }),
    });
    assert.equal(badLogin.status, 401);

    // Admin login
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
    });
    assert.equal(adminLogin.status, 200);
    const adminBody = (await adminLogin.json()) as { token: string; user: { role: string } };
    assert.equal(adminBody.user.role, 'admin');
    adminToken = adminBody.token;
  });

  it('matches & balls replay contract returns strictly balls after since=<seq>', async () => {
    const matchesRes = await fetch(`${baseUrl}/api/matches`);
    assert.equal(matchesRes.status, 200);
    const matchesBody = (await matchesRes.json()) as { matches: Array<{ id: string }> };
    assert.ok(matchesBody.matches.some((m) => m.id === 'demo'));

    const allRes = await fetch(`${baseUrl}/api/matches/demo/balls?since=0`);
    assert.equal(allRes.status, 200);
    const allBody = (await allRes.json()) as { balls: Array<{ seq: number }> };
    assert.equal(allBody.balls.length, 3);
    assert.deepEqual(
      allBody.balls.map((b) => b.seq),
      [1, 2, 3],
    );

    const sinceRes = await fetch(`${baseUrl}/api/matches/demo/balls?since=1`);
    assert.equal(sinceRes.status, 200);
    const sinceBody = (await sinceRes.json()) as { balls: Array<{ seq: number }> };
    assert.deepEqual(
      sinceBody.balls.map((b) => b.seq),
      [2, 3],
    );
  });

  it('POST /api/matches/:id/simulate is strictly admin-only (401 unauth, 403 fan, 201 admin)', async () => {
    const unauth = await fetch(`${baseUrl}/api/matches/demo/simulate`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    const asFan = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
    });
    assert.equal(asFan.status, 403);

    const asAdmin = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ball', outcome: 'FOUR' }),
    });
    assert.equal(asAdmin.status, 201);
    const body = (await asAdmin.json()) as { ball: { seq: number; runsOffBat: number } };
    assert.equal(body.ball.seq, 4);
    assert.equal(body.ball.runsOffBat, 4);
  });

  it('predictions enforce locking, no double predictions, and live scoring/leaderboard', async () => {
    // Over 1 already started (4 balls bowled) -> locked (409)
    const lockedRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(lockedRes.status, 409);

    // Predict Over 2 -> allowed (201)
    const okRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    assert.equal(okRes.status, 201);

    // Duplicate prediction for same over -> 409
    const dupRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '11+' }),
    });
    assert.equal(dupRes.status, 409);

    // Finish Over 1 deterministically regardless of any random wides/no-balls in seed data
    const stateRes = await fetch(`${baseUrl}/api/matches/demo`);
    const stateBody = (await stateRes.json()) as { scorecard: { legalBalls: number } };
    const remainingInOver1 = 6 - (stateBody.scorecard.legalBalls % 6);
    for (let i = 0; i < remainingInOver1; i++) {
      await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ball', outcome: 'DOT' }),
      });
    }
    // Bowl Over 2 with 6x ONE (= 6 runs -> exact bucket '6-10' = 10 pts!)
    for (let i = 0; i < 6; i++) {
      await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ball', outcome: 'ONE' }),
      });
    }

    const lbRes = await fetch(`${baseUrl}/api/matches/demo/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lbBody = (await lbRes.json()) as {
      leaderboard: Array<{ name: string; points: number; exactHits: number }>;
    };
    assert.equal(lbBody.leaderboard.length, 1);
    assert.equal(lbBody.leaderboard[0].name, 'Virat Fan');
    assert.equal(lbBody.leaderboard[0].points, 10);
    assert.equal(lbBody.leaderboard[0].exactHits, 1);
  });

  it('fan chat blocks abuse with HTTP 422 and enforces 5 msg / 10s rate limit (HTTP 429)', async () => {
    // Abusive message -> 422
    const abuseRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'you are a stupid idiot' }),
    });
    assert.equal(abuseRes.status, 422);

    // Fresh user for exact rate limit test
    const u2Res = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'rl@example.com', password: 'Password123', name: 'RL Fan' }),
    });
    const u2Token = ((await u2Res.json()) as { token: string }).token;

    for (let i = 1; i <= 5; i++) {
      const ok = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${u2Token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: `Cheer number ${i}!` }),
      });
      assert.equal(ok.status, 201);
    }

    const sixth = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${u2Token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Too fast!' }),
    });
    assert.equal(sixth.status, 429);
  });

  it('POST /api/matches/:id/ask returns grounded answers and refuses out-of-scope questions', async () => {
    const okRes = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { answer: string; refused: boolean };
    assert.equal(okBody.refused, false);
    assert.ok(okBody.answer.length > 5);

    const refuseRes = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'What is the captain salary and tomorrow weather?' }),
    });
    assert.equal(refuseRes.status, 200);
    const refuseBody = (await refuseRes.json()) as { answer: string; refused: boolean };
    assert.equal(refuseBody.refused, true);
  });
});
