import { actOnInvoice, type ActionInput } from "@/lib/invoices";
import { publicInvoiceView } from "@/lib/privacy";
import { errorResponse, json, requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    const { id } = await context.params;
    const body = (await request.json()) as ActionInput;
    const invoice = await actOnInvoice(id, body, session);
    return json({ invoice: publicInvoiceView(invoice, session.effectiveRole) });
  } catch (error) {
    return errorResponse(error);
  }
}
