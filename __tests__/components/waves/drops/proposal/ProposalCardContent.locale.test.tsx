import { render, screen } from "@testing-library/react";
import ProposalCardContent from "@/components/waves/drops/proposal/ProposalCardContent";
import { ApiAttachmentKind } from "@/generated/models/ApiAttachmentKind";
import { ApiAttachmentStatus } from "@/generated/models/ApiAttachmentStatus";
import { ApiAttachmentUploadMimeType } from "@/generated/models/ApiAttachmentUploadMimeType";
import type { MessageLocale } from "@/i18n/locales";

let mockLocale: MessageLocale = "en-US";
jest.mock("@/hooks/useBrowserLocale", () => ({
  useBrowserLocale: () => mockLocale,
}));
jest.mock("@/hooks/waves/useWaveProposalCardRecipe", () => ({
  useWaveProposalCardRecipe: () => null,
}));

function renderCard(locale: MessageLocale, attachments: number, parts: number) {
  mockLocale = locale;
  render(
    <ProposalCardContent
      drop={{
        id: "proposal-1",
        wave: { id: "wave-1" },
        title: null,
        parts_count: parts,
        parts: [
          {
            part_id: 1,
            content: "# Proposal",
            media: [],
            attachments: Array.from({ length: attachments }, (_, index) => ({
              attachment_id: `${index}.pdf`,
              file_name: `${index}.pdf`,
              mime_type: ApiAttachmentUploadMimeType.ApplicationPdf,
              kind: ApiAttachmentKind.Pdf,
              status: ApiAttachmentStatus.Ready,
            })),
            quoted_drop: null,
          },
        ],
        nft_links: [],
      }}
    />
  );
}

it.each([
  ["ru-RU", 1, "1 вложение"],
  ["ru-RU", 5, "5 вложений"],
  ["ru-RU", 21, "21 вложение"],
  ["uk-UA", 21, "21 вкладення"],
  ["en-US", 21, "21 attachments"],
] as const)(
  "uses the plural rules of %s for %i attachments",
  (locale, count, label) => {
    renderCard(locale, count, 1);
    expect(screen.getByText(label)).toBeInTheDocument();
  }
);

it("uses the plural rules of the language for the number of parts", () => {
  renderCard("ru-RU", 0, 21);
  expect(screen.getByText("21 часть")).toBeInTheDocument();
});
