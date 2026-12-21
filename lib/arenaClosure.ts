import type { ArenaBooking, ArenaStatus } from '@/context/AppDataContext';

// The existing status label is also displayed by older clients.
export function arenaClosureConflict(
  statuses: ArenaStatus[],
  booking: Pick<ArenaBooking, 'stableId' | 'date' | 'startTime' | 'endTime'>,
): string | undefined {
  for (const status of statuses) {
    if (status.stableId !== booking.stableId || status.date !== booking.date) continue;
    const match = /^stängt(?:\s+(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2}))?$/i.exec(status.label.trim());
    if (!match) continue;
    const [, start, end] = match;
    if (!start) return 'Ridhuset är stängt hela dagen.';
    if (booking.startTime.slice(0, 5) < end && booking.endTime.slice(0, 5) > start) {
      return `Ridhuset är stängt ${start}–${end}.`;
    }
  }
  return undefined;
}
