import { expect, test } from "@playwright/test";
import { installShakespeareMock } from "./support/shakespeare-mock.js";

test("shows the writing workspace landing page", async ({ page }) => {
  await installShakespeareMock(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Shakespeare" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Crear un proyecto" }),
  ).toBeVisible();
});
