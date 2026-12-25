'use client'

import {
 useEffect, 
 useRef, 
 useState 
} from 'react'

export function useDevServerStatus() {
  const [connected, setConnected] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    let ws: WebSocket | null = null
    let stopped = false

    const connect = async () => {
      try {
        const res = await fetch('/api/ws', { cache: 'no-store' })
        const data = await res.json()
        if (!data.port) {
          attemptReconnect()
          return
        }

        // Same host the page was opened from (LAN devices included); the port
        // is OS-assigned on every launch, so it is read from /api/ws each time.
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
        const authority = data.sameOrigin ? window.location.host : `${window.location.hostname}:${data.port}`
        if (stopped) {return}
        const socket = new WebSocket(`${protocol}//${authority}${data.path ?? ''}`)
        ws = socket
        wsRef.current = socket

        socket.onopen = () => {
          setConnected(true)
          if (reconnectRef.current) {clearTimeout(reconnectRef.current)}
        }

        // Detaching the handlers first makes every socket fail (and reconnect) once.
        const fail = () => {
          if (stopped) {return}
          dispose()
          setConnected(false)
          attemptReconnect()
        }
        socket.onclose = fail
        socket.onerror = fail

        socket.onmessage = evt => {
          try {
            const msg = JSON.parse(evt.data)
            if (msg.active) {setConnected(true)}
          } catch {
            fail()
          }
        }
      } catch {
        setConnected(false)
        attemptReconnect()
      }
    }

    /** Detaches and closes the current socket so reconnects never leak sockets. */
    const dispose = () => {
      const socket = ws
      ws = null
      wsRef.current = null
      if (!socket) {return}
      socket.onopen = null
      socket.onclose = null
      socket.onerror = null
      socket.onmessage = null
      socket.close()
    }

    const attemptReconnect = () => {
      if (stopped || reconnectRef.current) {return}
      reconnectRef.current = setTimeout(() => {
        reconnectRef.current = null
        connect()
      }, 2000)
    }

    connect()

    return () => {
      stopped = true
      dispose()
      if (reconnectRef.current) {clearTimeout(reconnectRef.current)}
    }
  }, [])

  return { connected }
}
