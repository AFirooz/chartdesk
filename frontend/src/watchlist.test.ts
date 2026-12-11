import { describe, expect, it } from 'vitest';
import {
  addSymbol,
  moveSymbol,
  parseList,
  removeSymbol,
  toggleFlag,
  type ListedSymbol,
} from './watchlist';

const btc: ListedSymbol = { assetClass: 'crypto', symbol: 'BTC/USD' };
const aapl: ListedSymbol = { assetClass: 'equity', symbol: 'AAPL' };
const eur: ListedSymbol = { assetClass: 'fx', symbol: 'EUR/USD' };

describe('symbol list', () => {
  it('adds at the end and never twice', () => {
    const list = addSymbol(addSymbol([], btc), aapl);
    expect(list).toEqual([btc, aapl]);
    expect(addSymbol(list, { ...btc })).toEqual([btc, aapl]);
  });

  it('tells the same symbol in two asset classes apart', () => {
    const odd: ListedSymbol = { assetClass: 'equity', symbol: 'BTC/USD' };
    expect(addSymbol([btc], odd)).toEqual([btc, odd]);
  });

  it('removes one entry', () => {
    expect(removeSymbol([btc, aapl, eur], { ...aapl })).toEqual([btc, eur]);
  });

  it('moves an entry to an index', () => {
    expect(moveSymbol([btc, aapl, eur], 0, 2)).toEqual([aapl, eur, btc]);
    expect(moveSymbol([btc, aapl, eur], 2, 0)).toEqual([eur, btc, aapl]);
    expect(moveSymbol([btc, aapl, eur], 1, 1)).toEqual([btc, aapl, eur]);
    expect(moveSymbol([btc, aapl, eur], 0, 99)).toEqual([aapl, eur, btc]);
    expect(moveSymbol([btc, aapl], 5, 0)).toEqual([btc, aapl]);
  });

  it('keeps only well-formed saved entries, without duplicates', () => {
    const saved = [btc, { assetClass: 'bonds', symbol: 'X' }, { assetClass: 'fx' }, null, 'AAPL', btc, eur];
    expect(parseList(saved)).toEqual([btc, eur]);
    expect(parseList({})).toEqual([]);
  });

  it('flags and unflags one entry, and keeps the flag when saved', () => {
    const flagged = toggleFlag([btc, aapl], { ...aapl });
    expect(flagged).toEqual([btc, { ...aapl, flagged: true }]);
    expect(parseList(JSON.parse(JSON.stringify(flagged)))).toEqual(flagged);
    expect(toggleFlag(flagged, aapl)).toEqual([btc, aapl]);
    expect(parseList([{ ...btc, flagged: 'yes' }])).toEqual([btc]);
  });

});
