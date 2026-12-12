// core/core.test.ts — OWNER: Lead. Proves the kernel guarantees the other modules rely on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './boot.ts';
import { acct, balanceOf, post, verifyIntegrity } from './ledger.ts';
import { getDb, tx } from './db.ts';
import { audit, verifyAuditChain } from './audit.ts';
import { redact, redactString } from './logger.ts';
import { encrypt, decrypt, totpNewSecret, totpCode, totpVerify, hashPassword, verifyPassword } from './crypto.ts';
import { idempotent } from './http.ts';
import { cfg, setConfig } from './config.ts';

test('ledger: exactly once, balanced, segregated, append-only', async () => {
  const b = await boot({ dbPath: ':memory:', modules: [], startJobs: false });
  const dep = () => post({ idempotencyKey: 'dep:1', kind: 'deposit', lines: [
    { account: acct.pspClearing('USD'), amountMinor: 10000 }, { account: acct.wallet('U1', 'USD'), amountMinor: -10000 }] });
  assert.equal(dep().duplicate, false);
  assert.equal(dep().duplicate, true);                       // retried: not booked twice
  assert.equal(balanceOf(acct.wallet('U1', 'USD')), 10000);
  // client loses 25.00 to the firm: crosses domains → automatic settlement lines keep each domain balanced
  getDb().exec("INSERT INTO trading_accounts (id,user_id,type,currency,leverage,created_at) VALUES ('A1','U1','standard','USD',30,0)");
  post({ idempotencyKey: 'tr:1', kind: 'transfer', lines: [{ account: acct.wallet('U1', 'USD'), amountMinor: 10000 }, { account: acct.trading('A1'), amountMinor: -10000 }] });
  post({ idempotencyKey: 'pnl:1', kind: 'trade_pnl', lines: [{ account: acct.trading('A1'), amountMinor: 2500 }, { account: acct.tradingPnl('USD'), amountMinor: -2500 }] });
  assert.equal(balanceOf(acct.trading('A1')), 7500);
  assert.equal(balanceOf(acct.tradingPnl('USD')), 2500);
  const rep = verifyIntegrity();
  assert.deepEqual(rep.problems, []);
  assert.equal(rep.segregation[0].clientLiabilitiesMinor, 7500);
  // overdraft guard
  assert.throws(() => post({ idempotencyKey: 'wd:1', kind: 'withdrawal', noOverdraft: [acct.wallet('U1', 'USD')],
    lines: [{ account: acct.wallet('U1', 'USD'), amountMinor: 1 }, { account: acct.clientBank('USD'), amountMinor: -1 }] }), /Insufficient/);
  // unbalanced
  assert.throws(() => post({ idempotencyKey: 'bad', kind: 'x', lines: [{ account: acct.wallet('U1', 'USD'), amountMinor: 5 }, { account: acct.clientBank('USD'), amountMinor: -4 }] }), /balance/);
  // append-only
  assert.throws(() => getDb().exec('UPDATE ledger_lines SET amount_minor = 1'), /append-only/);
  assert.throws(() => getDb().exec('DELETE FROM ledger_entries'), /append-only/);
  // rollback of an outer transaction leaves a consistent chain
  assert.throws(() => tx(() => { post({ idempotencyKey: 'rb:1', kind: 'deposit', lines: [{ account: acct.pspClearing('EUR'), amountMinor: 5 }, { account: acct.wallet('U9', 'EUR'), amountMinor: -5 }] }); throw new Error('boom'); }));
  post({ idempotencyKey: 'rb:2', kind: 'deposit', lines: [{ account: acct.pspClearing('EUR'), amountMinor: 5 }, { account: acct.wallet('U9', 'EUR'), amountMinor: -5 }] });
  assert.equal(verifyIntegrity().ok, true);
  await b.stop();
});

test('audit chain, redaction, crypto, idempotent requests, config audit', async () => {
  const b = await boot({ dbPath: ':memory:', modules: [], startJobs: false });
  audit({ action: 'test.a', details: { cardNumber: '4242424242424242', note: 'iban AE070331234567890123456 pan 4242 4242 4242 4242', amount: 5 } });
  audit({ action: 'test.b' });
  assert.equal(verifyAuditChain().ok, true);
  const row = getDb().prepare('SELECT details_json FROM audit_log WHERE action = ?').get('test.a') as any;
  assert.ok(!row.details_json.includes('4242'));
  assert.ok(!row.details_json.includes('AE07'));
  assert.equal((redact({ password: 'x', nested: { iban: 'y', ok: 1 } }) as any).nested.iban, '[REDACTED]');
  assert.ok(!redactString('card 5555-5555-5555-4444 end').includes('5555'));
  assert.equal(decrypt(encrypt('سرّي secret')), 'سرّي secret');
  const s = totpNewSecret(); assert.equal(totpVerify(s, totpCode(s)), true); assert.equal(totpVerify(s, '000000') && totpCode(s) !== '000000', false);
  assert.equal(verifyPassword('pw-12345', hashPassword('pw-12345')), true);
  let n = 0;
  const r1 = idempotent('t', 'key-12345', { a: 1 }, () => ({ n: ++n }));
  const r2 = idempotent('t', 'key-12345', { a: 1 }, () => ({ n: ++n }));
  assert.deepEqual([r1.result.n, r2.result.n, r2.replayed, n], [1, 1, true, 1]);
  assert.throws(() => idempotent('t', 'key-12345', { a: 2 }, () => 1), /different request/);
  const admin = { id: 'S1', role: 'admin' as const, email: 'a@x', lang: 'en' as const };
  setConfig('risk.stopOutLevelPct', 40, admin);
  assert.equal(cfg().risk.stopOutLevelPct, 40);
  assert.throws(() => setConfig('risk.stopOutLevelPct', 40, { ...admin, role: 'support' }), /role/);
  const res = await b.app.inject({ url: '/api/public/config' });
  assert.equal(res.json().legal.regulatorName, '[REGULATOR NAME]');
  await b.stop();
});
