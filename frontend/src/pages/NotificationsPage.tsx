import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiClientError, getNotifications, markNotificationRead } from "../lib/api-client.js";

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

  return (
    <div className="page-stack narrow-page">
      <section className="page-heading">
        <div><span className="eyebrow">CLUB NOTIFICATIONS</span><h2>社團通知</h2><p>預約異動、重要公告與會員服務訊息都會保留在這裡。</p></div>
      </section>

      {readMutation.isError && <div className="inline-error" role="alert">{errorMessage(readMutation.error)}</div>}
      {notificationsQuery.isPending && <div className="loading-state" role="status">正在載入通知…</div>}
      {notificationsQuery.isError && <div className="empty-state compact-empty"><strong>{errorMessage(notificationsQuery.error)}</strong><button className="button button-secondary" type="button" onClick={() => void notificationsQuery.refetch()}>重新載入</button></div>}
      {notificationsQuery.isSuccess && notificationsQuery.data.length === 0 && <div className="panel empty-state compact-empty"><span className="empty-icon" aria-hidden="true">✦</span><strong>目前沒有通知</strong><p>有新的社團消息時會顯示在這裡。</p></div>}
      {notificationsQuery.isSuccess && notificationsQuery.data.length > 0 && (
        <section className="panel notification-panel">
          <div className="notification-list">
            {notificationsQuery.data.map((notification) => (
              <article className={`notification-item${notification.readAt ? " notification-read" : ""}`} key={notification.id}>
                <span className={`notification-dot${notification.important ? " notification-dot-important" : ""}`} aria-hidden="true" />
                <div className="notification-copy"><div className="notification-item-heading"><strong>{notification.title}</strong>{notification.important && <span className="important-badge">重要</span>}</div><p>{notification.body}</p><time dateTime={notification.createdAt}>{dateFormatter.format(new Date(notification.createdAt))}</time></div>
                {!notification.readAt && <button className="button button-quiet" type="button" disabled={readMutation.isPending} onClick={() => readMutation.mutate(notification.id)}>標為已讀</button>}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
