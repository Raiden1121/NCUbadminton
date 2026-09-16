import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { ApiClientError, listCompetitions } from "../lib/api-client.js";

const dateFormatter = new Intl.DateTimeFormat("zh-TW", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
});

function errorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : "比賽資料載入失敗，請稍後再試。";
}

export function CompetitionsPage() {
  const competitionsQuery = useQuery({
    queryKey: ["competitions"],
    queryFn: () => listCompetitions(),
  });

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <span className="eyebrow">CLUB COMPETITIONS</span>
          <h2>比賽公告</h2>
          <p>查看社團賽事資訊，報名將依公告連結前往外部頁面。</p>
        </div>
      </section>

      {competitionsQuery.isPending && <div className="loading-state" role="status">正在載入比賽…</div>}
      {competitionsQuery.isError && <div className="inline-error" role="alert">{errorMessage(competitionsQuery.error)} <button className="text-button" type="button" onClick={() => void competitionsQuery.refetch()}>重新載入</button></div>}
      {competitionsQuery.isSuccess && competitionsQuery.data.length === 0 && (
        <div className="panel empty-state compact-empty">
          <span className="empty-icon" aria-hidden="true"><Trophy size={24} /></span>
          <strong>目前沒有已發布的比賽</strong>
          <p>管理員發布賽事後會顯示在這裡。</p>
        </div>
      )}
      {competitionsQuery.isSuccess && competitionsQuery.data.length > 0 && (
        <section className="competition-grid" aria-label="已發布比賽">
          {competitionsQuery.data.map((competition) => (
            <article className="panel competition-card" key={competition.id}>
              <div className="competition-card-top">
                <span className="competition-category">{competition.category}</span>
                {competition.publishedAt && <time dateTime={competition.publishedAt}>已發布</time>}
              </div>
              <h3>{competition.title}</h3>
              <p className="competition-date">{dateFormatter.format(new Date(competition.startsAt))}</p>
              {competition.location && <p className="competition-location">地點：{competition.location}</p>}
              <p className="competition-description">{competition.description}</p>
              {competition.registrationUrl && (
                <a className="button button-secondary button-wide" href={competition.registrationUrl} target="_blank" rel="noreferrer">
                  前往外部報名 <span aria-hidden="true">↗</span>
                </a>
              )}
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
