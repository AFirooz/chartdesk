import { describe, expect, it } from 'vitest';
import { browserAdditions, checkWorkspaceFile } from './storage';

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
