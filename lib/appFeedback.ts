import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { generateId } from '@/lib/ids';
import { supabase } from '@/lib/supabase';

export type FeedbackCategory = 'bug' | 'improvement' | 'feature' | 'other';

export const FEEDBACK_CATEGORY_OPTIONS: {
  category: FeedbackCategory;
  label: string;
}[] = [
  { category: 'bug', label: 'Bugg' },
  { category: 'improvement', label: 'Förbättring' },
  { category: 'feature', label: 'Önskemål' },
  { category: 'other', label: 'Övrigt' },
];

export const FEEDBACK_PLACEHOLDER =
  'Beskriv kort vad som hände eller vad du önskar...';

export const FEEDBACK_SUCCESS_MESSAGE = 'Tack för din feedback!';
export const FEEDBACK_GENERIC_ERROR =
  'Kunde inte skicka feedback. Kontrollera nätverket och försök igen.';
export const FEEDBACK_AUTH_ERROR = 'Du måste vara inloggad för att skicka feedback.';
export const FEEDBACK_MESSAGE_REQUIRED = 'Skriv en kort beskrivning innan du skickar.';
export const FEEDBACK_CATEGORY_REQUIRED = 'Välj en kategori innan du skickar.';

export type AppFeedbackPayload = {
  id: string;
  user_id: string;
  stable_id: string | null;
  category: FeedbackCategory;
  message: string;
  screen: string | null;
  app_version: string | null;
  platform: string;
};

export type SubmitAppFeedbackInput = {
  category: FeedbackCategory | null;
  message: string;
  userId: string | null | undefined;
  stableId?: string | null;
  screen?: string | null;
  appVersion?: string | null;
  platform?: string;
};

export type SubmitAppFeedbackResult =
  | { success: true; payload: AppFeedbackPayload }
  | { success: false; reason: string };

type FeedbackInsertClient = {
  from: (table: string) => {
    insert: (payload: AppFeedbackPayload) => PromiseLike<{ error: { code?: string; message?: string } | null }>;
  };
};

export function resolveAppVersion(
  constants: {
    expoConfig?: { version?: string | null } | null;
    nativeApplicationVersion?: string | null;
  } = Constants,
): string {
  const fromExpo = constants.expoConfig?.version?.trim();
  if (fromExpo) return fromExpo;
  const fromNative = constants.nativeApplicationVersion?.trim();
  if (fromNative) return fromNative;
  return '1.0.0';
}

export function normalizeFeedbackMessage(message: string): string {
  return message.trim();
}

export function validateFeedbackForm(input: {
  category: FeedbackCategory | null;
  message: string;
}): string | null {
  if (!input.category) return FEEDBACK_CATEGORY_REQUIRED;
  if (!normalizeFeedbackMessage(input.message)) return FEEDBACK_MESSAGE_REQUIRED;
  return null;
}

export function buildAppFeedbackPayload(input: {
  category: FeedbackCategory;
  message: string;
  userId: string;
  stableId?: string | null;
  screen?: string | null;
  appVersion?: string | null;
  platform?: string;
  id?: string;
}): AppFeedbackPayload {
  const message = normalizeFeedbackMessage(input.message);
  return {
    id: input.id ?? generateId(),
    user_id: input.userId,
    stable_id: input.stableId?.trim() ? input.stableId : null,
    category: input.category,
    message,
    screen: input.screen?.trim() ? input.screen.trim() : null,
    app_version: input.appVersion?.trim() ? input.appVersion.trim() : resolveAppVersion(),
    platform: input.platform?.trim() ? input.platform.trim() : Platform.OS,
  };
}

export async function submitAppFeedback(
  input: SubmitAppFeedbackInput,
  client: FeedbackInsertClient = supabase,
): Promise<SubmitAppFeedbackResult> {
  const validationError = validateFeedbackForm({
    category: input.category,
    message: input.message,
  });
  if (validationError) {
    return { success: false, reason: validationError };
  }
  if (!input.userId) {
    return { success: false, reason: FEEDBACK_AUTH_ERROR };
  }

  const payload = buildAppFeedbackPayload({
    category: input.category as FeedbackCategory,
    message: input.message,
    userId: input.userId,
    stableId: input.stableId,
    screen: input.screen,
    appVersion: input.appVersion,
    platform: input.platform,
  });

  const { error } = await client.from('app_feedback').insert(payload);
  if (error) {
    return { success: false, reason: FEEDBACK_GENERIC_ERROR };
  }
  return { success: true, payload };
}
