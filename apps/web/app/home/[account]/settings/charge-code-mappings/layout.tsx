import { requireAccountType } from '../../_lib/server/require-account-type';

/**
 * Charge code mappings are an LSP's own (TRZ-530). The page is a client component and cannot run a server check
 * itself, so this layout answers 404 for any other kind of account before it renders.
 */
export default async function ChargeCodeMappingsLayout({
  children,
  params,
}: React.PropsWithChildren<{ params: Promise<{ account: string }> }>) {
  const { account } = await params;
  await requireAccountType(account, 'lsp');

  return children;
}
