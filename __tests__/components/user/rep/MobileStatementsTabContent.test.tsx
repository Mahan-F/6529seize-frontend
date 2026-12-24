import MobileStatementsTabContent from "@/components/user/rep/MobileStatementsTabContent";
import type { ApiIdentity } from "@/generated/models/ApiIdentity";
import { render, screen } from "@testing-library/react";

jest.mock(
  "@/components/user/identity/statements/UserPageIdentityStatements",
  () => ({ __esModule: true, default: () => null })
);
jest.mock(
  "@/components/user/identity/statements/add/UserPageIdentityStatementsAddButton",
  () => ({ __esModule: true, default: () => null })
);

it.each([
  ["en-US", "alice's ID Statements"],
  ["fr-FR", "Déclarations d’identité de alice"],
])("names the statements region in %s", (locale, name) => {
  const languages = jest
    .spyOn(navigator, "languages", "get")
    .mockReturnValue([locale]);
  try {
    render(
      <MobileStatementsTabContent
        profile={{ handle: "alice" } as ApiIdentity}
        canEditStatements={false}
        statementCount={1}
      />
    );
    expect(screen.getByRole("region", { name })).toBeInTheDocument();
  } finally {
    languages.mockRestore();
  }
});
