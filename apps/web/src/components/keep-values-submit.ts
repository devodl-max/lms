"use client";
import * as React from "react";

/**
 * React 19 resets an uncontrolled <form action={…}> after every submission, so a failed sign-in or password change
 * wiped what the user typed. Submit through this handler instead: the action still runs (with pending state), and
 * the fields keep their values; clear them yourself on success if needed.
 */
export function useKeepValuesSubmit(action: (fd: FormData) => void) {
  const [, startTransition] = React.useTransition();
  return React.useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      startTransition(() => action(fd));
    },
    [action],
  );
}
