import Link from 'next/link';

import { Menu } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';

export function AdminMobileNavigation() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <Menu className={'h-8 w-8'} />
      </DropdownMenuTrigger>

      <DropdownMenuContent>
        <DropdownMenuItem>
          <Link href={'/admin'}>Dashboard</Link>
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Link href={'/admin/accounts'}>Accounts</Link>
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Link href={'/admin/service-types'}>Service Types</Link>
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Link href={'/admin/charge-codes'}>Charge Codes</Link>
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Link href={'/admin/carriers'}>Global Carriers</Link>
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Link href={'/admin/uom-management'}>UOM Management</Link>
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Link href={'/admin/locations'}>Locations</Link>
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Link href={'/admin/transport-mode-mappings'}>Transport Mode Mappings</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
