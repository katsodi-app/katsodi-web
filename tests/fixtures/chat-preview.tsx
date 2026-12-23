// Browser-only test harness. Never imported by app routes or used for authorization.
import { createRoot } from "react-dom/client";
import { WorkspaceProvider } from "../../src/components/workspace-provider";
import { SharedRoom } from "../../src/components/network-rooms";
import { Shell } from "../../src/components/shell";
import { LanguagePicker } from "../../src/components/language-picker";
import type { RoomSnapshot } from "../../src/lib/server/network-data";
declare global {
  interface Window {
    __chatFixture: RoomSnapshot;
    __creationImportFailed?: boolean;
    __chatShell?: boolean;
  }
}
function Preview() {
  if (window.__chatShell)
    return (
      <Shell>
        <SharedRoom
          initial={window.__chatFixture}
          guestEntry={Reflect.get(window, "__guestEntry") === true}
        />
      </Shell>
    );
  return (
    <>
      <div
        className="language-switch"
        style={{ margin: "20px auto", width: "fit-content" }}
      >
        <LanguagePicker />
      </div>
      <main style={{ maxWidth: 1300, padding: "12px 24px 40px" }}>
        <SharedRoom
          initial={window.__chatFixture}
          creationImportFailed={window.__creationImportFailed}
          guestEntry={Reflect.get(window, "__guestEntry") === true}
        />
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <WorkspaceProvider>
    <Preview />
  </WorkspaceProvider>,
);
