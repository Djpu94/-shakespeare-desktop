import { expect, test, type Page } from "@playwright/test";
import {
  installShakespeareMock,
  SHAKESPEARE_MOCK_STORAGE_KEY,
} from "./support/shakespeare-mock.js";

async function waitForStoredState(
  page: Page,
  mustInclude: boolean,
  text: string,
): Promise<void> {
  await page.waitForFunction(
    ({ key, expected, include }) => {
      const stored = localStorage.getItem(key) ?? "";
      return include ? stored.includes(expected) : !stored.includes(expected);
    },
    { key: SHAKESPEARE_MOCK_STORAGE_KEY, expected: text, include: mustInclude },
  );
}

test("keeps fichas created, edited and deleted after reloading the app", async ({
  page,
}) => {
  await installShakespeareMock(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Crear un proyecto" }).click();
  await page.getByLabel("Nombre del proyecto").fill("Novela persistente");
  await page.getByLabel("Modo de escritura").selectOption("fiction");
  await page.getByRole("button", { name: "Crear proyecto" }).click();

  const sections = page.getByRole("navigation", {
    name: "Secciones del proyecto",
  });
  await sections.getByRole("button", { name: "Personajes" }).click();
  await page.getByLabel("Nombre del personaje").fill("Ana");
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  const characters = page.getByRole("list", { name: "Personajes" });
  await characters.getByRole("button", { name: "Ana" }).click();
  await page
    .getByLabel("Descripción", { exact: true })
    .fill("Capitana del puerto");
  await waitForStoredState(page, true, "Capitana del puerto");

  await sections.getByRole("button", { name: "Lugares" }).click();
  await page.getByLabel("Nombre del lugar").fill("Puerto");
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  const places = page.getByRole("list", { name: "Lugares" });
  await places.getByRole("button", { name: "Puerto" }).click();
  await page.getByRole("button", { name: "Eliminar ficha" }).click();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(places.getByRole("button", { name: "Puerto" })).toHaveCount(0);
  await waitForStoredState(page, false, "Puerto");

  await sections.getByRole("button", { name: "Personajes" }).click();
  await characters.getByRole("button", { name: "Ana" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Ana Mora");
  await page.getByLabel("Nombre", { exact: true }).press("Enter");
  await waitForStoredState(page, true, "Ana Mora");

  await page.reload();
  await page.getByRole("button", { name: "Abrir Novela persistente" }).click();
  await sections.getByRole("button", { name: "Personajes" }).click();
  await characters.getByRole("button", { name: "Ana Mora" }).click();
  await expect(
    page.getByRole("textbox", { name: "Descripción", exact: true }),
  ).toHaveValue("Capitana del puerto");
  await sections.getByRole("button", { name: "Lugares" }).click();
  await expect(places.getByRole("button", { name: "Puerto" })).toHaveCount(0);
});

test("creates one entry of each kind and edits its own fields", async ({
  page,
}) => {
  await installShakespeareMock(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Crear un proyecto" }).click();
  await page.getByLabel("Nombre del proyecto").fill("Novela por tipos");
  await page.getByLabel("Modo de escritura").selectOption("fiction");
  await page.getByRole("button", { name: "Crear proyecto" }).click();

  const sections = page.getByRole("navigation", {
    name: "Secciones del proyecto",
  });

  await sections.getByRole("button", { name: "Personajes" }).click();
  await page.getByLabel("Nombre del personaje").fill("Ana");
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  await page
    .getByRole("list", { name: "Personajes" })
    .getByRole("button", { name: "Ana" })
    .click();
  await expect(
    page.getByRole("group", { name: "Ficha del personaje" }),
  ).toBeVisible();
  await page.getByLabel("Edad", { exact: true }).fill("34");
  await waitForStoredState(page, true, '"age":"34"');

  await sections.getByRole("button", { name: "Lugares" }).click();
  await page.getByLabel("Nombre del lugar").fill("Puerto");
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  await page
    .getByRole("list", { name: "Lugares" })
    .getByRole("button", { name: "Puerto" })
    .click();
  await expect(
    page.getByRole("group", { name: "Ficha del lugar" }),
  ).toBeVisible();
  await page.getByLabel("Tipo de lugar").selectOption("house");
  await waitForStoredState(page, true, '"locationType":"house"');

  await sections.getByRole("button", { name: "Trama" }).click();
  await page.getByLabel("Nombre de la nota de trama").fill("Llegada");
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  await page
    .getByRole("list", { name: "Trama" })
    .getByRole("button", { name: "Llegada" })
    .click();
  await expect(
    page.getByRole("group", { name: "Ficha de la trama" }),
  ).toBeVisible();
  await page.getByLabel("Consecuencias").fill("Ana zarpa al amanecer");
  await waitForStoredState(page, true, "Ana zarpa al amanecer");
});

test("shows Ficción sections only in fiction mode and keeps their data across mode changes", async ({
  page,
}) => {
  await installShakespeareMock(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Crear un proyecto" }).click();
  await page.getByLabel("Nombre del proyecto").fill("Novela de ficción");
  await page.getByLabel("Modo de escritura").selectOption("fiction");
  await page.getByRole("button", { name: "Crear proyecto" }).click();

  const sections = page.getByRole("navigation", {
    name: "Secciones del proyecto",
  });
  await expect(
    sections.getByRole("button", { name: "Personajes" }),
  ).toBeVisible();
  await expect(sections.getByRole("button", { name: "Lugares" })).toBeVisible();
  await expect(sections.getByRole("button", { name: "Trama" })).toBeVisible();

  await sections.getByRole("button", { name: "Personajes" }).click();
  await page.getByLabel("Nombre del personaje").fill("Ana");
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  await expect(
    page.getByRole("list", { name: "Personajes" }).getByRole("button", {
      name: "Ana",
    }),
  ).toBeVisible();

  await sections.getByRole("button", { name: "Lugares" }).click();
  await page.getByLabel("Nombre del lugar").fill("Puerto");
  await page.getByRole("button", { name: "Crear", exact: true }).click();
  await expect(
    page.getByRole("list", { name: "Lugares" }).getByRole("button", {
      name: "Puerto",
    }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Más acciones" }).click();
  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.getByLabel("Modo de escritura").selectOption("simple");
  await page.getByRole("button", { name: "Cambiar modo" }).click();
  await page.getByRole("button", { name: "Confirmar cambio" }).click();
  await expect(
    sections.getByRole("button", { name: "Personajes" }),
  ).toHaveCount(0);
  await expect(sections.getByRole("button", { name: "Lugares" })).toHaveCount(
    0,
  );
  await expect(sections.getByRole("button", { name: "Trama" })).toHaveCount(0);

  await page.getByLabel("Modo de escritura").selectOption("fiction");
  await page.getByRole("button", { name: "Cambiar modo" }).click();
  await page.getByRole("button", { name: "Confirmar cambio" }).click();
  await sections.getByRole("button", { name: "Personajes" }).click();
  await expect(
    page.getByRole("list", { name: "Personajes" }).getByRole("button", {
      name: "Ana",
    }),
  ).toBeVisible();
});
