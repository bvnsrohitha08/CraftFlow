/**
 * Join truthy CSS class names safely without external dependencies.
 */
export const cn = (...classes) => classes.filter(Boolean).join(' ');
