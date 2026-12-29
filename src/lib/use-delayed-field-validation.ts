"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  formatFieldErrorMessage,
  formatMultipleFieldErrors,
} from "./form-errors";

export type FieldValidatorMap<TField extends string> = Partial<
  Record<TField, () => string | undefined>
>;

export interface DelayedValidationOptions<TField extends string> {
  delayMs?: number;
  labels?: Partial<Record<TField, string>>;
}

export interface ValidateAllResult<TField extends string> {
  valid: boolean;
  errors: Partial<Record<TField, string>>;
  firstError?: string;
  firstField?: TField;
}

/**
 * Validates form fields 2 seconds after receiving input (debounced per field),
 * prefixes every message with the causing field label, and provides helpers
 * for immediate validation on submit/blur and error state management.
 */
export function useDelayedFieldValidation<TField extends string>(
  validators: FieldValidatorMap<TField>,
  defaultDelayOrOptions: number | DelayedValidationOptions<TField> = 2000,
) {
  const defaultDelayMs =
    typeof defaultDelayOrOptions === "number"
      ? defaultDelayOrOptions
      : (defaultDelayOrOptions.delayMs ?? 2000);
  const customLabels =
    typeof defaultDelayOrOptions === "number"
      ? undefined
      : defaultDelayOrOptions.labels;

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<TField, string>>
  >({});
  const validatorsRef = useRef<FieldValidatorMap<TField>>(validators);
  const labelsRef = useRef<Partial<Record<TField, string>> | undefined>(
    customLabels,
  );
  const timersRef = useRef<
    Partial<Record<TField, ReturnType<typeof setTimeout>>>
  >({});

  useEffect(() => {
    validatorsRef.current = validators;
  }, [validators]);

  useEffect(() => {
    labelsRef.current = customLabels;
  }, [customLabels]);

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

  const formatForField = useCallback(
    (field: TField, rawMessage: string): string =>
      formatFieldErrorMessage(field, rawMessage, labelsRef.current?.[field]),
    [],
  );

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
        const rawMessage = validator();
        const message = rawMessage
          ? formatForField(field, rawMessage)
          : undefined;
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
    [clearTimer, defaultDelayMs, formatForField],
  );

  const validateFieldNow = useCallback(
    (field: TField): string | undefined => {
      clearTimer(field);
      const validator = validatorsRef.current[field];
      const rawMessage = validator ? validator() : undefined;
      const message = rawMessage
        ? formatForField(field, rawMessage)
        : undefined;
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
    [clearTimer, formatForField],
  );

  const validateAll = useCallback(
    (fields?: TField[]): ValidateAllResult<TField> => {
      const targetFields =
        fields ?? (Object.keys(validatorsRef.current) as TField[]);
      const nextErrors: Partial<Record<TField, string>> = {};
      const entries: Array<[string, string]> = [];
      let firstField: TField | undefined;

      for (const field of targetFields) {
        clearTimer(field);
        const validator = validatorsRef.current[field];
        if (!validator) continue;
        const rawMessage = validator();
        if (rawMessage) {
          nextErrors[field] = formatForField(field, rawMessage);
          entries.push([field, rawMessage]);
          if (!firstField) firstField = field;
        }
      }

      setFieldErrors(nextErrors);
      const firstError =
        entries.length > 0
          ? formatMultipleFieldErrors(
              entries,
              "Please fix the highlighted fields.",
              labelsRef.current as Record<string, string | undefined> | undefined,
            )
          : undefined;
      return {
        valid: !firstError,
        errors: nextErrors,
        firstError,
        firstField,
      };
    },
    [clearTimer, formatForField],
  );

  const setFieldError = useCallback(
    (field: TField, message: string | undefined) => {
      clearTimer(field);
      const formatted = message ? formatForField(field, message) : undefined;
      setFieldErrors((prev) => {
        if (!formatted) {
          if (!prev[field]) return prev;
          const next = { ...prev };
          delete next[field];
          return next;
        }
        if (prev[field] === formatted) return prev;
        return { ...prev, [field]: formatted };
      });
    },
    [clearTimer, formatForField],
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
