export interface EmailDelivery {
  id: string;
  email: string;
  subject: string;
  body: string;
}

export interface EmailDeliveryStore {
  claimPending(): Promise<EmailDelivery[]>;
  complete(input: { id: string; success: boolean; error?: string }): Promise<void>;
}

export async function runEmailDeliveryBatch(input: {
  store: EmailDeliveryStore;
  send: (delivery: EmailDelivery) => Promise<boolean> | boolean;
}): Promise<{ scanned: number; sent: number; failed: number }> {
  const deliveries = await input.store.claimPending();
  let sent = 0;
  let failed = 0;
  for (const delivery of deliveries) {
    try {
      const success = await input.send(delivery);
      await input.store.complete({ id: delivery.id, success });
      if (success) sent += 1;
      else failed += 1;
    } catch (error) {
      failed += 1;
      await input.store.complete({ id: delivery.id, success: false, error: error instanceof Error ? error.message : "Unknown email error" });
    }
  }
  return { scanned: deliveries.length, sent, failed };
}
