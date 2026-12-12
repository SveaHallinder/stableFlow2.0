import React from 'react';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/components/ToastProvider';
import { triggerHapticSafe } from '@/lib/haptics';

/**
 * Shared claim/complete handlers for Schema and Idag.
 * Keeps busy-state locally and surfaces toast + error rollback messaging.
 */
export function useAssignmentActions() {
  const { actions } = useAppData();
  const toast = useToast();
  const [claimingIds, setClaimingIds] = React.useState<Set<string>>(() => new Set());
  const [savingIds, setSavingIds] = React.useState<Set<string>>(() => new Set());
  const savingIdsRef = React.useRef<Set<string>>(new Set());

  const claimAssignment = React.useCallback(async (assignmentId: string) => {
    if (claimingIds.has(assignmentId)) return { success: false as const, reason: 'Passet håller redan på att tas.' };
    triggerHapticSafe('light');
    setClaimingIds((current) => new Set(current).add(assignmentId));
    try {
      const result = await actions.claimAssignment(assignmentId);
      if (result.success && result.data) {
        triggerHapticSafe('success');
        toast.showToast(`${result.data.label} ${result.data.time} är nu ditt.`, 'success');
      } else if (!result.success) {
        toast.showToast(result.reason, 'error');
      }
      return result;
    } finally {
      setClaimingIds((current) => {
        const next = new Set(current);
        next.delete(assignmentId);
        return next;
      });
    }
  }, [actions, claimingIds, toast]);

  const completeAssignment = React.useCallback(async (assignmentId: string) => {
    if (savingIdsRef.current.has(assignmentId)) {
      return { success: false as const, reason: 'Passet sparas redan. Vänta ett ögonblick.' };
    }
    triggerHapticSafe('light');
    savingIdsRef.current.add(assignmentId);
    setSavingIds(new Set(savingIdsRef.current));
    try {
      const result = await actions.completeAssignment(assignmentId);
      if (result.success) {
        triggerHapticSafe('success');
        toast.showToast('Markerat som klart.', 'success');
      } else {
        toast.showToast(result.reason, 'error');
      }
      return result;
    } finally {
      savingIdsRef.current.delete(assignmentId);
      setSavingIds(new Set(savingIdsRef.current));
    }
  }, [actions, toast]);

  return {
    claimingIds,
    savingIds,
    isClaiming: (assignmentId: string) => claimingIds.has(assignmentId),
    isSaving: (assignmentId: string) => savingIds.has(assignmentId),
    claimAssignment,
    completeAssignment,
  };
}
