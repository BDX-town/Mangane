import { getExplorerUrl } from '../block_explorer';

describe('getExplorerUrl()', () => {
  const address = 'nano_3t6k35gi95xu6tergt6p69ck76ogmitsa8mnijtpxm9fkcm736xtoncuohr3';
  const expected = `https://nanexplorer.com/nano/account/${address}`;

  it('links a Nano address under the "nano" ticker', () => {
    expect(getExplorerUrl('nano', address)).toEqual(expected);
  });

  it('links a Nano address under the "xno" ticker', () => {
    expect(getExplorerUrl('xno', address)).toEqual(expected);
  });

  it('returns null for an unknown ticker', () => {
    expect(getExplorerUrl('unknown', address)).toBeNull();
  });
});
