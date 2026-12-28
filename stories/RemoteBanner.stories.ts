// The states of the banner about what is already on EMBER, stacked for side-by-side review: a check in
// flight, a populated and an empty dataset next to a staged folder, a failed check, and the same two
// datasets browsed without a folder.
import { buildRemoteBanner } from "./selectionCard";
import { withCard, withTheme } from "./utils";

const GB = 1024 * 1024 * 1024;

function buildAllStates(): HTMLElement {
  const card = document.createElement("section");
  card.className = "card";
  card.append(
    buildRemoteBanner({ kind: "checking" }),
    buildRemoteBanner({ kind: "checked", files: 5, bytes: 95 * GB }),
    buildRemoteBanner({ kind: "checked", files: 0, bytes: 0 }),
    buildRemoteBanner({ kind: "failed" }),
    buildRemoteBanner({ kind: "browse", files: 5, bytes: 95 * GB }),
    buildRemoteBanner({ kind: "browse", files: 0, bytes: 0 }),
  );
  return withCard(card);
}

export default {
  title: "Components/Remote contents banner",
};

export const AllStatesLight = {
  name: "All states (light)",
  render: () => withTheme("light", buildAllStates),
};

export const AllStatesDark = {
  name: "All states (dark)",
  render: () => withTheme("dark", buildAllStates),
};
