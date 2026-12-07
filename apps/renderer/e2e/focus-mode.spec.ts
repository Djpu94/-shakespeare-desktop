import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { BinderNode, Project } from "@shakespeare/shared";
import { installShakespeareMock } from "./support/shakespeare-mock.js";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const FOLDER_ID = "33333333-3333-4333-8333-000000000002";
const SCENE_ID = "33333333-3333-4333-8333-000000000001";
const TIMESTAMP = "2026-10-25T00:00:00.000Z";

function richText(text: string): string {
  return JSON.stringify({
    version: 1,
    blocks: [
      { type: "paragraph", content: [{ type: "text", text, marks: [] }] },
    ],
  });
}

async function openProject(page: Page): Promise<void> {
  const project: Project = {
    id: PROJECT_ID,
    name: "Focus",
    mode: "simple",
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  };
  const base = {
    projectId: PROJECT_ID,
    metadata: {},
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  };
  const nodes: BinderNode[] = [
    {
      ...base,
      id: FOLDER_ID,
      parentId: null,
      kind: "folder",
      title: "Capítulo",
      position: 0,
      content: null,
    },
    {
      ...base,
      id: SCENE_ID,
      parentId: FOLDER_ID,
      kind: "scene",
      title: "Escena A",
      position: 0,
      content: richText("Hola mundo"),
    },
  ];
  await installShakespeareMock(page, { projects: [project], nodes });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir Focus" }).click();
  await expect(
    page.getByRole("tree", { name: "Árbol del Binder" }),
  ).toBeVisible();
}

test("Ctrl+Shift+F enters Focus Mode from an open scene", async ({ page }) => {
  await openProject(page);
  const tree = page.getByRole("tree", { name: "Árbol del Binder" });
  await tree.getByText("Escena A", { exact: true }).click();
  const editor = page.getByRole("textbox", {
    name: "Contenido de Escena A",
    exact: true,
  });
  await expect(editor).toBeVisible();
  await editor.click();

  await page.keyboard.press("Control+Shift+F");

  await expect(page.locator(".focus-bar")).toBeVisible();
  await expect(page.locator("main")).toHaveClass(/app-shell--focus/);
});

test("Ctrl+Shift+F enters Focus Mode when a folder shows Scrivenings", async ({
  page,
}) => {
  await openProject(page);
  await page
    .getByRole("tree", { name: "Árbol del Binder" })
    .getByText("Capítulo", { exact: true })
    .click();
  await page.getByRole("button", { name: "Abrir Scrivenings" }).click();
  await expect(
    page.getByRole("heading", { name: "Capítulo", exact: true }),
  ).toBeVisible();

  await page.keyboard.press("Control+Shift+F");

  await expect(page.locator(".focus-bar")).toBeVisible();
  await expect(page.locator("main")).toHaveClass(/app-shell--focus/);

  await page.keyboard.press("Escape");

  await expect(page.locator(".focus-bar")).toHaveCount(0);
});
