import { createQueue } from '../queue';

const tick = () => new Promise((r) => setTimeout(r, 5));

describe('createQueue', () => {
  it('no solapa tareas y respeta el orden', async () => {
    const enqueue = createQueue();
    const log: string[] = [];
    const task = (n: string) => async () => {
      log.push(`ini ${n}`);
      await tick();
      log.push(`fin ${n}`);
      return n;
    };
    expect(await Promise.all([enqueue(task('a')), enqueue(task('b'))])).toEqual(['a', 'b']);
    expect(log).toEqual(['ini a', 'fin a', 'ini b', 'fin b']);
  });

  it('un fallo llega a quien lo pidió y no bloquea la cola', async () => {
    const enqueue = createQueue();
    const bad = enqueue(async () => { throw new Error('x'); });
    const good = enqueue(async () => 1);
    await expect(bad).rejects.toThrow('x');
    await expect(good).resolves.toBe(1);
  });
});
