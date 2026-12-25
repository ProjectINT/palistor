import { ListsProviders } from "../shared/ListsProviders";
import { FeedsView } from "./FeedsView";

// /lists/feeds — a Server Component, like the Products page (../page.tsx):
// the providers and the client view.

export default function ListsFeedsPage() {
  return (
    <ListsProviders>
      <FeedsView />
    </ListsProviders>
  );
}
