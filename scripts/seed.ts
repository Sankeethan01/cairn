/**
 * Creates a demo workspace with sample documents so the app has something to ask about.
 *   npm run db:seed        then sign in as demo@cairn.test / demo-password-123
 */
import { getDb } from "../src/db/client";
import { getEmbedder } from "../src/lib/embeddings";
import { EmailTakenError, addDocument, createUserWithWorkspace } from "../src/lib/repo";

const DOCS: Record<string, string> = {
  "Refund policy": `Refunds are processed within 5 business days of approval. Shipping costs are not refundable.

Customers can request a refund within 30 days of delivery. Items must be unused and in their original packaging.

Gift cards never expire and cannot be exchanged for cash.`,
  "Remote work handbook": `Employees may work remotely up to three days a week. Core hours are 10:00 to 15:00 in the employee's local time zone.

A home-office stipend of 400 euros is available once per year. Expense it through the finance portal within 30 days of purchase.

Security rule: always use the company VPN when working from a public network.`,
  "Incident response": `If a production incident is declared, the on-call engineer becomes the incident commander. They post a status update in the incidents channel every 30 minutes.

After resolution, a blameless post-mortem is written within 5 working days. It lists the timeline, the root cause and the follow-up actions with owners.`,
};

async function main() {
  const { db, close } = await getDb();
  try {
    const user = await createUserWithWorkspace(db, {
      email: "demo@cairn.test",
      name: "Demo User",
      password: "demo-password-123",
      workspaceName: "Demo Co",
    });
    for (const [title, content] of Object.entries(DOCS)) {
      await addDocument(db, { tenantId: user.tenantId, userId: user.userId, title, content, embedder: getEmbedder() });
    }
    console.log("Seeded Demo Co. Sign in as demo@cairn.test / demo-password-123");
  } catch (e) {
    if (e instanceof EmailTakenError) console.log("Demo user already exists. Nothing to do.");
    else throw e;
  } finally {
    await close();
  }
}

main();
