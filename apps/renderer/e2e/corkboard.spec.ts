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

function seedProject(): { projects: Project[]; nodes: BinderNode[] } {
  return {
    projects: [
      {
        id: PROJECT_ID,
        name: "Corkboard",
        mode: "simple",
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
      scene(3, "Escena C", 2),
    ],
  };
}

async function openFolder(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir Corkboard" }).click();
  await page
    .getByRole("tree", { name: "Árbol del Binder" })
    .getByText("Parte uno", { exact: true })
    .click();
  await expect(page.locator(".corkboard")).toBeVisible();
}

function cardTitles(page: Page): Promise<string[]> {
  return page.locator(".corkboard-card-title").allTextContents();
}

test("Corkboard reorders cards persistently and keeps the Binder in sync", async ({
  page,
}) => {
  await installShakespeareMock(page, seedProject());
  await openFolder(page);

  await expect
    .poll(() => cardTitles(page))
    .toEqual(["Escena A", "Escena B", "Escena C"]);

  await page
    .locator(".corkboard-card", { hasText: "Escena A" })
    .press("Alt+ArrowDown");
  await expect
    .poll(() => cardTitles(page))
    .toEqual(["Escena B", "Escena A", "Escena C"]);

  await openFolder(page);
  await expect
    .poll(() => cardTitles(page))
    .toEqual(["Escena B", "Escena A", "Escena C"]);
  const tree = page.getByRole("tree", { name: "Árbol del Binder" });
  await expect(
    tree.getByRole("treeitem", { name: /Escena B/ }),
  ).toHaveAttribute("aria-posinset", "1");
  await expect(
    tree.getByRole("treeitem", { name: /Escena A/ }),
  ).toHaveAttribute("aria-posinset", "2");
});

test("Corkboard creates a scene, edits its title and opens it on double click", async ({
  page,
}) => {
  await installShakespeareMock(page, seedProject());
  await openFolder(page);

  await page.getByRole("button", { name: "Nueva escena" }).click();
  const titleInput = page.getByRole("textbox", {
    name: "Título de la tarjeta",
  });
  await expect(titleInput).toBeVisible();
  await titleInput.fill("Escena nueva");
  await titleInput.press("Enter");

  await expect.poll(() => cardTitles(page)).toContain("Escena nueva");

  await page.locator(".corkboard-card", { hasText: "Escena nueva" }).dblclick();
  await expect(page.locator(".corkboard")).toHaveCount(0);
});
