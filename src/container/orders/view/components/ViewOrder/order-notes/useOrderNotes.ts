'use client'
import { gql, useApolloClient } from '@apollo/client'
import {
  useCallback, useEffect, useRef, useState
} from 'react'

export const ORDER_NOTE_MAX_LENGTH = 240

export interface OrderNoteItem {
  id: string
  body: string
  authorId: string
  authorName: string
  createdAt: string
}

const NOTE_FIELDS = 'id body authorId authorName createdAt'
const GET_ORDER_NOTES = gql`query getOrderNotes($pCodeRef: String!) { getOrderNotes(pCodeRef: $pCodeRef) { success message code notes { ${NOTE_FIELDS} } } }`
const ADD_ORDER_NOTE = gql`mutation addOrderNote($pCodeRef: String!, $body: String!, $requestId: String!) { addOrderNote(pCodeRef: $pCodeRef, body: $body, requestId: $requestId) { success message code note { ${NOTE_FIELDS} } } }`

type LoadState = 'loading' | 'ready' | 'error'

const newRequestId = (): string =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`)

/** Notes of one order: append-only, each with its author. */
export function useOrderNotes(orderCode: string) {
  const client = useApolloClient()
  const [notes, setNotes] = useState<OrderNoteItem[]>([])
  const [state, setState] = useState<LoadState>('loading')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lock = useRef(false)
  // Same key while the same text is being retried: a repeated submit cannot create a duplicate.
  const pending = useRef<{ body: string, requestId: string } | null>(null)
  const generation = useRef(0)

  const load = useCallback(async () => {
    if (!orderCode) { setNotes([]); setState('ready'); return }
    const version = ++generation.current
    setState('loading')
    try {
      const { data, error: failure } = await client.query<{ getOrderNotes: { success: boolean, notes: OrderNoteItem[] } }>({
        query: GET_ORDER_NOTES, variables: { pCodeRef: orderCode }, fetchPolicy: 'no-cache'
      })
      if (version !== generation.current) {return}
      if (failure || !data?.getOrderNotes?.success) { setState('error'); return }
      setNotes(data.getOrderNotes.notes)
      setState('ready')
    } catch {
      if (version === generation.current) {setState('error')}
    }
  }, [client, orderCode])

  // Invalidates in-flight loads on unmount or order change (a counter, not a DOM node).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); return () => { generation.current++ } }, [load])

  const add = useCallback(async (raw: string): Promise<boolean> => {
    const body = raw.trim()
    if (!body || lock.current || !orderCode) {return false}
    lock.current = true
    setSaving(true)
    setError(null)
    if (pending.current?.body !== body) {pending.current = { body, requestId: newRequestId() }}
    try {
      const { data } = await client.mutate<{ addOrderNote: { success: boolean, message?: string, note?: OrderNoteItem } }>({
        mutation: ADD_ORDER_NOTE, variables: { pCodeRef: orderCode, body, requestId: pending.current.requestId }
      })
      const result = data?.addOrderNote
      if (!result?.success || !result.note) {
        setError(result?.message || 'No se pudo guardar la nota. Vuelve a intentarlo.')
        return false
      }
      const note = result.note
      pending.current = null
      setNotes(previous => (previous.some(item => item.id === note.id) ? previous : [note, ...previous]))
      return true
    } catch {
      setError('No se pudo guardar la nota. Vuelve a intentarlo.')
      return false
    } finally {
      lock.current = false
      setSaving(false)
    }
  }, [client, orderCode])

  return {
    notes, state, saving, error, add, reload: load
  }
}
