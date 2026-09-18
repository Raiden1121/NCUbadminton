import { UsersRound, X } from "lucide-react";
import type { CourtSession, SessionParticipant } from "@ncu-mis-badminton/api-contract";

const dateFormatter = new Intl.DateTimeFormat("zh-TW", {
  month: "numeric",
  day: "numeric",
  weekday: "short",
});
const timeFormatter = new Intl.DateTimeFormat("zh-TW", {
  hour: "2-digit",
  minute: "2-digit",
});

function formatSessionTime(session: CourtSession): string {
  return `${dateFormatter.format(new Date(session.startsAt))} · ${timeFormatter.format(new Date(session.startsAt))}–${timeFormatter.format(new Date(session.endsAt))}`;
}

function ParticipantRow({ participant, detail }: { participant: SessionParticipant; detail: string }) {
  return (
    <div className="participant-row">
      <strong>{participant.name}</strong>
      <span>{detail}</span>
    </div>
  );
}

export function SessionParticipantsDialog({
  session,
  participants,
  isLoading,
  errorMessage,
  onRetry,
  onClose,
}: {
  session: CourtSession;
  participants: SessionParticipant[];
  isLoading: boolean;
  errorMessage: string | undefined;
  onRetry: () => void;
  onClose: () => void;
}) {
  const confirmed = participants.filter((participant) => participant.status === "CONFIRMED");
  const waitlisted = participants.filter((participant) => participant.status === "WAITLISTED");
  const admins = participants.filter((participant) => participant.kind === "ADMIN");

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="reservation-dialog participant-dialog" role="dialog" aria-modal="true" aria-labelledby="session-participants-title">
        <div className="reservation-dialog-heading">
          <div className="dialog-icon dialog-icon-blue" aria-hidden="true"><UsersRound size={22} /></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="關閉預約名單"><X size={20} /></button>
        </div>
        <span className="eyebrow">SESSION PARTICIPANTS</span>
        <h3 id="session-participants-title">預約名單</h3>
        <p className="reservation-dialog-copy">{formatSessionTime(session)} · {session.courtCount} 面場地 · {participants.length}／{session.capacity} 人</p>

        {isLoading && <div className="loading-state participant-loading" role="status">正在載入預約名單…</div>}
        {errorMessage && !isLoading && (
          <div className="empty-state compact-empty" role="alert">
            <strong>{errorMessage}</strong>
            <button className="button button-secondary" type="button" onClick={onRetry}>重新載入</button>
          </div>
        )}
        {!isLoading && !errorMessage && participants.length === 0 && (
          <div className="empty-state compact-empty"><strong>目前還沒有預約</strong><p>加入預約後，姓名會顯示在這裡。</p></div>
        )}
        {!isLoading && !errorMessage && participants.length > 0 && (
          <div className="participant-groups">
            {confirmed.length > 0 && (
              <section className="participant-group" aria-labelledby="confirmed-participants-title">
                <h4 id="confirmed-participants-title">已確認 {confirmed.length}</h4>
                {confirmed.map((participant) => (
                  <ParticipantRow
                    key={`${participant.kind}-${participant.id}`}
                    participant={participant}
                    detail={participant.rank ? `第 ${participant.rank} 順位` : "已確認"}
                  />
                ))}
              </section>
            )}
            {waitlisted.length > 0 && (
              <section className="participant-group" aria-labelledby="waitlisted-participants-title">
                <h4 id="waitlisted-participants-title">候補 {waitlisted.length}</h4>
                {waitlisted.map((participant) => (
                  <ParticipantRow
                    key={`${participant.kind}-${participant.id}`}
                    participant={participant}
                    detail={participant.waitlistPosition ? `候補第 ${participant.waitlistPosition} 位` : "候補中"}
                  />
                ))}
              </section>
            )}
            {admins.length > 0 && (
              <section className="participant-group" aria-labelledby="admin-participants-title">
                <h4 id="admin-participants-title">管理員參與 {admins.length}</h4>
                {admins.map((participant) => (
                  <ParticipantRow key={`${participant.kind}-${participant.id}`} participant={participant} detail="管理員參與" />
                ))}
              </section>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
