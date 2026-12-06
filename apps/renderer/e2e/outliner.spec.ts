import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { BinderNode, Project } from "@shakespeare/shared";
import { installShakespeareMock } from "./support/shakespeare-mock.js";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const FOLDER_ID = "22222222-2222-4222-8222-222222222222";
const TIMESTAMP = "2026-10-25T00:00:00.000Z";

function sceneId(index: number): string {
  return `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`;
}

function scene(index: number, title: string, position: number): BinderNode {
  return {
    id: sceneId(index),
    projectId: PROJECT_ID,
    parentId: FOLDER_ID,
    kind: "scene",
    title,
    position,
    content: "",
    metadata: {},
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  };
}

function seedProject(
  mode: Project["mode"] = "simple",
): { projects: Project[]; nodes: BinderNode[] } {
  return {
    projects: [
      {
        id: PROJECT_ID,
        name: "Esquema",
        mode,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      },
    ],
    nodes: [
      {
        id: FOLDER_ID,
        projectId: PROJECT_ID,
        parentId: null,
        kind: "folder",
        title: "Parte uno",
        position: 0,
        content: null,
        metadata: {},
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      },
      scene(1, "Escena A", 0),
      scene(2, "Escena B", 1),
    ],
  };
}

async function openOutliner(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir Esquema" }).click();
  await page.getByRole("button", { name: "Esquema", exact: true }).click();
  await expect(page.getByRole("treegrid")).toBeVisible();
}

function rowOrder(page: Page): Promise<(string | null)[]> {
  return page
    .locator("tbody tr")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-node-id")));
}

test("Outliner reorders siblings with the keyboard and keeps order after reload", async ({
  page,
}) => {
  await installShakespeareMock(page, seedProject());
  await openOutliner(page);

  await expect
    .poll(() => rowOrder(page))
    .toEqual([FOLDER_ID, sceneId(1), sceneId(2)]);

  await page.locator(`tr[data-node-id="${sceneId(1)}"]`).press("Alt+ArrowDown");
  await expect
    .poll(() => rowOrder(page))
    .toEqual([FOLDER_ID, sceneId(2), sceneId(1)]);

  await openOutliner(page);
  await expect
    .poll(() => rowOrder(page))
    .toEqual([FOLDER_ID, sceneId(2), sceneId(1)]);
});

test("Outliner is available in every project mode", async ({ page }) => {
  await installShakespeareMock(page, seedProject("fiction"));
  await openOutliner(page);

  await expect
    .poll(() => rowOrder(page))
    .toEqual([FOLDER_ID, sceneId(1), sceneId(2)]);
});

test("Outliner title edits are reflected in the Binder", async ({ page }) => {
  await installShakespeareMock(page, seedProject());
  await openOutliner(page);

  await page
    .getByRole("button", { name: "Editar título de «Escena A»" })
    .click();
  const input = page.getByLabel("Título de «Escena A»");
  await input.fill("Escena renombrada");
  await input.press("Enter");

  await expect(
    page.getByRole("button", { name: "Editar título de «Escena renombrada»" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("tree", { name: "Árbol del Binder" })
      .getByRole("treeitem", { name: /Escena renombrada/ }),
  ).toBeVisible();
});
