import { useSyncExternalStore } from "react";
import type { MembershipCodeResponse } from "@ncu-mis-badminton/api-contract";

const listeners = new Set<() => void>();
let issuedCodes: MembershipCodeResponse[] = [];

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function addIssuedMembershipCodes(codes: MembershipCodeResponse[]): void {
  issuedCodes = [...codes, ...issuedCodes].slice(0, 200);
  notify();
}

export function getIssuedMembershipCodes(): MembershipCodeResponse[] {
  return issuedCodes;
}

export function clearIssuedMembershipCodes(): void {
  if (issuedCodes.length === 0) return;
  issuedCodes = [];
  notify();
}

export function subscribeIssuedMembershipCodes(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useIssuedMembershipCodes(): MembershipCodeResponse[] {
  return useSyncExternalStore(subscribeIssuedMembershipCodes, getIssuedMembershipCodes, getIssuedMembershipCodes);
}

export function formatMembershipCodeShareText(code: Pick<MembershipCodeResponse, "code" | "grant" | "expiresAt">): string {
  const labels = {
    PREMIUM_MEMBERSHIP: "高級會員",
    ADMIN_ROLE: "管理員",
    SUPER_ADMIN_ROLE: "最高管理員",
  } as const;
  const expires = new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium" }).format(new Date(code.expiresAt));
  return `NCU MIS 羽球社 ${labels[code.grant]}入會碼：${code.code}\n請於 ${expires} 前完成兌換，每組只能使用一次。`;
}
