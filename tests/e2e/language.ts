import type { Page } from "@playwright/test";

/** Picks the interface language from the flag menu in the header. */
export async function chooseLanguage(
  page: Page,
  name: "English" | "Русский" | "Polski",
) {
  await page.locator(".language-picker-button").first().click();
  await page.getByRole("menuitemradio", { name }).click();
}
