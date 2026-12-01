import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

export const unique = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
export const PASSWORD = "a-long-test-password";

export async function signUp(page: Page, opts: { name: string; workspace: string; email: string }) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(opts.name);
  await page.getByLabel("Workspace name").fill(opts.workspace);
  await page.getByLabel("Email").fill(opts.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/app$/);
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function addDoc(page: Page, title: string, text: string) {
  // Server-rendered forms can be filled before React hydrates; wait so the typed text isn't reset.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("…or paste text").fill(text);
  await page.getByRole("button", { name: "Add document" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Added "${title}"` })).toBeVisible();
}

export async function ask(page: Page, question: string) {
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Your question").fill(question);
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("button", { name: "Ask", exact: true })).toBeEnabled();
}

/** Fails on any serious or critical WCAG A/AA violation. */
export async function expectNoA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
