'use client'

import { useApolloClient } from '@apollo/client'
import {
 Button, InputHooks, Skeleton, ToggleSwitch
} from 'pkg-components'
import {
 useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '@/context/Context'

import { useAccess } from '../../../context/AccessContext'
import { ChannelNotice } from './ChannelNotice'
import {
 type NoticeSettings, type NoticeStage, SET_NOTICES_ENABLED, type SettingsPayload, UPDATE_NOTICE_STAGE
} from './graphql'
import { insertAt, previewOf } from './model'
import { Bubble } from './SendNoticeModal'
import styles from './styles.module.css'
import { useOrderNoticesContext } from './useOrderNotices'

/** Pestaña «Avisos»: interruptor general, etapas que avisan y su mensaje. */
export function NoticesPanel () {
  const client = useApolloClient()
  const { settings: loaded, channel, refreshSettings, refreshChannel } = useOrderNoticesContext()
  const { can, canOperation } = useAccess()
  const { sendNotification } = useContext(Context)
  const [saved, setSaved] = useState<NoticeSettings | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const settings = saved ?? loaded
  const canEdit = canOperation('setOrderNotificationsEnabled') && can('whatsapp', 'update')

  useEffect(() => { void refreshSettings(); void refreshChannel() }, [refreshSettings, refreshChannel])
  useEffect(() => { setSaved(null) }, [loaded])

  const save = async (key: string, run: () => Promise<SettingsPayload>): Promise<string | null> => {
    setSaving(key)
    try {
      const result = await run()
      if (!result.success) { return result.message }
      setSaved(result.settings)
      void refreshSettings()

      return null
    } catch (error) {
      return error instanceof Error && error.message ? error.message : 'No se guardó. Intenta nuevamente.'
    } finally { setSaving(null) }
  }
  const report = (problem: string | null) => {
    if (problem) { sendNotification({ title: 'No se guardó', description: problem, backgroundColor: 'error' }) }
  }
  const setEnabled = async (enabled: boolean) => report(await save('all', async () =>
    (await client.mutate<{ setOrderNotificationsEnabled: SettingsPayload }>({ mutation: SET_NOTICES_ENABLED, variables: { enabled } })).data!.setOrderNotificationsEnabled))
  const updateStage = (statusId: string, change: { enabled?: boolean, template?: string }) => save(statusId, async () =>
    (await client.mutate<{ updateOrderNotificationStage: SettingsPayload }>({ mutation: UPDATE_NOTICE_STAGE, variables: { statusId, ...change } })).data!.updateOrderNotificationStage)

  if (!settings) { return <div className={styles.panel} aria-busy="true"><Skeleton height={56} /><Skeleton height={160} /></div> }

  return (
    <div className={styles.panel}>
      <div className={styles.master}>
        <div className={styles.masterText}>
          <strong>Avisar a tus clientes por WhatsApp</strong>
          <p className={styles.muted}>Al mover un pedido, el cliente recibe un mensaje sobre su estado. Siempre puedes evitar un aviso puntual.</p>
        </div>
        <ToggleSwitch ariaLabel="Avisar a tus clientes por WhatsApp" successColor="green" checked={settings.enabled} disabled={!canEdit || saving !== null} onChange={checked => { void setEnabled(checked) }} />
      </div>
      {settings.enabled && <ChannelNotice channel={channel} />}
      {!canEdit && <p className={styles.muted} role="note">Tu rol puede ver esta configuración, pero no cambiarla.</p>}

      <ul className={styles.stages} aria-label="Etapas que avisan al cliente" data-off={!settings.enabled}>
        {settings.stages.map(stage => (
          <li key={stage.statusId} className={styles.stage}>
            <div className={styles.stageRow}>
              <ToggleSwitch size="small" successColor="green" ariaLabel={`Avisar al entrar a ${stage.name}`} checked={stage.enabled} disabled={!canEdit || saving !== null} onChange={enabled => { void updateStage(stage.statusId, { enabled }).then(report) }} />
              <div className={styles.stageText}>
                <strong>{stage.name}</strong>
                {editing !== stage.statusId && <span className={styles.excerpt}>{previewOf(stage.template, settings.variables, stage.name)}</span>}
              </div>
              {canEdit && editing !== stage.statusId && (
                <button type="button" className={styles.action} aria-label={`Editar mensaje de ${stage.name}`} onClick={() => setEditing(stage.statusId)}>Editar</button>
              )}
            </div>
            {editing === stage.statusId && (
              <TemplateEditor
                stage={stage}
                settings={settings}
                saving={saving === stage.statusId}
                onCancel={() => setEditing(null)}
                onSave={async template => {
                  const problem = await updateStage(stage.statusId, { template })
                  if (problem === null) { setEditing(null) }

                  return problem
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {!settings.enabled && <p className={styles.muted}>Los avisos están desactivados: tus etapas y mensajes quedan guardados.</p>}
    </div>
  )
}

function TemplateEditor ({ stage, settings, saving, onSave, onCancel }: {
  stage: NoticeStage, settings: NoticeSettings, saving: boolean, onSave: (template: string) => Promise<string | null>, onCancel: () => void
}) {
  const [text, setText] = useState(stage.template)
  const [error, setError] = useState<string | null>(null)
  const field = useRef<HTMLInputElement | HTMLTextAreaElement>(null)
  const fieldId = useId()
  const change = (value: string) => { setText(value); setError(null) }
  // El cursor empieza al final: un dato insertado sin tocar el texto se agrega, no lo encabeza.
  useEffect(() => { field.current?.setSelectionRange(field.current.value.length, field.current.value.length) }, [])

  const insert = (key: string) => {
    const element = field.current
    const next = insertAt(text, `{${key}}`, element?.selectionStart ?? text.length, element?.selectionEnd ?? text.length)
    change(next.text)
    window.requestAnimationFrame(() => {
      element?.focus()
      element?.setSelectionRange(next.caret, next.caret)
    })
  }
  const submit = async () => { setError(await onSave(text)) }

  return (
    <div className={styles.editor}>
      <InputHooks
        ref={field}
        as="textarea"
        autoFocus
        id={fieldId}
        maxLength={settings.maxLength}
        name="notice-template"
        onChange={event => change(event.target.value)}
        rows={4}
        title={`Mensaje al entrar a ${stage.name}`}
        value={text}
      />
      <div className={styles.variables} role="group" aria-label="Insertar datos del pedido">
        {settings.variables.map(variable => (
          <button key={variable.key} type="button" className={styles.variable} onClick={() => insert(variable.key)}>+ {variable.label}</button>
        ))}
        <span className={styles.counter}>{text.length}/{settings.maxLength}</span>
      </div>
      {error && <p className={styles.problem} role="alert">{error}</p>}
      {text.trim() && <Bubble text={previewOf(text, settings.variables, stage.name)} />}
      <div className={styles.footer}>
        {text !== stage.defaultTemplate && <button type="button" className={`${styles.link} ${styles.restore}`} onClick={() => change(stage.defaultTemplate)}>Usar mensaje sugerido</button>}
        <Button type="button" disabled={saving} onClick={onCancel}>Cancelar</Button>
        <Button type="button" primary disabled={saving || !text.trim() || text === stage.template} loading={saving} onClick={() => { void submit() }}>Guardar</Button>
      </div>
    </div>
  )
}
