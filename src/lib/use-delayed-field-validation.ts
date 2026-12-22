"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type FieldValidatorMap<TField extends string> = Partial<
  Record<TField, () => string | undefined>
>;

export interface ValidateAllResult<TField extends string> {
  valid: boolean;
  errors: Partial<Record<TField, string>>;
  firstError?: string;
}

/**
 * Validates form fields 2 seconds after receiving input (debounced per field),
 * and provides helpers for immediate validation on submit/blur and error state management.
 */
export function useDelayedFieldValidation<TField extends string>(
  validators: FieldValidatorMap<TField>,
  defaultDelayMs = 2000
) {
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<TField, string>>>({});
  const validatorsRef = useRef<FieldValidatorMap<TField>>(validators);
  const timersRef = useRef<Partial<Record<TField, ReturnType<typeof setTimeout>>>>({});

  useEffect(() => {
    validatorsRef.current = validators;
  }, [validators]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const key of Object.keys(timers) as TField[]) {
        const timer = timers[key];
        if (timer) clearTimeout(timer);
      }
    };
  }, []);

  const clearTimer = useCallback((field: TField) => {
    const existing = timersRef.current[field];
    if (existing) {
      clearTimeout(existing);
      delete timersRef.current[field];
    }
  }, []);

  const scheduleValidation = useCallback(
    (field: TField, delayMs = defaultDelayMs) => {
      clearTimer(field);

      // Clear stale error immediately while the user is actively editing
      setFieldErrors((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });

      timersRef.current[field] = setTimeout(() => {
        delete timersRef.current[field];
        const validator = validatorsRef.current[field];
        if (!validator) return;
        const message = validator();
        setFieldErrors((prev) => {
          if (!message) {
            if (!prev[field]) return prev;
            const next = { ...prev };
            delete next[field];
            return next;
          }
          if (prev[field] === message) return prev;
          return { ...prev, [field]: message };
        });
      }, delayMs);
    },
    [clearTimer, defaultDelayMs]
  );

  const validateFieldNow = useCallback(
    (field: TField): string | undefined => {
      clearTimer(field);
      const validator = validatorsRef.current[field];
      const message = validator ? validator() : undefined;
      setFieldErrors((prev) => {
        if (!message) {
          if (!prev[field]) return prev;
          const next = { ...prev };
          delete next[field];
          return next;
        }
        if (prev[field] === message) return prev;
        return { ...prev, [field]: message };
      });
      return message;
    },
    [clearTimer]
  );

  const validateAll = useCallback(
    (fields?: TField[]): ValidateAllResult<TField> => {
      const targetFields =
        fields ?? (Object.keys(validatorsRef.current) as TField[]);
      const nextErrors: Partial<Record<TField, string>> = {};
      let firstError: string | undefined;

      for (const field of targetFields) {
        clearTimer(field);
        const validator = validatorsRef.current[field];
        if (!validator) continue;
        const message = validator();
        if (message) {
          nextErrors[field] = message;
          if (!firstError) firstError = message;
        }
      }

      setFieldErrors(nextErrors);
      return {
        valid: !firstError,
        errors: nextErrors,
        firstError,
      };
    },
    [clearTimer]
  );

  const setFieldError = useCallback(
    (field: TField, message: string | undefined) => {
      clearTimer(field);
      setFieldErrors((prev) => {
        if (!message) {
          if (!prev[field]) return prev;
          const next = { ...prev };
          delete next[field];
          return next;
        }
        if (prev[field] === message) return prev;
        return { ...prev, [field]: message };
      });
    },
    [clearTimer]
  );

  const clearErrors = useCallback(() => {
    for (const key of Object.keys(timersRef.current) as TField[]) {
      clearTimer(key);
    }
    setFieldErrors({});
  }, [clearTimer]);

  return {
    fieldErrors,
    setFieldErrors,
    scheduleValidation,
    validateFieldNow,
    validateAll,
    setFieldError,
    clearErrors,
  };
}
