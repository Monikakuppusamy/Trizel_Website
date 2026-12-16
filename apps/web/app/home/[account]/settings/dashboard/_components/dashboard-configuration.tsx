'use client';

import { useState, useTransition } from 'react';

import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import { GripVertical, Eye, EyeOff, Settings, Plus } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Checkbox } from '@kit/ui/checkbox';
import { Badge } from '@kit/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Trans } from '@kit/ui/trans';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/cn';

import type { DashboardWidget, UserDashboardWidget } from '../_lib/server/dashboard-widgets.loader';
import { updateDashboardWidgetsAction } from '../_lib/server/server-actions';

interface DashboardConfigurationProps {
  widgets: {
    availableWidgets: DashboardWidget[];
    userWidgets: UserDashboardWidget[];
    userId: string;
  };
}

const categoryLabels = {
  overview: 'Overview',
  operations: 'Operations',
  financial: 'Financial',
  analytics: 'Analytics',
  tasks: 'Tasks',
};

const widgetTypeIcons = {
  chart: '📊',
  stat: '📈',
  list: '📋',
  calendar: '📅',
  table: '📊',
  map: '🗺️',
};

export function DashboardConfiguration({ widgets }: DashboardConfigurationProps) {
  const [userWidgets, setUserWidgets] = useState(widgets.userWidgets);
  const [isPending, startTransition] = useTransition();

  // Get widgets that are not yet added by the user
  const addedWidgetIds = new Set(userWidgets.map(w => w.widget_id));
  const availableToAdd = widgets.availableWidgets.filter(w => !addedWidgetIds.has(w.id));

  const handleDragEnd = (result: any) => {
    if (!result.destination) return;

    const items = Array.from(userWidgets);
    const [reorderedItem] = items.splice(result.source.index, 1);
    if (reorderedItem) {
      items.splice(result.destination.index, 0, reorderedItem);
    }

    // Update positions
    const updatedItems = items.map((item, index) => ({
      ...item,
      position: index,
    }));

    setUserWidgets(updatedItems);
  };

  const toggleWidgetVisibility = (widgetId: string) => {
    setUserWidgets(prev =>
      prev.map(w =>
        w.id === widgetId ? { ...w, is_visible: !w.is_visible } : w
      )
    );
  };

  const addWidget = (widget: DashboardWidget) => {
    const newWidget: UserDashboardWidget = {
      id: crypto.randomUUID(),
      widget_id: widget.id,
      position: userWidgets.length,
      size: widget.default_size || 'medium',
      is_visible: true,
      config: {},
      widget,
    };

    setUserWidgets(prev => [...prev, newWidget]);
  };

  const removeWidget = (widgetId: string) => {
    setUserWidgets(prev => {
      const filtered = prev.filter(w => w.id !== widgetId);
      // Reorder positions
      return filtered.map((w, index) => ({ ...w, position: index }));
    });
  };

  const changeWidgetSize = (widgetId: string, size: UserDashboardWidget['size']) => {
    setUserWidgets(prev =>
      prev.map(w =>
        w.id === widgetId ? { ...w, size } : w
      )
    );
  };

  const saveConfiguration = () => {
    startTransition(async () => {
      try {
        await toast.promise(
          updateDashboardWidgetsAction({
            widgets: userWidgets.map(w => ({
              id: w.id,
              widget_id: w.widget_id,
              position: w.position,
              size: w.size,
              is_visible: w.is_visible,
              config: w.config,
            })),
          }),
          {
            loading: 'Saving dashboard configuration...',
            success: 'Dashboard configuration saved!',
            error: 'Failed to save configuration',
          }
        );
      } catch (error) {
        console.error('Error saving dashboard configuration:', error);
      }
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>
            <Trans i18nKey="teams:settings.dashboard.configureTitle" />
          </CardTitle>
          <CardDescription>
            <Trans i18nKey="teams:settings.dashboard.configureDescription" />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="active" className="space-y-4">
            <TabsList>
              <TabsTrigger value="active">Active Widgets</TabsTrigger>
              <TabsTrigger value="available">Available Widgets</TabsTrigger>
            </TabsList>

            <TabsContent value="active" className="space-y-4">
              <DragDropContext onDragEnd={handleDragEnd}>
                <Droppable droppableId="widgets">
                  {(provided) => (
                    <div
                      {...provided.droppableProps}
                      ref={provided.innerRef}
                      className="space-y-2"
                    >
                      {userWidgets.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                          <Trans i18nKey="teams:settings.dashboard.noWidgets" />
                        </div>
                      ) : (
                        userWidgets.map((widget, index) => (
                          <Draggable
                            key={widget.id}
                            draggableId={widget.id}
                            index={index}
                          >
                            {(provided, snapshot) => (
                              <div
                                ref={provided.innerRef}
                                {...provided.draggableProps}
                                className={cn(
                                  'rounded-lg border bg-card p-4',
                                  snapshot.isDragging && 'shadow-lg'
                                )}
                              >
                                <div className="flex items-center gap-4">
                                  <div
                                    {...provided.dragHandleProps}
                                    className="cursor-move"
                                  >
                                    <GripVertical className="h-5 w-5 text-muted-foreground" />
                                  </div>

                                  <div className="flex-1">
                                    <div className="flex items-center gap-2">
                                      <span className="text-lg">
                                        {widgetTypeIcons[widget.widget.widget_type]}
                                      </span>
                                      <h4 className="font-medium">
                                        {widget.widget.widget_name}
                                      </h4>
                                      <Badge variant="secondary" className="text-xs">
                                        {categoryLabels[widget.widget.category]}
                                      </Badge>
                                    </div>
                                    {widget.widget.widget_description && (
                                      <p className="text-sm text-muted-foreground mt-1">
                                        {widget.widget.widget_description}
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <select
                                      value={widget.size}
                                      onChange={(e) =>
                                        changeWidgetSize(
                                          widget.id,
                                          e.target.value as UserDashboardWidget['size']
                                        )
                                      }
                                      className="text-sm border rounded px-2 py-1"
                                    >
                                      <option value="small">Small</option>
                                      <option value="medium">Medium</option>
                                      <option value="large">Large</option>
                                      <option value="full">Full Width</option>
                                    </select>

                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => toggleWidgetVisibility(widget.id)}
                                    >
                                      {widget.is_visible ? (
                                        <Eye className="h-4 w-4" />
                                      ) : (
                                        <EyeOff className="h-4 w-4" />
                                      )}
                                    </Button>

                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => removeWidget(widget.id)}
                                    >
                                      <span className="text-red-500">×</span>
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </Draggable>
                        ))
                      )}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </DragDropContext>

              <div className="flex justify-end pt-4">
                <Button onClick={saveConfiguration} disabled={isPending}>
                  <Trans i18nKey="common:save" />
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="available" className="space-y-4">
              {Object.entries(categoryLabels).map(([category, label]) => {
                const categoryWidgets = availableToAdd.filter(
                  w => w.category === category
                );

                if (categoryWidgets.length === 0) return null;

                return (
                  <div key={category} className="space-y-2">
                    <h3 className="font-medium text-sm text-muted-foreground">
                      {label}
                    </h3>
                    <div className="grid gap-2">
                      {categoryWidgets.map(widget => (
                        <div
                          key={widget.id}
                          className="flex items-center justify-between rounded-lg border p-4"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-lg">
                              {widgetTypeIcons[widget.widget_type]}
                            </span>
                            <div>
                              <h4 className="font-medium">{widget.widget_name}</h4>
                              {widget.widget_description && (
                                <p className="text-sm text-muted-foreground">
                                  {widget.widget_description}
                                </p>
                              )}
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => addWidget(widget)}
                          >
                            <Plus className="h-4 w-4 mr-1" />
                            Add
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}