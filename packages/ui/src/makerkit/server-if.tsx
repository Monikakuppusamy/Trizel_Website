// Server-safe version of If component for use in React Server Components
export function ServerIf<Value = unknown>({
  condition,
  children,
  fallback,
}: React.PropsWithoutRef<{
  condition: Value | false | null | undefined | 0 | '';
  children: React.ReactNode | ((value: Value) => React.ReactNode);
  fallback?: React.ReactNode;
}>) {
  if (condition) {
    if (typeof children === 'function') {
      return <>{children(condition as Value)}</>;
    }
    return <>{children}</>;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  return null;
}