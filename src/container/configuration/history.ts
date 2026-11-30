import type {
  ChangeHistoryEntry,
  ChangeHistoryKind,
  SettingsFieldSchema,
  SettingsSectionSchema
} from 'pkg-components'

export interface RawConfigurationEvent {
  id: string
  key: string
  eventType: string
  previousValue?: unknown
  newValue?: unknown
  createdAt?: string | null
}

const KIND: Record<string, ChangeHistoryKind> = {
  CREATED: 'created',
  UPDATED: 'updated',
  RESET: 'reset',
  DELETED: 'reset'
}

/** Human-readable value of a setting, using the same schema as the form. */
export const formatSettingValue = (field: SettingsFieldSchema | undefined, value: unknown): string => {
  if (value === null || value === undefined || value === '') {return '—'}
  if (typeof value === 'boolean') {return value ? 'Sí' : 'No'}
  const option = field?.options?.find(item => item.value === String(value))
  if (option) {return option.label}
  const text = String(value)
  const trimmed = text.length > 60 ? `${text.slice(0, 57)}…` : text
  return field?.suffix ? `${trimmed} ${field.suffix}` : trimmed
}

/** Maps backend events to ChangeHistory entries; unknown keys are skipped. */
export const toHistoryEntries = (
  events: readonly RawConfigurationEvent[],
  sections: readonly SettingsSectionSchema[]
): ChangeHistoryEntry[] => {
  const index = new Map<string, { field: SettingsFieldSchema, group: string }>()
  for (const section of sections) {
    for (const field of section.fields) {index.set(field.key, { field, group: section.title })}
  }

  return events.flatMap(event => {
    const meta = index.get(event.key)
    const kind = KIND[event.eventType]
    if (!meta || !kind || !event.createdAt) {return []}
    return [{
      id: event.id,
      label: meta.field.label,
      group: meta.group,
      kind,
      from: kind === 'updated' ? formatSettingValue(meta.field, event.previousValue) : undefined,
      to: formatSettingValue(meta.field, event.newValue),
      at: event.createdAt
    }]
  })
}
