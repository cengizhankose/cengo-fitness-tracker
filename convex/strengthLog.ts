import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { strengthLogFields } from './validators'
import { touchSyncState, syncSecretArg } from './lib'
import { requireSyncSecret } from './auth'

export const pull = query({
  args: { updatedSince: v.optional(v.string()), ...syncSecretArg },
  handler: async (ctx, { updatedSince, syncSecret }) => {
    requireSyncSecret(ctx, syncSecret)
    const docs = await ctx.db
      .query('strengthLog')
      .withIndex('by_updatedAt', (q) =>
        updatedSince ? q.gt('updatedAt', updatedSince) : q,
      )
      .collect()
    return docs.map(
      ({
        id,
        date,
        exerciseName,
        sets,
        sessionId,
        progressionNote,
        splitFromSuperset,
        lightened,
        createdAt,
        updatedAt,
      }) => ({
        id,
        date,
        exerciseName,
        sets,
        sessionId,
        progressionNote,
        splitFromSuperset,
        lightened,
        createdAt,
        updatedAt,
      }),
    )
  },
})

export const upsertBatch = mutation({
  args: { records: v.array(v.object(strengthLogFields)), ...syncSecretArg },
  handler: async (ctx, { records, syncSecret }) => {
    requireSyncSecret(ctx, syncSecret)
    let latest: string | undefined
    for (const rec of records) {
      const existing = await ctx.db
        .query('strengthLog')
        .withIndex('by_key', (q) => q.eq('key', rec.id))
        .unique()
      if (existing) {
        await ctx.db.patch(existing._id, rec)
      } else {
        await ctx.db.insert('strengthLog', { key: rec.id, ...rec })
      }
      if (!latest || rec.updatedAt > latest) latest = rec.updatedAt
    }
    if (latest) await touchSyncState(ctx, 'strengthLog', latest)
  },
})
