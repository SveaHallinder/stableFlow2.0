// Use the calendar date as entered, without a UTC-to-local day shift.
export function mobileDate(value: string | Date) {
  const date = typeof value === 'string' ? new Date(`${value}T12:00:00`) : value;
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : 'Datum saknas';
  return date.toLocaleDateString('sv-SE', {
    day: 'numeric', month: 'short',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).replace(/\./g, '');
}
