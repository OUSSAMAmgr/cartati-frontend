import { NEW_PASSWORD_PATTERN } from './change-password-page.component';
import { safeReturnUrl } from './login-page.component';

describe('connexion du commerçant', () => {
  it('returns_only_to_internal_urls_after_login', () => {
    expect(safeReturnUrl('/merchant?status=AUTORISEE')).toBe('/merchant?status=AUTORISEE');
    expect(safeReturnUrl(undefined)).toBe('/terminal');
    expect(safeReturnUrl('https://evil.example')).toBe('/terminal');
    expect(safeReturnUrl('//evil.example')).toBe('/terminal');
    expect(safeReturnUrl('/login')).toBe('/terminal');
  });

  it('applies_the_user_contract_password_rule', () => {
    expect(NEW_PASSWORD_PATTERN.test('Nouveau-2026')).toBe(true);
    expect(NEW_PASSWORD_PATTERN.test('court1A')).toBe(false);
    expect(NEW_PASSWORD_PATTERN.test('sansmajuscule1')).toBe(false);
    expect(NEW_PASSWORD_PATTERN.test('SANSMINUSCULE1')).toBe(false);
  });
});
