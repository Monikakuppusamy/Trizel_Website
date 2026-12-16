'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { 
  MoreVertical, 
  Settings, 
  Eye, 
  EyeOff, 
  Maximize2,
  Minimize2,
  Move
} from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger 
} from '@kit/ui/dropdown-menu';
import { cn } from '@kit/ui/cn';
import { EmptyState } from '@kit/ui/empty-state';

interface DashboardWidgetGridProps {
  widgets: Array<{
    id: string;
    widget_id: string;
    position: number;
    size: 'small' | 'medium' | 'large' | 'full';
    is_visible: boolean;
    config: any;
    widget: {
      widget_code: string;
      widget_name: string;
      widget_description: string | null;
      widget_type: 'chart' | 'stat' | 'list' | 'calendar' | 'table' | 'map';
    };
  }>;
  dashboardData: any;
  accountSlug: string;
  editMode?: boolean;
}

const sizeClasses = {
  small: 'col-span-1',
  medium: 'col-span-2',
  large: 'col-span-3',
  full: 'col-span-4'
};

export function DashboardWidgetGrid({ 
  widgets, 
  dashboardData, 
  accountSlug,
  editMode = false 
}: DashboardWidgetGridProps) {
  const [expandedWidget, setExpandedWidget] = useState<string | null>(null);

  if (widgets.length === 0) {
    return (
      <Card className="col-span-full">
        <CardContent className="pt-6">
          {React.createElement(EmptyState as any, {
            icon: <Settings className="h-8 w-8" />,
            title: "No widgets configured",
            description: "Configure your dashboard by adding widgets from the settings page",
          },
            <Link href={`/home/${accountSlug}/settings/dashboard`}>
              <Button>Configure Dashboard</Button>
            </Link>
          )}
        </CardContent>
      </Card>
    );
  }

  const renderWidgetContent = (widget: typeof widgets[0]) => {
    // This is where you would render actual widget content based on widget_code
    // For now, we'll show placeholder content
    switch (widget.widget.widget_type) {
      case 'stat':
        // No API route backs these widget_codes yet (e.g. revenue_summary,
        // validation_summary), so show an honest "not available" state
        // instead of fabricated figures.
        return (
          <div className="flex flex-col gap-2">
            <p className="text-2xl font-bold text-muted-foreground">—</p>
            <p className="text-sm text-muted-foreground">Not available yet</p>
          </div>
        );
      
      case 'chart':
        return (
          <div className="h-48 flex items-center justify-center border-2 border-dashed rounded-lg">
            <p className="text-muted-foreground">Chart placeholder</p>
          </div>
        );
      
      case 'list':
        return (
          <div className="space-y-2">
            <div className="p-2 rounded-lg bg-muted/50">Item 1</div>
            <div className="p-2 rounded-lg bg-muted/50">Item 2</div>
            <div className="p-2 rounded-lg bg-muted/50">Item 3</div>
          </div>
        );
      
      case 'table':
        return (
          <div className="border rounded-lg p-4">
            <p className="text-muted-foreground">Table placeholder</p>
          </div>
        );
      
      case 'calendar':
        return (
          <div className="h-48 flex items-center justify-center border-2 border-dashed rounded-lg">
            <p className="text-muted-foreground">Calendar placeholder</p>
          </div>
        );
      
      case 'map':
        return (
          <div className="h-64 flex items-center justify-center border-2 border-dashed rounded-lg">
            <p className="text-muted-foreground">Map placeholder</p>
          </div>
        );
      
      default:
        return <p className="text-muted-foreground">Widget content</p>;
    }
  };

  return (
    <div className="grid grid-cols-4 gap-4">
      {widgets.map((widget) => {
        const isExpanded = expandedWidget === widget.id;
        const widgetSize = isExpanded ? 'full' : widget.size;
        
        return (
          <Card 
            key={widget.id}
            className={cn(
              sizeClasses[widgetSize],
              'transition-all duration-200',
              editMode && 'cursor-move border-dashed'
            )}
          >
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <div className="flex-1">
                <CardTitle className="text-base font-medium">
                  {widget.widget.widget_name}
                </CardTitle>
                {widget.widget.widget_description && (
                  <CardDescription className="text-xs">
                    {widget.widget.widget_description}
                  </CardDescription>
                )}
              </div>
              
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8">
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem 
                    onClick={() => setExpandedWidget(isExpanded ? null : widget.id)}
                  >
                    {isExpanded ? (
                      <>
                        <Minimize2 className="mr-2 h-4 w-4" />
                        Collapse
                      </>
                    ) : (
                      <>
                        <Maximize2 className="mr-2 h-4 w-4" />
                        Expand
                      </>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    <Settings className="mr-2 h-4 w-4" />
                    Configure
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    <EyeOff className="mr-2 h-4 w-4" />
                    Hide
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </CardHeader>
            
            <CardContent>
              {renderWidgetContent(widget)}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}