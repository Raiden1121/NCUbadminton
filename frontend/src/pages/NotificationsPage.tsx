import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BellOff, CheckCheck, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  ApiClientError,
  deleteAllNotifications,
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../lib/api-client.js";

const dateFormatter = new Intl.DateTimeFormat("zh-TW", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : "通知載入失敗，請稍後再試。";
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () => getNotifications(),
  });
  const readMutation = useMutation({
    mutationFn: (notificationId: string) => markNotificationRead(notificationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const readAllMutation = useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (notificationId: string) => deleteNotification(notificationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const deleteAllMutation = useMutation({
    mutationFn: () => deleteAllNotifications(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const notifications = notificationsQuery.data ?? [];
  const unreadCount = notifications.filter((notification) => notification.readAt === null).length;

  function confirmDeleteOne(notificationId: string, title: string) {
    if (window.confirm(`確定要刪除「${title}」嗎？`)) deleteMutation.mutate(notificationId);
  }

  function confirmDeleteAll() {
    if (window.confirm("確定要刪除全部社團通知嗎？刪除後無法復原。")) deleteAllMutation.mutate();
  }

  function goBack() {
    if (window.history.length > 1) navigate(-1);
    else navigate("/");
  }

  return (
    <div className="page-stack narrow-page">
      <section className="page-heading">
        <div><span className="eyebrow">CLUB NOTIFICATIONS</span><h2>社團通知</h2><p>預約異動、重要公告與會員服務訊息都會保留在這裡。</p></div>
        <div className="notification-heading-actions">
          <button className="button button-secondary notification-back" type="button" onClick={goBack}><ArrowLeft aria-hidden="true" size={16} />返回</button>
          {notificationsQuery.isSuccess && notifications.length > 0 && <div className="notification-actions"><button className="button button-quiet" type="button" disabled={readAllMutation.isPending || unreadCount === 0} onClick={() => readAllMutation.mutate()}><CheckCheck aria-hidden="true" size={16} />{readAllMutation.isPending ? "處理中…" : "全部已讀"}</button><button className="button button-quiet button-danger-quiet" type="button" disabled={deleteAllMutation.isPending} onClick={confirmDeleteAll}><Trash2 aria-hidden="true" size={16} />{deleteAllMutation.isPending ? "刪除中…" : "全部刪除"}</button></div>}
        </div>
      </section>

      {(readMutation.isError || readAllMutation.isError || deleteMutation.isError || deleteAllMutation.isError) && <div className="inline-error" role="alert">{errorMessage(readMutation.error ?? readAllMutation.error ?? deleteMutation.error ?? deleteAllMutation.error)}</div>}
      {notificationsQuery.isPending && <div className="loading-state" role="status">正在載入通知…</div>}
      {notificationsQuery.isError && <div className="empty-state compact-empty"><strong>{errorMessage(notificationsQuery.error)}</strong><button className="button button-secondary" type="button" onClick={() => void notificationsQuery.refetch()}>重新載入</button></div>}
      {notificationsQuery.isSuccess && notifications.length === 0 && <div className="panel empty-state compact-empty"><span className="empty-icon" aria-hidden="true"><BellOff size={24} /></span><strong>目前沒有通知</strong><p>有新的社團消息時會顯示在這裡。</p></div>}
      {notificationsQuery.isSuccess && notifications.length > 0 && (
        <section className="panel notification-panel">
          <div className="notification-list">
            {notifications.map((notification) => (
              <article className={`notification-item${notification.readAt ? " notification-read" : ""}`} key={notification.id}>
                <span className={`notification-dot${notification.important ? " notification-dot-important" : ""}`} aria-hidden="true" />
                <div className="notification-copy"><div className="notification-item-heading"><strong>{notification.title}</strong>{notification.important && <span className="important-badge">重要</span>}</div><p>{notification.body}</p><time dateTime={notification.createdAt}>{dateFormatter.format(new Date(notification.createdAt))}</time></div>
                <div className="notification-item-actions">
                  {!notification.readAt && <button className="button button-quiet" type="button" disabled={readMutation.isPending || readAllMutation.isPending} onClick={() => readMutation.mutate(notification.id)}><CheckCheck aria-hidden="true" size={15} />標為已讀</button>}
                  <button className="icon-button icon-button-danger" type="button" aria-label={`刪除通知：${notification.title}`} title="刪除通知" disabled={deleteMutation.isPending || deleteAllMutation.isPending} onClick={() => confirmDeleteOne(notification.id, notification.title)}><Trash2 aria-hidden="true" size={16} /></button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
