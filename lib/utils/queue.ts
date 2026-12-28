// Ejecuta tareas asíncronas de una en una, en orden de llegada. Que una falle no
// impide que corran las siguientes.
export function createQueue() {
  let last: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = last.then(task, task);
    last = run.catch(() => undefined);
    return run;
  };
}
