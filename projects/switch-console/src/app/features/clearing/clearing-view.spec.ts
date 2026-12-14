import { ClearingFile, ClearingTrigger } from '@cartati/shared/api/switch';
import { clearingFileName, downloadText, newestFirst, shortChecksum, toRunRequest, todayUtc } from './clearing-view';

const file = (overrides: Partial<ClearingFile>): ClearingFile => ({
  fileId: 'f1',
  issuerId: 'BANK_C',
  businessDate: '2026-12-14',
  sequence: 2,
  trigger: ClearingTrigger.MANUAL,
  periodStart: '2026-12-13T23:00:00Z',
  periodEnd: '2026-12-14T12:00:00Z',
  lineCount: 3,
  captureCount: 2,
  captureTotal: 9000,
  refundCount: 1,
  refundTotal: 1000,
  netAmount: 8000,
  checksum: 'a'.repeat(64),
  generatedAt: '2026-12-14T12:00:00Z',
  ...overrides,
});

describe('compensation', () => {
  it('builds_a_manual_run_request_with_optional_day_and_issuer', () => {
    expect(toRunRequest('', '')).toEqual({});
    expect(toRunRequest('2026-12-14', ' BANK_C ')).toEqual({ businessDate: '2026-12-14', issuerId: 'BANK_C' });
    expect(toRunRequest('14/12/2026', 'BANK C')).toEqual({});
  });

  it('names_the_csv_after_issuer_day_and_sequence', () => {
    expect(clearingFileName(file({}))).toBe('compensation-BANK_C-2026-12-14-2.csv');
    expect(clearingFileName(file({ issuerId: '../x' }))).toBe('compensation-___x-2026-12-14-2.csv');
  });

  it('sorts_files_newest_first_without_mutating_the_input', () => {
    const older = file({ fileId: 'old', generatedAt: '2026-12-13T23:01:00Z' });
    const newer = file({ fileId: 'new', generatedAt: '2026-12-14T09:00:00Z' });
    const input = [older, newer];
    expect(newestFirst(input).map((f) => f.fileId)).toEqual(['new', 'old']);
    expect(input[0]).toBe(older);
  });

  it('shortens_the_checksum_for_display', () => {
    expect(shortChecksum('0123456789abcdef0123456789abcdef')).toBe('01234567…89abcdef');
    expect(shortChecksum('abc')).toBe('abc');
  });

  it('gives_the_utc_day', () => {
    expect(todayUtc(new Date('2026-12-14T23:30:00Z'))).toBe('2026-12-14');
  });

  it('downloads_the_csv_through_a_temporary_blob_link', () => {
    const create = jest.fn(() => 'blob:csv');
    const revoke = jest.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: HTMLAnchorElement[] = [];
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    jest.useFakeTimers();
    downloadText('H;f1\n', 'compensation.csv');
    jest.runAllTimers();
    jest.useRealTimers();
    expect(clicked[0].download).toBe('compensation.csv');
    expect(document.body.contains(clicked[0])).toBe(false);
    expect(revoke).toHaveBeenCalledWith('blob:csv');
  });
});
