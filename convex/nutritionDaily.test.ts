import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pull, replaceRange } from './nutritionDaily'
import { get as syncStateGet } from './syncState'

/**
 * Same approach as activities.test.ts: fake just the `ctx.db` surface nutritionDaily.ts and
 * syncState.ts call — query().withIndex() with eq/gte/lte, collect()/unique(), insert(),
 * replace(), delete() — and invoke each registered function's `._handler` directly.
 */
type Op = 'eq' | 'gte' | 'lte'
interface FakeQueryBuilder {
  eq(field: string, value: unknown): FakeQueryBuilder
  gte(field: string, value: unknown): FakeQueryBuilder
  lte(field: string, value: unknown): FakeQueryBuilder
}

function makeFakeDb() {
  // The table lives in the id ("<table>_<n>") so no fake-only field leaks into a document.
  type Row = Record<string, unknown> & { _id: string }
  const rows: Row[] = []
  let counter = 0
  const writes: string[] = []

  return {
    rows,
    writes,
    query(table: string) {
      return {
        withIndex(_index: string, cb?: (q: FakeQueryBuilder) => FakeQueryBuilder) {
          const filters: Array<{ field: string; op: Op; value: unknown }> = []
          const qb: FakeQueryBuilder = {
            eq: (field, value) => (filters.push({ field, op: 'eq', value }), qb),
            gte: (field, value) => (filters.push({ field, op: 'gte', value }), qb),
            lte: (field, value) => (filters.push({ field, op: 'lte', value }), qb),
          }
          cb?.(qb)
          const matched = rows
            .filter((r) => r._id.startsWith(`${table}_`))
            .filter((r) =>
              filters.every(({ field, op, value }) => {
                const v = r[field] as string
                return op === 'eq' ? v === value : op === 'gte' ? v >= (value as string) : v <= (value as string)
              }),
            )
            .sort((a, b) => String(a.key ?? '').localeCompare(String(b.key ?? '')))
          return { collect: async () => matched, unique: async () => matched[0] }
        },
      }
    },
    insert: async (table: string, doc: Record<string, unknown>) => {
      const _id = `${table}_${counter++}`
      rows.push({ _id, ...doc })
      writes.push(`insert ${String(doc.key ?? doc.slice)}`)
      return _id
    },
    replace: async (_id: string, doc: Record<string, unknown>) => {
      const idx = rows.findIndex((r) => r._id === _id)
      rows[idx] = { _id, _creationTime: 0, ...doc }
      writes.push(`replace ${String(doc.key)}`)
    },
    patch: async (_id: string, patch: Record<string, unknown>) => {
      const idx = rows.findIndex((r) => r._id === _id)
      rows[idx] = { ...rows[idx]!, ...patch }
    },
    delete: async (_id: string) => {
      const idx = rows.findIndex((r) => r._id === _id)
      writes.push(`delete ${String(rows[idx]!.key)}`)
      rows.splice(idx, 1)
    },
  }
}

const SECRET = 'test-sync-secret'

const day = (date: string, kcal: number, meals = 2) => ({
  date,
  kcal,
  proteinG: 120,
  meals: Array.from({ length: meals }, (_, i) => ({ time: `1${i}:30`, name: `Meal ${i + 1}`, kcal: kcal / meals })),
})

describe('convex/nutritionDaily', () => {
  const originalSecret = process.env.SYNC_SECRET
  beforeEach(() => {
    process.env.SYNC_SECRET = SECRET
  })
  afterEach(() => {
    process.env.SYNC_SECRET = originalSecret
  })

  async function replace(ctx: { db: ReturnType<typeof makeFakeDb> }, from: string, to: string, records: unknown[]) {
    // @ts-expect-error _handler is attached at registration time, not in the public types
    return replaceRange._handler(ctx, { from, to, records, syncSecret: SECRET })
  }
  async function pulled(ctx: { db: ReturnType<typeof makeFakeDb> }) {
    // @ts-expect-error see above
    return pull._handler(ctx, { syncSecret: SECRET })
  }

  it('rejects a wrong syncSecret', async () => {
    const ctx = { db: makeFakeDb() }
    // @ts-expect-error see above
    await expect(pull._handler(ctx, { syncSecret: 'wrong' })).rejects.toThrow('Unauthorized')
    await expect(
      // @ts-expect-error see above
      replaceRange._handler(ctx, { from: '2026-12-01', to: '2026-12-02', records: [], syncSecret: 'wrong' }),
    ).rejects.toThrow('Unauthorized')
  })

  it('inserts days and pull returns them without the key, with a server updatedAt', async () => {
    const ctx = { db: makeFakeDb() }
    expect(await replace(ctx, '2026-12-01', '2026-12-03', [day('2026-12-02', 2100), day('2026-12-01', 1800)])).toEqual({
      inserted: 2,
      updated: 0,
      deleted: 0,
      unchanged: 0,
    })
    const docs = await pulled(ctx)
    expect(docs.map((d: { date: string }) => d.date)).toEqual(['2026-12-01', '2026-12-02'])
    expect(docs[0]).toEqual({ ...day('2026-12-01', 1800), updatedAt: expect.any(String) })
    expect(docs[0]).not.toHaveProperty('key')
  })

  it('makes the range equal to the records: deletes missing days, replaces changed ones, skips unchanged', async () => {
    const ctx = { db: makeFakeDb() }
    await replace(ctx, '2026-12-01', '2026-12-05', [
      day('2026-12-01', 1800),
      day('2026-12-02', 2100),
      day('2026-12-03', 1500),
    ])
    // Outside the next range: must survive.
    await replace(ctx, '2026-11-20', '2026-11-20', [day('2026-11-20', 2000)])
    ctx.db.writes.length = 0

    const result = await replace(ctx, '2026-12-01', '2026-12-05', [
      day('2026-12-01', 1800), // unchanged
      day('2026-12-03', 1650, 3), // changed
      day('2026-12-05', 900, 1), // new
    ])

    expect(result).toEqual({ inserted: 1, updated: 1, deleted: 1, unchanged: 1 })
    // The unchanged day is not rewritten; the day outside the range is not touched.
    expect(ctx.db.writes).toEqual([
      'delete 2026-12-02',
      'replace 2026-12-03',
      'insert 2026-12-05',
    ])
    const docs = await pulled(ctx)
    expect(docs.map((d: { date: string; kcal: number }) => [d.date, d.kcal])).toEqual([
      ['2026-11-20', 2000],
      ['2026-12-01', 1800],
      ['2026-12-03', 1650],
      ['2026-12-05', 900],
    ])
  })

  it('an empty record list deletes every stored day of the range', async () => {
    const ctx = { db: makeFakeDb() }
    await replace(ctx, '2026-12-01', '2026-12-02', [day('2026-12-01', 1800), day('2026-12-02', 2000)])
    expect(await replace(ctx, '2026-12-01', '2026-12-02', [])).toMatchObject({ deleted: 2 })
    expect(await pulled(ctx)).toEqual([])
  })

  it('rejects a record outside the range or twice, and a bad range, writing nothing', async () => {
    const ctx = { db: makeFakeDb() }
    await expect(replace(ctx, '2026-12-01', '2026-12-02', [day('2026-12-03', 1800)])).rejects.toThrow(
      'record 2026-12-03 is outside 2026-12-01..2026-12-02',
    )
    await expect(
      replace(ctx, '2026-12-01', '2026-12-02', [day('2026-12-01', 1800), day('2026-12-01', 1900)]),
    ).rejects.toThrow('appears twice')
    await expect(replace(ctx, '2026-12-05', '2026-12-01', [])).rejects.toThrow('invalid range')
    expect(ctx.db.rows).toEqual([])
  })

  it('bumps the nutritionDaily syncState only when something changed', async () => {
    const ctx = { db: makeFakeDb() }
    await replace(ctx, '2026-12-01', '2026-12-01', [day('2026-12-01', 1800)])
    // @ts-expect-error see above
    const mark = await syncStateGet._handler(ctx, { slice: 'nutritionDaily', syncSecret: SECRET })
    expect(mark).toEqual(expect.any(String))
    ctx.db.writes.length = 0
    await replace(ctx, '2026-12-01', '2026-12-01', [day('2026-12-01', 1800)])
    expect(ctx.db.writes).toEqual([])
  })
})
