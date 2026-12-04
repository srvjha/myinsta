import type { DmAutomation } from '@/lib/db/schema';
import {
  EMPTY_DRAFT,
  type AutomationDraft,
  type MatchType,
  type TargetMode,
  type TriggerType,
} from '@/lib/automations/kinds';

/**
 * A stored rule, back in the shape the builder edits.
 *
 * Rows written before the sequence existed have nulls where the builder wants
 * strings, so every field falls back to the same defaults a new draft gets —
 * an old rule opens as a complete form rather than a half-empty one.
 */
export function draftFromRow(row: DmAutomation): AutomationDraft {
  const keywords = (row.keywords?.length ? row.keywords : [row.keyword]).filter(Boolean);
  const mediaIds = row.mediaIds?.length ? row.mediaIds : row.mediaId ? [row.mediaId] : [];

  return {
    name: row.name,
    triggerType: (row.triggerType as TriggerType) ?? 'comment',
    targetMode: (row.targetMode as TargetMode) ?? (mediaIds.length > 0 ? 'specific' : 'all'),
    mediaIds,
    keywords,
    matchType: (row.matchType as MatchType) ?? 'contains',
    openingEnabled: row.openingEnabled,
    openingText: row.openingText ?? EMPTY_DRAFT.openingText,
    openingButton: row.openingButton ?? EMPTY_DRAFT.openingButton,
    dmText: row.dmText,
    dmVariants: row.dmVariants ?? [],
    link: row.link ?? '',
    requireFollow: row.requireFollow,
    followPrompt: row.followPrompt ?? EMPTY_DRAFT.followPrompt,
    publicReply: row.publicReply ?? '',
    followUpEnabled: row.followUpEnabled,
    followUpText: row.followUpText ?? EMPTY_DRAFT.followUpText,
    followUpHours: row.followUpHours,
    dailyCap: row.dailyCap,
  };
}
