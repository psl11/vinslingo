import { fetchAllPages } from '../fetchAllPages';

const server = (n: number) => {
  const all = Array.from({ length: n }, (_, i) => i);
  return jest.fn(async (from: number, to: number) => ({ data: all.slice(from, to + 1), error: null }));
};

describe('fetchAllPages', () => {
  it.each([[0, 1], [999, 1], [1000, 2], [1200, 2], [2684, 3]])(
    'trae las %i filas en %i peticiones, sin repetir ni perder', async (n, calls) => {
      const fetchPage = server(n);
      const rows = await fetchAllPages(fetchPage);
      expect(new Set(rows).size).toBe(n);
      expect(rows).toHaveLength(n);
      expect(fetchPage).toHaveBeenCalledTimes(calls);
    }
  );

  it('si falla una página lanza el error en vez de devolver datos a medias', async () => {
    const ok = server(1500);
    const fetchPage = (from: number, to: number) =>
      from === 0 ? ok(from, to) : Promise.resolve({ data: null, error: new Error('red') });
    await expect(fetchAllPages(fetchPage)).rejects.toThrow('red');
  });
});
