import { expect, test } from "@playwright/test";
import { PASSWORD, addDoc, ask, expectNoA11yViolations, login, signUp, unique } from "./helpers";

test.describe("access control", () => {
  test("signed-out visitors are sent to the login page and the API refuses them", async ({ page, request }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login/);
    const res = await request.post("/api/ask", { data: { question: "anything at all" } });
    expect(res.status()).toBe(401);
  });

  test("a wrong password shows an error and stays signed out", async ({ page }) => {
    const email = `${unique("wrong")}@example.test`;
    await signUp(page, { name: "Wren", workspace: unique("W"), email });
    await page.getByRole("button", { name: "Sign out" }).click();
    await login(page, email, "definitely-not-it");
    await expect(page.getByRole("alert").filter({ hasText: "Wrong email or password." })).toBeVisible();
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login/);
  });

  test("health endpoint reports the database and answer mode", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBe(true);
    expect(await res.json()).toMatchObject({ status: "ok", db: process.env.E2E_DATABASE_URL ? "postgres" : "pglite", answerer: "offline" });
  });
});

test.describe("knowledge base", () => {
  test("upload a document, ask, and get a cited answer", async ({ page }) => {
    await signUp(page, { name: "Ada", workspace: unique("Acme"), email: `${unique("ada")}@example.test` });
    await addDoc(page, "Refund policy", "Refunds are processed within 5 business days of approval. Shipping costs are not refundable.\n\nGift cards never expire.");
    await expect(page.getByRole("listitem").filter({ hasText: "Refund policy" })).toBeVisible();

    await ask(page, "How long do refunds take?");
    await expect(page.getByTestId("answer")).toContainText("5 business days");
    await expect(page.getByTestId("answer")).toContainText("[1]");
    await expect(page.getByRole("heading", { name: "Sources" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "[1] Refund policy" })).toBeVisible();
    await expect(page.getByText("Offline demo mode")).toBeVisible();
  });

  test("says so when the documents don't contain the answer", async ({ page }) => {
    await signUp(page, { name: "Ada", workspace: unique("Acme"), email: `${unique("ada")}@example.test` });
    await addDoc(page, "Parking", "Visitor parking is behind the north entrance.");
    await ask(page, "What is the quarterly revenue forecast?");
    await expect(page.getByTestId("answer")).toContainText("couldn't find anything");
  });

  test("an admin can delete a document", async ({ page }) => {
    await signUp(page, { name: "Ada", workspace: unique("Acme"), email: `${unique("ada")}@example.test` });
    await addDoc(page, "Old memo", "This memo is obsolete.");
    await page.getByRole("button", { name: "Delete Old memo" }).click();
    await expect(page.getByText("Nothing here yet")).toBeVisible();
  });
});

test.describe("multi-tenant isolation", () => {
  test("one workspace can't see or retrieve another's documents", async ({ browser }) => {
    const acme = await (await browser.newContext()).newPage();
    const beta = await (await browser.newContext()).newPage();
    await signUp(acme, { name: "Ada", workspace: unique("Acme"), email: `${unique("ada")}@example.test` });
    await signUp(beta, { name: "Bob", workspace: unique("Beta"), email: `${unique("bob")}@example.test` });

    await addDoc(beta, "Beta launch plan", "The Beta launch codename is Falcon and ships in March.");
    await addDoc(acme, "Acme handbook", "Acme employees get 25 days of annual leave.");

    await acme.reload();
    await expect(acme.getByText("Beta launch plan")).toHaveCount(0);

    await ask(acme, "What is the launch codename Falcon?");
    await expect(acme.getByTestId("answer")).not.toContainText("Falcon");
    await expect(acme.getByText("Beta launch plan")).toHaveCount(0);

    await ask(beta, "What is the launch codename?");
    await expect(beta.getByTestId("answer")).toContainText("Falcon");
  });
});

test.describe("roles", () => {
  test("a member can upload but not delete or manage the team", async ({ browser }) => {
    const owner = await (await browser.newContext()).newPage();
    const memberPage = await (await browser.newContext()).newPage();
    const workspace = unique("Roles");
    const memberEmail = `${unique("mia")}@example.test`;

    await signUp(owner, { name: "Olive", workspace, email: `${unique("olive")}@example.test` });
    await signUp(memberPage, { name: "Mia", workspace: unique("Mia"), email: memberEmail });
    await memberPage.getByRole("button", { name: "Sign out" }).click();

    await owner.getByRole("link", { name: "Team" }).click();
    await owner.getByLabel("Email of an existing account").fill(memberEmail);
    await owner.getByRole("button", { name: "Add", exact: true }).click();
    await expect(owner.getByRole("status").filter({ hasText: `${memberEmail} is now member` })).toBeVisible();
    await owner.getByRole("link", { name: "Knowledge base" }).click();
    await addDoc(owner, "Owner doc", "Only owners wrote this passage about quarterly planning.");

    // Mia belongs to her own workspace and to the owner's. Switch to the owner's and check what a member can do there.
    await login(memberPage, memberEmail);
    await expect(memberPage).toHaveURL(/\/app$/);
    await memberPage.getByLabel("Workspace").selectOption({ label: `${workspace} (member)` });
    await memberPage.getByRole("button", { name: "Switch" }).click();
    await expect(memberPage.getByRole("listitem").filter({ hasText: "Owner doc" })).toBeVisible();
    await expect(memberPage.getByRole("button", { name: "Delete Owner doc" })).toHaveCount(0);
    await addDoc(memberPage, "Member note", "A member can add notes about onboarding.");
    await memberPage.getByRole("link", { name: "Team" }).click();
    await expect(memberPage.getByRole("heading", { name: "Team" })).toBeVisible();
    await expect(memberPage.getByLabel("Email of an existing account")).toHaveCount(0);
    await expect(memberPage.getByText("Only owners and admins can add members.")).toBeVisible();
  });
});

test.describe("accessibility (axe, WCAG 2 A/AA)", () => {
  test("landing, sign-up, login, app and team pages have no serious violations", async ({ page }) => {
    await page.goto("/");
    await expectNoA11yViolations(page);
    await page.goto("/signup");
    await expectNoA11yViolations(page);
    await page.goto("/login");
    await expectNoA11yViolations(page);
    await signUp(page, { name: "Ada", workspace: unique("A11y"), email: `${unique("ada")}@example.test` });
    await addDoc(page, "Doc", "Some text about accessibility testing in this project.");
    await ask(page, "What about accessibility testing?");
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: "Team" }).click();
    await expectNoA11yViolations(page);
  });
});

test("password isn't echoed back in the page", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "password");
  expect(await page.content()).not.toContain(PASSWORD);
});
