/**
 * Supabase returns at most 1,000 rows per request, whatever limit is asked for. Totals and reports must
 * read every row, so fetch page by page. `query` must build a fresh, stably ordered query for each page.
 */
export async function allRows<T = Record<string, any>>(
  query: () => { range: (from: number, to: number) => PromiseLike<{ data: unknown; error: any }> },
  max = 50000,
): Promise<{ data: T[]; error: any }> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) return { data: out, error };
    const page = (data || []) as T[];
    out.push(...page);
    if (page.length < 1000) break;
  }
  return { data: out, error: null };
}
