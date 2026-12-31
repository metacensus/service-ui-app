import { AddKeyPage } from "@/features/add-key";
import { AuthShell } from "../AuthShell";

/** The page a link from the signed-in browser opens on the device being added, on the signed-out shell. */
export default function AddKey() {
  return <AddKeyPage shell={(title, body) => <AuthShell title={title}>{body}</AuthShell>} />;
}
