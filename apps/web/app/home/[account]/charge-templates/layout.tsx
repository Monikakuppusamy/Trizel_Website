import { requireAccountType } from '../_lib/server/require-account-type';

/**
 * Charge templates are an LSP's own (TRZ-530). `new` and `[templateId]/edit` are client pages and cannot run a server
 * check themselves, so this layout answers 404 for any other kind of account before they render. The list page also
 * checks for itself, because a page can be rendered without its layout running again.
 */
export default async function ChargeTemplatesLayout({
  children,
  params,
}: React.PropsWithChildren<{ params: Promise<{ account: string }> }>) {
  const { account } = await params;
  await requireAccountType(account, 'lsp');

  return children;
}
