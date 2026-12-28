import { v } from 'convex/values'
import type { Infer } from 'convex/values'
import { mutation, query } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { syncSecretArg, touchSyncState } from './lib'
import { requireSyncSecret } from './auth'
import { nutritionDayFields } from './validators'

const record = v.object(nutritionDayFields)
type NutritionRecord = Infer<typeof record>

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** The whole table, oldest day first. Small (one row per day), so there is no cursor. */
export const pull = query({
  args: syncSecretArg,
  handler: async (ctx, { syncSecret }) => {
    requireSyncSecret(ctx, syncSecret)
    const docs = await ctx.db.query('nutritionDaily').withIndex('by_key').collect()
    return docs.map((doc) => {
      // Only the contract fields leave the server: drop Convex's own and the index key.
      const day: Partial<typeof doc> = { ...doc }
      delete day._id
      delete day._creationTime
      delete day.key
      return day
    })
  },
})

/** Everything a day holds except when it was written, in a stable shape for comparison. */
function content(day: NutritionRecord | Doc<'nutritionDaily'>): string {
  return JSON.stringify([
    day.date,
    day.kcal,
    day.proteinG ?? null,
    day.carbsG ?? null,
    day.fatG ?? null,
    day.meals.map((m) => [m.time, m.name, m.kcal, m.proteinG ?? null]),
  ])
}

/**
 * Makes the stored days in the inclusive range `from`..`to` exactly `records`: a stored day the
 * records do not have is deleted (the meals were removed at the source), a changed day is
 * replaced, an unchanged day is not rewritten (its `updatedAt` stays). Days outside the range
 * are never touched. A record outside the range, a repeated date or a malformed range rejects
 * the whole call before anything is written.
 */
export const replaceRange = mutation({
  args: { from: v.string(), to: v.string(), records: v.array(record), ...syncSecretArg },
  handler: async (ctx, { from, to, records, syncSecret }) => {
    requireSyncSecret(ctx, syncSecret)
    if (!ISO_DATE.test(from) || !ISO_DATE.test(to) || from > to) {
      throw new Error(`invalid range ${from}..${to}`)
    }
    const incoming = new Map<string, NutritionRecord>()
    for (const rec of records) {
      if (!ISO_DATE.test(rec.date) || rec.date < from || rec.date > to) {
        throw new Error(`record ${rec.date} is outside ${from}..${to}`)
      }
      if (incoming.has(rec.date)) throw new Error(`record ${rec.date} appears twice`)
      incoming.set(rec.date, rec)
    }

    const stored = await ctx.db
      .query('nutritionDaily')
      .withIndex('by_key', (q) => q.gte('key', from).lte('key', to))
      .collect()
    const updatedAt = new Date().toISOString()
    const result = { inserted: 0, updated: 0, deleted: 0, unchanged: 0 }

    for (const doc of stored) {
      const rec = incoming.get(doc.key)
      if (!rec) {
        await ctx.db.delete(doc._id)
        result.deleted++
      } else if (content(rec) === content(doc)) {
        result.unchanged++
      } else {
        await ctx.db.replace(doc._id, { key: rec.date, ...rec, updatedAt })
        result.updated++
      }
      incoming.delete(doc.key)
    }
    for (const rec of incoming.values()) {
      await ctx.db.insert('nutritionDaily', { key: rec.date, ...rec, updatedAt })
      result.inserted++
    }
    if (result.inserted + result.updated + result.deleted > 0) {
      await touchSyncState(ctx, 'nutritionDaily', updatedAt)
    }
    return result
  },
})
