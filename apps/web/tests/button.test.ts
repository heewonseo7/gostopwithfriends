import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Button } from "../components/ui/button.tsx";

it("uses a native button and does not submit a form by default", () => {
  const html = renderToStaticMarkup(createElement(Button, { children: "Settings" }));
  expect(html).toMatch(/<button[^>]*type="button"[^>]*>Settings<\/button>/);
});

it("preserves explicit submit, disabled, and accessible labeling attributes", () => {
  const html = renderToStaticMarkup(
    createElement(Button, {
      type: "submit",
      disabled: true,
      "aria-label": "Create private room",
      fullWidth: true,
      variant: "secondary",
      children: "Create room",
    }),
  );
  expect(html).toContain('type="submit"');
  expect(html).toContain('disabled=""');
  expect(html).toContain('aria-label="Create private room"');
});
