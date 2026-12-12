import { describe, expect, it } from 'vitest';
import { ApiError } from './api/client';
import { browserAdditions, checkWorkspaceFile, readProblem } from './storage';

describe('moving browser state into the workspace file', () => {
  it('adds only the keys the file lacks', () => {
    const file = { 'chartdesk.view': { timeframe: '1d' }, 'chartdesk.notes': {} };
    const browser = {
      'chartdesk.view': { timeframe: '1h' },
      'chartdesk.drawings.crypto.BTC/USD': [1],
    };
    expect(browserAdditions(file, browser)).toEqual({ 'chartdesk.drawings.crypto.BTC/USD': [1] });
    expect(browserAdditions({}, {})).toEqual({});
  });
});

describe('import file check', () => {
  it('accepts an exported workspace', () => {
    expect(checkWorkspaceFile({ version: 1, entries: { 'chartdesk.a': 1 } })).toEqual({
      'chartdesk.a': 1,
    });
  });

  it.each([null, { a: 1 }, { version: 2, entries: {} }, { version: 1, entries: [] }, {
    version: 1,
    entries: { other: 1 },
  }])('refuses %j', (file) => {
    expect(() => checkWorkspaceFile(file)).toThrow('Not a chartdesk workspace file.');
  });
});

describe('a saved file that could not be read at the start', () => {
  it('is no problem when the backend runs without one', () => {
    expect(readProblem(new ApiError('not_configured', 'No workspace file is set up.'))).toBeNull();
  });

  it('is reported with the backend\'s reason, which names the backup', () => {
    const reason = 'cannot read workspace.json (bad JSON); fix it or restore workspace.json.bak';
    expect(readProblem(new ApiError('workspace_error', reason))).toBe(reason);
  });

  it('is reported when the backend is down or slow', () => {
    expect(readProblem(new ApiError('offline', 'The backend is not reachable.'))).toBe(
      'The backend is not reachable.',
    );
    expect(readProblem(new DOMException('timed out', 'TimeoutError'))).toBe(
      'The backend did not answer in time.',
    );
  });
});
