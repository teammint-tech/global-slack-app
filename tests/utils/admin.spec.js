import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { isAdmin } from '../../utils/admin.js';

describe('isAdmin', () => {
  const saved = process.env.ADMIN_EMAILS;
  afterEach(() => {
    if (saved === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = saved;
  });

  it('reads the comma-separated ADMIN_EMAILS list, trimming spaces', () => {
    process.env.ADMIN_EMAILS = 'x@team-mint.io, admin@team-mint.io';
    assert.strictEqual(isAdmin('admin@team-mint.io'), true);
    assert.strictEqual(isAdmin('other@team-mint.io'), false);
  });

  it('is false when the list is unset or the email is missing', () => {
    delete process.env.ADMIN_EMAILS;
    assert.strictEqual(isAdmin('admin@team-mint.io'), false);
    process.env.ADMIN_EMAILS = 'admin@team-mint.io';
    assert.strictEqual(isAdmin(undefined), false);
    assert.strictEqual(isAdmin(''), false);
  });
});
