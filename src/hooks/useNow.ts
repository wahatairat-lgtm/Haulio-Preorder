import { useEffect, useState } from 'react'

/** เวลาปัจจุบันที่อัปเดตเอง — หน้าที่เปิดค้างไว้รู้ว่าราคา/รอบหมดเวลาแล้ว */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    const onVisible = () => document.visibilityState === 'visible' && setNow(Date.now())
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [intervalMs])
  return now
}
