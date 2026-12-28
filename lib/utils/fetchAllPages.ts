// PostgREST devuelve como mucho 1000 filas por petición, sin avisar de que hay
// más. Este helper pide páginas hasta agotarlas. Es todo o nada: si una página
// falla lanza el error, para que nadie trabaje con datos a medias.
export const PAGE_SIZE = 1000;

export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (data) rows.push(...data);
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}
