import { refreshSoon } from "../navigation";

/** After a change on the "server" the page shows the new state. */
export const revalidatePath = () => refreshSoon();
