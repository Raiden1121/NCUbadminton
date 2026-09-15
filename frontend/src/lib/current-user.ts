import { useQuery } from "@tanstack/react-query";
import { getMe } from "./api-client.js";

export function useCurrentUser() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => getMe(),
  });
}
