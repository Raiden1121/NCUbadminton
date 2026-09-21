import { AppError } from "../../../lib/errors.js";
import type { NotificationAudience } from "../domain/notification.js";

export interface NotificationView {
  id: string;
  title: string;
  body: string;
  important: boolean;
  createdAt: Date;
  readAt: Date | null;
}

export interface NotificationStore {
  listForUser(userId: string): Promise<NotificationView[]>;
  markRead(input: { userId: string; notificationId: string }): Promise<void>;
  markAllRead(userId: string): Promise<void>;
  deleteForUser(input: { userId: string; notificationId: string }): Promise<void>;
  deleteAllForUser(userId: string): Promise<void>;
  publish(input: {
    audience: NotificationAudience;
    individualUserId?: string;
    individualUserIds?: string[];
    courtSessionId?: string;
    title: string;
    body: string;
    important: boolean;
    sendEmail: boolean;
    createdById: string;
  }): Promise<{ id: string; recipientCount: number }>;
}

export interface NotificationApplication {
  listForUser(userId: string): Promise<NotificationView[]>;
  markRead(input: { userId: string; notificationId: string }): Promise<void>;
  markAllRead(userId: string): Promise<void>;
  deleteForUser(input: { userId: string; notificationId: string }): Promise<void>;
  deleteAllForUser(userId: string): Promise<void>;
  publish(input: Parameters<NotificationStore["publish"]>[0]): ReturnType<NotificationStore["publish"]>;
}

export function createNotificationApplication(input: { store: NotificationStore }): NotificationApplication {
  return {
    listForUser: (userId) => input.store.listForUser(userId),
    markRead: (value) => input.store.markRead(value),
    markAllRead: (userId) => input.store.markAllRead(userId),
    deleteForUser: (value) => input.store.deleteForUser(value),
    deleteAllForUser: (userId) => input.store.deleteAllForUser(userId),
    async publish(value) {
      if (!value.title.trim() || !value.body.trim()) {
        throw new AppError({ statusCode: 400, code: "NOTIFICATION_CONTENT_INVALID", message: "通知標題與內容不可為空白。" });
      }
      const individualUserIds = value.individualUserIds ?? (value.individualUserId ? [value.individualUserId] : []);
      if (value.audience === "INDIVIDUAL" && individualUserIds.length === 0) {
        throw new AppError({ statusCode: 400, code: "NOTIFICATION_TARGET_REQUIRED", message: "個人通知需要指定收件會員。" });
      }
      if (individualUserIds.length > 100 || new Set(individualUserIds).size !== individualUserIds.length) {
        throw new AppError({ statusCode: 400, code: "NOTIFICATION_TARGETS_INVALID", message: "通知收件會員不可重複，且一次最多 100 位。" });
      }
      if (value.audience === "SESSION_RESERVERS" && !value.courtSessionId) {
        throw new AppError({ statusCode: 400, code: "NOTIFICATION_SESSION_REQUIRED", message: "場次通知需要指定場次。" });
      }
      return input.store.publish(value);
    },
  };
}
