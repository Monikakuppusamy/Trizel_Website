'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import { HelpCircle, AlertCircle, CheckCircle, FileText } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';

export function ValidationHelpDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <HelpCircle className="h-4 w-4 mr-2" />
          Why no matches?
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Understanding Rate Validation Results</DialogTitle>
          <DialogDescription>
            Learn why your invoice might not have matching rates
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-6 mt-4">
          <Alert className="border-blue-200 bg-blue-50">
            <AlertCircle className="h-4 w-4 text-blue-600" />
            <AlertTitle className="text-blue-900">No Matches Found?</AlertTitle>
            <AlertDescription className="text-blue-800">
              This usually happens when rate cards haven&apos;t been configured for this carrier or route.
            </AlertDescription>
          </Alert>

          <div className="space-y-4">
            <h3 className="font-semibold text-lg">Common Reasons for No Matches</h3>
            
            <div className="space-y-3">
              <div className="flex gap-3">
                <div className="mt-1">
                  <div className="h-8 w-8 rounded-full bg-orange-100 flex items-center justify-center">
                    <span className="text-orange-600 font-semibold">1</span>
                  </div>
                </div>
                <div>
                  <h4 className="font-medium">No Rate Cards for Carrier</h4>
                  <p className="text-sm text-muted-foreground">
                    Rate cards must be created for each carrier you work with. Check if rate cards exist for this invoice&apos;s carrier.
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="mt-1">
                  <div className="h-8 w-8 rounded-full bg-orange-100 flex items-center justify-center">
                    <span className="text-orange-600 font-semibold">2</span>
                  </div>
                </div>
                <div>
                  <h4 className="font-medium">Route Not Configured</h4>
                  <p className="text-sm text-muted-foreground">
                    Each rate card needs lane pairs (routes) configured. The invoice&apos;s origin/destination must match a configured lane.
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="mt-1">
                  <div className="h-8 w-8 rounded-full bg-orange-100 flex items-center justify-center">
                    <span className="text-orange-600 font-semibold">3</span>
                  </div>
                </div>
                <div>
                  <h4 className="font-medium">Invalid Date Range</h4>
                  <p className="text-sm text-muted-foreground">
                    Rate cards have validity periods. The invoice date must fall within the rate card&apos;s effective dates.
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="mt-1">
                  <div className="h-8 w-8 rounded-full bg-orange-100 flex items-center justify-center">
                    <span className="text-orange-600 font-semibold">4</span>
                  </div>
                </div>
                <div>
                  <h4 className="font-medium">Missing Charge Mappings</h4>
                  <p className="text-sm text-muted-foreground">
                    Invoice line items need to be mapped to rate card charges. This can be done via charge codes or description matching rules.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="font-semibold text-lg">How to Fix This</h3>
            
            <div className="space-y-3">
              <div className="flex gap-3">
                <CheckCircle className="h-5 w-5 text-green-600 mt-0.5" />
                <div>
                  <h4 className="font-medium">Create Rate Cards</h4>
                  <p className="text-sm text-muted-foreground">
                    Go to Rate Cards section and create a rate card for this carrier with appropriate validity dates.
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <CheckCircle className="h-5 w-5 text-green-600 mt-0.5" />
                <div>
                  <h4 className="font-medium">Add Lane Pairs</h4>
                  <p className="text-sm text-muted-foreground">
                    Configure routes matching your common shipping lanes (e.g., Shanghai to Los Angeles).
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <CheckCircle className="h-5 w-5 text-green-600 mt-0.5" />
                <div>
                  <h4 className="font-medium">Define Charges</h4>
                  <p className="text-sm text-muted-foreground">
                    Add charge items to your lane pairs with expected rates for ocean freight, terminal handling, etc.
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <CheckCircle className="h-5 w-5 text-green-600 mt-0.5" />
                <div>
                  <h4 className="font-medium">Set Up Matching Rules</h4>
                  <p className="text-sm text-muted-foreground">
                    Create rules to match invoice descriptions to rate charges (e.g., &quot;Ocean Freight&quot; → Ocean Freight Charge).
                  </p>
                </div>
              </div>
            </div>
          </div>

          <Alert>
            <FileText className="h-4 w-4" />
            <AlertTitle>Need Test Data?</AlertTitle>
            <AlertDescription>
              For testing, you can run the sample rate card creation script in your local database. 
              Check the documentation for `seed-rate-validation-test-data.sql`.
            </AlertDescription>
          </Alert>
        </div>
      </DialogContent>
    </Dialog>
  );
}