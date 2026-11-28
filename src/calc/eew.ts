import type { EEWMessage } from '../types/quake';
export interface EewMemo {
  eventId: string;
  serial: number;
}
export type EewAction = '表示' | '更新' | '削除';
export function handleEEW(msg: EEWMessage, memo: EewMemo | null): {
  action: EewAction;
  reportNumber: number;
  eventId: string;
} | null {
  if (!Number.isFinite(msg.reportNumber))
    return null;
  if (msg.isCancel) {
    const cancelId = msg.eventId ?? msg.payload?.eventId ?? '';
    if (memo && memo.eventId === cancelId && msg.reportNumber <= memo.serial)
      return null;
    return { action: '削除', reportNumber: msg.reportNumber, eventId: cancelId };
  }
  const eventId = msg.payload?.eventId ?? '';
  if (memo && memo.eventId === eventId && msg.reportNumber <= memo.serial)
    return null;
  const isNew = !memo || memo.eventId !== eventId;
  return { action: isNew ? '表示' : '更新', reportNumber: msg.reportNumber, eventId };
}
