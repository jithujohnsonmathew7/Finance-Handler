import { describe, expect, it } from 'vitest';
import { grantsDrive } from './googleAuth';

describe('grantsDrive', () => {
  it('accepts only the full Drive scope', () => {
    expect(grantsDrive('https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive')).toBe(true);
    expect(grantsDrive('https://www.googleapis.com/auth/drive.file')).toBe(false);
    expect(grantsDrive('https://www.googleapis.com/auth/userinfo.email')).toBe(false);
    expect(grantsDrive(undefined)).toBe(false);
  });
});
