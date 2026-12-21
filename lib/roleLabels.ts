import type { Horse, StableMembership, UserRole } from '@/context/AppDataContext';

export const roleLabels: Record<UserRole, string> = {
  admin: 'Admin',
  staff: 'Personal',
  rider: 'Ryttare',
  farrier: 'Hovslagare',
  vet: 'Veterinär',
  trainer: 'Tränare',
  therapist: 'Terapeut',
  guest: 'Gäst',
};

export const roleOrder: UserRole[] = ['admin', 'staff', 'rider', 'farrier', 'vet', 'trainer', 'therapist', 'guest'];

export const accessLabels: Record<string, string> = {
  owner: 'Ägare',
  edit: 'Redigera',
  view: 'Läsa',
};

export const riderLabels: Record<string, string> = {
  owner: 'Hästägare',
  medryttare: 'Medryttare',
  other: 'Annat',
};

export function memberHorseNames(horses: Horse[], userId: string, membership: StableMembership) {
  return horses
    .filter((horse) => horse.stableId === membership.stableId
      && (horse.ownerUserId === userId || membership.horseIds?.includes(horse.id)))
    .map((horse) => horse.name);
}
