// Isolated stories for the message that a batch with failed files ends with, in both color themes.
// Paste "?test&mock_upload=25&failed_files" into the running app's address bar to see it at the end
// of a mock batch; see docs/README.md.
import { withCard, withTheme } from "../utils";

function buildFailedFilesHint(): HTMLElement {
  const wrap = document.createElement("section");
  wrap.className = "card";
  wrap.innerHTML = `
    <div class="progress-summary">
      <div class="slow-transfer-hint failed-files-hint">
        <span>3 files were not uploaded. Choose the folder again to send only what is missing.</span>
        <button type="button" class="mini-btn">Choose folder</button>
      </div>
      <div class="progress-summary-footer">
        <span>22 done, 3 errors</span>
        <span></span>
        <span></span>
      </div>
    </div>
  `;
  return withCard(wrap);
}

export default { title: "Injections/Failed files" };

export const Light = { name: "Light", render: () => withTheme("light", buildFailedFilesHint) };

export const Dark = { name: "Dark", render: () => withTheme("dark", buildFailedFilesHint) };
