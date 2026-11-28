import { useEffect, useState } from 'react';
export function usePage(count: number, intervalMs = 10000): number {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (count <= 1)
      return;
    const t = window.setInterval(() => setIdx((v) => (v + 1) % count), intervalMs);
    return () => window.clearInterval(t);
  }, [count, intervalMs]);
  return count > 0 ? idx % count : 0;
}
export function Pager({ index, count }: {
  index: number;
  count: number;
}) {
  if (count <= 1)
    return null;
  return <div className="pager">{index + 1}/{count}</div>;
}
