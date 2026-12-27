import { ListsProviders } from "../shared/ListsProviders";
import { OrdersView } from "./OrdersView";

// /lists/orders — a Server Component, like the Products page (../page.tsx):
// the providers and the client view.

export default function ListsOrdersPage() {
  return (
    <ListsProviders>
      <OrdersView />
    </ListsProviders>
  );
}
