import { useEffect, useRef, useState } from 'react'
import { readArchive, type Archives } from './localData'

export function useLocal<K extends keyof Archives>(key: K, initial: Archives[K]) {
  const [first] = useState(() => readArchive(key, initial, () => localStorage.getItem(key)))
  const snapshot = useRef(first)
  const [value, update] = useState<Archives[K]>(first.value)
  const [failed, fail] = useState(first.protected)
  useEffect(() => {
    const previous = snapshot.current
    if (previous.protected || (previous.raw !== null && previous.value === value)) return
    try {
      const raw = JSON.stringify(value)
      const saved = localStorage.getItem(key)
      if (saved !== raw && saved !== previous.raw) {
        // 其他标签页已经更新该键。保留另一页的内容，当前页仍能导出。
        snapshot.current = { ...previous, protected: true }
        fail(true)
        return
      }
      if (saved !== raw) localStorage.setItem(key, raw)
      snapshot.current = { raw, value, protected: false }
      fail(false)
    } catch {
      fail(true)
    }
  }, [key, value])
  return [value, update, failed] as const
}
