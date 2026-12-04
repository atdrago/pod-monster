import { metadata } from './layout';

describe('RootLayout', () => {
  it('should give each page the address of the site as the base of its URL tags', () => {
    expect(String(metadata.metadataBase)).toBe('https://pod.monster/');
  });
});
