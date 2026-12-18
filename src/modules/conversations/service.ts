import "server-only";

import {
  findConversationById,
  findMessagesByConversation,
  insertConversation,
  insertMessageInConversation,
  markConversationWaitingForHuman,
  updatePreferencesWithLock,
} from "./repository";
import {
  CreateConversationInputSchema,
  GetConversationInputSchema,
  RecordMessageInputSchema,
  UpdateConversationPreferencesInputSchema,
  type ConversationDTO,
  type ConversationWithMessagesDTO,
  type CreateConversationInput,
  type MessageDTO,
  type RecordMessageInput,
  type UpdateConversationPreferencesInput,
  type UpdateConversationPreferencesResult,
} from "./schemas";

/**
 * Typed domain error thrown when a conversation does not exist for the given organization.
 */
export class ConversationNotFoundError extends Error {
  readonly code = "CONVERSATION_NOT_FOUND" as const;

  constructor(conversationId: string) {
    super(`Conversation not found for this organization: ${conversationId}`);
    this.name = "ConversationNotFoundError";
  }
}

/**
 * Creates a new conversation isolated to the specified organization.
 */
export async function createConversation(input: CreateConversationInput): Promise<ConversationDTO> {
  const parsed = CreateConversationInputSchema.parse(input);
  return insertConversation(parsed.organizationId, parsed.preferences);
}

/**
 * Retrieves a conversation and its message history scoped by organization.
 */
export async function getConversation(
  organizationId: string,
  conversationId: string,
): Promise<ConversationWithMessagesDTO | null> {
  const parsed = GetConversationInputSchema.parse({ organizationId, conversationId });
  const conversation = await findConversationById(parsed.organizationId, parsed.conversationId);

  if (!conversation) {
    return null;
  }

  const messages = await findMessagesByConversation(parsed.organizationId, parsed.conversationId);
  return {
    ...conversation,
    messages,
  };
}

/**
 * Records a customer or assistant message inside an authorized conversation.
 */
export async function recordMessage(input: RecordMessageInput): Promise<MessageDTO> {
  const parsed = RecordMessageInputSchema.parse(input);
  const message = await insertMessageInConversation({
    organizationId: parsed.organizationId,
    conversationId: parsed.conversationId,
    role: parsed.role,
    content: parsed.content,
    offerIds: parsed.offerIds,
    trace: parsed.trace ?? null,
  });

  if (!message) {
    throw new ConversationNotFoundError(parsed.conversationId);
  }

  return message;
}

/**
 * Updates conversation preferences under transactional lock, increments version,
 * and invalidates incompatible active offers in the same transaction.
 */
export async function updateConversationPreferences(
  input: UpdateConversationPreferencesInput,
): Promise<UpdateConversationPreferencesResult> {
  const parsed = UpdateConversationPreferencesInputSchema.parse(input);
  const result = await updatePreferencesWithLock({
    organizationId: parsed.organizationId,
    conversationId: parsed.conversationId,
    preferences: parsed.preferences,
    mode: parsed.mode,
  });

  if (!result) {
    throw new ConversationNotFoundError(parsed.conversationId);
  }

  return result;
}

/**
 * Transitions a conversation to waiting for human staff and pauses AI automation.
 */
export async function requestHumanHandoff(
  organizationId: string,
  conversationId: string,
  reason: string,
  pauseHours = 12,
): Promise<ConversationDTO> {
  const updated = await markConversationWaitingForHuman(
    organizationId,
    conversationId,
    reason,
    pauseHours,
  );
  if (!updated) {
    throw new ConversationNotFoundError(conversationId);
  }
  return updated;
}
