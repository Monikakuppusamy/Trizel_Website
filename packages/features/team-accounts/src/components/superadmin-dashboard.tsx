'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import { 
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { Label } from '@kit/ui/label';
import { 
  Plus, 
  Building, 
  UserPlus, 
  Shield, 
  Users, 
  Mail 
} from 'lucide-react';

interface SuperadminDashboardProps {
  userId: string;
}

export function SuperadminDashboard({ userId: _userId }: SuperadminDashboardProps) {
  const [organizations, setOrganizations] = useState<Array<{id: string; name: string; slug: string; created_at: string; admins: number}>>([]);
  const [isCreateOrgOpen, setIsCreateOrgOpen] = useState(false);
  const [isInviteAdminOpen, setIsInviteAdminOpen] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState<string>('');
  const [newOrgName, setNewOrgName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const handleCreateOrganization = async () => {
    if (!newOrgName.trim()) return;

    setLoading(true);
    try {
      const response = await fetch('/api/superadmin/create-organization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newOrgName }),
      });

      if (response.ok) {
        setNewOrgName('');
        setIsCreateOrgOpen(false);
        // Refresh organizations list
      }
    } catch (error) {
      console.error('Failed to create organization:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleInviteAdmin = async () => {
    if (!adminEmail.trim() || !selectedOrg) return;

    setLoading(true);
    try {
      const response = await fetch('/api/superadmin/invite-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          email: adminEmail, 
          organizationId: selectedOrg 
        }),
      });

      if (response.ok) {
        setAdminEmail('');
        setSelectedOrg('');
        setIsInviteAdminOpen(false);
      }
    } catch (error) {
      console.error('Failed to invite admin:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Superadmin Dashboard</h1>
          <p className="text-muted-foreground">Manage organizations and administrators</p>
        </div>
        <Badge variant="default" className="bg-red-600">
          <Shield className="h-3 w-3 mr-1" />
          Superadmin
        </Badge>
      </div>

      {/* Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building className="h-5 w-5" />
              Create Organization
            </CardTitle>
            <CardDescription>
              Create a new organization and assign administrators
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Dialog open={isCreateOrgOpen} onOpenChange={setIsCreateOrgOpen}>
              <DialogTrigger asChild>
                <Button className="w-full">
                  <Plus className="h-4 w-4 mr-2" />
                  Create Organization
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create New Organization</DialogTitle>
                  <DialogDescription>
                    Enter the name for the new organization. You can assign administrators after creation.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="orgName">Organization Name</Label>
                    <Input
                      id="orgName"
                      value={newOrgName}
                      onChange={(e) => setNewOrgName(e.target.value)}
                      placeholder="Enter organization name"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button 
                    variant="outline" 
                    onClick={() => setIsCreateOrgOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleCreateOrganization}
                    disabled={loading || !newOrgName.trim()}
                  >
                    {loading ? 'Creating...' : 'Create Organization'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5" />
              Invite Administrator
            </CardTitle>
            <CardDescription>
              Invite a user to become an organization administrator
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Dialog open={isInviteAdminOpen} onOpenChange={setIsInviteAdminOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="w-full">
                  <Mail className="h-4 w-4 mr-2" />
                  Invite Admin
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Invite Organization Administrator</DialogTitle>
                  <DialogDescription>
                    Select an organization and enter the email of the user you want to invite as an administrator.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="orgSelect">Organization</Label>
                    <select
                      id="orgSelect"
                      value={selectedOrg}
                      onChange={(e) => setSelectedOrg(e.target.value)}
                      className="w-full p-2 border rounded-md"
                    >
                      <option value="">Select organization</option>
                      {organizations.map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="adminEmail">Administrator Email</Label>
                    <Input
                      id="adminEmail"
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@example.com"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button 
                    variant="outline" 
                    onClick={() => setIsInviteAdminOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleInviteAdmin}
                    disabled={loading || !adminEmail.trim() || !selectedOrg}
                  >
                    {loading ? 'Inviting...' : 'Send Invitation'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>
      </div>

      {/* Organizations Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building className="h-5 w-5" />
            Organizations
          </CardTitle>
          <CardDescription>
            Manage all organizations and their administrators
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead>Administrators</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {organizations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    No organizations found. Create your first organization above.
                  </TableCell>
                </TableRow>
              ) : (
                organizations.map((org) => (
                  <TableRow key={org.id}>
                    <TableCell className="font-medium">{org.name}</TableCell>
                    <TableCell>
                      <code className="text-sm bg-muted px-1 py-0.5 rounded">
                        {org.slug}
                      </code>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Users className="h-4 w-4" />
                        <span>{org.admins || 0}</span>
                      </div>
                    </TableCell>
                    <TableCell>{new Date(org.created_at).toLocaleDateString()}</TableCell>
                    <TableCell>
                      <Badge variant="default">Active</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm">
                        Manage
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
