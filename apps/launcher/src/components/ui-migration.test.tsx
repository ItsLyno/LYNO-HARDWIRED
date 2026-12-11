import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BetaBadge } from "./BetaBadge";
import { Chip } from "./Chip";

describe("T3 Code controls in the launcher", () => {
  it("uses the shared badge for the catalog beta label", () => {
    expect(renderToStaticMarkup(<BetaBadge />)).toContain('data-slot="badge"');
  });

  it("renders a selected filter as a segmented toggle and keeps its count", () => {
    const html = renderToStaticMarkup(<Chip active onClick={() => undefined} count={0}>Моды</Chip>);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('data-pressed=""');
    expect(html).toContain('data-slot="badge"');
    expect(html).toContain('>0</span>');
  });
});
