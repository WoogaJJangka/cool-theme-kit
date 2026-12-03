/**
 * The value of a setting, as the extension can use it. VS Code underlines a wrong type or a number out of its range in
 * `settings.json`, and still gives the value to the extension as it was typed: a number where a list belongs stopped
 * the generation of the theme, an opacity of -1 hid every icon. A value of the wrong type is read as not set.
 */

export const booleanValue = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

export const stringValue = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback);

/** A number, brought back into its range (`minimum` and `maximum` of the setting in package.json) */
export const numberInRange = (value: unknown, fallback: number, minimum: number, maximum: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;

/** One of the values of an enum setting */
export const oneOf = <T extends string>(value: unknown, choices: readonly T[], fallback: T): T =>
  choices.includes(value as T) ? (value as T) : fallback;

/** The strings of a list setting; the other items are left out */
export const stringList = <T extends string>(value: unknown, fallback: T[]): T[] =>
  Array.isArray(value) ? value.filter((item): item is T => typeof item === 'string') : fallback;

/** An object setting (`name -> value`): a list or a text has no names */
export const recordValue = <T>(value: unknown): Record<string, T> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, T>) : undefined;
