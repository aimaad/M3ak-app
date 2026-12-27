import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import { askChat, deleteConversation, listConversations, listMessages, renameConversation, searchConversationIds, type ChatInput } from './api';
import { chatJobs, type ChatJob } from './chat-jobs';

export function useConversations() {
  return useQuery({ queryKey: ['chat-conversations'], queryFn: listConversations });
}

export function useChatMessages(conversationId: string | null) {
  return useQuery({ queryKey: ['chat-messages', conversationId], enabled: !!conversationId, queryFn: () => listMessages(conversationId as string) });
}

/**
 * Envoie une question du chat. La demande continue en arrière-plan même si l'écran est quitté (voir `chat-jobs.ts`) ; à la fin, l'historique
 * et la conversation sont relus. Renvoie la promesse de la réponse, ou null si une question est déjà en cours dans cette conversation.
 */
export function useSendChat() {
  const queryClient = useQueryClient();
  return useCallback(
    (input: ChatInput) => {
      const key = input.conversationId ?? input.newConversationId;
      if (!key) return null;
      const promise = chatJobs.start({ key, message: input.message, title: input.title, isNew: !input.conversationId }, (onText) => askChat({ ...input, onText }));
      promise?.then(
        (answer) => {
          void queryClient.invalidateQueries({ queryKey: ['chat-conversations'] });
          void queryClient.invalidateQueries({ queryKey: ['chat-messages', answer.conversationId] });
        },
        () => undefined
      );
      return promise;
    },
    [queryClient]
  );
}

/** La question en cours, terminée ou échouée d'une conversation (null s'il n'y en a pas). */
export function useChatJob(key: string | null | undefined): ChatJob | null {
  return useSyncExternalStore(chatJobs.subscribe, () => chatJobs.get(key), () => null);
}

/** Les questions en cours ou interrompues, dans toutes les conversations (pour l'historique). */
export function useUnfinishedChatJobs(): ChatJob[] {
  const all = useSyncExternalStore(chatJobs.subscribe, chatJobs.snapshot, chatJobs.snapshot);
  return useMemo(() => [...all.values()].filter((job) => job.status !== 'done'), [all]);
}

export function useDeleteConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteConversation,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['chat-conversations'] }),
  });
}

export function useRenameConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: renameConversation,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['chat-conversations'] }),
  });
}

/** Recherche dans le contenu des messages côté serveur ; si la fonction n'est pas encore installée, la liste filtre localement. */
export function useConversationSearch(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['chat-search', q],
    enabled: q.length >= 2,
    retry: false,
    staleTime: 30_000,
    queryFn: () => searchConversationIds(q),
  });
}
